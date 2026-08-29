import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createDb } from "../src/db.js";

function makeApp(now?: () => number) {
  return createApp(createDb(":memory:"), now ? { now } : {});
}

async function guest(app: ReturnType<typeof makeApp>) {
  const res = await request(app).post("/v1/auth/guest").expect(201);
  return res.body as { playerId: string; name: string; token: string };
}

describe("auth", () => {
  it("creates a guest with a working token", async () => {
    const app = makeApp();
    const { token, name } = await guest(app);
    const me = await request(app)
      .get("/v1/player/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(me.body.name).toBe(name);
    expect(me.body.bestScore).toBe(0);
    expect(me.body.save).toBeNull();
  });

  it("rejects missing and tampered tokens", async () => {
    const app = makeApp();
    await request(app).get("/v1/player/me").expect(401);
    const { token } = await guest(app);
    await request(app)
      .get("/v1/player/me")
      .set("Authorization", `Bearer ${token}x`)
      .expect(401);
  });
});

describe("cloud save", () => {
  it("saves and hydrates", async () => {
    const app = makeApp();
    const { token } = await guest(app);
    await request(app)
      .put("/v1/player/save")
      .set("Authorization", `Bearer ${token}`)
      .send({ version: 1, data: { wavesCleared: 3 } })
      .expect(200);
    const me = await request(app)
      .get("/v1/player/me")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(me.body.save.version).toBe(1);
    expect(me.body.save.data.wavesCleared).toBe(3);
  });

  it("rejects stale versions with 409", async () => {
    const app = makeApp();
    const { token } = await guest(app);
    const put = (version: number) =>
      request(app)
        .put("/v1/player/save")
        .set("Authorization", `Bearer ${token}`)
        .send({ version, data: {} });
    await put(5).expect(200);
    const res = await put(3).expect(409);
    expect(res.body.serverVersion).toBe(5);
  });

  it("rejects malformed bodies with 400", async () => {
    const app = makeApp();
    const { token } = await guest(app);
    await request(app)
      .put("/v1/player/save")
      .set("Authorization", `Bearer ${token}`)
      .send({ version: "one", data: [] })
      .expect(400);
  });
});

describe("leaderboard", () => {
  it("accepts a plausible score and ranks it", async () => {
    const app = makeApp();
    const { token } = await guest(app);
    const res = await request(app)
      .post("/v1/leaderboard/submit")
      .set("Authorization", `Bearer ${token}`)
      .send({ score: 500, durationMs: 60_000 })
      .expect(201);
    expect(res.body.rank).toBe(1);
    const lb = await request(app).get("/v1/leaderboard").expect(200);
    expect(lb.body.entries).toHaveLength(1);
    expect(lb.body.entries[0].score).toBe(500);
  });

  it("rejects implausible scores (anti-cheat)", async () => {
    const app = makeApp();
    const { token } = await guest(app);
    // 100k points in 10 seconds — far above the max-points-per-second bound.
    await request(app)
      .post("/v1/leaderboard/submit")
      .set("Authorization", `Bearer ${token}`)
      .send({ score: 100_000, durationMs: 10_000 })
      .expect(422);
    // Impossibly short run.
    await request(app)
      .post("/v1/leaderboard/submit")
      .set("Authorization", `Bearer ${token}`)
      .send({ score: 10, durationMs: 1_000 })
      .expect(422);
  });

  it("rate-limits rapid submissions", async () => {
    const app = makeApp();
    const { token } = await guest(app);
    let limited = false;
    for (let i = 0; i < 8; i++) {
      const res = await request(app)
        .post("/v1/leaderboard/submit")
        .set("Authorization", `Bearer ${token}`)
        .send({ score: 100, durationMs: 60_000 });
      if (res.status === 429) limited = true;
    }
    expect(limited).toBe(true);
  });

  it("orders entries by score desc", async () => {
    const app = makeApp();
    const scores = [300, 900, 600];
    for (const score of scores) {
      const { token } = await guest(app);
      await request(app)
        .post("/v1/leaderboard/submit")
        .set("Authorization", `Bearer ${token}`)
        .send({ score, durationMs: 120_000 })
        .expect(201);
    }
    const lb = await request(app).get("/v1/leaderboard?limit=2").expect(200);
    expect(lb.body.entries.map((e: { score: number }) => e.score)).toEqual([900, 600]);
  });
});

describe("remote config", () => {
  it("returns seeded defaults", async () => {
    const app = makeApp();
    const res = await request(app).get("/v1/config/remote").expect(200);
    expect(res.body.config.waveCount).toBe(8);
    expect(res.body.config.difficultyMultiplier).toBe(1);
  });
});

describe("daily reward", () => {
  it("claims once per UTC day, then 409s until the next day", async () => {
    let fakeNow = Date.UTC(2026, 7, 29, 23, 50); // 23:50 UTC
    const app = makeApp(() => fakeNow);
    const { token } = await guest(app);
    const auth = (r: request.Test) => r.set("Authorization", `Bearer ${token}`);

    const first = await auth(request(app).post("/v1/rewards/daily/claim")).expect(200);
    expect(first.body.reward.sun).toBe(200);

    await auth(request(app).post("/v1/rewards/daily/claim")).expect(409);

    fakeNow += 15 * 60 * 1000; // 15 min later — crossed the UTC day boundary
    await auth(request(app).post("/v1/rewards/daily/claim")).expect(200);
  });
});
