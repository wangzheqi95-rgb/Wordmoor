import type express from "express";
import type { Request } from "express";
import { hashToken, newToken } from "./auth.js";
import type { AppContext } from "./context.js";
import { verifySupabaseJwt } from "./jwt.js";
import { withUserLock } from "./locks.js";
import type { UserRecord } from "./repo/types.js";

type Auth = (req: Request) => Promise<UserRecord | null>;

/**
 * Upgrade path from guest to a real account (Supabase Auth). Enabled when
 * SUPABASE_JWT_SECRET is set. The client signs in with Supabase, then:
 *  - POST /api/account/link  {accessToken}  (with the guest bearer token) attaches the login to this guest;
 *  - POST /api/account/login {accessToken}  on a new device returns a fresh game token for that account.
 */
export function mountAccountRoutes(app: express.Express, c: AppContext, auth: Auth): void {
  const secret = () => process.env.SUPABASE_JWT_SECRET ?? "";

  app.post("/api/account/link", async (req, res) => {
    if (!secret()) { res.status(503).json({ error: "accounts-disabled" }); return; }
    const who = await auth(req);
    if (!who) { res.status(401).json({ error: "unauthorized" }); return; }
    const claims = verifySupabaseJwt(req.body?.accessToken, secret());
    if (!claims) { res.status(401).json({ error: "bad-login" }); return; }
    const owner = await c.repo.findUserByAuthId(claims.sub);
    if (owner && owner.id !== who.id) { res.status(409).json({ error: "login-already-linked" }); return; }
    await withUserLock(who.id, async () => {
      const u = (await c.repo.getUser(who.id))!;
      u.authUserId = claims.sub;
      await c.repo.saveUser(u);
    });
    res.json({ linked: true });
  });

  app.post("/api/account/login", async (req, res) => {
    if (!secret()) { res.status(503).json({ error: "accounts-disabled" }); return; }
    const claims = verifySupabaseJwt(req.body?.accessToken, secret());
    if (!claims) { res.status(401).json({ error: "bad-login" }); return; }
    const found = await c.repo.findUserByAuthId(claims.sub);
    if (!found) { res.status(404).json({ error: "no-linked-account" }); return; }
    const token = newToken();
    // One active game token per account: logging in elsewhere signs the old device out.
    await withUserLock(found.id, async () => {
      const u = (await c.repo.getUser(found.id))!;
      u.tokenHash = hashToken(token);
      await c.repo.saveUser(u);
    });
    res.json({ userId: found.id, token, name: found.name });
  });
}
