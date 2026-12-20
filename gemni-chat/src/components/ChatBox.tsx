import {
  ArrowUp,
  Check,
  Code,
  Copy,
  Globe,
  GraduationCap,
  Newspaper,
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
  type ConversationSummary,
  type Limits,
  type ModelInfo,
  type ProviderInfo,
  type ReplyMeta,
  type SourceLink,
  type StoredMessage,
} from "../lib/chat";
import { getConversation } from "../lib/conversations";
import { errorMessage } from "../lib/http";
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

/** A message as shown in the UI: what is stored, plus streaming state. */
type UiMessage = {
  role: "user" | "assistant";
  content: string;
  pending?: boolean;
  modelName?: string;
  meta?: ReplyMeta;
  sources?: SourceLink[];
  /** Past exchanges recalled from semantic memory for this answer. */
  memoryHits?: number;
  webSearch?: boolean;
  error?: string;
};

function toUi(m: StoredMessage): UiMessage {
  return {
    role: m.role,
    content: m.content,
    meta: m.meta,
    modelName: m.meta?.modelName,
    sources: m.sources,
    memoryHits: m.memoryHits,
    webSearch: m.webSearch,
  };
}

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

function formatMeta(meta: ReplyMeta, m: UiMessage): string {
  const parts = [meta.modelName];
  if (m.webSearch) parts.push("web search");
  if (m.memoryHits) parts.push(`${m.memoryHits} past ${m.memoryHits === 1 ? "chat" : "chats"} recalled`);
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

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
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

interface ChatBoxProps {
  /** Open a saved chat. Read once on mount; App remounts ChatBox to switch chats. */
  conversationId: string | null;
  limits: Limits;
  /** A reply was saved: `summary` is the chat's new state when the server sent it. */
  onSaved: (id: string, summary?: ConversationSummary) => void;
  onNewChat: () => void;
}

const ChatBox = ({ conversationId, limits, onSaved, onNewChat }: ChatBoxProps) => {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [convId, setConvId] = useState<string | undefined>(conversationId ?? undefined);
  const [userCount, setUserCount] = useState(0);
  const [historyStatus, setHistoryStatus] = useState<"ready" | "loading" | "error">(conversationId ? "loading" : "ready");
  const [historyError, setHistoryError] = useState("");
  const [webSearch, setWebSearch] = useState(false);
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

  // Opening a saved chat: fetch its whole history so the user can carry on where they left off.
  // Only on mount: a chat saved while streaming also changes `conversationId`, and reloading
  // then could replace what is on screen with a copy that hasn't finished saving.
  const openedId = useRef(conversationId);
  useEffect(() => {
    const id = openedId.current;
    if (!id) return;
    const abort = new AbortController();
    getConversation(id, abort.signal)
      .then((detail) => {
        setMessages(detail.messages.map(toUi));
        setUserCount(detail.conversation.userMessageCount);
        setHistoryStatus("ready");
      })
      .catch((err) => {
        if (abort.signal.aborted) return;
        setHistoryError(errorMessage(err, "Could not load this chat."));
        setHistoryStatus("error");
      });
    return () => abort.abort();
  }, []);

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
  const ready = catalogStatus === "ready" && modelId !== "" && historyStatus === "ready";
  const atLimit = userCount >= limits.maxMessagesPerChat;
  const canSend = ready && !loading && !atLimit && input.trim() !== "";
  const searchSupported = currentModel?.webSearch === true;
  const searchOn = webSearch && searchSupported;

  /**
   * Send `text` as the next user turn on top of `base` (what the screen shows before it).
   * The server keeps the history, so only the new message goes over the wire; with
   * `regenerate` it replaces the last saved exchange instead of adding one.
   */
  const send = async (text: string, base: UiMessage[], regenerate = false) => {
    text = text.trim();
    if (!text || !ready || loading) return;
    if (!regenerate && atLimit) return;

    const startedNewChat = convId === undefined;
    let liveId = convId;
    let saved = false;

    stickToBottomRef.current = true;
    setMessages([
      ...base,
      { role: "user", content: text },
      { role: "assistant", content: "", pending: true, modelName: currentModel?.name },
    ]);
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
        { conversationId: convId, message: text, modelId, webSearch: searchOn, regenerate },
        {
          onStart: (info) => {
            // A new chat gets its id from the server here, before any text arrives.
            if (info.conversationId) liveId = info.conversationId;
          },
          onMemory: (hits) => updateLast({ memoryHits: hits }),
          onText: (chunk) => {
            reply += chunk;
            updateLast({ content: reply });
          },
          onSources: (sources) => updateLast({ sources }),
        },
        abort.signal,
      );
      saved = true;
      updateLast({ content: reply, meta, pending: false, webSearch: searchOn || undefined });
      if (meta.conversation) setUserCount(meta.conversation.userMessageCount);
      if (liveId) {
        setConvId(liveId);
        onSaved(liveId, meta.conversation);
      }
    } catch (err) {
      if (abort.signal.aborted) {
        // Stopped after some text: the server kept the partial reply. Before any text it discards the turn.
        if (reply) {
          saved = true;
          updateLast({ content: reply, pending: false });
          if (!regenerate) setUserCount((c) => c + 1);
          if (liveId) {
            setConvId(liveId);
            onSaved(liveId);
          }
        } else {
          updateLast({ pending: false, error: "Stopped before the model replied." });
        }
      } else {
        console.error(err);
        if (err instanceof ChatError && err.code === "message_limit") setUserCount(limits.maxMessagesPerChat);
        const message = err instanceof ChatError ? err.message : "Something went wrong. Please try again.";
        updateLast({ content: reply, error: message, pending: false });
      }
    } finally {
      // An unsaved first turn leaves no chat on the server, so forget the id it was given.
      if (!saved && startedNewChat) setConvId(undefined);
      setLoading(false);
      abortRef.current = null;
    }
  };

  const sendMessage = (text = input) => void send(text, messages);

  const stop = () => abortRef.current?.abort();

  /** Re-run the latest turn with the current model. Earlier turns can't be re-run. */
  const retry = (index: number) => {
    const userIndex = messages[index].role === "user" ? index : index - 1;
    if (userIndex < 0 || userIndex < messages.length - 2 || messages[userIndex].role !== "user") return;
    const reply = messages[userIndex + 1];
    // A reply that was saved is replaced; a failed turn was never saved, so it is a plain send.
    const regenerate = convId !== undefined && !!reply && !reply.error && !reply.pending;
    void send(messages[userIndex].content, messages.slice(0, userIndex), regenerate);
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
        {historyStatus !== "ready" ? (
          <div className="flex h-full items-center justify-center px-4 text-sm text-muted-foreground">
            {historyStatus === "loading" ? (
              "Loading chat…"
            ) : (
              <div className="text-center">
                <p>{historyError}</p>
                <button type="button" onClick={onNewChat} className="mt-2 underline">
                  Start a new chat
                </button>
              </div>
            )}
          </div>
        ) : messages.length === 0 ? (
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
                      {i >= messages.length - 2 && !loading && (
                        <IconButton label="Retry" onClick={() => retry(i)}>
                          <RefreshCw className="size-4" aria-hidden="true" />
                        </IconButton>
                      )}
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
                    <div className="prose max-w-none">
                      <MarkdownRenderer markdown={m.content} />
                    </div>
                  )}

                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-muted-foreground/70">Sources</span>
                      {m.sources.map((s) => (
                        <a
                          key={s.url}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={s.url}
                          className="max-w-[16rem] truncate rounded-full border border-chat-border px-2.5 py-1 text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                        >
                          {s.title || hostOf(s.url)}
                        </a>
                      ))}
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
                      {i >= messages.length - 2 && !loading && (
                        <IconButton label="Retry" onClick={() => retry(i)}>
                          <RefreshCw className="size-4" aria-hidden="true" />
                        </IconButton>
                      )}
                      {m.meta && <span className="ml-1 select-none text-muted-foreground/70">{formatMeta(m.meta, m)}</span>}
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
              {atLimit && (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-foreground"
                >
                  <span>
                    This chat has reached its limit of {limits.maxMessagesPerChat} messages. Start a new chat to keep going.
                  </span>
                  <button type="button" onClick={onNewChat} className="font-semibold underline">
                    New chat
                  </button>
                </div>
              )}
              <textarea
                ref={textareaRef}
                value={input}
                rows={2}
                onChange={(e) => {
                  setInput(e.target.value);
                  resizeTextarea();
                }}
                onKeyDown={onKeyDown}
                placeholder={atLimit ? "Message limit reached" : "Type your message here..."}
                aria-label="Message input"
                disabled={(!ready && catalogStatus !== "loading" && historyStatus === "ready") || atLimit}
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
                    onClick={() => setWebSearch((v) => !v)}
                    disabled={!searchSupported}
                    aria-pressed={searchOn}
                    title={
                      !searchSupported
                        ? `${currentModel?.name ?? "This model"} can't search the web. Pick a GPT-OSS model to use Search.`
                        : searchOn
                          ? "Web search is on for your next message"
                          : "Search the web before answering"
                    }
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                      searchOn
                        ? "border-primary/50 bg-primary/20 text-foreground"
                        : "border-secondary-foreground/10 text-muted-foreground hover:bg-muted/40",
                      "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
                    )}
                  >
                    <Globe className="size-4" aria-hidden="true" />
                    Search
                  </button>
                </div>

                <div className="flex items-center gap-2">
                {userCount > 0 && (
                  <span
                    className={cn(
                      "text-xs tabular-nums select-none",
                      atLimit ? "font-semibold text-amber-500" : "text-muted-foreground/70",
                    )}
                    title={`${userCount} of ${limits.maxMessagesPerChat} messages used in this chat`}
                  >
                    {userCount}/{limits.maxMessagesPerChat}
                  </span>
                )}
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
                    className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:bg-primary/30 disabled:text-primary-foreground/60"
                  >
                    <ArrowUp className="size-5" aria-hidden="true" />
                  </button>
                )}
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatBox;
