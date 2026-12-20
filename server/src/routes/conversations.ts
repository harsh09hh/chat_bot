import { Router } from "express";
import { isValidObjectId } from "mongoose";
import { config } from "../config";
import { requireAuth } from "../auth/middleware";
import { forget } from "../memory";
import { Conversation, publicConversation } from "../models/Conversation";
import { Message, publicMessage } from "../models/Message";
import { Project } from "../models/Project";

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

export const MAX_TITLE_CHARS = 100;

/**
 * Rename, pin/unpin, or file a chat under a project (`projectId: null` takes it out).
 * These are housekeeping edits, so they leave `updatedAt` alone and the chat keeps its
 * place in the recent-activity order.
 */
conversationsRouter.patch("/:id", async (req, res) => {
  const { id } = req.params;
  const body = (req.body ?? {}) as { title?: unknown; pinned?: unknown; projectId?: unknown };
  const update: Record<string, unknown> = {};

  if (body.title !== undefined) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title || title.length > MAX_TITLE_CHARS) {
      res.status(400).json({ error: `Title must be 1-${MAX_TITLE_CHARS} characters`, code: "bad_title" });
      return;
    }
    update.title = title;
  }

  if (body.pinned !== undefined) {
    if (typeof body.pinned !== "boolean") {
      res.status(400).json({ error: "pinned must be true or false", code: "bad_pinned" });
      return;
    }
    update.pinned = body.pinned;
  }

  if (body.projectId !== undefined) {
    if (body.projectId === null) {
      update.project = null;
    } else {
      const projectId = body.projectId;
      const project =
        typeof projectId === "string" && isValidObjectId(projectId)
          ? await Project.findOne({ _id: projectId, user: req.userId }, { _id: 1 }).lean()
          : null;
      if (!project) {
        res.status(404).json({ error: "Project not found", code: "project_not_found" });
        return;
      }
      update.project = project._id;
    }
  }

  if (Object.keys(update).length === 0) {
    res.status(400).json({ error: "Nothing to update", code: "empty_update" });
    return;
  }

  const conversation = isValidObjectId(id)
    ? await Conversation.findOneAndUpdate(
        { _id: id, user: req.userId },
        { $set: update },
        { returnDocument: "after", timestamps: false },
      ).lean()
    : null;
  if (!conversation) {
    res.status(404).json({ error: "Chat not found", code: "not_found" });
    return;
  }
  res.json({ conversation: publicConversation(conversation) });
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
