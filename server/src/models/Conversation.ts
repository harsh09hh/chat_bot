import { Schema, model, type Types } from "mongoose";

const conversationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true },
    /** How many of the user's messages count against the per-chat limit. */
    userMessageCount: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);

export interface ConversationDoc {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  title: string;
  userMessageCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export const Conversation = model<ConversationDoc>("Conversation", conversationSchema);

export function publicConversation(c: ConversationDoc) {
  return {
    id: String(c._id),
    title: c.title,
    userMessageCount: c.userMessageCount,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}
