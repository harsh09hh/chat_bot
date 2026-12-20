import { Schema, model, type Types } from "mongoose";

const messageSchema = new Schema(
  {
    conversation: { type: Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
    /** Assistant messages only: which model answered and how it went. */
    meta: { type: Schema.Types.Mixed },
    sources: { type: [{ _id: false, url: String, title: String }], default: undefined },
    webSearch: { type: Boolean },
    /** How many past exchanges were retrieved from memory for this answer. */
    memoryHits: { type: Number },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export interface MessageDoc {
  _id: Types.ObjectId;
  conversation: Types.ObjectId;
  user: Types.ObjectId;
  role: "user" | "assistant";
  content: string;
  meta?: Record<string, unknown>;
  sources?: { url: string; title?: string }[];
  webSearch?: boolean;
  memoryHits?: number;
  createdAt: Date;
}

export const Message = model<MessageDoc>("Message", messageSchema);

export function publicMessage(m: MessageDoc) {
  return {
    id: String(m._id),
    role: m.role,
    content: m.content,
    meta: m.meta,
    sources: m.sources,
    webSearch: m.webSearch,
    memoryHits: m.memoryHits,
    createdAt: m.createdAt,
  };
}
