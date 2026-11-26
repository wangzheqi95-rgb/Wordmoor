import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startGameServer, type GameServer } from "../src/index.js";
import { LocalJsonRepository } from "../src/repo/jsonRepo.js";

let server: GameServer;
let base: string;

beforeAll(async () => {
  server = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
  base = `http://localhost:${server.port}`;
});
afterAll(async () => { await server?.close(); });

async function guest() {
  return (await (await fetch(`${base}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json()) as { userId: string; token: string };
}
async function post(token: string, path: string, body: object) {
  const r = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as { error?: string; coins: number; house: { tier: string; items: { uid: string; itemId: string; at: unknown }[] }; refund?: number } };
}
async function grant(userId: string, coins: number, xp = 0) {
  const u = (await server.context.repo.getUser(userId))!;
  u.coins = coins;
  u.xp = xp;
  await server.context.repo.saveUser(u);
}

describe("shop & house API", () => {
  it("requires auth and enough coins", async () => {
    const g = await guest();
    expect((await post("bad-token-xxxxxxxxxxxxxxxxxxxx", "/api/shop/buy", { itemId: "stool" })).status).toBe(401);
    expect((await post(g.token, "/api/shop/buy", { itemId: "stool" })).body.error).toBe("not-enough-coins");
  });

  it("buy -> place -> move -> store -> sell, all server-validated", async () => {
    const g = await guest();
    await grant(g.userId, 1000);
    const shop = (await (await fetch(`${base}/api/shop`)).json()) as { items: { id: string }[] };
    expect(shop.items.some((i) => i.id === "stool")).toBe(true);
    let r = await post(g.token, "/api/shop/buy", { itemId: "straw_bed" });
    expect(r.status).toBe(200);
    expect(r.body.coins).toBe(700);
    const uid = r.body.house.items[0].uid;
    r = await post(g.token, "/api/house/place", { uid, at: { x: 0, y: 0 } });
    expect(r.body.house.items[0].at).toEqual({ x: 0, y: 0 });
    r = await post(g.token, "/api/house/place", { uid, at: { x: 99, y: 0 } });
    expect(r.body.error).toBe("out-of-bounds");
    r = await post(g.token, "/api/house/place", { uid, at: null });
    expect(r.body.house.items[0].at).toBeNull();
    r = await post(g.token, "/api/shop/sell", { uid });
    expect(r.body.refund).toBe(90);
    expect(r.body.coins).toBe(790);
    const visit = (await (await fetch(`${base}/api/house/${g.userId}`)).json()) as { house: { items: unknown[] } };
    expect(visit.house.items).toHaveLength(0);
  });

  it("house upgrade is gated by level", async () => {
    const g = await guest();
    await grant(g.userId, 3000, 0);
    expect((await post(g.token, "/api/house/upgrade", { tier: "wooden" })).body.error).toBe("level-too-low");
    await grant(g.userId, 3000, 100_000);
    const r = await post(g.token, "/api/house/upgrade", { tier: "wooden" });
    expect(r.body.house.tier).toBe("wooden");
    expect(r.body.coins).toBe(1000);
  });

  it("concurrent purchases cannot overspend", async () => {
    const g = await guest();
    await grant(g.userId, 300);
    const results = await Promise.all(Array.from({ length: 10 }, () => post(g.token, "/api/shop/buy", { itemId: "stool" })));
    expect(results.filter((x) => x.status === 200)).toHaveLength(3);
    const u = (await server.context.repo.getUser(g.userId))!;
    expect(u.coins).toBe(0);
    expect(u.house.items).toHaveLength(3);
  });
});

describe("seasons & settings API", () => {
  it("soft-resets ratings when a new season starts and filters the ladder by season", async () => {
    const g = await guest();
    const u = (await server.context.repo.getUser(g.userId))!;
    u.season = 0; // pretend the record is from an older season
    u.ratings = { en: 1400 };
    u.seasonGames = { en: 5 };
    await server.context.repo.saveUser(u);
    const me = (await (await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${g.token}` } })).json()) as { ratings: { en: number } };
    expect(me.ratings.en).toBe(1200);
    const lb = (await (await fetch(`${base}/api/leaderboard/en`)).json()) as { season: number; daysLeft: number; rows: { userId: string }[] };
    expect(lb.season).toBeGreaterThanOrEqual(1);
    // a new season: not on the ladder until a rated game is played this season
    expect(lb.rows.some((r) => r.userId === g.userId)).toBe(false);
  });
  it("stores chat settings server-side", async () => {
    const g = await guest();
    const r = await post(g.token, "/api/settings", { chatFreeText: false });
    expect((r.body as unknown as { chatFreeText: boolean }).chatFreeText).toBe(false);
    expect((await server.context.repo.getUser(g.userId))!.settings.chatFreeText).toBe(false);
  });
});

describe("full flow on the Postgres repository", () => {
  it("guest -> shop -> house works against real SQL (PGlite)", async () => {
    const { pgliteRepo } = await import("./pglite.js");
    const { repo } = await pgliteRepo();
    const pgServer = await startGameServer({ port: 0, dataFile: null }, repo);
    const b = `http://localhost:${pgServer.port}`;
    try {
      const g = (await (await fetch(`${b}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json()) as { userId: string; token: string };
      const u = (await repo.getUser(g.userId))!;
      u.coins = 500;
      await repo.saveUser(u);
      const res = await fetch(`${b}/api/shop/buy`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${g.token}` }, body: JSON.stringify({ itemId: "stool" }) });
      const body = (await res.json()) as { coins: number; house: { items: unknown[] } };
      expect(body.coins).toBe(400);
      expect((await repo.getUser(g.userId))!.house.items).toHaveLength(1);
    } finally {
      await pgServer.close();
    }
  });
});

describe("placement API", () => {
  it("first placement is stored; an immediate retake is refused; after 7 days it is accepted", async () => {
    const g = await guest();
    let r = await post(g.token, "/api/placement", { learning: "en", band: "B1" });
    expect(r.body).toMatchObject({ band: "B1", accepted: true });
    r = await post(g.token, "/api/placement", { learning: "en", band: "A1" });
    expect(r.body).toMatchObject({ band: "B1", accepted: false });
    const u = (await server.context.repo.getUser(g.userId))!;
    u.bandsSetAt = { en: Date.now() - 8 * 86_400_000 };
    await server.context.repo.saveUser(u);
    r = await post(g.token, "/api/placement", { learning: "en", band: "A2" });
    expect(r.body).toMatchObject({ band: "A2", accepted: true });
    expect((await post(g.token, "/api/placement", { learning: "xx", band: "A2" })).status).toBe(400);
  });
});
