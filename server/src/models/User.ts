import { Schema, model, type InferSchemaType } from "mongoose";

const userSchema = new Schema(
  {
    // Stored lower-cased; the unique index makes duplicate sign-ups fail even under a race.
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
  },
  { timestamps: true },
);

export type UserDoc = InferSchemaType<typeof userSchema>;
export const User = model("User", userSchema);

/** What the API returns about a user; never includes the password hash. */
export function publicUser(user: { _id: unknown; email: string; name: string }) {
  return { id: String(user._id), email: user.email, name: user.name };
}
