# Lane Defense Live

A browser-playable lane-defense game (Plants-vs-Zombies-style) built on a
**hand-rolled TypeScript canvas engine**, backed by a **RESTful live-service
API** — guest auth, versioned cloud saves, an anti-cheat global leaderboard,
remote config, and daily rewards.

> Built as a portfolio project targeting mobile live-service game engineering:
> game loop + object pooling + vector math on the client, REST live-ops on the
> server, and a measured performance study.

## Play it

```bash
# server (also serves the built game on the same origin)
cd game && npm install && npm run build
cd ../server && npm install && npm start   # http://localhost:8080
```

Useful flags while playing:
- `?stress=1` — stress mode: 300+ enemies, saturated projectiles (perf measurement)
- `?pool=0` — disable object pooling (GC before/after comparison)
- press `p` — toggle the performance overlay (fps, avg/p95 frame time, pool stats)

## Highlights

- **Performance** — fixed-timestep loop, generic free-list object pools
  (zero allocation in the frame path), row-bucketed collision instead of O(n²)
  pair scans, cached gradients. Measured before/after: [docs/PERFORMANCE.md](docs/PERFORMANCE.md)
- **Live service** — versioned REST API with optimistic-concurrency cloud
  saves, server-side score validation (max-points-per-second bound), token-bucket
  rate limiting, UTC-server-day reward cooldowns, and remote config so
  difficulty/economy tune live without a client ship: [docs/API.md](docs/API.md)
- **Game math** — documented formulas mapped to code:
  - *Intercept targeting* (mortar leads moving targets): solve
    `(V·V − s²)t² + 2(D·V)t + D·D = 0` for flight time `t` → `engine/math.ts: interceptPoint`
  - *easeOutBack* placement pop: `1 + c3·u³ + c1·u²` → `engine/math.ts: easeOutBack`
  - *Squared-distance circle overlap* (no physics engine, no sqrt) → `engine/math.ts: circlesOverlap`
  - *Fake-z parabola* for shell arcs: `h = 4H·u(1−u)` → `game/render.ts`
  - *Depth-scaled parallax* background layers → `game/render.ts: drawParallax`
- **DSA in play** — 2D-array grid with O(1) placement, free-list pools,
  ring-buffer frame stats with p95, per-row enemy bucketing.

## Architecture

```
browser ── canvas engine (TS, no framework)
   │  fetch /v1/* (same origin)
   ▼
Express + TypeScript ── zod validation ── HMAC session tokens (no JWT lib)
   ▼
SQLite (players, saves, scores, remote_config)
```

- One origin: the server statically serves `game/dist` — no CORS, one deploy.
- Server: `server/src` — `app.ts` (routes), `auth.ts`, `db.ts`, `rateLimit.ts`
- Client: `game/src` — `engine/` (loop, pool, math), `game/` (world, config,
  render), `net/api.ts` (typed client, timeout + retry)

## Tests

```bash
cd server && npm test   # 11 tests: happy paths + abuse cases per endpoint
```

## Development log

Built with an agentic AI coding harness — what was delegated, reviewed, and
rejected is documented in [DEVELOPMENT.md](DEVELOPMENT.md).
The full build plan lives in [PROJECT_PLAN.md](PROJECT_PLAN.md).
