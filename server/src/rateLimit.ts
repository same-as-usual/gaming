import type { NextFunction, Response } from "express";
import type { AuthedRequest } from "./auth.js";

/**
 * In-memory token bucket per (player, route). Enough for a single-node demo;
 * a real deployment would back this with Redis.
 */
interface Bucket {
  tokens: number;
  lastRefillMs: number;
}

export function rateLimit(opts: {
  capacity: number;
  refillPerSec: number;
  name: string;
}) {
  const buckets = new Map<string, Bucket>();
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const key = `${opts.name}:${req.playerId ?? req.ip}`;
    const now = Date.now();
    let b = buckets.get(key);
    if (!b) {
      b = { tokens: opts.capacity, lastRefillMs: now };
      buckets.set(key, b);
    }
    const elapsedSec = (now - b.lastRefillMs) / 1000;
    b.tokens = Math.min(opts.capacity, b.tokens + elapsedSec * opts.refillPerSec);
    b.lastRefillMs = now;
    if (b.tokens < 1) {
      res.status(429).json({ error: { code: "rate_limited", message: "Too many requests" } });
      return;
    }
    b.tokens -= 1;
    next();
  };
}
