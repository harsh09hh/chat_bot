import { useCallback, useEffect, useState } from "react";
import type { ConversationSummary, Limits } from "../lib/chat";
import { deleteConversation, listConversations, updateConversation, type ConversationPatch } from "../lib/conversations";

/** Matches the server's defaults until the first response says otherwise. */
const FALLBACK_LIMITS: Limits = { maxChats: 4, maxMessagesPerChat: 20, maxMessageChars: 8000 };

/** The signed-in user's saved chats, newest activity first. */
export function useConversations() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [limits, setLimits] = useState<Limits>(FALLBACK_LIMITS);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const refresh = useCallback(async () => {
    try {
      const data = await listConversations();
      setConversations(data.conversations);
      setLimits(data.limits);
      setStatus("ready");
    } catch (err) {
      console.error("Failed to load chats:", err);
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Insert or update one chat and keep the list ordered by recent activity. */
  const upsert = useCallback((c: ConversationSummary) => {
    setConversations((prev) =>
      [c, ...prev.filter((x) => x.id !== c.id)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    );
  }, []);

  const remove = useCallback(async (id: string) => {
    await deleteConversation(id);
    setConversations((prev) => prev.filter((c) => c.id !== id));
  }, []);

  /** Rename, pin/unpin or move a chat. Its place in the activity order is unchanged. */
  const update = useCallback(async (id: string, patch: ConversationPatch) => {
    const updated = await updateConversation(id, patch);
    setConversations((prev) => prev.map((c) => (c.id === id ? updated : c)));
  }, []);

  /** A project was deleted on the server: its chats are now ungrouped. */
  const detachProject = useCallback((projectId: string) => {
    setConversations((prev) => prev.map((c) => (c.projectId === projectId ? { ...c, projectId: null } : c)));
  }, []);

  return { conversations, limits, status, refresh, upsert, remove, update, detachProject };
}
