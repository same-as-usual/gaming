# Performance Case Study

> **Rule zero: every number in this document must be measured, not estimated.**
> Placeholders below are `TBD` until measured on real hardware. Never copy a
> `TBD` row onto a resume.

## Why this document exists

Live mobile games live or die on **load time** and **frame rate**. This
project was architected for performance from the start, and this document
shows the wins are *measured*, not asserted.

## Instrumentation (already built in)

| Tool | Where | What it measures |
|---|---|---|
| In-game overlay (`p` to toggle) | `game/src/game/render.ts: drawPerf` | fps, avg & **p95** frame time (120-frame ring buffer), live entity counts, pool alloc/reuse counters |
| Cold-start timer | `game/src/main.ts: markInteractive` | script-eval start → menu interactive (console `[perf]` line) |
| `?stress=1` | `game/src/game/world.ts: setupStress` | Constant ~300-enemy horde + saturated projectiles |
| `?pool=0` | `game/src/engine/pool.ts` | Disables object reuse → every spawn allocates (GC comparison) |

## Measurement protocol

1. Build production: `cd game && npm run build`; serve via the server.
2. Chrome, clean profile, **6× CPU throttle** (DevTools → Performance) to
   approximate a mid-range phone.
3. **Frame rate:** open `/?stress=1&pool=0`, wait 30s for steady state, record
   overlay avg/p95 + a DevTools Performance trace (note GC ticks). Repeat with
   `/?stress=1` (pooling on).
4. **Allocation:** DevTools → Memory → Allocation sampling, 30s in stress
   mode, both pool settings.
5. **Cold start:** DevTools → Network "Fast 3G" + cache disabled; reload;
   record the `[perf] boot → interactive` console line and the Performance
   trace's LCP. 5 runs, report median.

## Results

### Frame rate (stress mode, 6× CPU throttle)

| Configuration | avg ms | p95 ms | GC pauses / 30s |
|---|---|---|---|
| Pooling **off** (`?pool=0`) | TBD | TBD | TBD |
| Pooling **on** (default) | TBD | TBD | TBD |

### Allocation (30s stress)

| Configuration | JS heap allocated | Pool allocs | Pool reuses |
|---|---|---|---|
| Pooling off | TBD | (overlay) | 0 |
| Pooling on | TBD | (overlay) | (overlay) |

### Cold start (Fast 3G, cold cache, median of 5)

| Metric | Value |
|---|---|
| boot → interactive | TBD |
| Total transfer | 8.8 kB gzip (measured: 7.49 kB JS + 1.33 kB HTML) |

## What was done by design (verify each with the protocol above)

- **Object pooling** (`engine/pool.ts`): free-list pools for enemies,
  projectiles, sun motes; prewarmed; zero `new` in the frame path.
- **Fixed timestep** (`engine/loop.ts`): simulation at 60 Hz decoupled from
  render; frame-time clamp prevents spiral-of-death.
- **No O(n²) scans**: enemy↔tower collision checks only the one grid cell
  ahead of each enemy (row bucketing); projectile↔enemy uses squared-distance
  circle tests (no sqrt, no physics engine).
- **Zero-dependency client**: 7.5 kB gzip JS bundle — load time is dominated
  by nothing.
- **Network off the critical path**: menu renders before auth/config/save
  resolve; API calls have timeouts and never block a frame.
- **Cached gradients / immediate-mode canvas**: background gradient built
  once, not per frame.
