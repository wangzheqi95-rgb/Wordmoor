import type express from "express";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import {
  buyItem, FURNITURE, HOUSE_TIERS, levelForXp, placeItem, sellItem, shopToday, SHOP, upgradeHouse, utcDayKey,
} from "@lingo/shared";
import type { AppContext } from "./context.js";
import { withUserLock } from "./locks.js";
import { countGoal } from "./goals.js";
import type { UserRecord } from "./repo/types.js";

type Auth = (req: Request) => Promise<UserRecord | null>;

/** Shop + house endpoints. Every mutation re-reads the user inside the user lock. */
export function mountShopRoutes(app: express.Express, c: AppContext, auth: Auth): void {
  app.get("/api/shop", (_req, res) => {
    const day = utcDayKey(Date.now());
    res.json({ day, items: shopToday(day), houses: HOUSE_TIERS, sellBackRate: SHOP.sellBackRate });
  });

  app.get("/api/catalogue", (_req, res) => { res.json({ items: FURNITURE, houses: HOUSE_TIERS }); });

  const mutate = (fn: (u: UserRecord, body: Record<string, unknown>) => { error?: string; extra?: object }) =>
    async (req: Request, res: Response) => {
      const who = await auth(req);
      if (!who) { res.status(401).json({ error: "unauthorized" }); return; }
      const out = await withUserLock(who.id, async () => {
        const u = await c.repo.getUser(who.id);
        if (!u) return { status: 401, body: { error: "unauthorized" } };
        const r = fn(u, (req.body ?? {}) as Record<string, unknown>);
        if (r.error) return { status: 400, body: { error: r.error } };
        await c.repo.saveUser(u);
        return { status: 200, body: { coins: u.coins, house: u.house, ...r.extra } };
      });
      res.status(out.status).json(out.body);
    };

  app.post("/api/shop/buy", mutate((u, b) => {
    const r = buyItem(u.house, { coins: u.coins, level: levelForXp(u.xp) }, String(b.itemId ?? ""), utcDayKey(Date.now()), randomUUID());
    if (!r.ok) return { error: r.error };
    u.house = r.value.house;
    u.coins = r.value.coins;
    return {};
  }));

  app.post("/api/shop/sell", mutate((u, b) => {
    const r = sellItem(u.house, { coins: u.coins, level: levelForXp(u.xp) }, String(b.uid ?? ""));
    if (!r.ok) return { error: r.error };
    u.house = r.value.house;
    u.coins = r.value.coins;
    return { extra: { refund: r.value.refund } };
  }));

  app.post("/api/house/upgrade", mutate((u, b) => {
    const r = upgradeHouse(u.house, { coins: u.coins, level: levelForXp(u.xp) }, String(b.tier ?? ""));
    if (!r.ok) return { error: r.error };
    u.house = r.value.house;
    u.coins = r.value.coins;
    return {};
  }));

  app.post("/api/house/place", mutate((u, b) => {
    const at = b.at && typeof b.at === "object" ? { x: Number((b.at as { x: unknown }).x), y: Number((b.at as { y: unknown }).y) } : null;
    const r = placeItem(u.house, String(b.uid ?? ""), at);
    if (!r.ok) return { error: r.error };
    u.house = r.value;
    return {};
  }));

  /** Like someone's house: once per house per UTC day, never your own. */
  app.post("/api/house/:userId/like", async (req, res) => {
    const who = await auth(req);
    if (!who) { res.status(401).json({ error: "unauthorized" }); return; }
    const target = String(req.params.userId);
    if (target === who.id) { res.status(400).json({ error: "own-house" }); return; }
    const out = await withUserLock([who.id, target], async () => {
      const [u, owner] = await Promise.all([c.repo.getUser(who.id), c.repo.getUser(target)]);
      if (!u || !owner) return { status: 404, body: { error: "not-found" } };
      const day = utcDayKey(Date.now());
      if (u.social.likesGiven.day !== day) u.social.likesGiven = { day, ids: [] };
      if (u.social.likesGiven.ids.includes(target)) return { status: 409, body: { error: "already-liked", likes: owner.social.likesReceived } };
      u.social.likesGiven.ids.push(target);
      owner.social.likesReceived += 1;
      countGoal(u, "town", 1); // daily goal: a like is a town interaction too
      await c.repo.saveUser(u);
      await c.repo.saveUser(owner);
      return { status: 200, body: { likes: owner.social.likesReceived } };
    });
    res.status(out.status).json(out.body);
  });

  /** Public view of anyone's house (for visits). */
  app.get("/api/house/:userId", async (req, res) => {
    const u = await c.repo.getUser(String(req.params.userId));
    if (!u) { res.status(404).json({ error: "not-found" }); return; }
    res.json({ userId: u.id, name: u.name, house: u.house, likes: u.social.likesReceived, level: levelForXp(u.xp) });
  });
}
