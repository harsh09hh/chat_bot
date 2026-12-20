import { Schema, model, type Types } from "mongoose";

/** A user-named folder that groups chats. Deleting one leaves its chats in place, just ungrouped. */
const projectSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

export interface ProjectDoc {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

export const Project = model<ProjectDoc>("Project", projectSchema);

export function publicProject(p: ProjectDoc) {
  return {
    id: String(p._id),
    name: p.name,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}
