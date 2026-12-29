import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startGameServer, type GameServer } from "../src/index.js";
import { LocalJsonRepository } from "../src/repo/jsonRepo.js";
import { pgliteRepo } from "./pglite.js";

const TOKEN = "admin-token-for-tests-0123456789";

describe.each([["json", async () => new LocalJsonRepository(null)], ["postgres", async () => (await pgliteRepo()).repo]] as const)(
  "operations page (%s)",
  (_n, make) => {
    let server: GameServer;
    let base: string;
    beforeAll(async () => {
      process.env.ADMIN_TOKEN = TOKEN;
      server = await startGameServer({ port: 0, dataFile: null }, await make());
      base = `http://localhost:${server.port}`;
    });
    afterAll(async () => { delete process.env.ADMIN_TOKEN; await server?.close(); });
    const call = async (path: string, body?: object, token = TOKEN) => {
      const r = await fetch(`${base}${path}`, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", "x-admin-token": token }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: r.status, body: r.status === 204 ? {} : ((await r.json()) as Record<string, any>) };
    };

    it("needs the token; lists reported players with the reported line; mutes and bans", async () => {
      expect((await call("/api/admin/queue", undefined, "wrong-token-xxxxxxxxxxxxxxxxxxxx")).status).toBe(401);
      const g = (await (await fetch(`${base}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json()) as { userId: string; token: string };
      const repo = server.context.repo;
      const u = (await repo.getUser(g.userId))!;
      u.flags.reports = [{ by: "someone", at: Date.now(), text: "bad words here" }];
      await repo.saveUser(u);
      const q = await call("/api/admin/queue");
      const row = q.body.users.find((x: { id: string }) => x.id === g.userId);
      expect(row.reports[0].text).toBe("bad words here");
      expect(JSON.stringify(row)).not.toContain(g.token);
      expect((await call(`/api/admin/queue?q=${encodeURIComponent(u.name.slice(0, 5))}`)).body.users.some((x: { id: string }) => x.id === g.userId)).toBe(true);
      const m = await call("/api/admin/action", { userId: g.userId, action: "mute", days: 2, note: "spam" });
      expect(m.body.user.mutedUntil).toBeGreaterThan(Date.now() + 86_400_000);
      // a ban: the player's token stops working
      expect((await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${g.token}` } })).status).toBe(200);
      await call("/api/admin/action", { userId: g.userId, action: "ban", days: 1 });
      expect((await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${g.token}` } })).status).toBe(401);
      const back = await call("/api/admin/action", { userId: g.userId, action: "unban" });
      expect(back.body.user.bannedUntil).toBeNull();
      expect(back.body.user.modLog.map((l: { action: string }) => l.action)).toEqual(["mute 2d", "ban 1d", "unban"]);
      expect((await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${g.token}` } })).status).toBe(200);
    });

    it("keeps client error reports, counting repeats", async () => {
      const send = () => fetch(`${base}/api/client-error`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: "TypeError: x is undefined", stack: "at a (b.js:1)", scene: "Battle" }) });
      expect((await send()).status).toBe(204);
      await send();
      const e = (await call("/api/admin/errors")).body.errors.find((x: { message: string }) => x.message === "TypeError: x is undefined");
      expect(e.count).toBeGreaterThanOrEqual(2);
      expect(e.scene).toBe("Battle");
    });
  },
);

describe("operations page switched off", () => {
  it("is not there without ADMIN_TOKEN", async () => {
    delete process.env.ADMIN_TOKEN;
    const s = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
    expect((await fetch(`http://localhost:${s.port}/admin`)).status).toBe(404);
    expect((await fetch(`http://localhost:${s.port}/api/admin/queue`)).status).toBe(404);
    await s.close();
  });
});
