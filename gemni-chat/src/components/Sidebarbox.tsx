import { LogOut, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import type { ConversationSummary, Limits } from "../lib/chat";
import { useAuth } from "../lib/authContext";
import { cn } from "../lib/utils";

type Props = {
  conversations: ConversationSummary[];
  status: "loading" | "ready" | "error";
  limits: Limits;
  activeId: string | null;
  /** Shown under the New Chat button, e.g. when the chat limit is reached. */
  notice: string | null;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onRetry: () => void;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Bucket a chat by how recently it was active, like ChatGPT's sidebar. */
function groupLabel(updatedAt: string, now: Date): string {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = new Date(updatedAt).getTime();
  if (t >= startOfToday) return "Today";
  if (t >= startOfToday - DAY_MS) return "Yesterday";
  if (t >= startOfToday - 7 * DAY_MS) return "Previous 7 Days";
  return "Older";
}

const GROUP_ORDER = ["Today", "Yesterday", "Previous 7 Days", "Older"];

const Sidebarbox = ({ conversations, status, limits, activeId, notice, onNewChat, onSelect, onDelete, onRetry }: Props) => {
  const { user, logout } = useAuth();
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();

  const now = new Date();
  const byGroup = new Map<string, ConversationSummary[]>();
  for (const c of conversations) {
    if (query && !c.title.toLowerCase().includes(query)) continue;
    const label = groupLabel(c.updatedAt, now);
    byGroup.set(label, [...(byGroup.get(label) ?? []), c]);
  }
  const groups = GROUP_ORDER.filter((l) => byGroup.has(l)).map((label) => ({ label, items: byGroup.get(label)! }));

  const confirmDelete = (c: ConversationSummary) => {
    if (window.confirm(`Delete "${c.title}"? This can't be undone.`)) onDelete(c.id);
  };

  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-gradient-noise-top to-background p-2 text-sidebar-foreground">
      <div className="flex h-8 items-center justify-center">
        <span className="text-lg font-bold tracking-tight text-wordmark select-none">T3.chat</span>
      </div>

      <button
        type="button"
        onClick={onNewChat}
        className="border-reflect mt-2 flex h-9 w-full items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 dark:bg-primary/20 dark:text-pink-200 dark:hover:bg-primary/30"
      >
        New Chat
      </button>
      {notice && (
        <p role="alert" className="mt-2 rounded-md border border-destructive/40 bg-destructive/15 px-3 py-2 text-xs text-foreground">
          {notice}
        </p>
      )}

      <div className="mt-3 flex items-center gap-2 border-b border-chat-border px-3">
        <Search className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
        <input
          type="text"
          placeholder="Search your threads..."
          aria-label="Search your threads"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full bg-transparent py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground/50"
        />
      </div>

      <div className="mt-2 flex-1 overflow-y-auto">
        {groups.map((g) => (
          <div key={g.label} className="mb-3">
            <div className="px-2 py-1 text-xs font-semibold text-primary dark:text-pink-300/80">{g.label}</div>
            {g.items.map((c) => (
              <div
                key={c.id}
                className={cn(
                  "group flex items-center rounded-lg transition-colors hover:bg-sidebar-accent",
                  c.id === activeId && "bg-sidebar-accent",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelect(c.id)}
                  aria-current={c.id === activeId ? "page" : undefined}
                  title={c.title}
                  className="min-w-0 flex-1 truncate px-2 py-2 text-left text-sm text-sidebar-foreground/90"
                >
                  {c.title}
                </button>
                <button
                  type="button"
                  aria-label={`Delete chat: ${c.title}`}
                  title="Delete chat"
                  onClick={() => confirmDelete(c)}
                  className="mr-1 rounded-md p-1.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        ))}

        {status === "loading" && <p className="px-2 py-4 text-center text-xs text-muted-foreground/60">Loading chats…</p>}
        {status === "error" && (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground/80">
            Couldn't load your chats.{" "}
            <button type="button" onClick={onRetry} className="underline">
              Retry
            </button>
          </p>
        )}
        {status === "ready" && groups.length === 0 && (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground/60">
            {query ? "No threads found" : "No chats yet. Send a message to start one."}
          </p>
        )}
      </div>

      <div className="px-2 pb-1 text-xs text-muted-foreground/70 tabular-nums">
        {conversations.length} of {limits.maxChats} chats used
      </div>

      <div className="flex items-center gap-2 rounded-lg p-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{user?.name}</div>
          <div className="truncate text-xs text-muted-foreground">{user?.email}</div>
        </div>
        <button
          type="button"
          aria-label="Log out"
          title="Log out"
          onClick={() => void logout()}
          className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
        >
          <LogOut className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default Sidebarbox;
