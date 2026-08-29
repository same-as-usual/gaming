import { circlesOverlap, interceptPoint } from "../engine/math.js";
import { ObjectPool } from "../engine/pool.js";
import {
  CELL_H, CELL_W, COLS, ENEMIES, GRID_X, GRID_Y, PROJECTILE, ROWS, TOWERS,
  VICTORY_BONUS, WAVE_CLEAR_BONUS,
  type EnemyKind, type GameConfig, type TowerKind,
} from "./config.js";

// ---- Entity shapes (flat fields, pooled, no per-frame allocation) ----------
export interface Enemy {
  active: boolean;
  kind: EnemyKind;
  x: number; y: number;
  row: number;
  hp: number; maxHp: number;
  speed: number;
  attacking: boolean;
  hitFlash: number;
}

export interface Projectile {
  active: boolean;
  kind: "pea" | "shell";
  x: number; y: number;
  vx: number; vy: number;
  damage: number;
  /** shell arc: parametric progress + peak height for a fake-z parabola */
  t: number; flight: number; arcH: number;
}

export interface Tower {
  active: boolean;
  kind: TowerKind;
  col: number; row: number;
  hp: number; maxHp: number;
  cooldown: number;
  placedAt: number; // world time, for easeOutBack pop
}

export interface SunMote {
  active: boolean;
  x: number; y: number;
  vx: number; vy: number;
  value: number;
  collecting: boolean;
}

export type Phase = "playing" | "victory" | "defeat";

export function cellCenterX(col: number): number { return GRID_X + col * CELL_W + CELL_W / 2; }
export function cellCenterY(row: number): number { return GRID_Y + row * CELL_H + CELL_H / 2; }

const aim = { x: 0, y: 0 }; // scratch for interceptPoint — reused, never allocated

export class World {
  readonly enemies: ObjectPool<Enemy>;
  readonly projectiles: ObjectPool<Projectile>;
  readonly motes: ObjectPool<SunMote>;
  /** Grid as a 2D array: O(1) placement + row-bucketed combat (no O(n²) pair scan). */
  readonly grid: (Tower | null)[][];
  readonly towers: Tower[] = [];

  sun: number;
  score = 0;
  time = 0;
  wave = 0;
  phase: Phase = "playing";
  enemiesToSpawn = 0;
  aliveEnemies = 0;
  private spawnTimer = 0;
  private trickleTimer = 0;
  private interWaveTimer = 3;
  readonly stress: boolean;

  constructor(readonly config: GameConfig, opts: { stress?: boolean; pooling?: boolean } = {}) {
    const pooling = opts.pooling ?? true;
    this.stress = opts.stress ?? false;
    this.enemies = new ObjectPool<Enemy>(
      () => ({ active: false, kind: "walker", x: 0, y: 0, row: 0, hp: 0, maxHp: 0, speed: 0, attacking: false, hitFlash: 0 }),
      pooling ? 64 : 0, pooling,
    );
    this.projectiles = new ObjectPool<Projectile>(
      () => ({ active: false, kind: "pea", x: 0, y: 0, vx: 0, vy: 0, damage: 0, t: 0, flight: 0, arcH: 0 }),
      pooling ? 128 : 0, pooling,
    );
    this.motes = new ObjectPool<SunMote>(
      () => ({ active: false, x: 0, y: 0, vx: 0, vy: 0, value: 0, collecting: false }),
      pooling ? 32 : 0, pooling,
    );
    this.grid = Array.from({ length: ROWS }, () => Array<Tower | null>(COLS).fill(null));
    this.sun = config.startingSun;
    if (this.stress) this.setupStress();
  }

  // ---- Player actions ------------------------------------------------------
  canAfford(kind: TowerKind): boolean { return this.sun >= TOWERS[kind].cost; }

  placeTower(kind: TowerKind, col: number, row: number): boolean {
    if (this.phase !== "playing") return false;
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return false;
    if (this.grid[row]![col] !== null || !this.canAfford(kind)) return false;
    const spec = TOWERS[kind];
    const tower: Tower = {
      active: true, kind, col, row,
      hp: spec.hp, maxHp: spec.hp, cooldown: spec.cooldownS * 0.5,
      placedAt: this.time,
    };
    this.grid[row]![col] = tower;
    this.towers.push(tower);
    this.sun -= spec.cost;
    return true;
  }

  // ---- Simulation ----------------------------------------------------------
  update(dt: number): void {
    if (this.phase !== "playing") return;
    this.time += dt;
    this.updateEconomy(dt);
    this.updateWaves(dt);
    this.updateTowers(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateMotes(dt);
  }

  private updateEconomy(dt: number): void {
    this.trickleTimer += dt;
    const interval = this.config.sunTrickleIntervalMs / 1000;
    if (this.trickleTimer >= interval) {
      this.trickleTimer -= interval;
      this.spawnMote(
        GRID_X + Math.random() * (COLS * CELL_W),
        GRID_Y - 30,
        this.config.sunTrickleAmount,
      );
    }
  }

  private updateWaves(dt: number): void {
    if (this.stress) {
      // Stress mode: constant horde for performance measurement.
      if (this.enemies.countActive() < 300) this.spawnEnemy(this.randomEnemyKind(6));
      return;
    }
    if (this.enemiesToSpawn === 0 && this.aliveEnemies === 0) {
      if (this.wave >= this.config.waveCount) {
        this.score += VICTORY_BONUS;
        this.phase = "victory";
        return;
      }
      this.interWaveTimer -= dt;
      if (this.interWaveTimer <= 0) {
        this.wave++;
        if (this.wave > 1) this.score += WAVE_CLEAR_BONUS;
        this.enemiesToSpawn = Math.round(
          (3 + this.wave * 2) * this.config.difficultyMultiplier,
        );
        this.interWaveTimer = 5;
        this.spawnTimer = 0;
      }
      return;
    }
    if (this.enemiesToSpawn > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = (this.config.spawnIntervalMs / 1000) / Math.sqrt(this.wave);
        this.enemiesToSpawn--;
        this.spawnEnemy(this.randomEnemyKind(this.wave));
      }
    }
  }

  private randomEnemyKind(wave: number): EnemyKind {
    const r = Math.random();
    if (wave >= 4 && r < 0.15 + wave * 0.02) return "brute";
    if (wave >= 2 && r < 0.45) return "runner";
    return "walker";
  }

  private spawnEnemy(kind: EnemyKind): void {
    const spec = ENEMIES[kind];
    const e = this.enemies.acquire();
    e.kind = kind;
    e.row = Math.floor(Math.random() * ROWS);
    e.x = GRID_X + COLS * CELL_W + 30 + Math.random() * 40;
    e.y = cellCenterY(e.row);
    e.hp = e.maxHp = spec.hp * this.config.difficultyMultiplier;
    e.speed = spec.speed;
    e.attacking = false;
    e.hitFlash = 0;
    this.aliveEnemies++;
  }

  private updateTowers(dt: number): void {
    for (let i = 0; i < this.towers.length; i++) {
      const t = this.towers[i]!;
      if (!t.active) continue;
      t.cooldown -= dt;
      if (t.cooldown > 0) continue;
      const spec = TOWERS[t.kind];
      switch (t.kind) {
        case "shooter": {
          if (this.rowHasEnemyAhead(t.row, cellCenterX(t.col))) {
            t.cooldown = spec.cooldownS;
            const p = this.projectiles.acquire();
            p.kind = "pea";
            p.x = cellCenterX(t.col) + 18;
            p.y = cellCenterY(t.row) - 10;
            p.vx = PROJECTILE.pea.speed;
            p.vy = 0;
            p.damage = PROJECTILE.pea.damage;
          }
          break;
        }
        case "generator": {
          t.cooldown = spec.cooldownS;
          this.spawnMote(cellCenterX(t.col), cellCenterY(t.row) - 14, 25);
          break;
        }
        case "mortar": {
          const target = this.nearestEnemy(cellCenterX(t.col), cellCenterY(t.row));
          if (target) {
            t.cooldown = spec.cooldownS;
            // Intercept math: lead the moving target (see engine/math.ts).
            interceptPoint(
              cellCenterX(t.col), cellCenterY(t.row),
              target.x, target.y, -target.speed, 0,
              PROJECTILE.shell.speed, aim,
            );
            const p = this.projectiles.acquire();
            p.kind = "shell";
            p.x = cellCenterX(t.col);
            p.y = cellCenterY(t.row) - 16;
            const dx = aim.x - p.x;
            const dy = aim.y - p.y;
            const d = Math.hypot(dx, dy) || 1;
            p.vx = (dx / d) * PROJECTILE.shell.speed;
            p.vy = (dy / d) * PROJECTILE.shell.speed;
            p.damage = PROJECTILE.shell.damage;
            p.t = 0;
            p.flight = d / PROJECTILE.shell.speed;
            p.arcH = Math.min(70, d * 0.25);
          }
          break;
        }
        case "wall":
          break;
      }
    }
  }

  private rowHasEnemyAhead(row: number, x: number): boolean {
    let found = false;
    this.enemies.forEachActive((e) => {
      if (!found && e.row === row && e.x > x) found = true;
    });
    return found;
  }

  private nearestEnemy(x: number, y: number): Enemy | null {
    let best: Enemy | null = null;
    let bestD = Infinity;
    this.enemies.forEachActive((e) => {
      const dx = e.x - x;
      const dy = e.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = e; }
    });
    return best;
  }

  private updateEnemies(dt: number): void {
    this.enemies.forEachActive((e) => {
      e.hitFlash = Math.max(0, e.hitFlash - dt * 4);
      // Row-bucketed tower collision: only check the cell directly ahead — O(1).
      const col = Math.floor((e.x - ENEMIES[e.kind].radius - GRID_X) / CELL_W);
      const tower = col >= 0 && col < COLS ? this.grid[e.row]![col] : null;
      if (tower && tower.active && cellCenterX(tower.col) + 24 >= e.x - ENEMIES[e.kind].radius) {
        e.attacking = true;
        tower.hp -= ENEMIES[e.kind].dps * dt;
        if (tower.hp <= 0) this.destroyTower(tower);
      } else {
        e.attacking = false;
        e.x -= e.speed * dt;
      }
      if (e.x < GRID_X - 20) {
        if (this.stress) { this.killEnemy(e, false); }
        else this.phase = "defeat";
      }
    });
  }

  private destroyTower(tower: Tower): void {
    tower.active = false;
    this.grid[tower.row]![tower.col] = null;
    const idx = this.towers.indexOf(tower);
    if (idx >= 0) this.towers.splice(idx, 1);
  }

  private updateProjectiles(dt: number): void {
    const right = GRID_X + COLS * CELL_W + 90;
    this.projectiles.forEachActive((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "shell") p.t += dt;
      if (p.x > right || p.x < 0 || p.y < 0 || p.y > 600) {
        this.projectiles.release(p);
        return;
      }
      // Squared-distance circle overlap (engine/math.ts) — no physics engine.
      const pr = p.kind === "pea" ? PROJECTILE.pea.radius : PROJECTILE.shell.radius;
      let hit: Enemy | null = null;
      this.enemies.forEachActive((e) => {
        if (!hit && circlesOverlap(p.x, p.y, pr, e.x, e.y, ENEMIES[e.kind].radius)) hit = e;
      });
      if (hit) {
        if (p.kind === "shell") {
          // Splash damage.
          const splash = PROJECTILE.shell.splash;
          this.enemies.forEachActive((e) => {
            if (circlesOverlap(p.x, p.y, splash, e.x, e.y, ENEMIES[e.kind].radius)) {
              this.damageEnemy(e, p.damage);
            }
          });
        } else {
          this.damageEnemy(hit, p.damage);
        }
        this.projectiles.release(p);
      }
    });
  }

  private damageEnemy(e: Enemy, dmg: number): void {
    e.hp -= dmg;
    e.hitFlash = 1;
    if (e.hp <= 0) this.killEnemy(e, true);
  }

  private killEnemy(e: Enemy, scored: boolean): void {
    if (scored) this.score += ENEMIES[e.kind].value;
    this.enemies.release(e);
    this.aliveEnemies = Math.max(0, this.aliveEnemies - 1);
  }

  private spawnMote(x: number, y: number, value: number): void {
    const m = this.motes.acquire();
    m.x = x; m.y = y;
    m.vx = 0; m.vy = 0;
    m.value = value;
    m.collecting = false;
  }

  private updateMotes(dt: number): void {
    this.motes.forEachActive((m) => {
      if (!m.collecting) {
        // Bob gently for 1.2s, then fly to the counter.
        m.vy += dt;
        if (m.vy > 1.2) m.collecting = true;
      } else {
        // Critically-damped-spring-flavored pull toward the HUD sun counter.
        const tx = 86, ty = 24;
        m.vx += (tx - m.x) * 14 * dt;
        m.vy = 0;
        m.x += m.vx * dt;
        m.y += (ty - m.y) * 6 * dt;
        if (Math.abs(m.x - tx) < 12 && Math.abs(m.y - ty) < 12) {
          this.sun += m.value;
          this.motes.release(m);
        }
      }
    });
  }

  private setupStress(): void {
    // Fill the grid with shooters + mortars so projectiles saturate the scene.
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < 5; col++) {
        this.sun += 1000;
        this.placeTower(col % 3 === 2 ? "mortar" : "shooter", col, row);
      }
    }
    this.sun = 9999;
  }
}
