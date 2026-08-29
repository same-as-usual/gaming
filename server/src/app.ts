import { randomUUID } from "node:crypto";
import express from "express";
import { z } from "zod";
import { issueToken, requireAuth, type AuthedRequest } from "./auth.js";
import { getRemoteConfig, type DB } from "./db.js";
import { rateLimit } from "./rateLimit.js";

/**
 * Anti-cheat bound: the game economy cannot legitimately produce more than
 * this many points per second of play (kills * value + wave bonuses, see
 * game/src/game/config.ts). Submissions above the bound are rejected.
 */
const MAX_POINTS_PER_SECOND = 60;
const MAX_SCORE = 1_000_000;
const MIN_DURATION_MS = 5_000;

const ADJECTIVES = ["Swift", "Brave", "Solar", "Iron", "Lucky", "Nova", "Turbo", "Zen"];
const NOUNS = ["Sprout", "Ranger", "Comet", "Badger", "Pilot", "Falcon", "Pea", "Golem"];

function guestName(): string {
  const a = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const n = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  return `${a}${n}-${Math.floor(Math.random() * 1000)}`;
}

function utcDay(nowMs: number): number {
  return Math.floor(nowMs / 86_400_000); // whole UTC days since epoch — never trust client clocks
}

export function createApp(db: DB, opts: { now?: () => number } = {}) {
  const now = opts.now ?? Date.now;
  const app = express();
  app.use(express.json({ limit: "64kb" }));

  const api = express.Router();
  app.use("/v1", api);

  app.get("/health", (_req, res) => res.json({ ok: true }));

  // ---- Auth ----------------------------------------------------------------
  api.post("/auth/guest", (_req, res) => {
    const id = randomUUID();
    const name = guestName();
    db.prepare("INSERT INTO players (id, name, created_at) VALUES (?, ?, ?)").run(
      id,
      name,
      now(),
    );
    res.status(201).json({ playerId: id, name, token: issueToken(id, now()) });
  });

  // ---- Player --------------------------------------------------------------
  api.get("/player/me", requireAuth, (req: AuthedRequest, res) => {
    const player = db
      .prepare("SELECT id, name, created_at FROM players WHERE id = ?")
      .get(req.playerId) as { id: string; name: string; created_at: number } | undefined;
    if (!player) {
      return res.status(404).json({ error: { code: "not_found", message: "Player not found" } });
    }
    const save = db
      .prepare("SELECT version, data, updated_at FROM saves WHERE player_id = ?")
      .get(req.playerId) as { version: number; data: string; updated_at: number } | undefined;
    const best = db
      .prepare("SELECT MAX(score) AS best FROM scores WHERE player_id = ?")
      .get(req.playerId) as { best: number | null };
    res.json({
      playerId: player.id,
      name: player.name,
      createdAt: player.created_at,
      bestScore: best.best ?? 0,
      save: save ? { version: save.version, data: JSON.parse(save.data), updatedAt: save.updated_at } : null,
    });
  });

  const SaveBody = z.object({
    version: z.number().int().min(1),
    data: z.record(z.unknown()),
  });

  api.put("/player/save", requireAuth, (req: AuthedRequest, res) => {
    const parsed = SaveBody.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: "bad_request", message: parsed.error.message } });
    }
    const { version, data } = parsed.data;
    const existing = db
      .prepare("SELECT version FROM saves WHERE player_id = ?")
      .get(req.playerId) as { version: number } | undefined;
    // Optimistic concurrency: reject stale writes (idempotent for same version+data).
    if (existing && version < existing.version) {
      return res.status(409).json({
        error: { code: "stale_save", message: `Server has version ${existing.version}` },
        serverVersion: existing.version,
      });
    }
    db.prepare(
      `INSERT INTO saves (player_id, version, data, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(player_id) DO UPDATE SET version=excluded.version, data=excluded.data, updated_at=excluded.updated_at`,
    ).run(req.playerId, version, JSON.stringify(data), now());
    res.json({ ok: true, version });
  });

  // ---- Leaderboard ---------------------------------------------------------
  api.get("/leaderboard", (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
    const rows = db
      .prepare(
        `SELECT s.score, s.created_at, p.name, p.id AS player_id
         FROM scores s JOIN players p ON p.id = s.player_id
         ORDER BY s.score DESC, s.created_at ASC LIMIT ?`,
      )
      .all(limit) as Array<{ score: number; created_at: number; name: string; player_id: string }>;
    res.json({
      entries: rows.map((r, i) => ({
        rank: i + 1,
        name: r.name,
        playerId: r.player_id,
        score: r.score,
        at: r.created_at,
      })),
    });
  });

  const SubmitBody = z.object({
    score: z.number().int().min(0).max(MAX_SCORE),
    durationMs: z.number().int().min(0),
  });

  api.post(
    "/leaderboard/submit",
    requireAuth,
    rateLimit({ name: "submit", capacity: 5, refillPerSec: 0.2 }),
    (req: AuthedRequest, res) => {
      const parsed = SubmitBody.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: "bad_request", message: parsed.error.message } });
      }
      const { score, durationMs } = parsed.data;
      // Anti-cheat: impossible score-per-second or impossibly short runs.
      const maxPlausible = (durationMs / 1000) * MAX_POINTS_PER_SECOND;
      if (durationMs < MIN_DURATION_MS || score > maxPlausible) {
        return res.status(422).json({
          error: { code: "implausible_score", message: "Score rejected by validation" },
        });
      }
      db.prepare(
        "INSERT INTO scores (player_id, score, duration_ms, created_at) VALUES (?, ?, ?, ?)",
      ).run(req.playerId, score, durationMs, now());
      const better = db
        .prepare("SELECT COUNT(*) AS n FROM scores WHERE score > ?")
        .get(score) as { n: number };
      res.status(201).json({ ok: true, rank: better.n + 1 });
    },
  );

  // ---- Remote config -------------------------------------------------------
  api.get("/config/remote", (_req, res) => {
    res.json({ config: getRemoteConfig(db) });
  });

  // ---- Daily reward --------------------------------------------------------
  api.post(
    "/rewards/daily/claim",
    requireAuth,
    rateLimit({ name: "daily", capacity: 5, refillPerSec: 0.1 }),
    (req: AuthedRequest, res) => {
      const today = utcDay(now());
      const row = db
        .prepare("SELECT last_daily_claim_utc_day AS d FROM players WHERE id = ?")
        .get(req.playerId) as { d: number | null } | undefined;
      if (!row) {
        return res.status(404).json({ error: { code: "not_found", message: "Player not found" } });
      }
      if (row.d !== null && row.d >= today) {
        const nextUtcMs = (today + 1) * 86_400_000;
        return res.status(409).json({
          error: { code: "already_claimed", message: "Daily reward already claimed" },
          nextClaimAt: nextUtcMs,
        });
      }
      db.prepare("UPDATE players SET last_daily_claim_utc_day = ? WHERE id = ?").run(
        today,
        req.playerId,
      );
      const config = getRemoteConfig(db);
      res.json({ ok: true, reward: { sun: config.dailyRewardSun ?? 200 } });
    },
  );

  return app;
}
