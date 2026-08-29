import Database from "better-sqlite3";

export type DB = Database.Database;

/** Default remote config — tunable live without shipping a client. */
export const DEFAULT_CONFIG = {
  waveCount: 8,
  difficultyMultiplier: 1.0,
  spawnIntervalMs: 2200,
  startingSun: 150,
  sunTrickleAmount: 25,
  sunTrickleIntervalMs: 4000,
  dailyRewardSun: 200,
  eventBanner: "",
};

export function createDb(path = ":memory:"): DB {
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS players (
      id            TEXT PRIMARY KEY,
      name          TEXT NOT NULL,
      created_at    INTEGER NOT NULL,
      last_daily_claim_utc_day INTEGER
    );
    CREATE TABLE IF NOT EXISTS saves (
      player_id  TEXT PRIMARY KEY REFERENCES players(id),
      version    INTEGER NOT NULL,
      data       TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS scores (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id   TEXT NOT NULL REFERENCES players(id),
      score       INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      created_at  INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_scores_score ON scores(score DESC);
    CREATE TABLE IF NOT EXISTS remote_config (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  // Seed remote config with defaults (existing keys win — they may be live-tuned).
  const insert = db.prepare(
    "INSERT OR IGNORE INTO remote_config (key, value) VALUES (?, ?)",
  );
  for (const [k, v] of Object.entries(DEFAULT_CONFIG)) {
    insert.run(k, JSON.stringify(v));
  }
  return db;
}

export function getRemoteConfig(db: DB): Record<string, unknown> {
  const rows = db
    .prepare("SELECT key, value FROM remote_config")
    .all() as Array<{ key: string; value: string }>;
  const out: Record<string, unknown> = {};
  for (const r of rows) out[r.key] = JSON.parse(r.value);
  return out;
}
