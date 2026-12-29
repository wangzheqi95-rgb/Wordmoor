import type express from "express";
import type { Request } from "express";
import { hashToken, newToken } from "./auth.js";
import type { AppContext } from "./context.js";
import { verifyLoginToken } from "./jwt.js";
import { withUserLock } from "./locks.js";
import type { UserRecord } from "./repo/types.js";

type Auth = (req: Request) => Promise<UserRecord | null>;

/**
 * Upgrade path from guest to a real account (Supabase Auth: Google or an email link). Enabled when
 * SUPABASE_URL (projects that sign with JWT signing keys) or SUPABASE_JWT_SECRET (legacy HS256) is set. The client signs in with Supabase, then:
 *  - POST /api/account/link  {accessToken}  (with the guest bearer token) attaches the login to this guest;
 *  - POST /api/account/login {accessToken}  on a new device returns a fresh game token for that account.
 */
export function mountAccountRoutes(app: express.Express, c: AppContext, auth: Auth): void {
  const enabled = () => !!(process.env.SUPABASE_URL || process.env.SUPABASE_JWT_SECRET);
  const verify = (token: unknown) => verifyLoginToken(token, { secret: process.env.SUPABASE_JWT_SECRET, supabaseUrl: process.env.SUPABASE_URL });

  app.post("/api/account/link", async (req, res) => {
    if (!enabled()) { res.status(503).json({ error: "accounts-disabled" }); return; }
    const who = await auth(req);
    if (!who) { res.status(401).json({ error: "unauthorized" }); return; }
    const claims = await verify(req.body?.accessToken);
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
    if (!enabled()) { res.status(503).json({ error: "accounts-disabled" }); return; }
    const claims = await verify(req.body?.accessToken);
    if (!claims) { res.status(401).json({ error: "bad-login" }); return; }
    const found = await c.repo.findUserByAuthId(claims.sub);
    if (!found) { res.status(404).json({ error: "no-linked-account" }); return; }
    if ((found.flags.bannedUntil ?? 0) > Date.now()) { res.status(403).json({ error: "banned", until: found.flags.bannedUntil }); return; }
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
