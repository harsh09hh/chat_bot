import { Schema, model, type Types } from "mongoose";

/**
 * One row per issued refresh token, keyed by the token's `jti`. Rotating a token
 * marks its row revoked, so a replayed (stolen) token is detectable.
 */
const refreshSessionSchema = new Schema({
  _id: { type: String, required: true }, // the token's jti
  user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

// Mongo deletes the row once expiresAt passes.
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export interface RefreshSessionDoc {
  _id: string;
  user: Types.ObjectId;
  expiresAt: Date;
  revokedAt: Date | null;
}

export const RefreshSession = model<RefreshSessionDoc>("RefreshSession", refreshSessionSchema);
