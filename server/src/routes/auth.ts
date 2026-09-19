import { Router, type Response } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { config } from "../config";
import { requireAuth } from "../auth/middleware";
import {
  authConfig,
  issueRefreshToken,
  revokeRefreshToken,
  rotateRefreshToken,
  signAccessToken,
} from "../auth/tokens";
import { User, publicUser } from "../models/User";

const REFRESH_COOKIE = "refresh_token";
const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown, so login timing doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The refresh cookie is httpOnly (JS can't read it) and only sent to /api/auth. */
function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: "lax",
    path: "/api/auth",
    maxAge: authConfig.refreshTtlSeconds * 1000,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure: config.isProduction, sameSite: "lax", path: "/api/auth" });
}

async function startSession(res: Response, user: { _id: unknown; email: string; name: string }) {
  const pub = publicUser(user);
  setRefreshCookie(res, await issueRefreshToken(pub.id));
  res.json({ accessToken: signAccessToken(pub), expiresIn: authConfig.accessTtlSeconds, user: pub });
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many attempts. Try again in a few minutes." },
});

export const authRouter = Router();

authRouter.post("/register", limiter, async (req, res) => {
  const email = str(req.body?.email).trim().toLowerCase();
  const name = str(req.body?.name).trim();
  const password = str(req.body?.password);

  if (email.length > 254 || !EMAIL_RE.test(email)) {
    res.status(400).json({ error: "Enter a valid email address" });
    return;
  }
  if (name.length < 1 || name.length > 60) {
    res.status(400).json({ error: "Name must be 1 to 60 characters" });
    return;
  }
  // bcrypt only uses the first 72 bytes, so longer passwords would silently be truncated.
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    res.status(400).json({ error: "Password must be 8 to 72 characters" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    const user = await User.create({ email, name, passwordHash });
    await startSession(res, user);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }
    throw err;
  }
});

authRouter.post("/login", limiter, async (req, res) => {
  const email = str(req.body?.email).trim().toLowerCase();
  const password = str(req.body?.password);

  const user = email ? await User.findOne({ email }) : null;
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) {
    res.status(401).json({ error: "Incorrect email or password" });
    return;
  }
  await startSession(res, user);
});

authRouter.post("/refresh", async (req, res) => {
  const token = str(req.cookies?.[REFRESH_COOKIE]);
  const rotated = token ? await rotateRefreshToken(token) : null;
  const user = rotated ? await User.findById(rotated.userId) : null;
  if (!rotated || !user) {
    clearRefreshCookie(res);
    res.status(401).json({ error: "Session expired. Sign in again.", code: "invalid_refresh_token" });
    return;
  }
  const pub = publicUser(user);
  setRefreshCookie(res, rotated.refreshToken);
  res.json({ accessToken: signAccessToken(pub), expiresIn: authConfig.accessTtlSeconds, user: pub });
});

authRouter.post("/logout", async (req, res) => {
  const token = str(req.cookies?.[REFRESH_COOKIE]);
  if (token) await revokeRefreshToken(token);
  clearRefreshCookie(res);
  res.status(204).end();
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) {
    res.status(401).json({ error: "Not authenticated", code: "invalid_token" });
    return;
  }
  res.json({ user: publicUser(user) });
});
