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
  available: boolean;
}

export interface Catalog {
  providers: ProviderInfo[];
  models: ModelInfo[];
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
}

export interface StartInfo {
  provider: string;
  providerName: string;
  model: string;
  modelName: string;
}

export class ChatError extends Error {
  readonly status?: number;
  readonly retryable: boolean;

  constructor(message: string, status?: number, retryable = false) {
    super(message);
    this.name = "ChatError";
    this.status = status;
    this.retryable = retryable;
  }
}

type ServerEvent =
  | ({ type: "start" } & StartInfo)
  | { type: "text"; text: string }
  | ({ type: "done" } & ReplyMeta)
  | { type: "error"; message: string; status?: number; retryable?: boolean };

export interface StreamHandlers {
  onStart?: (info: StartInfo) => void;
  onText: (text: string) => void;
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
async function readStreamError(body: unknown): Promise<string | undefined> {
  if (!(body instanceof ReadableStream)) return undefined;
  try {
    const text = await new Response(body).text();
    return (JSON.parse(text) as { error?: string }).error;
  } catch {
    return undefined;
  }
}

/**
 * Stream one assistant reply. Resolves with the reply's metadata once the
 * server sends its `done` event; throws ChatError on a server-reported error.
 */
export async function streamChat(
  messages: Message[],
  modelId: string,
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<ReplyMeta> {
  // axios's fetch adapter is what lets the response stay a stream; the interceptors
  // in ./http still attach the access token and refresh it on a 401.
  let body: ReadableStream<Uint8Array>;
  try {
    const res = await http.post<ReadableStream<Uint8Array>>(
      "/api/chat",
      { messages, modelId },
      { adapter: "fetch", responseType: "stream", signal },
    );
    body = res.data;
  } catch (err) {
    if (axios.isAxiosError(err) && err.response) {
      const message = await readStreamError(err.response.data);
      throw new ChatError(message ?? `Request failed (${err.response.status})`, err.response.status);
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
        case "text":
          handlers.onText(evt.text);
          break;
        case "done":
          meta = evt;
          break;
        case "error":
          failure = new ChatError(evt.message, evt.status, evt.retryable ?? false);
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
