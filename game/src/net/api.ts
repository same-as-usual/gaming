/**
 * Typed client for the live-service REST API (same origin — the server
 * statically serves this build). Timeout via AbortController + one retry
 * with backoff. All calls are off the critical rendering path.
 */
const TOKEN_KEY = "ld_token";

export interface LeaderboardEntry {
  rank: number;
  name: string;
  playerId: string;
  score: number;
  at: number;
}

export interface Me {
  playerId: string;
  name: string;
  bestScore: number;
  save: { version: number; data: Record<string, unknown>; updatedAt: number } | null;
}

async function req<T>(
  method: string,
  path: string,
  body?: unknown,
  retries = 1,
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`/v1${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      throw new ApiError(401, "unauthorized");
    }
    const json = (await res.json()) as T & { error?: { code: string; message: string } };
    if (!res.ok) throw new ApiError(res.status, json.error?.code ?? "error", json);
    return json;
  } catch (err) {
    if (retries > 0 && !(err instanceof ApiError)) {
      await new Promise((r) => setTimeout(r, 400));
      return req<T>(method, path, body, retries - 1);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly body?: unknown,
  ) {
    super(code);
  }
}

export async function ensureAuth(): Promise<void> {
  if (localStorage.getItem(TOKEN_KEY)) return;
  const res = await req<{ token: string }>("POST", "/auth/guest");
  localStorage.setItem(TOKEN_KEY, res.token);
}

export function getMe(): Promise<Me> {
  return req<Me>("GET", "/player/me");
}

export function saveProgress(version: number, data: Record<string, unknown>) {
  return req<{ ok: boolean; version: number }>("PUT", "/player/save", { version, data });
}

export function getLeaderboard(limit = 10): Promise<{ entries: LeaderboardEntry[] }> {
  return req("GET", `/leaderboard?limit=${limit}`);
}

export function submitScore(score: number, durationMs: number) {
  return req<{ ok: boolean; rank: number }>("POST", "/leaderboard/submit", {
    score: Math.round(score),
    durationMs: Math.round(durationMs),
  });
}

export function getRemoteConfig(): Promise<{ config: Record<string, unknown> }> {
  return req("GET", "/config/remote");
}

export function claimDaily(): Promise<{ ok: boolean; reward: { sun: number } }> {
  return req("POST", "/rewards/daily/claim");
}
