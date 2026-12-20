import { Router } from "express";
import { isValidObjectId } from "mongoose";
import { APICallError, RetryError, streamText, type ModelMessage } from "ai";
import { config } from "../config";
import { requireAuth } from "../auth/middleware";
import { forget, recall, remember } from "../memory";
import { Conversation, publicConversation, type ConversationDoc } from "../models/Conversation";
import { Message, type MessageDoc } from "../models/Message";
import { RegistryError, type ProviderRegistry, type ResolvedModel } from "../providers/registry";

const { maxChats, maxMessagesPerChat, maxMessageChars } = config.limits;

// ── Error normalisation ──────────────────────────────────────────────────────

interface ChatFailure {
  message: string;
  status?: number;
  retryable: boolean;
  code?: string;
}

function extractProviderMessage(body: string | undefined): string | undefined {
  if (!body) return undefined;
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed.error === "string") return parsed.error;
    return parsed.error?.message ?? parsed.message;
  } catch {
    return body.slice(0, 300);
  }
}

/** Collapse the SDK's error classes into one shape every provider shares. */
function describeError(err: unknown, providerName: string): ChatFailure {
  const inner = RetryError.isInstance(err) ? err.lastError : err;
  if (APICallError.isInstance(inner)) {
    const status = inner.statusCode;
    const detail = extractProviderMessage(inner.responseBody) ?? inner.message;
    if (status === 401 || status === 403) {
      return { message: `${providerName} rejected the API key. Check server/.env.`, status, retryable: false };
    }
    if (status === 429) {
      return { message: `${providerName} rate limit hit. Wait a moment or pick another model.`, status, retryable: true };
    }
    if (status === 404) {
      return { message: `${providerName} does not serve this model: ${detail}`, status, retryable: false };
    }
    return {
      message: `${providerName} error${status ? ` (${status})` : ""}: ${detail}`,
      status,
      retryable: inner.isRetryable,
    };
  }
  if (inner instanceof Error) return { message: inner.message, retryable: false };
  return { message: String(inner), retryable: false };
}

// ── Limits ───────────────────────────────────────────────────────────────────

const CHAT_LIMIT: ChatFailure = {
  message: `You've reached the limit of ${maxChats} chats. Delete one to start a new chat.`,
  retryable: false,
  code: "chat_limit",
};
const MESSAGE_LIMIT: ChatFailure = {
  message: `This chat has reached its limit of ${maxMessagesPerChat} messages. Start a new chat to continue.`,
  retryable: false,
  code: "message_limit",
};

// ── Prompt building ──────────────────────────────────────────────────────────

const WEB_SEARCH_PROMPT =
  "Web search is turned on for this message. Search the web for current, reliable information before you answer " +
  "and base your answer on what you find. Name the sources you used (site name and URL) in plain text at the end. " +
  "Do not use bracketed citation markers such as 【1†L2-L4】.";

/**
 * Some search backends (Groq's) leave 【…】 citation markers in the text. This removes them
 * from a stream, holding back a partial marker until its closing bracket arrives.
 */
function citationStripper() {
  let held = "";
  return {
    push(chunk: string): string {
      held += chunk;
      let out = "";
      while (held) {
        const open = held.indexOf("【");
        if (open === -1) {
          out += held;
          held = "";
          break;
        }
        out += held.slice(0, open);
        const close = held.indexOf("】", open);
        if (close === -1) {
          held = held.slice(open);
          // A real marker is short; anything longer is ordinary text that happens to use the bracket.
          if (held.length > 200) {
            out += held;
            held = "";
          }
          break;
        }
        held = held.slice(close + 1);
      }
      return out;
    },
    flush(): string {
      const rest = held;
      held = "";
      return rest;
    },
  };
}

function memoryPrompt(excerpts: string[]): string {
  return (
    "Below are excerpts from this user's earlier conversations, retrieved by semantic search because they may relate " +
    "to the current message. Use them only where they genuinely help; do not mention them otherwise.\n\n" +
    excerpts.map((e, i) => `[${i + 1}]\n${e}`).join("\n\n")
  );
}

function titleFrom(text: string): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > 60 ? `${oneLine.slice(0, 57)}...` : oneLine;
}

// ── Route ────────────────────────────────────────────────────────────────────
//
// POST /api/chat  { conversationId?, message, modelId, webSearch?, regenerate? }
//
// The server owns the history: it loads the conversation from MongoDB, so the client
// sends only the new message. Replies stream as Server-Sent Events, each `data: <json>`:
//   start   { provider, providerName, model, modelName, webSearch, conversationId }
//   memory  { hits }                         – past exchanges recalled from Pinecone
//   text    { text }                         – a delta; newlines are preserved
//   sources { sources: [{ url, title }] }    – pages the model cited (web search)
//   done    { finishReason, usage, ttftMs, totalMs, conversation, memoryHits, ...model info }
//   error   { message, status?, retryable, code? }
//
// A turn is saved only once it succeeds (or the reader stopped it after some text),
// so a failed turn leaves no trace and does not use up the chat's message allowance.

export function createChatRouter(registry: ProviderRegistry): Router {
  const router = Router();

  router.post("/", requireAuth, async (req, res) => {
    const userId = req.userId!;
    const body = (req.body ?? {}) as Record<string, unknown>;

    // ── Validate the request, replying with plain JSON while headers are unsent ──
    const text = typeof body.message === "string" ? body.message.trim() : "";
    if (!text) {
      res.status(400).json({ error: "message must be a non-empty string" });
      return;
    }
    if (text.length > maxMessageChars) {
      res.status(400).json({ error: `message is too long (max ${maxMessageChars} characters)` });
      return;
    }
    if (typeof body.modelId !== "string") {
      res.status(400).json({
        error: 'modelId is required, e.g. "google:gemini-3.5-flash-lite"',
        models: registry
          .listModels()
          .filter((m) => m.available)
          .map((m) => m.id),
      });
      return;
    }
    const webSearch = body.webSearch === true;
    const regenerate = body.regenerate === true;
    const conversationId = typeof body.conversationId === "string" ? body.conversationId : undefined;
    if (regenerate && !conversationId) {
      res.status(400).json({ error: "regenerate needs a conversationId" });
      return;
    }

    let resolved: ResolvedModel;
    try {
      resolved = registry.resolve(body.modelId);
    } catch (err) {
      if (err instanceof RegistryError) {
        res.status(err.code === "unknown_model" ? 400 : 503).json({ error: err.message, code: err.code });
        return;
      }
      throw err;
    }
    const { info, model, webSearchTools } = resolved;
    if (webSearch && !webSearchTools) {
      res.status(400).json({
        error: `${info.name} can't search the web. Pick a model that supports it, or turn Search off.`,
        code: "web_search_unsupported",
      });
      return;
    }

    // ── Load the conversation and check the limits ──
    let conversation: ConversationDoc | null = null;
    let history: MessageDoc[] = [];
    let replaced: MessageDoc[] = []; // the exchange a regenerate will overwrite
    let slotReserved = false;
    let newChat = false; // this turn created the conversation

    if (conversationId) {
      if (!isValidObjectId(conversationId)) {
        res.status(404).json({ error: "Chat not found", code: "not_found" });
        return;
      }
      conversation = await Conversation.findOne({ _id: conversationId, user: userId }).lean();
      if (!conversation) {
        res.status(404).json({ error: "Chat not found", code: "not_found" });
        return;
      }
      history = await Message.find({ conversation: conversation._id }).sort({ createdAt: 1, _id: 1 }).lean();

      if (regenerate) {
        const lastTwo = history.slice(-2);
        if (lastTwo.length !== 2 || lastTwo[0].role !== "user" || lastTwo[1].role !== "assistant") {
          res.status(400).json({ error: "There is no reply to regenerate" });
          return;
        }
        replaced = lastTwo;
        history = history.slice(0, -2);
      } else {
        // Claim a slot atomically so two tabs can't both squeeze in the 20th message.
        const claimed = await Conversation.findOneAndUpdate(
          { _id: conversation._id, user: userId, userMessageCount: { $lt: maxMessagesPerChat } },
          { $inc: { userMessageCount: 1 } },
          { returnDocument: "after" },
        ).lean();
        if (!claimed) {
          res.status(403).json(errorBody(MESSAGE_LIMIT));
          return;
        }
        conversation = claimed;
        slotReserved = true;
      }
    } else {
      if ((await Conversation.countDocuments({ user: userId })) >= maxChats) {
        res.status(403).json(errorBody(CHAT_LIMIT));
        return;
      }
      // Create the chat up front so the client learns its id in the `start` event, even if the
      // reader presses Stop. It holds the first message's slot and is deleted again if the turn fails.
      conversation = (await Conversation.create({ user: userId, title: titleFrom(text), userMessageCount: 1 })).toObject();
      newChat = true;
      // Two first messages racing could both pass the count check above; the loser backs out.
      if ((await Conversation.countDocuments({ user: userId })) > maxChats) {
        await Conversation.deleteOne({ _id: conversation._id });
        res.status(403).json(errorBody(CHAT_LIMIT));
        return;
      }
    }

    /** Undo what was claimed for this turn when nothing ends up saved. */
    const releaseSlot = async () => {
      if (!conversation) return;
      if (newChat) {
        newChat = false;
        await Conversation.deleteOne({ _id: conversation._id });
      } else if (slotReserved) {
        slotReserved = false;
        await Conversation.updateOne({ _id: conversation._id, userMessageCount: { $gt: 0 } }, { $inc: { userMessageCount: -1 } });
      }
    };

    // ── Start streaming ──
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const send = (event: Record<string, unknown>) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    // Stop calling the provider if the client goes away mid-stream.
    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) abort.abort();
    });

    const startedAt = Date.now();
    let ttftMs: number | undefined;
    const modelFields = {
      provider: info.provider,
      providerName: info.providerName,
      model: info.model,
      modelName: info.name,
    };
    send({ type: "start", ...modelFields, webSearch, conversationId: conversation ? String(conversation._id) : undefined });

    let reply = "";
    const sources = new Map<string, string | undefined>();
    let failure: ChatFailure | undefined;
    let finish:
      | { finishReason: string; usage: { inputTokens?: number; outputTokens?: number; reasoningTokens?: number } }
      | undefined;
    let memoryHits = 0;
    let recallMs = 0;

    try {
      // Semantic search over this user's past chats, before the model sees the question.
      const recallStart = Date.now();
      const recalled = await recall(userId, text, conversation ? String(conversation._id) : undefined);
      recallMs = Date.now() - recallStart;
      memoryHits = recalled.length;
      send({ type: "memory", hits: memoryHits });

      let system = config.systemPrompt;
      if (recalled.length > 0) system += `\n\n${memoryPrompt(recalled.map((r) => r.text))}`;
      if (webSearch) system += `\n\n${WEB_SEARCH_PROMPT}`;

      const messages: ModelMessage[] = [
        ...history.map((m) => ({ role: m.role, content: m.content })),
        { role: "user", content: text },
      ];

      const result = streamText({
        model,
        system,
        messages,
        tools: webSearch ? webSearchTools : undefined,
        abortSignal: abort.signal,
      });

      const strip = webSearch ? citationStripper() : undefined;
      const emit = (piece: string) => {
        if (!piece) return;
        if (ttftMs === undefined) ttftMs = Date.now() - startedAt;
        reply += piece;
        send({ type: "text", text: piece });
      };

      for await (const part of result.fullStream) {
        if (part.type === "text-delta") {
          emit(strip ? strip.push(part.text) : part.text);
        } else if (part.type === "source") {
          if (part.sourceType === "url" && !sources.has(part.url)) {
            sources.set(part.url, part.title ?? undefined);
            send({ type: "sources", sources: [...sources].map(([url, title]) => ({ url, title })) });
          }
        } else if (part.type === "error") {
          failure = describeError(part.error, info.providerName);
          break;
        } else if (part.type === "finish") {
          finish = {
            finishReason: part.finishReason,
            usage: {
              inputTokens: part.totalUsage.inputTokens,
              outputTokens: part.totalUsage.outputTokens,
              reasoningTokens: part.totalUsage.outputTokenDetails?.reasoningTokens,
            },
          };
        }
      }
      if (strip) emit(strip.flush());
    } catch (err) {
      if (!abort.signal.aborted) failure = describeError(err, info.providerName);
    }

    const aborted = abort.signal.aborted;
    try {
      if (failure || reply.trim() === "") {
        failure ??= aborted
          ? undefined
          : { message: `${info.providerName} returned an empty reply. Try again.`, retryable: true };
        await releaseSlot();
        if (failure) {
          console.error(`[chat] ${info.id} failed: ${failure.message}`);
          send({ type: "error", ...failure });
        } else {
          console.log(`[chat] ${info.id} aborted by client before any text`);
        }
        return;
      }

      const totalMs = Date.now() - startedAt;
      const meta = { ...modelFields, finishReason: finish?.finishReason ?? "stopped", usage: finish?.usage ?? {}, ttftMs, totalMs };
      const sourceList = [...sources].map(([url, title]) => ({ url, title }));

      // ── Save the turn ──
      let saved = conversation!;
      await Message.create({ conversation: saved._id, user: userId, role: "user", content: text });
      const assistant = await Message.create({
        conversation: saved._id,
        user: userId,
        role: "assistant",
        content: reply,
        meta,
        sources: sourceList.length > 0 ? sourceList : undefined,
        webSearch: webSearch || undefined,
        memoryHits,
      });
      slotReserved = false; // the slot is now held by the saved message
      newChat = false;
      // Replace the old exchange only after the new one is safely stored.
      if (replaced.length > 0) await Message.deleteMany({ _id: { $in: replaced.map((m) => m._id) } });
      const touched = await Conversation.findByIdAndUpdate(saved._id, { updatedAt: new Date() }, { returnDocument: "after" }).lean();
      if (touched) saved = touched;

      if (replaced.length > 0) void forget(userId, [String(replaced[1]._id)]);
      void remember(userId, { id: String(assistant._id), conversationId: String(saved._id), user: text, assistant: reply });

      send({ type: "done", ...meta, conversation: publicConversation(saved), memoryHits });
      console.log(
        `[chat] ${info.id} ok ttft=${ttftMs ?? "-"}ms total=${totalMs}ms memory=${memoryHits} (${recallMs}ms)` +
          `${webSearch ? ` web=${sourceList.length}src` : ""}${aborted ? " (stopped by client)" : ""}`,
      );
    } catch (err) {
      await releaseSlot().catch(() => undefined);
      console.error(`[chat] ${info.id} save failed: ${(err as Error).message}`);
      send({ type: "error", message: "Could not save this reply. Please try again.", retryable: true });
    } finally {
      if (!res.writableEnded) res.end();
    }
  });

  return router;
}

function errorBody(f: ChatFailure) {
  return { error: f.message, code: f.code };
}
