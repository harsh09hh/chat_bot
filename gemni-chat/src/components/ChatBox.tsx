import {
  ArrowUp,
  Check,
  Code,
  Copy,
  Globe,
  GraduationCap,
  Newspaper,
  Paperclip,
  RefreshCw,
  Sparkles,
  Square,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  API_URL,
  ChatError,
  fetchModels,
  streamChat,
  type Message,
  type ModelInfo,
  type ProviderInfo,
  type ReplyMeta,
} from "../lib/chat";
import { cn } from "../lib/utils";
import MarkdownRenderer from "./Markdown";
import ModelSelector, { type CatalogStatus } from "./ModelSelector";

const DEFAULT_MODEL = "google:gemini-3.5-flash-lite";
const MODEL_STORAGE_KEY = "chat.modelId";

/** Shared centred column; see the `chat-column` utility in index.css. */
const COLUMN = "chat-column";

const DEFAULT_PROMPTS = [
  "How does AI work?",
  "Are black holes real?",
  'How many Rs are in the word "strawberry"?',
  "What is the meaning of life?",
];

const CATEGORIES = [
  {
    id: "create",
    label: "Create",
    icon: Sparkles,
    prompts: [
      "Write a short story about a robot discovering emotions",
      "Help me outline a sci-fi novel set in a post-apocalyptic world",
      "Create a character profile for a complex villain with sympathetic motives",
      "Give me 5 creative writing prompts for flash fiction",
    ],
  },
  {
    id: "explore",
    label: "Explore",
    icon: Newspaper,
    prompts: [
      "Good books for fans of Rick Rubin",
      "Countries ranked by number of corgis",
      "Most successful companies in the world",
      "How much does Claude cost?",
    ],
  },
  {
    id: "code",
    label: "Code",
    icon: Code,
    prompts: [
      "Write code to invert a binary search tree in Python",
      "What's the difference between Promise.all and Promise.allSettled?",
      "Explain React's useEffect cleanup function",
      "Best practices for error handling in async/await",
    ],
  },
  {
    id: "learn",
    label: "Learn",
    icon: GraduationCap,
    prompts: [
      "Beginner's guide to TypeScript",
      "Explain the CAP theorem in distributed systems",
      "Why is AI so expensive?",
      "Are black holes real?",
    ],
  },
];

/** A message as shown in the UI: the wire shape plus streaming state. */
type UiMessage = Message & {
  pending?: boolean;
  modelName?: string;
  meta?: ReplyMeta;
  error?: string;
};

function loadSavedModel(): string | null {
  try {
    return localStorage.getItem(MODEL_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveModel(id: string) {
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, id);
  } catch {
    /* storage unavailable; the selection just will not persist */
  }
}

function pickDefaultModel(models: ModelInfo[], saved: string | null): string {
  const available = models.filter((m) => m.available);
  if (saved && available.some((m) => m.id === saved)) return saved;
  if (available.some((m) => m.id === DEFAULT_MODEL)) return DEFAULT_MODEL;
  return available[0]?.id ?? "";
}

function formatMeta(meta: ReplyMeta): string {
  const parts = [meta.modelName];
  const reasoning = meta.usage.reasoningTokens ?? 0;
  // Gemini counts thinking tokens as output; report only the visible text.
  const textTokens = meta.usage.outputTokens !== undefined ? Math.max(0, meta.usage.outputTokens - reasoning) : undefined;
  if (meta.ttftMs !== undefined) {
    parts.push(`${(meta.ttftMs / 1000).toFixed(1)}s to first token`);
    const streamingMs = meta.totalMs - meta.ttftMs;
    if (textTokens !== undefined && streamingMs >= 1000) {
      parts.push(`${Math.round(textTokens / (streamingMs / 1000))} tok/s`);
    }
  }
  if (textTokens !== undefined) {
    parts.push(reasoning > 0 ? `${textTokens} tokens (${reasoning} thinking)` : `${textTokens} tokens`);
  }
  return parts.join(" · ");
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
    >
      {children}
    </button>
  );
}

const ChatBox = () => {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [modelId, setModelId] = useState("");
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatus>("loading");
  const [loading, setLoading] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stickToBottomRef = useRef(true);

  const loadCatalog = useCallback(async () => {
    setCatalogStatus("loading");
    try {
      const catalog = await fetchModels();
      setModels(catalog.models);
      setProviders(catalog.providers);
      setModelId((prev) =>
        prev && catalog.models.some((m) => m.id === prev && m.available)
          ? prev
          : pickDefaultModel(catalog.models, loadSavedModel()),
      );
      setCatalogStatus("ready");
    } catch (err) {
      console.error("Failed to load models:", err);
      setCatalogStatus("error");
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
    return () => abortRef.current?.abort();
  }, [loadCatalog]);

  // Keep the newest message in view unless the reader has scrolled up.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const resizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };

  const selectModel = (id: string) => {
    setModelId(id);
    saveModel(id);
  };

  const currentModel = models.find((m) => m.id === modelId);
  const noProviderConfigured = catalogStatus === "ready" && !models.some((m) => m.available);
  const ready = catalogStatus === "ready" && modelId !== "";
  const canSend = ready && !loading && input.trim() !== "";

  /** Send `text` as the next user turn on top of `base`. */
  const send = async (text: string, base: UiMessage[]) => {
    text = text.trim();
    if (!text || !ready || loading) return;

    const userMsg: UiMessage = { role: "user", content: text };
    // Send only clean turns: drop failed or empty assistant placeholders.
    const history: Message[] = [...base, userMsg]
      .filter((m) => !m.error && m.content.trim() !== "")
      .map(({ role, content }) => ({ role, content }));

    stickToBottomRef.current = true;
    setMessages([...base, userMsg, { role: "assistant", content: "", pending: true, modelName: currentModel?.name }]);
    setInput("");
    setLoading(true);
    requestAnimationFrame(resizeTextarea);

    const abort = new AbortController();
    abortRef.current = abort;

    let reply = "";
    const updateLast = (patch: Partial<UiMessage>) =>
      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = { ...next[next.length - 1], ...patch };
        return next;
      });

    try {
      const meta = await streamChat(
        history,
        modelId,
        {
          onText: (chunk) => {
            reply += chunk;
            updateLast({ content: reply });
          },
        },
        abort.signal,
      );
      updateLast({ content: reply, meta, pending: false });
    } catch (err) {
      if (abort.signal.aborted) {
        updateLast({ content: reply, pending: false, error: reply ? undefined : "Stopped before the model replied." });
      } else {
        console.error(err);
        const message = err instanceof ChatError ? err.message : "Something went wrong. Please try again.";
        updateLast({ content: reply, error: message, pending: false });
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  const sendMessage = (text = input) => void send(text, messages);

  const stop = () => abortRef.current?.abort();

  /** Re-run the turn that produced message `index` with the current model. */
  const retry = (index: number) => {
    const userIndex = messages[index].role === "user" ? index : index - 1;
    if (userIndex < 0 || messages[userIndex].role !== "user") return;
    void send(messages[userIndex].content, messages.slice(0, userIndex));
  };

  const copyMessage = async (index: number) => {
    if (await copyText(messages[index].content)) {
      setCopiedIndex(index);
      setTimeout(() => setCopiedIndex((v) => (v === index ? null : v)), 1500);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendMessage();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      sendMessage();
    }
  };

  const activeCategory = CATEGORIES.find((c) => c.id === category);
  const prompts = activeCategory?.prompts ?? DEFAULT_PROMPTS;

  return (
    <div className="relative h-full w-full">
      {/* Scrollable conversation */}
      {/* px-2 mirrors the composer wrapper so both columns resolve to the same width. */}
      <div ref={scrollRef} onScroll={onScroll} className="absolute inset-0 overflow-y-auto px-2">
        {messages.length === 0 ? (
          <div className={cn(COLUMN, "flex flex-col px-4 pt-[max(15vh,2.5rem)] pb-48")}>
            <h2 className="text-3xl font-semibold text-foreground">How can I help you?</h2>

            <div className="mt-8 flex flex-wrap gap-2.5">
              {CATEGORIES.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCategory((c) => (c === id ? null : id))}
                  className={cn(
                    "flex h-9 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors",
                    category === id
                      ? "bg-primary/25 text-foreground"
                      : "bg-secondary/30 text-secondary-foreground/90 hover:bg-secondary/60",
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-6 flex flex-col text-foreground">
              {prompts.map((q) => (
                <div key={q} className="border-t border-secondary/40 py-1 first:border-0">
                  <button
                    type="button"
                    onClick={() => sendMessage(q)}
                    disabled={!ready || loading}
                    className="w-full rounded-md px-3 py-2 text-left text-secondary-foreground transition-colors hover:bg-secondary/50 disabled:opacity-50"
                  >
                    {q}
                  </button>
                </div>
              ))}
            </div>

            {catalogStatus === "error" && (
              <p className="mt-8 rounded-lg border border-destructive/40 bg-destructive/15 px-4 py-3 text-sm text-foreground">
                Cannot reach the server at {API_URL}. Start it with <code>npm run dev</code> in <code>server/</code>, then{" "}
                <button type="button" onClick={loadCatalog} className="underline">
                  retry
                </button>
                .
              </p>
            )}
            {noProviderConfigured && (
              <p className="mt-8 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
                No provider is configured. Add {providers.map((p) => p.envVar).join(" or ")} to <code>server/.env</code> and
                restart the server.
              </p>
            )}
          </div>
        ) : (
          <div className={cn(COLUMN, "flex flex-col gap-10 px-4 pt-12 pb-48")}>
            {messages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="group flex justify-end">
                  <div className="relative max-w-[80%]">
                    <div className="rounded-xl border border-secondary/50 bg-secondary/50 px-4 py-3 text-left whitespace-pre-wrap break-words text-foreground">
                      {m.content}
                    </div>
                    <div className="absolute right-0 mt-1.5 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <IconButton label="Retry" onClick={() => retry(i)}>
                        <RefreshCw className="size-4" aria-hidden="true" />
                      </IconButton>
                      <IconButton label="Copy" onClick={() => void copyMessage(i)}>
                        {copiedIndex === i ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
                      </IconButton>
                    </div>
                  </div>
                </div>
              ) : (
                <div key={i} className="group flex flex-col">
                  {m.pending && m.content === "" ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground/70">
                      <span className="flex gap-1">
                        <span className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.3s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.15s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-current" />
                      </span>
                      {m.modelName ? `${m.modelName} is thinking` : "Thinking"}
                    </div>
                  ) : (
                    <div className="prose prose-invert max-w-none">
                      <MarkdownRenderer markdown={m.content} />
                    </div>
                  )}

                  {m.error && (
                    <p className="mt-3 rounded-lg border border-destructive/40 bg-destructive/15 px-3 py-2 text-sm text-foreground">
                      {m.error}
                    </p>
                  )}

                  {!m.pending && (
                    <div className="mt-2 flex items-center gap-0.5 text-xs text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <IconButton label="Copy" onClick={() => void copyMessage(i)}>
                        {copiedIndex === i ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
                      </IconButton>
                      <IconButton label="Retry" onClick={() => retry(i)}>
                        <RefreshCw className="size-4" aria-hidden="true" />
                      </IconButton>
                      {m.meta && <span className="ml-1 select-none text-muted-foreground/70">{formatMeta(m.meta)}</span>}
                    </div>
                  )}
                </div>
              ),
            )}
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="pointer-events-none absolute right-0 bottom-0 left-0 z-10 px-2">
        <div className={COLUMN}>
          <div className="border-reflect pointer-events-auto rounded-t-[20px] bg-chat-input-background p-2 pb-0 backdrop-blur-lg">
            <form
              onSubmit={onSubmit}
              className="relative flex w-full flex-col items-stretch gap-2 rounded-t-xl border border-b-0 border-white/5 bg-secondary/[0.045] px-3 pt-3 pb-3"
            >
              <textarea
                ref={textareaRef}
                value={input}
                rows={2}
                onChange={(e) => {
                  setInput(e.target.value);
                  resizeTextarea();
                }}
                onKeyDown={onKeyDown}
                placeholder="Type your message here..."
                aria-label="Message input"
                disabled={!ready && catalogStatus !== "loading"}
                className="max-h-[200px] min-h-[48px] w-full resize-none bg-transparent text-base leading-6 text-foreground outline-none placeholder:text-secondary-foreground/60 disabled:opacity-50"
              />

              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <ModelSelector
                    models={models}
                    providers={providers}
                    status={catalogStatus}
                    selected={modelId}
                    setSelected={selectModel}
                    onRetry={loadCatalog}
                  />
                  <button
                    type="button"
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-secondary-foreground/10 px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40"
                  >
                    <Globe className="size-4" aria-hidden="true" />
                    Search
                  </button>
                  <button
                    type="button"
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-secondary-foreground/10 px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40"
                  >
                    <Paperclip className="size-4" aria-hidden="true" />
                    Attach
                  </button>
                </div>

                {loading ? (
                  <button
                    type="button"
                    onClick={stop}
                    aria-label="Stop generating"
                    className="flex size-9 items-center justify-center rounded-lg bg-primary/80 text-primary-foreground transition-colors hover:bg-primary"
                  >
                    <Square className="size-4 fill-current" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!canSend}
                    aria-label="Send message"
                    className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:bg-primary/20 disabled:text-pink-100/60"
                  >
                    <ArrowUp className="size-5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatBox;
