import { LogOut, Search } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../lib/authContext";

type Props = {
  onNewChat: () => void;
};

// Placeholder thread list until conversations are persisted.
const THREAD_GROUPS = [
  { label: "Last 7 Days", items: ["Meaning of Life"] },
  { label: "Last 30 Days", items: ["React Chatbot Message Func...", "Sci-fi novel outline in post-ap..."] },
];

const Sidebarbox = ({ onNewChat }: Props) => {
  const { user, logout } = useAuth();
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const groups = THREAD_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) => item.toLowerCase().includes(query)),
  })).filter((g) => g.items.length > 0);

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
            {g.items.map((item) => (
              <button
                key={item}
                type="button"
                className="w-full truncate rounded-lg px-2 py-2 text-left text-sm text-sidebar-foreground/90 transition-colors hover:bg-sidebar-accent"
              >
                {item}
              </button>
            ))}
          </div>
        ))}
        {groups.length === 0 && (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground/60">No threads found</p>
        )}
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
