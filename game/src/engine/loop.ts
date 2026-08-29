/**
 * Fixed-timestep game loop (simulation at 60Hz, render every animation frame)
 * with frame-time instrumentation: avg / p95 over a ring buffer, for the
 * performance overlay and docs/PERFORMANCE.md measurements.
 */
export interface FrameStats {
  fps: number;
  avgMs: number;
  p95Ms: number;
}

const STEP = 1 / 60;
const RING = 120;

export class GameLoop {
  private acc = 0;
  private last = 0;
  private raf = 0;
  private readonly frameTimes = new Float64Array(RING);
  private frameIdx = 0;
  private frameCount = 0;
  private readonly sorted: number[] = [];
  running = false;

  constructor(
    private readonly update: (dt: number) => void,
    private readonly render: (alpha: number) => void,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const frameMs = now - this.last;
      this.last = now;
      this.frameTimes[this.frameIdx] = frameMs;
      this.frameIdx = (this.frameIdx + 1) % RING;
      this.frameCount++;

      // Clamp to avoid spiral-of-death after a tab switch.
      this.acc += Math.min(frameMs / 1000, 0.25);
      while (this.acc >= STEP) {
        this.update(STEP);
        this.acc -= STEP;
      }
      this.render(this.acc / STEP);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  stats(): FrameStats {
    const n = Math.min(this.frameCount, RING);
    if (n === 0) return { fps: 0, avgMs: 0, p95Ms: 0 };
    let sum = 0;
    this.sorted.length = 0;
    for (let i = 0; i < n; i++) {
      const v = this.frameTimes[i]!;
      sum += v;
      this.sorted.push(v);
    }
    this.sorted.sort((a, b) => a - b);
    const avg = sum / n;
    const p95 = this.sorted[Math.min(n - 1, Math.floor(n * 0.95))]!;
    return { fps: avg > 0 ? 1000 / avg : 0, avgMs: avg, p95Ms: p95 };
  }
}
