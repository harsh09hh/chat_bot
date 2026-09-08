import { Globe, Paperclip, ArrowUp } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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
import MarkdownRenderer from "./Markdown";
import ModelSelector, { type CatalogStatus } from "./ModelSelector";

const SUGGESTED_QUESTIONS = [
  "How does AI work?",
  "Are black holes real?",
  'How many Rs are in the word "strawberry"?',
  "What is the meaning of life?",
];

const DEFAULT_MODEL = "google:gemini-3.5-flash-lite";
const MODEL_STORAGE_KEY = "chat.modelId";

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
  const parts = [`${meta.providerName} · ${meta.modelName}`];
  if (meta.ttftMs !== undefined) parts.push(`${meta.ttftMs} ms to first token`);
  parts.push(`${(meta.totalMs / 1000).toFixed(1)} s total`);
  if (meta.usage.outputTokens !== undefined) parts.push(`${meta.usage.outputTokens} tokens out`);
  return parts.join(" · ");
}

const ChatBox = () => {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [modelId, setModelId] = useState("");
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatus>("loading");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const selectModel = (id: string) => {
    setModelId(id);
    saveModel(id);
  };

  const currentModel = models.find((m) => m.id === modelId);
  const noProviderConfigured = catalogStatus === "ready" && !models.some((m) => m.available);
  const canSend = !loading && catalogStatus === "ready" && modelId !== "";

  const sendMessage = async (text = input) => {
    text = text.trim();
    if (!text || !canSend) return;

    const userMsg: UiMessage = { role: "user", content: text };
    // Send only clean turns: drop failed or empty assistant placeholders.
    const history: Message[] = [...messages, userMsg]
      .filter((m) => !m.error && m.content.trim() !== "")
      .map(({ role, content }) => ({ role, content }));

    setMessages((prev) => [
      ...prev,
      userMsg,
      { role: "assistant", content: "", pending: true, modelName: currentModel?.name },
    ]);
    setInput("");
    setLoading(true);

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
      if (abort.signal.aborted) return;
      console.error(err);
      const message = err instanceof ChatError ? err.message : "Something went wrong. Please try again.";
      updateLast({ content: reply, error: message, pending: false });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full flex flex-col justify-between bg-[#211c26] text-white rounded">
      {messages.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-full text-center px-4">
          <h1 className="text-3xl font-bold mb-6">How can I help you?</h1>
          <div className="flex gap-3 justify-center mb-6 flex-wrap">
            {["Create", "Explore", "Code", "Learn"].map((label) => (
              <button key={label} className="bg-[#2f2c39] hover:bg-[#3a3041] py-2 px-4 rounded-md">
                {label}
              </button>
            ))}
          </div>
          <div className="w-full max-w-md text-left text-gray-300 space-y-2">
            {SUGGESTED_QUESTIONS.map((q, i) => (
              <button
                key={i}
                className="block w-full text-left px-4 py-2 hover:bg-[#3a3041] rounded disabled:opacity-50"
                onClick={() => sendMessage(q)}
                disabled={!canSend}
              >
                {q}
              </button>
            ))}
          </div>

          {catalogStatus === "error" && (
            <p className="mt-6 text-sm text-red-300 max-w-md">
              Cannot reach the server at {API_URL}. Start it with <code>npm run dev</code> in <code>server/</code>, then{" "}
              <button onClick={loadCatalog} className="underline">
                retry
              </button>
              .
            </p>
          )}
          {noProviderConfigured && (
            <p className="mt-6 text-sm text-amber-300 max-w-md">
              No provider is configured. Add {providers.map((p) => p.envVar).join(" or ")} to <code>server/.env</code> and
              restart the server.
            </p>
          )}
        </div>
      ) : (
        <div className="flex-1 p-6 overflow-y-auto">
          {messages.map((m, i) => (
            <div key={i} className={`flex mb-4 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[70%] min-w-0 overflow-x-auto p-3 rounded-xl break-words prose prose-invert ${
                  m.role === "user" ? "bg-[#3a2a3f] rounded-br-none" : "bg-[#2f2c39] rounded-bl-none"
                }`}
              >
                {m.role === "assistant" && m.pending && m.content === "" ? (
                  <span className="animate-pulse text-gray-400">
                    {m.modelName ? `${m.modelName} is thinking…` : "Thinking…"}
                  </span>
                ) : (
                  <MarkdownRenderer markdown={m.content} />
                )}
                {m.error && <p className="mt-2 text-xs text-red-300">⚠️ {m.error}</p>}
                {m.meta && <p className="mt-2 text-[11px] text-gray-500">{formatMeta(m.meta)}</p>}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      )}

      <div className="p-4 border-t border-[#2c2a33]">
        <div className="bg-[#2a2633]/50 backdrop-blur-sm rounded-2xl p-4 border border-[#3a3644]">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage()}
            className="w-full bg-transparent text-white placeholder-gray-400 outline-none mb-3"
            placeholder="Type your message here..."
            disabled={loading}
          />

          <div className="flex items-center gap-2 justify-between flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <ModelSelector
                models={models}
                providers={providers}
                status={catalogStatus}
                selected={modelId}
                setSelected={selectModel}
                onRetry={loadCatalog}
              />

              <button className="flex items-center gap-1 px-3 py-1 bg-[#1e1b25] text-sm rounded-full border border-[#3a3644] text-white">
                <Globe size={16} /> Search
              </button>
              <button className="flex items-center justify-center w-8 h-8 rounded-full border border-[#3a3644] text-white">
                <Paperclip size={16} />
              </button>
            </div>

            <button
              onClick={() => sendMessage()}
              disabled={!canSend}
              className="w-8 h-8 flex items-center justify-center bg-[#7b255d] hover:bg-[#922d6f] disabled:opacity-50 text-white rounded"
            >
              <ArrowUp size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatBox;
