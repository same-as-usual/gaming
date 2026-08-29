/** Vector + game math. Kept dependency-free and allocation-free in hot paths. */

export function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/** Circle overlap without sqrt — compare squared distances. */
export function circlesOverlap(
  ax: number, ay: number, ar: number,
  bx: number, by: number, br: number,
): boolean {
  const r = ar + br;
  return dist2(ax, ay, bx, by) <= r * r;
}

/**
 * Intercept targeting: given a shooter at (sx,sy), a target at (tx,ty) moving
 * with velocity (tvx,tvy), and a projectile speed s, find the aim point the
 * projectile must fly toward (straight line) to hit the moving target.
 *
 * Solve |T + V*t - S| = s*t for t:
 *   (V·V - s²)t² + 2(D·V)t + D·D = 0,  D = T - S
 * Take the smallest positive root; fall back to the target's current position
 * if no interception is possible (target faster than projectile, diverging).
 */
export function interceptPoint(
  sx: number, sy: number,
  tx: number, ty: number,
  tvx: number, tvy: number,
  speed: number,
  out: { x: number; y: number },
): void {
  const dx = tx - sx;
  const dy = ty - sy;
  const a = tvx * tvx + tvy * tvy - speed * speed;
  const b = 2 * (dx * tvx + dy * tvy);
  const c = dx * dx + dy * dy;
  let t = -1;
  if (Math.abs(a) < 1e-6) {
    if (Math.abs(b) > 1e-6) t = -c / b;
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      const t1 = (-b - sq) / (2 * a);
      const t2 = (-b + sq) / (2 * a);
      t = Math.min(t1, t2);
      if (t < 0) t = Math.max(t1, t2);
    }
  }
  if (t < 0 || !Number.isFinite(t)) {
    out.x = tx;
    out.y = ty;
  } else {
    out.x = tx + tvx * t;
    out.y = ty + tvy * t;
  }
}

/** easeOutBack — overshoots then settles; used for tower placement "pop". */
export function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

/**
 * Critically-damped spring step (no oscillation): position eases toward the
 * target with velocity state — used for coin fly-to-counter.
 * Returns new [pos, vel] via the passed state object.
 */
export function springStep(
  state: { p: number; v: number },
  target: number,
  omega: number,
  dt: number,
): void {
  // Closed-form critically damped spring: x(t) = (x0 + (v0 + w*x0)t) * e^(-wt)
  const x = state.p - target;
  const temp = (state.v + omega * x) * dt;
  const decay = Math.exp(-omega * dt);
  state.p = target + (x + temp) * decay;
  state.v = (state.v - omega * temp) * decay;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
