import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  Brain,
  ChevronDown,
  FlaskConical,
  Lock,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Zap,
} from "lucide-react";
import type { ModelInfo, ProviderInfo } from "../lib/chat";
import { cn } from "../lib/utils";

export type CatalogStatus = "loading" | "ready" | "error";

type Props = {
  models: ModelInfo[];
  providers: ProviderInfo[];
  status: CatalogStatus;
  selected: string;
  setSelected: (id: string) => void;
  onRetry?: () => void;
};

const FAVORITES_TAB = "favorites";
const FAVORITES_KEY = "chat.favorites";
const POPOVER_WIDTH = 460;
const POPOVER_HEIGHT = 544;

export function ProviderIcon({ provider, className }: { provider: string; className?: string }) {
  const Icon = provider === "google" ? Sparkles : provider === "groq" ? Zap : Bot;
  return <Icon className={className} aria-hidden="true" />;
}

function formatContext(tokens: number): string {
  if (tokens >= 1_000_000) return `${Math.round(tokens / 1_000_000)}M`;
  return `${Math.round(tokens / 1024)}K`;
}

function loadFavorites(): Set<string> | null {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}

function saveFavorites(ids: Set<string>) {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...ids]));
  } catch {
    /* storage unavailable */
  }
}

type Placement = { left: number; bottom: number; width: number; maxHeight: number };

export default function ModelSelector({ models, providers, status, selected, setSelected, onRetry }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState(FAVORITES_TAB);
  const [favorites, setFavorites] = useState<Set<string> | null>(() => loadFavorites());
  const [placement, setPlacement] = useState<Placement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const isFavorite = useCallback(
    (m: ModelInfo) => (favorites ? favorites.has(m.id) : Boolean(m.favorite)),
    [favorites],
  );

  const toggleFavorite = (m: ModelInfo) => {
    const next = new Set(favorites ?? models.filter((x) => x.favorite).map((x) => x.id));
    if (next.has(m.id)) next.delete(m.id);
    else next.add(m.id);
    setFavorites(next);
    saveFavorites(next);
  };

  // Anchor the popover to the trigger, opening upwards like t3.chat.
  const place = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    // clientWidth, not innerWidth: fixed positioning excludes the scrollbar.
    const viewportWidth = document.documentElement.clientWidth;
    const width = Math.min(POPOVER_WIDTH, viewportWidth - 16);
    const left = Math.max(8, Math.min(rect.left, viewportWidth - width - 8));
    setPlacement({
      left,
      bottom: window.innerHeight - rect.top + 8,
      width,
      maxHeight: Math.max(240, Math.min(POPOVER_HEIGHT, rect.top - 16)),
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, place]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const tabs = useMemo(
    () => [
      { id: FAVORITES_TAB, name: "Favorites" },
      ...providers.map((p) => ({ id: p.id, name: p.name })),
    ],
    [providers],
  );
  const providerById = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers]);

  const query = search.trim().toLowerCase();
  const filtered = models
    .filter((m) => (query ? true : tab === FAVORITES_TAB ? isFavorite(m) : m.provider === tab))
    .filter(
      (m) =>
        !query ||
        m.name.toLowerCase().includes(query) ||
        m.model.toLowerCase().includes(query) ||
        m.providerName.toLowerCase().includes(query) ||
        m.description.toLowerCase().includes(query),
    );

  const currentModel = models.find((m) => m.id === selected);
  const label =
    status === "loading"
      ? "Loading models…"
      : status === "error"
        ? "Server offline"
        : (currentModel?.name ?? "Select model");

  const choose = (m: ModelInfo) => {
    if (!m.available) return;
    setSelected(m.id);
    setOpen(false);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-label={`Select model. Current model: ${label}`}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-8 max-w-[220px] items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-foreground/90 transition-colors hover:bg-muted/40 active:scale-[0.97]"
      >
        {currentModel && <ProviderIcon provider={currentModel.provider} className="size-3.5 shrink-0 text-muted-foreground" />}
        <span className="truncate">{label}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>

      {open &&
        placement &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Select model"
            style={{
              left: placement.left,
              bottom: placement.bottom,
              width: placement.width,
              maxHeight: placement.maxHeight,
            }}
            className="fixed z-50 flex flex-col overflow-hidden rounded-xl border border-chat-border bg-popover/70 text-popover-foreground shadow-2xl backdrop-blur-xl animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-2 duration-150"
          >
            {/* Upgrade banner */}
            <div className="flex items-center justify-between bg-gradient-to-r from-primary/35 via-primary/10 to-transparent px-4 py-2.5">
              <div>
                <p className="text-sm font-semibold text-foreground">Unlock all models</p>
                <p className="text-xs text-muted-foreground/80">
                  <span className="font-semibold text-primary dark:text-pink-400">$8</span>/month
                </p>
              </div>
              <button
                type="button"
                className="rounded-md bg-primary/70 px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary"
              >
                Upgrade
              </button>
            </div>

            {/* Search */}
            <div className="flex items-center gap-2 border-b border-chat-border px-3">
              <Search className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search models..."
                className="w-full bg-transparent py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/50"
              />
              <button
                type="button"
                aria-label="Filter models"
                className="rounded-md p-1.5 text-muted-foreground/70 transition-colors hover:bg-muted/40 hover:text-foreground"
              >
                <SlidersHorizontal className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1">
              {/* Provider rail */}
              <div className="flex w-14 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-chat-border py-2">
                {tabs.map((t, idx) => (
                  <div key={t.id} className="flex flex-col items-center">
                    {idx === 1 && <div className="mb-1 h-px w-8 bg-chat-border" />}
                    <button
                      type="button"
                      aria-label={t.name}
                      title={t.name}
                      onClick={() => {
                        setTab(t.id);
                        setSearch("");
                      }}
                      className={cn(
                        "flex size-11 items-center justify-center rounded-lg transition-colors",
                        tab === t.id && !query
                          ? "bg-accent/60 text-foreground"
                          : "text-muted-foreground/60 hover:bg-muted/30 hover:text-foreground",
                      )}
                    >
                      {t.id === FAVORITES_TAB ? (
                        <Star className="size-4 fill-current" aria-hidden="true" />
                      ) : (
                        <ProviderIcon provider={t.id} className="size-4" />
                      )}
                    </button>
                  </div>
                ))}
              </div>

              {/* Model list */}
              <div className="flex-1 overflow-y-auto p-1">
                {status === "loading" && (
                  <div className="p-6 text-center text-sm text-muted-foreground/70">Loading models…</div>
                )}

                {status === "error" && (
                  <div className="space-y-3 p-6 text-center text-sm text-muted-foreground">
                    <p>
                      Could not reach the server. Start it with <code className="text-foreground">npm run dev</code> in{" "}
                      <code className="text-foreground">server/</code>.
                    </p>
                    {onRetry && (
                      <button
                        type="button"
                        onClick={onRetry}
                        className="rounded-md border border-chat-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/40"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                )}

                {status === "ready" && filtered.length === 0 && (
                  <div className="p-6 text-center text-sm text-muted-foreground/70">
                    {tab === FAVORITES_TAB && !query ? "No favorites yet. Star a model to pin it here." : "No models found"}
                  </div>
                )}

                {status === "ready" &&
                  filtered.map((m) => {
                    const isSelected = m.id === selected;
                    const fav = isFavorite(m);
                    const provider = providerById.get(m.provider);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={!m.available}
                        onClick={() => choose(m)}
                        className={cn(
                          "group flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors",
                          m.available ? "hover:bg-accent/30" : "cursor-not-allowed opacity-50",
                          isSelected && "bg-accent/40",
                        )}
                      >
                        <ProviderIcon
                          provider={m.provider}
                          className={cn("mt-0.5 size-4 shrink-0", isSelected ? "text-foreground" : "text-muted-foreground/70")}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className={cn("truncate text-sm font-medium", isSelected ? "text-foreground" : "text-foreground/90")}>
                              {m.name}
                            </span>
                            <span
                              role="button"
                              tabIndex={-1}
                              aria-label={fav ? "Remove from favorites" : "Add to favorites"}
                              title={fav ? "Remove from favorites" : "Add to favorites"}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(m);
                              }}
                              className={cn(
                                "rounded p-0.5 transition-colors",
                                fav
                                  ? "text-yellow-500 dark:text-yellow-400"
                                  : "text-muted-foreground/40 opacity-0 hover:text-yellow-500 group-hover:opacity-100 dark:hover:text-yellow-300",
                              )}
                            >
                              <Star className={cn("size-3.5", fav && "fill-current")} aria-hidden="true" />
                            </span>
                          </div>
                          <p className="truncate text-xs text-muted-foreground/70">
                            {m.available ? m.description : `Add ${provider?.envVar ?? "the API key"} to server/.env to enable`}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5 pt-0.5 text-muted-foreground/60">
                          {!m.available && <Lock className="size-3.5" aria-label="Not configured" />}
                          {m.reasoning && (
                            <span
                              title="Thinking model"
                              className="rounded-md bg-purple-500/15 p-1 text-purple-700 dark:text-purple-300"
                            >
                              <Brain className="size-3.5" aria-label="Thinking model" />
                            </span>
                          )}
                          {m.preview && (
                            <span
                              title="Preview model"
                              className="rounded-md bg-amber-500/15 p-1 text-amber-700 dark:text-amber-300"
                            >
                              <FlaskConical className="size-3.5" aria-label="Preview model" />
                            </span>
                          )}
                          <span className="font-mono text-[10px] tabular-nums" title={`${m.contextWindow.toLocaleString()} token context`}>
                            {formatContext(m.contextWindow)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
