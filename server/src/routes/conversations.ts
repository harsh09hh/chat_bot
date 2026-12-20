import { Router } from "express";
import { isValidObjectId } from "mongoose";
import { config } from "../config";
import { requireAuth } from "../auth/middleware";
import { forget } from "../memory";
import { Conversation, publicConversation } from "../models/Conversation";
import { Message, publicMessage } from "../models/Message";

export const conversationsRouter = Router();
conversationsRouter.use(requireAuth);

const limits = {
  maxChats: config.limits.maxChats,
  maxMessagesPerChat: config.limits.maxMessagesPerChat,
  maxMessageChars: config.limits.maxMessageChars,
};

/** The signed-in user's chats, most recently active first. */
conversationsRouter.get("/", async (req, res) => {
  const conversations = await Conversation.find({ user: req.userId }).sort({ updatedAt: -1 }).lean();
  res.json({ conversations: conversations.map(publicConversation), limits });
});

/** One chat with its full message history, so the user can pick up where they left off. */
conversationsRouter.get("/:id", async (req, res) => {
  const { id } = req.params;
  const conversation = isValidObjectId(id) ? await Conversation.findOne({ _id: id, user: req.userId }).lean() : null;
  if (!conversation) {
    res.status(404).json({ error: "Chat not found", code: "not_found" });
    return;
  }
  const messages = await Message.find({ conversation: conversation._id }).sort({ createdAt: 1, _id: 1 }).lean();
  res.json({ conversation: publicConversation(conversation), messages: messages.map(publicMessage), limits });
});

/** Delete a chat, its messages and its semantic-search records. Frees one of the user's chat slots. */
conversationsRouter.delete("/:id", async (req, res) => {
  const { id } = req.params;
  const conversation = isValidObjectId(id) ? await Conversation.findOne({ _id: id, user: req.userId }).lean() : null;
  if (!conversation) {
    res.status(404).json({ error: "Chat not found", code: "not_found" });
    return;
  }
  // Each stored exchange is keyed by its assistant message's id.
  const replies = await Message.find({ conversation: conversation._id, role: "assistant" }, { _id: 1 }).lean();
  await Message.deleteMany({ conversation: conversation._id });
  await Conversation.deleteOne({ _id: conversation._id });
  void forget(String(req.userId), replies.map((m) => String(m._id)));
  res.status(204).end();
});
