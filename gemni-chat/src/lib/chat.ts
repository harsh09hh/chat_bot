import { createParser } from "eventsource-parser";

/** Backend origin. Override with VITE_API_URL in gemni-chat/.env for deployments. */
export const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:3001").replace(
  /\/+$/,
  "",
);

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
  const res = await fetch(`${API_URL}/api/models`, { signal });
  if (!res.ok) throw new ChatError(`Failed to load models (${res.status})`, res.status);
  return (await res.json()) as Catalog;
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
  const res = await fetch(`${API_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages, modelId }),
    signal,
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ChatError(body.error ?? `Request failed (${res.status})`, res.status);
  }
  if (!res.body) throw new ChatError("No response body");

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

  const reader = res.body.getReader();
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
