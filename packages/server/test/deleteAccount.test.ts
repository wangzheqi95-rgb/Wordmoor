import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startGameServer, type GameServer } from "../src/index.js";
import { LocalJsonRepository } from "../src/repo/jsonRepo.js";
import { pgliteRepo } from "./pglite.js";

describe.each([["json", async () => new LocalJsonRepository(null)], ["postgres", async () => (await pgliteRepo()).repo]] as const)(
  "delete account (%s)",
  (_n, make) => {
    let server: GameServer;
    let base: string;
    beforeAll(async () => {
      server = await startGameServer({ port: 0, dataFile: null }, await make());
      base = `http://localhost:${server.port}`;
    });
    afterAll(async () => { await server?.close(); });
    const post = (path: string, token: string | null, body: object) =>
      fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

    it("needs the player's token and an explicit confirm, then removes the account; matches keep an empty seat", async () => {
      const g = (await (await post("/api/guest", null, {})).json()) as { userId: string; token: string };
      const other = (await (await post("/api/guest", null, {})).json()) as { userId: string };
      const repo = server.context.repo;
      await repo.addMatch({ id: crypto.randomUUID(), at: Date.now(), learning: "en", players: [g.userId, other.userId], winner: 0, reason: "hp", rounds: 5, ratingAfter: [1010, 990], coins: [10, 5] });
      expect((await post("/api/account/delete", null, { confirm: "delete" })).status).toBe(401);
      expect((await post("/api/account/delete", g.token, {})).status).toBe(400);
      const r = await post("/api/account/delete", g.token, { confirm: "delete" });
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({ deleted: true, login: "none" });
      expect(await repo.getUser(g.userId)).toBeNull();
      expect((await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${g.token}` } })).status).toBe(401);
      expect(await repo.getUser(other.userId)).not.toBeNull();
      expect(await repo.countMatchesBetween(other.userId, g.userId, 0)).toBe(0);
    });
  },
);
