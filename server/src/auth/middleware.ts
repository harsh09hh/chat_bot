import type { NextFunction, Request, Response } from "express";
import { verifyAccessToken } from "./tokens";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by requireAuth. */
      userId?: string;
    }
  }
}

/** Rejects with 401 unless the request carries a valid `Authorization: Bearer <access token>`. */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization ?? "";
  const [scheme, token] = header.split(" ");
  const claims = scheme === "Bearer" && token ? verifyAccessToken(token) : null;
  if (!claims) {
    res.setHeader("WWW-Authenticate", "Bearer");
    res.status(401).json({ error: "Not authenticated", code: "invalid_token" });
    return;
  }
  req.userId = claims.userId;
  next();
}
