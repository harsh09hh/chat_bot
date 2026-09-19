import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { APICallError, RetryError, streamText, type ModelMessage } from "ai";
import { config, readEnvKey } from "./config";
import { connectDb } from "./db";
import { requireAuth } from "./auth/middleware";
import { authRouter } from "./routes/auth";
import { buildRegistry, RegistryError, type ResolvedModel } from "./providers/registry";

const registry = buildRegistry(readEnvKey);

const app = express();
// `credentials` lets the browser send the httpOnly refresh-token cookie, which
// requires naming the allowed origins explicitly (a wildcard is rejected).
app.use(cors({ origin: config.clientOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use("/api/auth", authRouter);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, providers: registry.providers() });
});

app.get("/api/models", (_req, res) => {
  res.json({ providers: registry.providers(), models: registry.listModels() });
});

// ── Request validation ───────────────────────────────────────────────────────

type ChatRole = "system" | "user" | "assistant";
interface ChatMessage {
  role: ChatRole;
  content: string;
}

/** Returns the cleaned messages, or an error string describing what is wrong. */
function parseMessages(input: unknown): ChatMessage[] | string {
  if (!Array.isArray(input) || input.length === 0) return "messages must be a non-empty array";
  const out: ChatMessage[] = [];
  for (const [i, m] of input.entries()) {
    if (!m || typeof m !== "object") return `messages[${i}] must be an object`;
    const { role, content } = m as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant" && role !== "system") {
      return `messages[${i}].role must be "user", "assistant" or "system"`;
    }
    if (typeof content !== "string" || content.trim() === "") {
      return `messages[${i}].content must be a non-empty string`;
    }
    out.push({ role, content });
  }
  if (out[out.length - 1].role !== "user") return "the last message must be from the user";
  return out;
}

// ── Error normalisation ──────────────────────────────────────────────────────

interface ChatFailure {
  message: string;
  status?: number;
  retryable: boolean;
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

// ── Chat endpoint ────────────────────────────────────────────────────────────
//
// Streams Server-Sent Events. Every event is `data: <json>` with a `type`:
//   start  { provider, providerName, model, modelName }
//   text   { text }                       – a delta; newlines are preserved
//   done   { finishReason, usage, ttftMs, totalMs, ...model info }
//   error  { message, status?, retryable }

app.post("/api/chat", requireAuth, async (req, res) => {
  const body = (req.body ?? {}) as { messages?: unknown; modelId?: unknown };

  const parsed = parseMessages(body.messages);
  if (typeof parsed === "string") {
    res.status(400).json({ error: parsed });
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
  const { info, model } = resolved;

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
  send({ type: "start", ...modelFields });

  try {
    const result = streamText({
      model,
      system: config.systemPrompt,
      messages: parsed as ModelMessage[],
      abortSignal: abort.signal,
    });

    for await (const part of result.fullStream) {
      switch (part.type) {
        case "text-delta":
          if (ttftMs === undefined) ttftMs = Date.now() - startedAt;
          send({ type: "text", text: part.text });
          break;
        case "error": {
          const failure = describeError(part.error, info.providerName);
          console.error(`[chat] ${info.id} failed: ${failure.message}`);
          send({ type: "error", ...failure });
          res.end();
          return;
        }
        case "finish": {
          const totalMs = Date.now() - startedAt;
          send({
            type: "done",
            ...modelFields,
            finishReason: part.finishReason,
            usage: {
              inputTokens: part.totalUsage.inputTokens,
              outputTokens: part.totalUsage.outputTokens,
              reasoningTokens: part.totalUsage.outputTokenDetails?.reasoningTokens,
            },
            ttftMs,
            totalMs,
          });
          console.log(
            `[chat] ${info.id} ok ttft=${ttftMs ?? "-"}ms total=${totalMs}ms ` +
              `in=${part.totalUsage.inputTokens ?? "-"} out=${part.totalUsage.outputTokens ?? "-"}`,
          );
          break;
        }
        default:
          break;
      }
    }
  } catch (err) {
    if (abort.signal.aborted) {
      console.log(`[chat] ${info.id} aborted by client`);
    } else {
      const failure = describeError(err, info.providerName);
      console.error(`[chat] ${info.id} failed: ${failure.message}`);
      send({ type: "error", ...failure });
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
});

// Auth needs the database, so don't accept traffic until it is connected.
connectDb()
  .then(() => {
    app.listen(config.port, () => {
      for (const p of registry.providers()) {
        console.log(
          p.configured
            ? `[providers] ${p.name}: ${p.modelCount} models (${p.envVar} set)`
            : `[providers] ${p.name}: not configured. Set ${p.envVar} in server/.env (get a key at ${p.keyUrl})`,
        );
      }
      console.log(`Server running on http://localhost:${config.port}`);
    });
  })
  .catch((err: Error) => {
    console.error(`[mongo] could not connect: ${err.message}`);
    process.exit(1);
  });
