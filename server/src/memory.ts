import { Pinecone } from "@pinecone-database/pinecone";
import { config } from "./config";

/**
 * Semantic memory over a user's past conversations, backed by a Pinecone index with
 * integrated embeddings (Pinecone embeds the text itself, so no embedding model is
 * called from here). Each finished exchange is stored as one record, in a namespace
 * named after the user, so a search can never return another user's text.
 *
 * Memory is best-effort: if Pinecone is unset or unreachable the chat still works,
 * it just answers without recalled context.
 */

const EMBED_MODEL = "llama-text-embed-v2";
const TEXT_FIELD = "chunk_text";
const RECALL_TIMEOUT_MS = 5000;
// Keep one exchange well inside the embedding model's input limit.
const MAX_USER_CHARS = 1000;
const MAX_ASSISTANT_CHARS = 2000;

let pc: Pinecone | null = null;
let ready = false;

export interface RecalledExchange {
  text: string;
  score: number;
  conversationId: string;
}

export const memoryEnabled = () => ready;

/** Connect, and create the index on first run. Never throws. */
export async function initMemory(): Promise<void> {
  const { apiKey, indexName } = config.memory;
  if (!apiKey) {
    console.log("[memory] disabled: set PINECONE in server/.env to enable semantic search");
    return;
  }
  try {
    pc = new Pinecone({ apiKey });
    const { indexes } = await pc.listIndexes();
    if (!indexes?.some((i) => i.name === indexName)) {
      console.log(`[memory] creating Pinecone index "${indexName}" (${EMBED_MODEL})...`);
      await pc.createIndexForModel({
        name: indexName,
        cloud: "aws",
        region: "us-east-1",
        embed: { model: EMBED_MODEL, fieldMap: { text: TEXT_FIELD } },
        waitUntilReady: true,
        suppressConflicts: true,
      });
    }
    ready = true;
    console.log(`[memory] Pinecone index "${indexName}" ready`);
  } catch (err) {
    pc = null;
    console.error(`[memory] disabled: ${(err as Error).message}`);
  }
}

function namespaceFor(userId: string) {
  return pc!.index({ name: config.memory.indexName, namespace: userId });
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Store one finished exchange. Errors are logged, not thrown. */
export async function remember(
  userId: string,
  exchange: { id: string; conversationId: string; user: string; assistant: string },
): Promise<void> {
  if (!ready) return;
  try {
    await namespaceFor(userId).upsertRecords({
      records: [
        {
          _id: exchange.id,
          [TEXT_FIELD]: `User: ${clip(exchange.user, MAX_USER_CHARS)}\nAssistant: ${clip(exchange.assistant, MAX_ASSISTANT_CHARS)}`,
          conversationId: exchange.conversationId,
        },
      ],
    });
  } catch (err) {
    console.error(`[memory] could not store exchange: ${(err as Error).message}`);
  }
}

/**
 * The user's past exchanges most similar to `query`. `excludeConversationId` skips the
 * chat in progress, whose messages the model already receives in full.
 */
export async function recall(
  userId: string,
  query: string,
  excludeConversationId?: string,
): Promise<RecalledExchange[]> {
  if (!ready) return [];
  try {
    const search = namespaceFor(userId).searchRecords({
      query: {
        topK: config.memory.topK,
        inputs: { text: clip(query, MAX_USER_CHARS) },
        ...(excludeConversationId ? { filter: { conversationId: { $ne: excludeConversationId } } } : {}),
      },
      fields: [TEXT_FIELD, "conversationId"],
    });
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timed out")), RECALL_TIMEOUT_MS).unref(),
    );
    const res = await Promise.race([search, timeout]);
    return res.result.hits
      .filter((h) => h._score >= config.memory.minScore)
      .map((h) => {
        const fields = h.fields as Record<string, unknown>;
        return {
          text: String(fields[TEXT_FIELD] ?? ""),
          score: h._score,
          conversationId: String(fields.conversationId ?? ""),
        };
      })
      .filter((h) => h.text !== "");
  } catch (err) {
    // A brand-new user has no namespace yet, which Pinecone reports as an error.
    if (!/namespace not found/i.test((err as Error).message)) {
      console.error(`[memory] recall failed: ${(err as Error).message}`);
    }
    return [];
  }
}

/** Remove stored exchanges (e.g. when a chat is deleted). Errors are logged, not thrown. */
export async function forget(userId: string, ids: string[]): Promise<void> {
  if (!ready || ids.length === 0) return;
  try {
    const ns = namespaceFor(userId);
    for (let i = 0; i < ids.length; i += 500) await ns.deleteMany({ ids: ids.slice(i, i + 500) });
  } catch (err) {
    console.error(`[memory] could not delete exchanges: ${(err as Error).message}`);
  }
}
