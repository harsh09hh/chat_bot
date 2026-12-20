import { useEffect, useState } from "react";
import { Moon, PanelLeft, Sun } from "lucide-react";
import Sidebarbox from "./components/Sidebarbox";
import ChatBox from "./components/ChatBox";
import SettingsMenu from "./components/SettingsMenu";
import AuthScreen from "./components/AuthScreen";
import { useConversations } from "./hooks/useConversations";
import { errorMessage } from "./lib/http";
import { useAuth } from "./lib/authContext";
import type { ConversationSummary } from "./lib/chat";
import { useTheme } from "./lib/theme";
import { cn } from "./lib/utils";

const DESKTOP_QUERY = "(min-width: 768px)";

function Shell() {
  const { resolved: theme, toggle: toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(() => window.matchMedia(DESKTOP_QUERY).matches);
  const { conversations, limits, status: listStatus, refresh, upsert, remove } = useConversations();
  // The chat on screen: null is a fresh, unsaved one. ChatBox is remounted (via chatKey)
  // whenever the user switches chat; a chat that gets saved mid-stream just gets its id.
  const [activeId, setActiveId] = useState<string | null>(null);
  const [chatKey, setChatKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(t);
  }, [notice]);

  // Follow the breakpoint: open by default on desktop, closed on phones.
  // Only crossing the breakpoint changes it, so a manual toggle survives resizes.
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    let wasDesktop = mq.matches;
    const sync = () => {
      if (mq.matches === wasDesktop) return;
      wasDesktop = mq.matches;
      setSidebarOpen(mq.matches);
    };
    mq.addEventListener("change", sync);
    window.addEventListener("resize", sync);
    return () => {
      mq.removeEventListener("change", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);

  const closeSidebarOnPhone = () => {
    if (window.innerWidth < 768) setSidebarOpen(false);
  };

  const openChat = (id: string | null) => {
    setActiveId(id);
    setChatKey((k) => k + 1);
    setNotice(null);
    closeSidebarOnPhone();
  };

  const newChat = () => {
    if (conversations.length >= limits.maxChats) {
      setNotice(`You've reached the limit of ${limits.maxChats} chats. Delete one to start a new chat.`);
      setSidebarOpen(true); // the notice lives in the sidebar, which is closed on phones
      return;
    }
    openChat(null);
  };

  const selectChat = (id: string) => {
    if (id !== activeId) openChat(id);
    else closeSidebarOnPhone();
  };

  const deleteChat = async (id: string) => {
    try {
      await remove(id);
      if (id === activeId) openChat(null);
    } catch (err) {
      setNotice(errorMessage(err, "Could not delete that chat."));
    }
  };

  const onSaved = (id: string, summary?: ConversationSummary) => {
    setActiveId(id);
    if (summary) upsert(summary);
    else void refresh();
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      {/* Mobile backdrop */}
      <div
        className={cn(
          "fixed inset-0 z-30 bg-black/60 transition-opacity md:hidden",
          sidebarOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={() => setSidebarOpen(false)}
      />

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-64 shrink-0 transition-transform duration-200 md:static md:translate-x-0 xl:w-72",
          sidebarOpen ? "translate-x-0" : "-translate-x-full md:hidden",
        )}
      >
        <Sidebarbox
          conversations={conversations}
          status={listStatus}
          limits={limits}
          activeId={activeId}
          notice={notice}
          onNewChat={newChat}
          onSelect={selectChat}
          onDelete={(id) => void deleteChat(id)}
          onRetry={() => void refresh()}
        />
      </aside>

      <main className="relative flex min-w-0 flex-1 flex-col">
        <div className="absolute top-2 left-2 z-20 flex items-center gap-0.5 rounded-md bg-gradient-noise-top/80 p-1 backdrop-blur-sm">
          <button
            type="button"
            aria-label="Toggle sidebar"
            onClick={() => setSidebarOpen((v) => !v)}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
          >
            <PanelLeft className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="absolute top-2 right-2 z-20 flex items-center gap-0.5 rounded-md bg-gradient-noise-top/80 p-1 backdrop-blur-sm">
          <SettingsMenu />
          <button
            type="button"
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            onClick={toggleTheme}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
          >
            {theme === "dark" ? (
              <Sun className="size-4" aria-hidden="true" />
            ) : (
              <Moon className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="mt-3.5 flex min-h-0 flex-1 overflow-hidden border-t border-chat-border bg-chat-background md:rounded-tl-xl md:border-l">
          <ChatBox key={chatKey} conversationId={activeId} limits={limits} onSaved={onSaved} onNewChat={newChat} />
        </div>
      </main>
    </div>
  );
}

function App() {
  const { status } = useAuth();
  if (status === "loading") {
    return <div className="flex h-dvh w-full items-center justify-center bg-background text-sm text-muted-foreground">Loading…</div>;
  }
  return status === "authenticated" ? <Shell /> : <AuthScreen />;
}

export default App;
