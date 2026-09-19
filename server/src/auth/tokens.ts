import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { loadAuthConfig } from "../config";
import { RefreshSession } from "../models/RefreshSession";

export const authConfig = loadAuthConfig();

const ALGORITHM = "HS256";

/**
 * A refresh token replayed this soon after it was rotated is most likely two tabs
 * racing on the same cookie, not theft, so it is rejected without killing the session.
 */
const REUSE_GRACE_MS = 10_000;

// ── Access token: short-lived, stateless, sent as `Authorization: Bearer` ─────

export function signAccessToken(user: { id: string; email: string }): string {
  return jwt.sign({ email: user.email }, authConfig.accessSecret, {
    algorithm: ALGORITHM,
    subject: user.id,
    expiresIn: authConfig.accessTtlSeconds,
  });
}

export interface AccessClaims {
  userId: string;
  email: string;
}

/** Returns the claims, or null for a missing / malformed / expired / tampered token. */
export function verifyAccessToken(token: string): AccessClaims | null {
  try {
    const payload = jwt.verify(token, authConfig.accessSecret, { algorithms: [ALGORITHM] });
    if (typeof payload === "string" || !payload.sub) return null;
    return { userId: payload.sub, email: String(payload.email ?? "") };
  } catch {
    return null;
  }
}

// ── Refresh token: long-lived, httpOnly cookie, rotated on every use ──────────

export async function issueRefreshToken(userId: string): Promise<string> {
  const jti = randomUUID();
  await RefreshSession.create({
    _id: jti,
    user: userId,
    expiresAt: new Date(Date.now() + authConfig.refreshTtlSeconds * 1000),
  });
  return jwt.sign({}, authConfig.refreshSecret, {
    algorithm: ALGORITHM,
    subject: userId,
    jwtid: jti,
    expiresIn: authConfig.refreshTtlSeconds,
  });
}

function readRefreshToken(token: string): { userId: string; jti: string } | null {
  try {
    const payload = jwt.verify(token, authConfig.refreshSecret, { algorithms: [ALGORITHM] });
    if (typeof payload === "string" || !payload.sub || !payload.jti) return null;
    return { userId: payload.sub, jti: payload.jti };
  } catch {
    return null;
  }
}

/**
 * Exchange a refresh token for a new one (rotation). The old token is revoked
 * atomically, so only one caller can win. Presenting an already-revoked token
 * outside the grace window is treated as theft and revokes every session of
 * that user. Returns null when the token cannot be used.
 */
export async function rotateRefreshToken(token: string): Promise<{ userId: string; refreshToken: string } | null> {
  const claims = readRefreshToken(token);
  if (!claims) return null;

  const revoked = await RefreshSession.findOneAndUpdate(
    { _id: claims.jti, user: claims.userId, revokedAt: null },
    { revokedAt: new Date() },
  );

  if (!revoked) {
    const existing = await RefreshSession.findById(claims.jti);
    const replayed = existing?.revokedAt && Date.now() - existing.revokedAt.getTime() > REUSE_GRACE_MS;
    if (replayed) {
      await RefreshSession.deleteMany({ user: claims.userId });
      console.warn(`[auth] refresh token reuse detected for user ${claims.userId}; all sessions revoked`);
    }
    return null;
  }

  return { userId: claims.userId, refreshToken: await issueRefreshToken(claims.userId) };
}

/** Revoke the session behind a refresh token (logout). Silently ignores bad tokens. */
export async function revokeRefreshToken(token: string): Promise<void> {
  const claims = readRefreshToken(token);
  if (!claims) return;
  await RefreshSession.updateOne({ _id: claims.jti, revokedAt: null }, { revokedAt: new Date() });
}
