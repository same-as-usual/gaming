# Build Plan — "Lane Defense Live" (EA Slingshot SE Intern portfolio project)

One portfolio project that hits **every** screening criterion in the EA
Slingshot Studios "Software Engineer Intern" JD: game-making, performance
(load times + frame rates), RESTful API / live service, game math, DSA, and
use of an agentic AI coding harness.

**Genre:** lane defense (Plants-vs-Zombies-style) — matches EA's mobile portfolio.

**Stack (chosen deliberately):**
- **Client:** TypeScript + HTML5 Canvas with a **hand-rolled mini engine**
  (game loop, object pools, vector math, easing). No Phaser/Unity — building
  the engine yourself demonstrates deeper fundamentals, and a browser game is
  instantly demoable via a link. Touch + mouse input → "mobile-style".
- **Server:** Node.js + TypeScript + Express + SQLite. Hand-rolled HMAC
  session tokens (no JWT lib) — fewer deps, shows you understand auth.
- **One origin:** the server statically serves the built game, so there is a
  single deploy, a single URL, and no CORS complexity.
- **Optional later:** port the client to Unity/C# to claim the C# bonus. The
  JD lists C# as *bonus*; "solid programming skills" is the requirement.

**Rule zero:** every performance number that reaches your resume must be one
**you measured**. The tables below contain `TBD` placeholders on purpose —
never publish unmeasured numbers.

---

## Milestone 0 — Setup & scaffolding

1. Public GitHub repo, MIT license, `.gitignore` (node, dist).
2. Monorepo layout: `game/` (Vite + TS), `server/` (Express + TS), `docs/`.
3. Tooling: `vitest` + `supertest` (server tests), ESLint/Prettier config.
4. Start `DEVELOPMENT.md` on day one — the running agentic-AI workflow log
   (what you delegated, what you reviewed, what you rejected). Finalize in M7.
5. **DoD:** `GET /health` returns `{ ok: true }`; empty canvas page renders.

## Milestone 1 — Core game loop, playable

Systems, each a small class (this is the DSA showcase — name the structures):
- `Grid` — 5×9 2D array of cells; O(1) placement/lookup.
- `ObjectPool<T>` — generic free-list pool for enemies/projectiles/particles
  (no allocation in the frame loop, ever — perf by design, measured in M5).
- `SpawnSystem` / `WaveSystem` — timed waves, win/lose conditions.
- `CombatSystem` — math-based circle overlap (no physics engine).
- `EconomySystem` — "sun" currency: passive trickle + generator towers.
- Towers: **Shooter** (projectiles), **Generator** (economy), **Wall** (tank).
- Input: tap/click a tower card, tap a cell to place. UI: currency, wave
  counter, tower bar, game-over/victory screens.

**DoD:** a match can be won and lost; runs at 60fps on a laptop.

## Milestone 2 — Game math, made visible

Implement and document (README "Math" section, with formulas):
1. **Spring/ease juice** — `easeOutBack` on tower placement, critically-damped
   spring on coin fly-to-counter.
2. **Vector collision** — squared-distance circle overlap in `CombatSystem`.
3. **Intercept targeting** — mortar-style tower that leads moving targets by
   solving the intercept equation with relative velocity vectors.
4. **Parallax** — depth-scaled background layers (2.5D feel).

**DoD:** README Math section maps each formula to a file/function.

## Milestone 3 — Live-service REST backend

Versioned under `/v1`, every body validated with `zod`, JSON error envelope:

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/v1/auth/guest` | Create guest account → HMAC session token |
| `GET`  | `/v1/player/me` | Profile + progression |
| `PUT`  | `/v1/player/save` | Cloud save (idempotent, versioned — reject stale writes) |
| `GET`  | `/v1/leaderboard` | Top N scores |
| `POST` | `/v1/leaderboard/submit` | Submit score (server-validated) |
| `GET`  | `/v1/config/remote` | Remote config: wave difficulty, prices, flags |
| `POST` | `/v1/rewards/daily/claim` | Daily reward — **UTC server-time** cooldown (never trust client clocks) |

Live-ops maturity signals (call these out in the README):
- **Anti-cheat:** server clamps scores against a max-points-per-second bound
  derived from game rules; rejects impossible submissions.
- **Rate limiting** on `submit` and `claim` (in-memory token bucket).
- **Remote config** means you can tune difficulty without shipping a client —
  the core live-service idea; demo it.
- `vitest` tests per endpoint: happy path + one abuse case each.
- `docs/API.md` reference table (or OpenAPI).

**DoD:** curl auth → save → leaderboard end-to-end; tests green.

## Milestone 4 — Client ↔ server integration

1. Typed API client wrapper: timeout, one retry with backoff, error surface.
2. Guest login on first launch (token in localStorage); cloud-save after each
   match; hydrate progression on boot.
3. **Network off the critical path:** render the menu immediately; resolve
   auth/config/save in the background (sets up the M5 load-time story).
4. Leaderboard screen (live data) + score submit on game over; daily-reward
   popup; remote config applied to wave difficulty at startup.
5. Server statically serves `game/dist` — single origin, single deploy.

**DoD:** fresh browser profile → plays → appears on the live leaderboard.

## Milestone 5 — Performance case study ⭐ highest signal

The JD says "reducing load times and improving frame rates" — answer it with
a measured before/after. **Instrument → stress → measure → optimize → re-measure.**

1. In-game overlay: FPS, frame time (avg/p95), pooled-object counts; a
   cold-start timer (navigation start → first interactive frame).
2. Stress mode (`?stress=1`): 300+ enemies, 500+ projectiles.
3. Record BEFORE numbers in `docs/PERFORMANCE.md`.
4. Frame-rate levers (measure each independently): object pooling on vs off
   (build a `?pool=0` toggle so the win is demonstrable), zero per-frame
   allocation (verify with DevTools allocation sampling), sprite atlas /
   fewer draw operations, math collision vs naive O(n²) pair checks
   (spatial partitioning by lane → O(n) per lane).
5. Load-time levers: code-split menu vs gameplay, lazy-load audio/heavy
   assets, compress assets, keep network requests off the critical path.
6. AFTER table — real measured values only:

   | Metric | Before | After |
   |---|---|---|
   | Cold start → interactive | TBD | TBD |
   | Frame time p95 (stress) | TBD | TBD |
   | Heap alloc / frame | TBD | TBD |

**DoD:** `docs/PERFORMANCE.md` with measured numbers + DevTools screenshots.

## Milestone 6 — Quality: CI, tests, standards

1. GitHub Actions: typecheck + lint + server tests + game build on push;
   badge in README.
2. Unit tests for pure game logic (economy math, wave sequencing, intercept
   solver, pool reuse) — logic is engine-independent, so it's testable.
3. Short `CONTRIBUTING.md`-style note on the coding standard you followed.

## Milestone 7 — Presentation & AI-workflow writeup

1. **README, skimmable in 60s:** pitch line → gameplay GIF → live demo link →
   architecture diagram (client ↔ REST ↔ SQLite) → Highlights linking to
   PERFORMANCE.md / API.md / Math section → run instructions.
2. `docs/ARCHITECTURE.md` with the diagram and key decisions.
3. Finalize `DEVELOPMENT.md`: which agentic harness, 3–4 concrete
   delegations, one case where the AI was wrong and how you caught it
   (judgment, not dependence). The JD explicitly asks for this; almost no
   other applicant will address it.
4. Deploy (Render/Fly/Railway free tier), pin the repo, record the GIF.

## Milestone 8 — Optional stretch (only if time remains)

- Unity/C# port of the client → claims the C# bonus line.
- WebSocket live event ("2× sun weekend") pushed from server.
- A second leaderboard scope (weekly, reset by server cron).

---

## Resume bullets (fill in YOUR measured numbers)

- Built a browser-playable lane-defense game in TypeScript on a hand-rolled
  canvas engine (object pooling, vector math, intercept targeting), backed by
  a RESTful live-service API (guest auth, versioned cloud saves, anti-cheat
  leaderboard, remote config, daily rewards).
- Profiled and optimized performance: cut cold-start **TBD%** and stress-test
  p95 frame time **TBD→TBD ms** via object pooling, zero per-frame
  allocation, and critical-path load ordering — documented before/after.
- Shipped with CI (typecheck/lint/tests), unit-tested game logic, and API
  docs; drove development with an agentic AI coding harness, reviewing and
  validating all generated code.

## Priority order under time pressure

1. M1 playable game → 2. M5 performance study → 3. M3+M4 live backend →
4. M2 math + DEVELOPMENT.md → 5. M6–M7 polish. A weekend version =
M1 + pooling toggle + measured PERFORMANCE.md + hosted leaderboard.
