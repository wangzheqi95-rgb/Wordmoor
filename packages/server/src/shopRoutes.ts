import type express from "express";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import {
  addNote, buyItem, canVisit, checkNote, FURNITURE, GUESTBOOK, HOUSE_TIERS, levelForXp, notesToday, placeItem, sellItem, shopToday, SHOP,
  upgradeHouse, utcDayKey, type GuestNote, type NoteSend,
} from "@lingo/shared";
import { loadFilter } from "./moderation/filter.js";
import type { AppContext } from "./context.js";
import { withUserLock } from "./locks.js";
import { countGoal } from "./goals.js";
import type { UserRecord } from "./repo/types.js";

type Auth = (req: Request) => Promise<UserRecord | null>;
const noteFilter = loadFilter();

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

  /**
   * View a house (visit). The owner decides who may come in (everyone / friends / nobody); the board's notes
   * come along, minus notes from people the viewer blocked.
   */
  app.get("/api/house/:userId", async (req, res) => {
    const u = await c.repo.getUser(String(req.params.userId));
    if (!u) { res.status(404).json({ error: "not-found" }); return; }
    const viewer = await auth(req);
    const isOwner = viewer?.id === u.id, isFriend = !!viewer && u.social.friends.includes(viewer.id);
    const visits = u.settings.houseVisits ?? "everyone";
    if (!canVisit(visits, isOwner, isFriend) || (viewer && u.social.blocked.includes(viewer.id))) {
      res.status(403).json({ error: "private", name: u.name });
      return;
    }
    const hidden = new Set(viewer?.social.blocked ?? []);
    const notes = (u.social.guestbook ?? []).filter((n) => !hidden.has(n.fromId));
    res.json({ userId: u.id, name: u.name, house: u.house, likes: u.social.likesReceived, level: levelForXp(u.xp), notes, friend: isFriend, ...(isOwner ? { visits } : {}) });
  });

  /** Leave a note on someone's board: phrase or emote for anyone allowed in; free text between friends only. */
  app.post("/api/house/:userId/note", async (req, res) => {
    const who = await auth(req);
    if (!who) { res.status(401).json({ error: "unauthorized" }); return; }
    const target = String(req.params.userId);
    if (target === who.id) { res.status(400).json({ error: "own-house" }); return; }
    const out = await withUserLock([who.id, target], async () => {
      const [u, owner] = await Promise.all([c.repo.getUser(who.id), c.repo.getUser(target)]);
      if (!u || !owner) return { status: 404, body: { error: "not-found" } };
      const isFriend = owner.social.friends.includes(u.id);
      if (owner.social.blocked.includes(u.id) || !canVisit(owner.settings.houseVisits ?? "everyone", false, isFriend)) return { status: 403, body: { error: "private" } };
      if ((u.flags.mutedUntil ?? 0) > Date.now()) return { status: 403, body: { error: "muted" } };
      const book = owner.social.guestbook ?? [];
      if (notesToday(book, u.id, Date.now()) >= GUESTBOOK.perVisitorPerDay) return { status: 429, body: { error: "rate-limited" } };
      const ok = checkNote(req.body as NoteSend, isFriend);
      if ("error" in ok) return { status: 400, body: { error: ok.error } };
      const note: GuestNote = { id: randomUUID(), fromId: u.id, fromName: u.name, at: Date.now(), ...ok, ...(ok.text ? { text: noteFilter.clean(ok.text).text } : {}) };
      owner.social.guestbook = addNote(book, note);
      countGoal(u, "town", 1); // daily goal: a note is a town interaction too
      await c.repo.saveUser(owner);
      await c.repo.saveUser(u);
      return { status: 200, body: { note } };
    });
    res.status(out.status).json(out.body);
  });

  /** The owner removes a note from their own board. */
  app.post("/api/house/note/delete", mutate((u, b) => {
    const id = String(b.id ?? "");
    const book = u.social.guestbook ?? [];
    if (!book.some((n) => n.id === id)) return { error: "not-found" };
    u.social.guestbook = book.filter((n) => n.id !== id);
    return { extra: { notes: u.social.guestbook } };
  }));
}
