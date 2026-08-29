# Development Log — Agentic AI Workflow

This project is developed with an agentic AI coding harness (Claude Code /
Claude agent). This log records **what was delegated, what was reviewed, and
what was rejected** — the point is demonstrating judgment while using the
tools, not outsourcing it.

> Keep this honest and specific. Each entry: what the agent did, how I
> verified it, what I changed.

## Entry 1 — Plan authoring & critique (2026-08-29)

- **Delegated:** drafting the milestone plan from the job description.
- **Reviewed/rejected:** the first draft made Unity/C# the primary stack and
  put the performance pass *before* client↔server integration. Rejected both:
  a browser build is directly demoable and verifiable, and profiling before
  integration would miss network-on-critical-path load time. It also included
  example perf numbers that could be mistaken for measurements — replaced
  with `TBD` + an explicit "never publish unmeasured numbers" rule.

## Entry 2 — Live-service backend scaffold (2026-08-29)

- **Delegated:** Express + SQLite backend — guest auth (hand-rolled HMAC
  tokens), versioned cloud saves, leaderboard with anti-cheat bounds,
  token-bucket rate limiting, remote config, UTC-day daily rewards — plus the
  11 vitest/supertest tests.
- **Verified:** ran the test suite (11/11) and a full curl smoke pass:
  auth → submit → cheat attempt (422 ✓) → save → hydrate → daily claim →
  repeat claim (409 ✓) → leaderboard → config.
- **Notes to review next session:** rate-limit buckets are in-memory (fine
  single-node; document Redis for scale); `SESSION_SECRET` must be set in
  deploy or tokens invalidate on restart (it currently randomizes).

## Entry 3 — Game client (2026-08-29)

- **Delegated:** canvas engine (fixed-timestep loop with p95 ring buffer,
  generic free-list `ObjectPool`, intercept/easing/collision math) and the
  lane-defense world (grid, waves, four towers, three enemy kinds, sun
  economy), plus stress/pool query flags for the perf study.
- **Verified:** `tsc --noEmit` clean; production build 7.5 kB gzip; played a
  full match in the browser (placement, shooting, mortar leading, defeat +
  victory paths, score submit landing on the live leaderboard).
- **To scrutinize:** `rowHasEnemyAhead`/`nearestEnemy` iterate all enemies per
  tower per frame — fine at current counts (overlay shows 60fps in stress),
  but worth per-row enemy buckets if tower counts grow. Measure first.

## Template for future entries

```
## Entry N — <what> (<date>)
- Delegated: …
- Verified: … (command/test/observation)
- Rejected/changed: … and why
```
