import { GameLoop } from "./engine/loop.js";
import {
  CANVAS_H, CANVAS_W, CELL_H, CELL_W, COLS, DEFAULT_CONFIG, GRID_X, GRID_Y, ROWS, TOWERS,
  type GameConfig, type TowerKind,
} from "./game/config.js";
import { Renderer } from "./game/render.js";
import { World } from "./game/world.js";
import * as api from "./net/api.js";

// ---- Cold-start instrumentation (docs/PERFORMANCE.md) ----------------------
const bootStart = performance.now();
function markInteractive(): void {
  const ms = performance.now() - bootStart;
  console.log(`[perf] boot → interactive: ${ms.toFixed(1)}ms (script eval start → menu shown)`);
}

// ---- Query flags for the performance study ---------------------------------
const params = new URLSearchParams(location.search);
const STRESS = params.get("stress") === "1";
const POOLING = params.get("pool") !== "0";

// ---- DOM -------------------------------------------------------------------
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("game");
const menuEl = $("menu"), gameoverEl = $("gameover");
const sunEl = $("sun"), waveEl = $("wave"), towerbarEl = $("towerbar");
const lbEl = $("lb"), bannerEl = $("banner"), msgEl = $("msg");

const renderer = new Renderer(canvas);
let config: GameConfig = { ...DEFAULT_CONFIG };
let world: World | null = null;
let runStartMs = 0;
let saveVersion = 0;
let progress: { gamesPlayed: number; wavesClearedBest: number; bonusSun: number } = {
  gamesPlayed: 0, wavesClearedBest: 0, bonusSun: 0,
};

// ---- Tower bar -------------------------------------------------------------
let selected: TowerKind | null = null;
const cards = new Map<TowerKind, HTMLElement>();
for (const spec of Object.values(TOWERS)) {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `<b>${spec.label}</b>☀ ${spec.cost}`;
  card.addEventListener("click", () => {
    selected = selected === spec.kind ? null : spec.kind;
    renderer.selected = selected;
    for (const [kind, el] of cards) el.classList.toggle("sel", kind === selected);
  });
  towerbarEl.appendChild(card);
  cards.set(spec.kind, card);
}

// ---- Canvas input (mouse + touch) ------------------------------------------
function canvasCell(ev: { clientX: number; clientY: number }): { col: number; row: number } {
  const rect = canvas.getBoundingClientRect();
  const scaleX = CANVAS_W / rect.width;
  const scaleY = CANVAS_H / rect.height;
  const x = (ev.clientX - rect.left) * scaleX;
  const y = (ev.clientY - rect.top) * scaleY;
  return {
    col: Math.floor((x - GRID_X) / CELL_W),
    row: Math.floor((y - GRID_Y) / CELL_H),
  };
}

canvas.addEventListener("pointermove", (ev) => {
  const { col, row } = canvasCell(ev);
  renderer.hoverCol = col >= 0 && col < COLS ? col : -1;
  renderer.hoverRow = row >= 0 && row < ROWS ? row : -1;
});

canvas.addEventListener("pointerdown", (ev) => {
  if (!world || !selected) return;
  const { col, row } = canvasCell(ev);
  world.placeTower(selected, col, row);
});

window.addEventListener("keydown", (ev) => {
  if (ev.key === "p") renderer.showPerf = !renderer.showPerf;
});

// ---- Game loop -------------------------------------------------------------
const loop = new GameLoop(
  (dt) => {
    if (!world) return;
    world.update(dt);
    if (world.phase !== "playing") onGameOver(world);
  },
  () => {
    if (world) renderer.draw(world, loop.stats());
    updateHud();
  },
);

function updateHud(): void {
  if (!world) return;
  sunEl.textContent = `☀ ${Math.floor(world.sun)}`;
  waveEl.textContent = world.stress
    ? "STRESS MODE"
    : `Wave ${world.wave}/${world.config.waveCount} · Score ${world.score}`;
  for (const [kind, el] of cards) {
    el.classList.toggle("broke", !world.canAfford(kind));
  }
}

function startGame(): void {
  world = new World(config, { stress: STRESS, pooling: POOLING });
  world.sun += progress.bonusSun;
  progress.bonusSun = 0;
  runStartMs = performance.now();
  menuEl.classList.add("hidden");
  gameoverEl.classList.add("hidden");
  if (!loop.running) loop.start();
}

let gameOverHandled = false;
function onGameOver(w: World): void {
  if (gameOverHandled) return;
  gameOverHandled = true;
  const durationMs = performance.now() - runStartMs;
  $("go-title").textContent = w.phase === "victory" ? "Victory!" : "Defeat";
  $("go-score").textContent = `Score: ${w.score} · Waves cleared: ${Math.max(0, w.wave - (w.phase === "victory" ? 0 : 1))}`;
  $("go-rank").textContent = "Submitting score…";
  gameoverEl.classList.remove("hidden");

  // Live-service calls off the critical path — fire and update UI as they land.
  void (async () => {
    try {
      const res = await api.submitScore(w.score, durationMs);
      $("go-rank").textContent = `Global rank: #${res.rank}`;
    } catch (err) {
      $("go-rank").textContent = err instanceof api.ApiError && err.code === "implausible_score"
        ? "Score rejected by server validation"
        : "Offline — score not submitted";
    }
    progress.gamesPlayed++;
    progress.wavesClearedBest = Math.max(progress.wavesClearedBest, w.wave);
    try {
      saveVersion++;
      await api.saveProgress(saveVersion, progress);
    } catch { /* offline OK */ }
    void refreshLeaderboard();
  })();
}

// ---- Menu / live-service boot ----------------------------------------------
async function refreshLeaderboard(): Promise<void> {
  try {
    const { entries } = await api.getLeaderboard(10);
    lbEl.innerHTML = entries.length === 0 ? "<li>No scores yet — be first!</li>" : "";
    for (const e of entries) {
      const li = document.createElement("li");
      li.innerHTML = `<span>#${e.rank} ${e.name}</span><span>${e.score}</span>`;
      lbEl.appendChild(li);
    }
  } catch {
    lbEl.innerHTML = "<li>Leaderboard unavailable (offline)</li>";
  }
}

$("play").addEventListener("click", () => {
  gameOverHandled = false;
  startGame();
});
$("again").addEventListener("click", () => {
  gameOverHandled = false;
  startGame();
});
$("tomenu").addEventListener("click", () => {
  gameoverEl.classList.add("hidden");
  menuEl.classList.remove("hidden");
  world = null;
  void refreshLeaderboard();
});

$("daily").addEventListener("click", async () => {
  const btn = $<HTMLButtonElement>("daily");
  btn.disabled = true;
  try {
    const res = await api.claimDaily();
    progress.bonusSun += res.reward.sun;
    msgEl.textContent = `+${res.reward.sun} bonus ☀ for your next run!`;
  } catch (err) {
    msgEl.textContent = err instanceof api.ApiError && err.code === "already_claimed"
      ? "Already claimed today — come back tomorrow (UTC)."
      : "Could not claim (offline?)";
    btn.disabled = false;
  }
});

// Boot: show the menu immediately; resolve network in the background.
markInteractive();
if (STRESS) {
  startGame(); // straight into stress mode for measurements
}
void (async () => {
  try {
    await api.ensureAuth();
    const [{ config: remote }, me] = await Promise.all([api.getRemoteConfig(), api.getMe()]);
    config = { ...DEFAULT_CONFIG, ...(remote as Partial<GameConfig>) };
    bannerEl.textContent = config.eventBanner;
    if (me.save) {
      saveVersion = me.save.version;
      progress = { ...progress, ...(me.save.data as typeof progress) };
    }
    msgEl.textContent = `Welcome back, ${me.name}! Best score: ${me.bestScore}`;
  } catch {
    msgEl.textContent = "Playing offline — live features unavailable.";
  }
  void refreshLeaderboard();
})();
