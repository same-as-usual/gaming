# Build Plan — Live-Service Mobile Game (EA Slingshot SE Intern)

A step-by-step plan to build one portfolio project that hits **every** screening
criterion in the EA Slingshot Studios "Software Engineer Intern" JD:
game-making, C#, performance (load times + frame rates), RESTful API / live
service, 3D math, DSA, and use of an agentic AI coding harness.

**Target genre:** lane-defense (Plants-vs-Zombies-style) OR endless runner —
both are close to EA's mobile portfolio and are achievable solo. This plan uses
**lane-defense** as the running example; swap freely.

**Primary stack:** Unity (2022 LTS) + C# for the client, Node.js/TypeScript +
SQLite/Postgres for the live-service backend.
**Lighter alternative (if you don't know Unity):** TypeScript + a canvas engine
(Phaser or PixiJS) for the client, same backend. Everything below maps 1:1.

---

## Milestone 0 — Setup & scaffolding (Day 1)

**Goal:** repo, tooling, and an empty runnable game window.

1. Create a public GitHub repo: `slingshot-liveops-game` (public = recruiters can see it).
2. Add a top-level `README.md` (title, one-line pitch, GIF placeholder, "How to run").
3. Install Unity Hub + Unity 2022 LTS; create a 2D (URP) project. Commit `.gitignore` (Unity template).
4. Set up the backend folder `server/` with Node + TypeScript: `npm init`, `tsconfig`, `express`, `better-sqlite3` (or `pg`), `zod`, `vitest`.
5. Set up an agentic AI harness (Claude Code / Cursor) in the repo and make your **first** AI-assisted commit. Start a running log at `DEVELOPMENT.md` (see Milestone 8).
6. **Commit:** `chore: scaffold client + server + tooling`.

**Definition of done:** `npm run dev` starts the server on `:8080` and returns `{ ok: true }` at `GET /health`; Unity opens to an empty scene that builds.

---

## Milestone 1 — Core game loop, playable (Days 2–4)

**Goal:** a genuinely playable prototype. This is the "makes games" bonus.

1. Scene layout: a grid of lanes (e.g. 5 rows × 9 columns).
2. **Entities:** Plant/Tower (placed by player), Enemy (walks left along a lane), Projectile.
3. **Systems (keep them as separate C# classes/MonoBehaviours or a light ECS):**
   - `SpawnSystem` — spawns enemies on a timer per wave.
   - `MovementSystem` — moves enemies; moves projectiles.
   - `CombatSystem` — projectile ↔ enemy collision, damage, death.
   - `EconomySystem` — currency ("sun") accrues over time; spend to place towers.
   - `WaveSystem` — sequence of waves; win/lose conditions.
4. **Input:** touch/click to select a tower type, tap a cell to place.
5. **UI:** currency counter, tower picker bar, wave indicator, win/lose screen.
6. **DSA note:** implement the grid as a 2D array; use an object-pool-backed
   collection for enemies/projectiles (foreshadows Milestone 4). Enemy targeting
   can use a simple priority (front-most enemy in lane) — mention the data
   structure choice in the README.

**Commit checkpoints:** one per system. **DoD:** you can win and lose a match.

---

## Milestone 2 — 3D / game math, made visible (Day 5)

**Goal:** demonstrable math you can point to in an interview (bonus item).

Pick **two** of these and document each in `README.md` under "Math":

1. **Projectile trajectory / lead targeting** — compute where a projectile must
   aim to hit a moving enemy (solve for intercept using relative velocity vectors).
2. **Easing / spring "juice"** — implement `easeOutBack` or a critically-damped
   spring for tower placement pop and coin fly-to-counter. Write the formula.
3. **Vector-based collision** — circle-vs-circle or AABB overlap using dot
   products / distance math instead of engine colliders for projectiles (also a
   perf win — ties into Milestone 4).
4. **2.5D parallax** — layered background scroll using depth-scaled offsets.

**DoD:** a short "Math" section in the README with the equations and where they're used in code.

---

## Milestone 3 — Live-service backend, RESTful API (Days 6–9)

**Goal:** the differentiator. A real REST API the client talks to, mirroring EA
live services. Covers the "RESTful API" bonus + "Live Service" in the JD.

**Endpoints (version them under `/v1`):**

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/v1/auth/guest` | Create a guest account, return a JWT/session token |
| `GET`  | `/v1/player/me` | Player profile + progression |
| `PUT`  | `/v1/player/save` | Cloud-save progress (idempotent, versioned) |
| `GET`  | `/v1/leaderboard?scope=global&limit=50` | Top scores |
| `POST` | `/v1/leaderboard/submit` | Submit a run's score (server-validated) |
| `GET`  | `/v1/config/remote` | Remote config: wave difficulty, prices, event flags |
| `POST` | `/v1/rewards/daily/claim` | Daily reward, server-enforced cooldown |

**Implementation steps:**
1. Data model + migrations: `players`, `saves`, `scores`, `remote_config`.
2. Validate every request body with `zod`; return proper HTTP status codes + JSON errors.
3. Auth middleware (JWT). Rate-limit `submit` and `claim`.
4. **Anti-cheat basics:** server clamps/validates submitted scores (e.g. reject scores exceeding a max-per-second bound). Say this in the README — it signals live-ops maturity.
5. **Tests:** `vitest` for each endpoint (happy path + one abuse case).
6. **Docs:** an OpenAPI (`openapi.yaml`) or a `docs/API.md` table. Bonus: Swagger UI.
7. Dockerfile + `docker-compose.yml` (server + db). Deploy free tier (Render/Fly.io/Railway) so the leaderboard is live.

**DoD:** `curl` the running API for auth → save → leaderboard; tests green in CI.

---

## Milestone 4 — Performance case study (Days 10–12) ⭐ highest signal

**Goal:** directly answer "reducing load times and improving frame rates."
This is the rarest thing an intern can show. **Measure, optimize, measure again.**

1. **Instrument first.** Add an on-screen FPS/frame-time overlay and a cold-start
   timer (app launch → first interactive frame). In Unity use the Profiler +
   Frame Debugger; in the web version use `performance.now()` + Chrome DevTools.
2. **Create a stress scene** — e.g. 300 enemies + 500 projectiles — to expose costs.
3. **Record BEFORE numbers** in `docs/PERFORMANCE.md` (a table).
4. **Frame-rate optimizations (do 3–4, measure each):**
   - **Object pooling** for enemies/projectiles (replace Instantiate/Destroy).
   - **Reduce GC allocations** — no per-frame `new`, cache references, avoid LINQ in hot loops, reuse buffers.
   - **Draw-call batching / sprite atlasing** to cut render cost.
   - Replace physics colliders with the math-based overlap from Milestone 2.
5. **Load-time optimizations (do 2–3, measure each):**
   - Async/addressable asset loading; lazy-load non-critical assets.
   - Texture compression / atlas; strip unused assets.
   - Defer backend calls off the critical path; show UI before network resolves.
6. **Record AFTER numbers.** Write the table:

   | Metric | Before | After | Change |
   |---|---|---|---|
   | Cold start | 4.2 s | 1.6 s | −62% |
   | Frame time (stress) | 22 ms | 9 ms | 60 fps |
   | GC alloc / frame | 180 KB | 8 KB | −95% |

7. Add before/after Profiler screenshots to the doc.

**DoD:** `docs/PERFORMANCE.md` with real before/after numbers + screenshots.

---

## Milestone 5 — Client ↔ server integration (Days 13–14)

1. C# (or TS) API client wrapper with ret/timeout/retry + typed models.
2. Guest login on first launch; cloud-save after each match; hydrate on launch.
3. Leaderboard screen fetching live data; submit score at match end.
4. Apply **remote config** at startup so wave difficulty/prices are server-tunable
   (demo it: change a value on the server, restart client, behavior changes).
5. Daily reward popup wired to the endpoint.

**DoD:** a fresh install logs in, plays, saves to cloud, and appears on the live leaderboard.

---

## Milestone 6 — Polish, CI, and code quality (Days 15–16)

1. **GitHub Actions CI:** build the server, run tests, run linter/formatter on every push. Add the status badge to the README. (Signals "code reviews / coding standards".)
2. Add ESLint/Prettier (server) and consistent C# formatting; document the coding standard briefly.
3. Add 2–3 meaningful game-logic unit tests (wave logic, economy math, collision).
4. Basic sound + a win/lose polish pass so the demo GIF looks good.

**DoD:** green CI badge; tests pass; repo looks maintained.

---

## Milestone 7 — Docs & presentation (Day 17)

The repo *is* your resume evidence. Make it skimmable in 60 seconds.

1. **README** structure:
   - One-line pitch + animated GIF of gameplay at the top.
   - "Live demo" (leaderboard/API URL) + "Play/build instructions".
   - Architecture diagram (client ↔ REST API ↔ DB).
   - **Highlights:** Performance (link to PERFORMANCE.md), API (link to API.md), Math section.
   - Tech stack + how to run locally.
2. Record a 30–60s gameplay GIF/video.
3. Write `docs/ARCHITECTURE.md` with the diagram.
4. Pin the repo on your GitHub profile.

---

## Milestone 8 — Agentic AI workflow writeup (ongoing, finalize Day 17)

The JD explicitly requires "modern Agentic AI coding harnesses" — **almost no
other candidate will address this.** Keep `DEVELOPMENT.md` from Day 1:

- Which harness you used (Claude Code / Cursor / etc.).
- 3–4 concrete examples: what you delegated (e.g. "generated the leaderboard
  endpoint + tests"), how you **reviewed** the output, what you **rejected** and why.
- One example where the AI was wrong and how you caught it (shows judgment, not dependence).

**DoD:** a one-page, honest writeup of your AI-assisted workflow.

---

## Resume bullets this produces

- Built and shipped a Unity/C# mobile lane-defense game with a RESTful live-service backend (guest auth, cloud saves, global leaderboard, remote config, daily rewards); deployed on \[Render/Fly].
- Profiled and optimized runtime performance: cut cold-start load time **62% (4.2s→1.6s)** and reduced frame time **22ms→9ms (60fps)** via object pooling, async asset loading, and a **95% GC-allocation** reduction.
- Implemented gameplay with core DSA (spatial grid, object pools) and 3D vector math (intercept targeting, spring easing); added CI, unit tests, and OpenAPI docs.
- Drove development with an agentic AI coding harness, reviewing and validating all generated code.

---

## Priority order if you run out of time

1. **Playable game** (M1) — non-negotiable, it's a game studio.
2. **Performance case study** (M4) — highest signal, mirrors JD wording.
3. **REST live-service backend + live leaderboard** (M3) — the differentiator.
4. Math writeup (M2) + AI workflow doc (M8) — cheap, high-value bonuses.
5. Polish/CI/docs (M6–M7) — makes it credible.

Everything else is optional. A 3-day version = M1 + object pooling from M4 +
a hosted leaderboard endpoint + a one-page PERFORMANCE.md is still strong.

---

## Timeline summary

| Days | Milestone |
|---|---|
| 1 | M0 Setup |
| 2–4 | M1 Core game loop |
| 5 | M2 Game math |
| 6–9 | M3 Live-service REST API |
| 10–12 | M4 Performance case study ⭐ |
| 13–14 | M5 Integration |
| 15–16 | M6 CI + quality |
| 17 | M7 + M8 Docs & AI writeup |

~2.5 weeks part-time. Compresses to a long weekend using the priority order above.
