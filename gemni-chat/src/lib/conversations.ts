import { http } from "./http";
import type { ConversationSummary, Limits, StoredMessage } from "./chat";

export interface ConversationList {
  conversations: ConversationSummary[];
  limits: Limits;
}

export interface ConversationDetail {
  conversation: ConversationSummary;
  messages: StoredMessage[];
  limits: Limits;
}

export async function listConversations(signal?: AbortSignal): Promise<ConversationList> {
  const { data } = await http.get<ConversationList>("/api/conversations", { signal });
  return data;
}

/** A chat with its full history. */
export async function getConversation(id: string, signal?: AbortSignal): Promise<ConversationDetail> {
  const { data } = await http.get<ConversationDetail>(`/api/conversations/${encodeURIComponent(id)}`, { signal });
  return data;
}

export async function deleteConversation(id: string): Promise<void> {
  await http.delete(`/api/conversations/${encodeURIComponent(id)}`);
}

export interface ConversationPatch {
  title?: string;
  pinned?: boolean;
  /** A project id to file the chat under, or null to take it out of its project. */
  projectId?: string | null;
}

/** Rename, pin/unpin or move a chat. Returns the updated chat. */
export async function updateConversation(id: string, patch: ConversationPatch): Promise<ConversationSummary> {
  const { data } = await http.patch<{ conversation: ConversationSummary }>(
    `/api/conversations/${encodeURIComponent(id)}`,
    patch,
  );
  return data.conversation;
}
