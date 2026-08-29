import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

/**
 * Hand-rolled HMAC session tokens (deliberately no JWT library):
 *   token = base64url(playerId.expiryEpochSec) + "." + HMAC-SHA256 signature
 * Small, dependency-free, and demonstrates the actual mechanism.
 */
const SECRET = process.env.SESSION_SECRET ?? randomBytes(32).toString("hex");
const TOKEN_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

function sign(payload: string): string {
  return createHmac("sha256", SECRET).update(payload).digest("base64url");
}

export function issueToken(playerId: string, nowMs: number): string {
  const exp = Math.floor(nowMs / 1000) + TOKEN_TTL_SEC;
  const payload = Buffer.from(`${playerId}.${exp}`).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token: string, nowMs: number): string | null {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const decoded = Buffer.from(payload, "base64url").toString();
  const sep = decoded.lastIndexOf(".");
  if (sep <= 0) return null;
  const playerId = decoded.slice(0, sep);
  const exp = Number(decoded.slice(sep + 1));
  if (!Number.isFinite(exp) || exp * 1000 < nowMs) return null;
  return playerId;
}

export interface AuthedRequest extends Request {
  playerId?: string;
}

export function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const playerId = token ? verifyToken(token, Date.now()) : null;
  if (!playerId) {
    res.status(401).json({ error: { code: "unauthorized", message: "Missing or invalid token" } });
    return;
  }
  req.playerId = playerId;
  next();
}
