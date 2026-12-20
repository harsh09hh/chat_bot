import axios from "axios";
import { createParser } from "eventsource-parser";
import { API_URL, http } from "./http";

export { API_URL };

export type Role = "user" | "assistant" | "system";

export interface Message {
  role: Role;
  content: string;
}

export interface ProviderInfo {
  id: string;
  name: string;
  envVar: string;
  keyUrl: string;
  configured: boolean;
  modelCount: number;
}

export interface ModelInfo {
  /** "<provider>:<model>", what the server expects as modelId. */
  id: string;
  provider: string;
  providerName: string;
  model: string;
  name: string;
  description: string;
  contextWindow: number;
  reasoning?: boolean;
  preview?: boolean;
  favorite?: boolean;
  /** The model can ground answers with live web search. */
  webSearch?: boolean;
  available: boolean;
}

export interface Catalog {
  providers: ProviderInfo[];
  models: ModelInfo[];
}

export interface SourceLink {
  url: string;
  title?: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  /** Messages the user has sent in this chat; counts against the per-chat limit. */
  userMessageCount: number;
  /** The project this chat is filed under, or null. */
  projectId: string | null;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Limits {
  maxChats: number;
  maxMessagesPerChat: number;
  maxMessageChars: number;
}

export interface ReplyMeta {
  provider: string;
  providerName: string;
  model: string;
  modelName: string;
  finishReason: string;
  usage: { inputTokens?: number; outputTokens?: number; reasoningTokens?: number };
  ttftMs?: number;
  totalMs: number;
  /** Set on the live `done` event: the saved chat this reply belongs to. */
  conversation?: ConversationSummary;
  /** Past exchanges the server recalled from semantic memory before answering. */
  memoryHits?: number;
}

export interface StoredMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: ReplyMeta;
  sources?: SourceLink[];
  webSearch?: boolean;
  memoryHits?: number;
}

export interface StartInfo {
  /** The chat this turn belongs to; for a new chat, the id the server just created. */
  conversationId?: string;
  webSearch?: boolean;
  provider: string;
  providerName: string;
  model: string;
  modelName: string;
}

export class ChatError extends Error {
  readonly status?: number;
  readonly retryable: boolean;
  /** Machine-readable reason, e.g. "chat_limit" or "message_limit". */
  readonly code?: string;

  constructor(message: string, status?: number, retryable = false, code?: string) {
    super(message);
    this.name = "ChatError";
    this.status = status;
    this.retryable = retryable;
    this.code = code;
  }
}

type ServerEvent =
  | ({ type: "start" } & StartInfo)
  | { type: "memory"; hits: number }
  | { type: "text"; text: string }
  | { type: "sources"; sources: SourceLink[] }
  | ({ type: "done" } & ReplyMeta)
  | { type: "error"; message: string; status?: number; retryable?: boolean; code?: string };

export interface StreamHandlers {
  onStart?: (info: StartInfo) => void;
  onMemory?: (hits: number) => void;
  onText: (text: string) => void;
  onSources?: (sources: SourceLink[]) => void;
}

export interface ChatRequest {
  /** Omit to start a new chat; the server creates it when the first reply succeeds. */
  conversationId?: string;
  message: string;
  modelId: string;
  webSearch?: boolean;
  /** Replace the last exchange in the chat instead of adding a new one. */
  regenerate?: boolean;
}

export async function fetchModels(signal?: AbortSignal): Promise<Catalog> {
  try {
    const { data } = await http.get<Catalog>("/api/models", { signal });
    return data;
  } catch (err) {
    if (axios.isAxiosError(err) && err.response) {
      throw new ChatError(`Failed to load models (${err.response.status})`, err.response.status);
    }
    throw err;
  }
}

/** Error responses to a streaming request arrive as a stream too; read out the JSON `error`. */
async function readStreamError(body: unknown): Promise<{ error?: string; code?: string }> {
  if (!(body instanceof ReadableStream)) return {};
  try {
    return JSON.parse(await new Response(body).text()) as { error?: string; code?: string };
  } catch {
    return {};
  }
}

/**
 * Stream one assistant reply. Resolves with the reply's metadata once the
 * server sends its `done` event; throws ChatError on a server-reported error.
 */
export async function streamChat(
  request: ChatRequest,
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<ReplyMeta> {
  // axios's fetch adapter is what lets the response stay a stream; the interceptors
  // in ./http still attach the access token and refresh it on a 401.
  let body: ReadableStream<Uint8Array>;
  try {
    const res = await http.post<ReadableStream<Uint8Array>>(
      "/api/chat",
      request,
      { adapter: "fetch", responseType: "stream", signal },
    );
    body = res.data;
  } catch (err) {
    if (axios.isAxiosError(err) && err.response) {
      const { error, code } = await readStreamError(err.response.data);
      throw new ChatError(error ?? `Request failed (${err.response.status})`, err.response.status, false, code);
    }
    throw err;
  }
  if (!body) throw new ChatError("No response body");

  let meta: ReplyMeta | undefined;
  let failure: ChatError | undefined;

  const parser = createParser({
    onEvent(event) {
      let evt: ServerEvent;
      try {
        evt = JSON.parse(event.data) as ServerEvent;
      } catch {
        return;
      }
      switch (evt.type) {
        case "start":
          handlers.onStart?.(evt);
          break;
        case "memory":
          handlers.onMemory?.(evt.hits);
          break;
        case "text":
          handlers.onText(evt.text);
          break;
        case "sources":
          handlers.onSources?.(evt.sources);
          break;
        case "done":
          meta = evt;
          break;
        case "error":
          failure = new ChatError(evt.message, evt.status, evt.retryable ?? false, evt.code);
          break;
      }
    },
  });

  const reader = body.getReader();
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    parser.feed(decoder.decode(value, { stream: true }));
    if (failure) {
      await reader.cancel().catch(() => undefined);
      break;
    }
  }

  if (failure) throw failure;
  if (!meta) throw new ChatError("The stream ended before the reply finished");
  return meta;
}
