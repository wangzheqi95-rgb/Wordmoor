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
