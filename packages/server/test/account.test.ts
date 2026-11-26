import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { startGameServer, type GameServer } from "../src/index.js";
import { signJwt, verifySupabaseJwt } from "../src/jwt.js";
import { LocalJsonRepository } from "../src/repo/jsonRepo.js";
import { createGuest } from "../src/auth.js";
import { pgliteRepo } from "./pglite.js";

const SECRET = "test-secret-at-least-32-characters-long!!";
const exp = () => Math.floor(Date.now() / 1000) + 3600;

describe("Supabase JWT verification", () => {
  it("accepts a valid token and rejects tampering, expiry, wrong audience or alg", () => {
    const sub = randomUUID();
    const ok = signJwt({ sub, exp: exp(), aud: "authenticated" }, SECRET);
    expect(verifySupabaseJwt(ok, SECRET)?.sub).toBe(sub);
    expect(verifySupabaseJwt(ok, "other-secret")).toBeNull();
    expect(verifySupabaseJwt(ok.slice(0, -2) + "xx", SECRET)).toBeNull();
    expect(verifySupabaseJwt(signJwt({ sub, exp: 10, aud: "authenticated" }, SECRET), SECRET)).toBeNull();
    expect(verifySupabaseJwt(signJwt({ sub, exp: exp(), aud: "anon" }, SECRET), SECRET)).toBeNull();
    const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(JSON.stringify({ sub, exp: exp(), aud: "authenticated" })).toString("base64url")}.`;
    expect(verifySupabaseJwt(none, SECRET)).toBeNull();
    expect(verifySupabaseJwt(42, SECRET)).toBeNull();
  });
});

describe.each([["json", async () => new LocalJsonRepository(null)], ["postgres", async () => (await pgliteRepo()).repo]] as const)(
  "account link + login (%s)",
  (_n, make) => {
    let server: GameServer;
    let base: string;
    beforeAll(async () => {
      process.env.SUPABASE_JWT_SECRET = SECRET;
      server = await startGameServer({ port: 0, dataFile: null }, await make());
      base = `http://localhost:${server.port}`;
    });
    afterAll(async () => { delete process.env.SUPABASE_JWT_SECRET; await server?.close(); });

    const post = async (path: string, body: object, token?: string) => {
      const r = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
      return { status: r.status, body: (await r.json()) as Record<string, unknown> };
    };

    it("guest links a login, then a new device logs in and gets the same account; old token stops working", async () => {
      const g = (await post("/api/guest", {})).body as { userId: string; token: string };
      const sub = randomUUID();
      const jwt = signJwt({ sub, exp: exp(), aud: "authenticated" }, SECRET);
      expect((await post("/api/account/login", { accessToken: jwt })).status).toBe(404); // not linked yet
      expect((await post("/api/account/link", { accessToken: jwt }, g.token)).body).toEqual({ linked: true });
      const login = await post("/api/account/login", { accessToken: jwt });
      expect(login.body.userId).toBe(g.userId);
      const me = await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${login.body.token}` } });
      expect(me.status).toBe(200);
      const old = await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${g.token}` } });
      expect(old.status).toBe(401);
    });

    it("a login can't be linked to two accounts; bad tokens are rejected", async () => {
      const a = (await post("/api/guest", {})).body as { token: string };
      const b = (await post("/api/guest", {})).body as { token: string };
      const jwt = signJwt({ sub: randomUUID(), exp: exp(), aud: "authenticated" }, SECRET);
      expect((await post("/api/account/link", { accessToken: jwt }, a.token)).status).toBe(200);
      expect((await post("/api/account/link", { accessToken: jwt }, b.token)).status).toBe(409);
      expect((await post("/api/account/link", { accessToken: "garbage" }, b.token)).status).toBe(401);
    });
  },
);

describe("accounts disabled without a secret", () => {
  it("returns 503", async () => {
    const repo = new LocalJsonRepository(null);
    await createGuest(repo, "en");
    const s = await startGameServer({ port: 0, dataFile: null }, repo);
    const r = await fetch(`http://localhost:${s.port}/api/account/login`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(r.status).toBe(503);
    await s.close();
  });
});
