/** Local defaults — overridden at boot by GET /v1/config/remote (live tuning). */
export interface GameConfig {
  waveCount: number;
  difficultyMultiplier: number;
  spawnIntervalMs: number;
  startingSun: number;
  sunTrickleAmount: number;
  sunTrickleIntervalMs: number;
  dailyRewardSun: number;
  eventBanner: string;
}

export const DEFAULT_CONFIG: GameConfig = {
  waveCount: 8,
  difficultyMultiplier: 1.0,
  spawnIntervalMs: 2200,
  startingSun: 150,
  sunTrickleAmount: 25,
  sunTrickleIntervalMs: 4000,
  dailyRewardSun: 200,
  eventBanner: "",
};

// ---- Grid ------------------------------------------------------------------
export const COLS = 9;
export const ROWS = 5;
export const CELL_W = 96;
export const CELL_H = 86;
export const GRID_X = 48;
export const GRID_Y = 84;
export const CANVAS_W = 960;
export const CANVAS_H = 540;

// ---- Towers ----------------------------------------------------------------
export type TowerKind = "shooter" | "generator" | "wall" | "mortar";

export interface TowerSpec {
  kind: TowerKind;
  label: string;
  cost: number;
  hp: number;
  cooldownS: number;
  color: string;
}

export const TOWERS: Record<TowerKind, TowerSpec> = {
  shooter:   { kind: "shooter",   label: "Shooter",   cost: 100, hp: 120, cooldownS: 1.1, color: "#4cc26b" },
  generator: { kind: "generator", label: "Generator", cost: 50,  hp: 90,  cooldownS: 5.0, color: "#e8b93c" },
  wall:      { kind: "wall",      label: "Wall",      cost: 50,  hp: 500, cooldownS: 0,   color: "#8a7f70" },
  mortar:    { kind: "mortar",    label: "Mortar",    cost: 150, hp: 110, cooldownS: 2.6, color: "#5a8fd6" },
};

export const PROJECTILE = {
  pea:   { speed: 420, damage: 26, radius: 7 },
  shell: { speed: 300, damage: 42, radius: 9, splash: 62 },
};

// ---- Enemies ---------------------------------------------------------------
export type EnemyKind = "walker" | "runner" | "brute";

export interface EnemySpec {
  kind: EnemyKind;
  hp: number;
  speed: number; // px/s leftward
  dps: number;   // damage per second vs towers
  radius: number;
  value: number; // score on kill
  color: string;
}

export const ENEMIES: Record<EnemyKind, EnemySpec> = {
  walker: { kind: "walker", hp: 110, speed: 22, dps: 30, radius: 20, value: 10, color: "#c05fd8" },
  runner: { kind: "runner", hp: 65,  speed: 46, dps: 22, radius: 16, value: 15, color: "#e2703a" },
  brute:  { kind: "brute",  hp: 340, speed: 13, dps: 55, radius: 26, value: 40, color: "#b03a48" },
};

export const WAVE_CLEAR_BONUS = 50;
export const VICTORY_BONUS = 200;
