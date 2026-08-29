import { easeOutBack } from "../engine/math.js";
import type { FrameStats } from "../engine/loop.js";
import {
  CANVAS_H, CANVAS_W, CELL_H, CELL_W, COLS, ENEMIES, GRID_X, GRID_Y, ROWS, TOWERS,
} from "./config.js";
import { cellCenterX, cellCenterY, type World } from "./world.js";

/**
 * Canvas renderer. All drawing is retained-state-free immediate mode; no
 * allocation in the frame path (gradients for the static background are
 * cached once).
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private sky: CanvasGradient;
  hoverCol = -1;
  hoverRow = -1;
  selected: keyof typeof TOWERS | null = null;
  showPerf = true;

  constructor(readonly canvas: HTMLCanvasElement) {
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    this.ctx = canvas.getContext("2d")!;
    this.sky = this.makeSky();
  }

  private makeSky(): CanvasGradient {
    const g = this.ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    g.addColorStop(0, "#182338");
    g.addColorStop(0.55, "#2a3a55");
    g.addColorStop(1, "#31473f");
    return g;
  }

  draw(world: World, stats: FrameStats): void {
    const ctx = this.ctx;
    ctx.fillStyle = this.sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    this.drawParallax(world.time);
    this.drawGrid();
    this.drawHover(world);
    this.drawTowers(world);
    this.drawEnemies(world);
    this.drawProjectiles(world);
    this.drawMotes(world);
    if (this.showPerf) this.drawPerf(world, stats);
  }

  /** Depth-scaled parallax layers — far layers scroll slower (2.5D depth cue). */
  private drawParallax(time: number): void {
    const ctx = this.ctx;
    const layers = [
      { speed: 4, base: 70, amp: 18, color: "rgba(70, 95, 140, 0.5)", step: 140 },
      { speed: 9, base: 56, amp: 26, color: "rgba(52, 76, 112, 0.6)", step: 110 },
    ];
    for (const l of layers) {
      ctx.fillStyle = l.color;
      ctx.beginPath();
      ctx.moveTo(0, GRID_Y);
      const off = (time * l.speed) % l.step;
      for (let x = -l.step; x <= CANVAS_W + l.step; x += l.step) {
        const px = x - off;
        ctx.lineTo(px + l.step / 2, GRID_Y - l.base - l.amp * Math.sin((x / l.step) * 2.1));
        ctx.lineTo(px + l.step, GRID_Y);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawGrid(): void {
    const ctx = this.ctx;
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const even = (row + col) % 2 === 0;
        ctx.fillStyle = even ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.08)";
        ctx.fillRect(GRID_X + col * CELL_W, GRID_Y + row * CELL_H, CELL_W, CELL_H);
      }
    }
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.strokeRect(GRID_X, GRID_Y, COLS * CELL_W, ROWS * CELL_H);
  }

  private drawHover(world: World): void {
    if (this.hoverCol < 0 || this.hoverRow < 0 || !this.selected) return;
    const free = world.grid[this.hoverRow]?.[this.hoverCol] === null;
    const afford = world.canAfford(this.selected);
    this.ctx.fillStyle = free && afford ? "rgba(120,220,140,0.25)" : "rgba(220,90,90,0.25)";
    this.ctx.fillRect(
      GRID_X + this.hoverCol * CELL_W, GRID_Y + this.hoverRow * CELL_H, CELL_W, CELL_H,
    );
  }

  private drawTowers(world: World): void {
    const ctx = this.ctx;
    for (const t of world.towers) {
      const spec = TOWERS[t.kind];
      const x = cellCenterX(t.col);
      const y = cellCenterY(t.row);
      // easeOutBack "pop" on placement (engine/math.ts).
      const age = Math.min(1, (world.time - t.placedAt) / 0.35);
      const scale = easeOutBack(age);
      const s = 30 * scale;
      ctx.fillStyle = spec.color;
      ctx.beginPath();
      if (t.kind === "wall") {
        ctx.rect(x - s * 0.9, y - s, s * 1.8, s * 2);
      } else {
        ctx.arc(x, y, s, 0, Math.PI * 2);
      }
      ctx.fill();
      if (t.kind === "shooter") {
        ctx.fillStyle = "#2c7a44";
        ctx.fillRect(x + s * 0.4, y - 14 * scale, 18 * scale, 10 * scale);
      } else if (t.kind === "mortar") {
        ctx.strokeStyle = "#31578a";
        ctx.lineWidth = 6 * scale;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 16 * scale, y - 22 * scale);
        ctx.stroke();
      } else if (t.kind === "generator") {
        ctx.fillStyle = "#fff3c4";
        ctx.beginPath();
        ctx.arc(x, y, s * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      // HP bar when damaged.
      if (t.hp < t.maxHp) this.hpBar(x, y - 44, 44, t.hp / t.maxHp);
    }
  }

  private drawEnemies(world: World): void {
    const ctx = this.ctx;
    world.enemies.forEachActive((e) => {
      const spec = ENEMIES[e.kind];
      const wobble = e.attacking ? 0 : Math.sin(world.time * 9 + e.y) * 2.5;
      ctx.fillStyle = e.hitFlash > 0 ? "#ffffff" : spec.color;
      ctx.beginPath();
      ctx.arc(e.x, e.y + wobble, spec.radius, 0, Math.PI * 2);
      ctx.fill();
      // Eyes, looking left.
      ctx.fillStyle = "#1c1c28";
      ctx.beginPath();
      ctx.arc(e.x - spec.radius * 0.45, e.y + wobble - spec.radius * 0.25, spec.radius * 0.16, 0, Math.PI * 2);
      ctx.arc(e.x - spec.radius * 0.05, e.y + wobble - spec.radius * 0.25, spec.radius * 0.16, 0, Math.PI * 2);
      ctx.fill();
      if (e.hp < e.maxHp) this.hpBar(e.x, e.y - spec.radius - 12, spec.radius * 2, e.hp / e.maxHp);
    });
  }

  private drawProjectiles(world: World): void {
    const ctx = this.ctx;
    world.projectiles.forEachActive((p) => {
      if (p.kind === "pea") {
        ctx.fillStyle = "#9bec7f";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Fake-z parabola: h = 4H·u(1-u), u = t/flight — reads as an arc.
        const u = Math.min(1, p.t / Math.max(p.flight, 0.001));
        const lift = 4 * p.arcH * u * (1 - u);
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 6, 8, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#cfe0f5";
        ctx.beginPath();
        ctx.arc(p.x, p.y - lift, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  private drawMotes(world: World): void {
    const ctx = this.ctx;
    world.motes.forEachActive((m) => {
      ctx.fillStyle = "#ffd94d";
      ctx.beginPath();
      ctx.arc(m.x, m.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff3b0";
      ctx.beginPath();
      ctx.arc(m.x, m.y, 6, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  private hpBar(cx: number, y: number, w: number, frac: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(cx - w / 2, y, w, 5);
    ctx.fillStyle = frac > 0.4 ? "#6fdc7f" : "#e2703a";
    ctx.fillRect(cx - w / 2, y, w * Math.max(0, frac), 5);
  }

  private drawPerf(world: World, stats: FrameStats): void {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(CANVAS_W - 232, 8, 224, 92);
    ctx.fillStyle = stats.avgMs > 16.7 ? "#ff9d76" : "#9bec7f";
    ctx.font = "12px monospace";
    ctx.textAlign = "left";
    ctx.fillText(`fps ${stats.fps.toFixed(0)}  avg ${stats.avgMs.toFixed(2)}ms  p95 ${stats.p95Ms.toFixed(2)}ms`, CANVAS_W - 222, 26);
    ctx.fillStyle = "#cfe0f5";
    ctx.fillText(`enemies     ${world.enemies.countActive()}`, CANVAS_W - 222, 44);
    ctx.fillText(`projectiles ${world.projectiles.countActive()}`, CANVAS_W - 222, 58);
    const pools = [world.enemies, world.projectiles, world.motes];
    const alloc = pools.reduce((n, p) => n + p.allocations, 0);
    const reuse = pools.reduce((n, p) => n + p.reuses, 0);
    ctx.fillText(`pool alloc  ${alloc}`, CANVAS_W - 222, 76);
    ctx.fillText(`pool reuse  ${reuse}`, CANVAS_W - 222, 90);
  }
}
