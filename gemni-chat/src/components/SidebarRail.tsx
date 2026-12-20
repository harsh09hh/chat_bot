import { FolderOpen, MessageSquare, PanelLeftOpen, Search, SquarePen } from "lucide-react";
import type { ReactNode } from "react";
import { useAuth } from "../lib/authContext";

type Props = {
  onExpand: () => void;
  onNewChat: () => void;
  /** Expand the sidebar and focus its search field. */
  onSearch: () => void;
};

/** Up to two initials from the user's name, for the avatar. */
function initials(name: string | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function RailButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex size-10 items-center justify-center rounded-xl text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-foreground [&>svg]:size-5"
    >
      {children}
    </button>
  );
}

/**
 * The collapsed sidebar on desktop: a slim column of icons instead of nothing.
 * The top mark turns into an "open sidebar" icon on hover.
 */
const SidebarRail = ({ onExpand, onNewChat, onSearch }: Props) => {
  const { user } = useAuth();
  return (
    <div className="flex h-full w-full flex-col items-center gap-1 bg-gradient-to-b from-gradient-noise-top to-background py-2">
      <button
        type="button"
        aria-label="Open sidebar"
        title="Open sidebar"
        onClick={onExpand}
        className="group mb-2 flex size-10 items-center justify-center rounded-xl text-wordmark transition-colors hover:bg-sidebar-accent"
      >
        <img src="/kyro-logo.png" alt="" className="size-7 rounded-lg select-none group-hover:hidden" draggable={false} />
        <PanelLeftOpen className="hidden size-5 text-foreground group-hover:block" aria-hidden="true" />
      </button>

      <RailButton label="New chat" onClick={onNewChat}>
        <SquarePen aria-hidden="true" />
      </RailButton>
      <RailButton label="Search chats" onClick={onSearch}>
        <Search aria-hidden="true" />
      </RailButton>
      <RailButton label="Projects" onClick={onExpand}>
        <FolderOpen aria-hidden="true" />
      </RailButton>
      <RailButton label="Chats" onClick={onExpand}>
        <MessageSquare aria-hidden="true" />
      </RailButton>

      <button
        type="button"
        aria-label={user?.name ? `${user.name}, open sidebar` : "Open sidebar"}
        title={user?.name}
        onClick={onExpand}
        className="mt-auto flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
      >
        {initials(user?.name)}
      </button>
    </div>
  );
};

export default SidebarRail;
