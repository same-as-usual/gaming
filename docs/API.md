# Live-Service REST API

Base path `/v1`. JSON in/out. Errors use a consistent envelope:
`{ "error": { "code": string, "message": string } }`.

Auth: `Authorization: Bearer <token>` — HMAC-SHA256 signed session tokens
(30-day expiry), issued by `/auth/guest`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/health` | – | Liveness probe |
| `POST` | `/v1/auth/guest` | – | Create guest account → `{ playerId, name, token }` (201) |
| `GET` | `/v1/player/me` | ✓ | Profile, best score, current cloud save |
| `PUT` | `/v1/player/save` | ✓ | Cloud save `{ version, data }`; **409 + serverVersion** on stale version (optimistic concurrency) |
| `GET` | `/v1/leaderboard?limit=N` | – | Top N (1–100) by score |
| `POST` | `/v1/leaderboard/submit` | ✓ | `{ score, durationMs }` → `{ rank }` (201) |
| `GET` | `/v1/config/remote` | – | Remote config (live-tunable difficulty/economy) |
| `POST` | `/v1/rewards/daily/claim` | ✓ | Daily reward; **409 + nextClaimAt** if already claimed this UTC day |

## Server-side validation (anti-cheat)

`POST /leaderboard/submit` rejects (**422 implausible_score**):
- `score > durationMs/1000 × MAX_POINTS_PER_SECOND` (60/s — derived from the
  game economy: max kill value + wave bonuses per second of play)
- `durationMs < 5000` (impossibly short run)
- `score > 1,000,000` (hard cap, schema-level)

Client clocks are never trusted: daily-reward cooldowns use whole **UTC days
computed on the server**.

## Rate limiting

Token bucket per player: `submit` (burst 5, refill 1/5s), `daily` (burst 5,
refill 1/10s) → **429 rate_limited**. In-memory for the demo; Redis-backed in
a multi-node deployment.

## Remote config

Seeded defaults in `remote_config` (SQLite). Tune live, no client ship:

```sql
UPDATE remote_config SET value='1.5' WHERE key='difficultyMultiplier';
UPDATE remote_config SET value='"2x Sun Weekend!"' WHERE key='eventBanner';
```

Clients merge `GET /v1/config/remote` over local defaults at boot.
