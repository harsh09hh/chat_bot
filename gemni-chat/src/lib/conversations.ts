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
