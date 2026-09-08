import { useMemo, useRef, useState } from "react";
import { Star } from "lucide-react";
import type { ModelInfo, ProviderInfo } from "../lib/chat";

export type CatalogStatus = "loading" | "ready" | "error";

type Props = {
  models: ModelInfo[];
  providers: ProviderInfo[];
  status: CatalogStatus;
  selected: string;
  setSelected: (id: string) => void;
  onRetry?: () => void;
};

const PROVIDER_LOGOS: Record<string, string> = {
  google: "✨",
  groq: "⚡",
};

const FAVORITES = "favorites";

function formatContext(tokens: number): string {
  if (tokens >= 1_000_000) return `${Math.round(tokens / 1_000_000)}M ctx`;
  return `${Math.round(tokens / 1024)}K ctx`;
}

export default function ModelSelector({ models, providers, status, selected, setSelected, onRetry }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState(FAVORITES);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const tabs = useMemo(
    () => [
      { id: FAVORITES, name: "Favorites", logo: "⭐" },
      ...providers.map((p) => ({ id: p.id, name: p.name, logo: PROVIDER_LOGOS[p.id] ?? "◆" })),
    ],
    [providers],
  );

  const providerById = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers]);

  const query = search.trim().toLowerCase();
  const filtered = models
    .filter((m) => (tab === FAVORITES ? m.favorite : m.provider === tab))
    .filter(
      (m) =>
        !query ||
        m.name.toLowerCase().includes(query) ||
        m.model.toLowerCase().includes(query) ||
        m.description.toLowerCase().includes(query),
    );

  const currentModel = models.find((m) => m.id === selected);
  const buttonLabel =
    status === "loading"
      ? "Loading models…"
      : status === "error"
        ? "Server offline"
        : (currentModel?.name ?? "Select model");

  return (
    <>
      <button
        ref={buttonRef}
        onClick={() => setOpen(!open)}
        className="px-3 py-1 text-sm bg-[#1e1b25] border border-[#3a3644] rounded-full hover:bg-[#2a2530] transition"
      >
        {buttonLabel}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />

          <div
            className="fixed z-50
              top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2
              w-[1100px] max-w-[95vw]
              h-[85vh] min-h-0
              bg-[#1a1620] border border-[#3a3644]
              rounded-xl shadow-2xl
              flex overflow-hidden"
          >
            {/* Left rail: one tab per provider the server knows about */}
            <div className="w-20 border-r border-[#3a3644] bg-[#0f0c12] flex flex-col items-center py-4 gap-2 overflow-y-auto">
              {tabs.map((t, idx) => (
                <div key={t.id}>
                  {idx === 1 && <div className="w-12 h-px bg-[#3a3644] my-1" />}
                  <button
                    onClick={() => {
                      setTab(t.id);
                      setSearch("");
                    }}
                    className={`flex flex-col items-center justify-center gap-1 p-3 rounded-lg transition duration-200 w-14 relative group ${
                      tab === t.id ? "bg-[#8b5cf6] text-white" : "text-gray-500 hover:bg-[#2b2235] hover:text-gray-300"
                    }`}
                    title={t.name}
                  >
                    {tab === t.id && (
                      <div className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-1 h-6 bg-[#8b5cf6] rounded-l-full" />
                    )}
                    <span className="text-lg">{t.logo}</span>
                  </button>
                </div>
              ))}
            </div>

            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="bg-gradient-to-r from-pink-950/40 to-transparent border-b border-[#3a3644] p-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-white">Unlock all models</p>
                  <p className="text-xs text-gray-400">
                    <span className="font-semibold text-pink-400">$8</span>/month
                  </p>
                </div>
                <button className="px-3 py-1.5 bg-pink-600/30 border border-pink-600 text-pink-400 text-xs rounded hover:bg-pink-600/40 transition font-semibold">
                  Upgrade
                </button>
              </div>

              <div className="p-3 border-b border-[#3a3644] flex items-center gap-2">
                <div className="flex-1 border border-[#3a3644] rounded-lg bg-[#15121a] flex items-center px-3 py-2">
                  <input
                    className="flex-1 bg-transparent text-sm outline-none text-gray-200 placeholder-gray-600"
                    placeholder="Search models..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    autoFocus
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {status === "loading" && <div className="p-8 text-center text-gray-500">Loading models…</div>}

                {status === "error" && (
                  <div className="p-8 text-center text-gray-400 space-y-3">
                    <p>
                      Could not reach the server. Start it with <code className="text-gray-200">npm run dev</code> in{" "}
                      <code className="text-gray-200">server/</code>.
                    </p>
                    {onRetry && (
                      <button
                        onClick={onRetry}
                        className="px-3 py-1.5 text-sm rounded border border-[#3a3644] hover:bg-[#2b2235] text-gray-200"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                )}

                {status === "ready" && filtered.length === 0 && (
                  <div className="p-8 text-center text-gray-500">No models found</div>
                )}

                {status === "ready" &&
                  filtered.map((m) => {
                    const provider = providerById.get(m.provider);
                    const isSelected = m.id === selected;
                    return (
                      <button
                        key={m.id}
                        disabled={!m.available}
                        onClick={() => {
                          if (!m.available) return;
                          setSelected(m.id);
                          setOpen(false);
                        }}
                        className={`w-full px-4 py-4 border-b border-[#2a2530] flex items-center gap-3 text-left transition ${
                          !m.available
                            ? "opacity-40 cursor-not-allowed"
                            : isSelected
                              ? "bg-[#2a1f2e] cursor-pointer"
                              : "hover:bg-[#2a1f2e] cursor-pointer"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            {m.favorite && <Star size={14} className="text-yellow-500 fill-yellow-500 flex-shrink-0" />}
                            <span className="text-sm font-semibold text-gray-100 truncate">{m.name}</span>
                            <span className="text-[10px] px-1.5 py-0.5 bg-[#2b2235] border border-[#3a3644] text-gray-400 rounded flex-shrink-0">
                              {m.providerName}
                            </span>
                            {m.reasoning && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-purple-600/30 border border-purple-600/50 text-purple-300 rounded font-semibold flex-shrink-0">
                                thinking
                              </span>
                            )}
                            {m.preview && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-amber-600/20 border border-amber-600/50 text-amber-300 rounded font-semibold flex-shrink-0">
                                preview
                              </span>
                            )}
                            {isSelected && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-[#8b5cf6]/30 border border-[#8b5cf6]/60 text-purple-200 rounded font-semibold flex-shrink-0">
                                selected
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 truncate">
                            {m.available ? m.description : `Add ${provider?.envVar ?? "the API key"} to server/.env to enable`}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-1 flex-shrink-0 text-[11px] text-gray-500">
                          <span>{formatContext(m.contextWindow)}</span>
                          <span className="font-mono text-gray-600">{m.model}</span>
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
