import type express from "express";
import type { Request } from "express";
import {
  creditOffline, FRIEND_GIFT, giftRefusal, giftsToday, rankWeekly, utcDayKey, weekKey, weeklyNow, type FriendWeeklyResponse, type FriendWeeklyRow,
} from "@lingo/shared";
import type { AppContext } from "./context.js";
import { withUserLock } from "./locks.js";
import type { UserRecord } from "./repo/types.js";

type Auth = (req: Request) => Promise<UserRecord | null>;
/** The board lists at most this many friends (friends lists are capped well below this anyway). */
const MAX_ROWS = 100;

/** Friends' weekly board and the daily gift (design doc §16; shared/friends.ts holds the rules). */
export function mountFriendRoutes(app: express.Express, c: AppContext, auth: Auth): void {
  app.get("/api/friends/weekly", async (req, res) => {
    const me = await auth(req);
    if (!me) { res.status(401).json({ error: "unauthorized" }); return; }
    const now = Date.now(), day = utcDayKey(now);
    const mine = giftsToday(me.gifts, day);
    const blocked = now - me.createdAt < FRIEND_GIFT.minAccountDays * 86400000 || me.gamesPlayed < FRIEND_GIFT.minGames;
    const giftsLeft = blocked ? 0 : Math.max(0, FRIEND_GIFT.sendPerDay - mine.sentTo.length);
    const friends = (await Promise.all(me.social.friends.slice(0, MAX_ROWS).map((id) => c.repo.getUser(id)))).filter((u): u is UserRecord => !!u);
    const rows: FriendWeeklyRow[] = [me, ...friends].map((u) => {
      const w = weeklyNow(u.weekly, now);
      const canGift = u.id !== me.id && giftsLeft > 0 && u.social.friends.includes(me.id) && giftsToday(u.gifts, day).received < FRIEND_GIFT.receivePerDay;
      return { id: u.id, name: u.name, me: u.id === me.id, correct: w.correct, battles: w.battles, canGift, giftedToday: mine.sentTo.includes(u.id) };
    });
    const body: FriendWeeklyResponse = { week: weekKey(now), rows: rankWeekly(rows), giftsLeft, ...(blocked ? { giftBlocked: "new-account" as const } : {}) };
    res.json(body);
  });

  // offline adventure battles queued on the device, sent when the player is next online (limits: shared/friends.ts)
  app.post("/api/friends/offline", async (req, res) => {
    const me = await auth(req);
    if (!me) { res.status(401).json({ error: "unauthorized" }); return; }
    const entries = req.body?.entries;
    if (!Array.isArray(entries)) { res.status(400).json({ error: "bad-request" }); return; }
    const out = await withUserLock(me.id, async () => {
      const u = (await c.repo.getUser(me.id))!;
      const now = Date.now();
      const r = creditOffline(u.weekly, u.offlineDaily, entries, now, utcDayKey(now));
      u.weekly = r.weekly;
      u.offlineDaily = r.daily;
      await c.repo.saveUser(u);
      return { battles: r.battles, correct: r.correct };
    });
    res.json(out);
  });

  app.post("/api/friends/gift", async (req, res) => {
    const me = await auth(req);
    if (!me) { res.status(401).json({ error: "unauthorized" }); return; }
    const to = req.body?.to;
    if (typeof to !== "string" || !to) { res.status(400).json({ error: "bad-request" }); return; }
    const out = await withUserLock([me.id, to], async () => {
      const [g, r] = await Promise.all([c.repo.getUser(me.id), c.repo.getUser(to)]);
      if (!g || !r) return { status: 404, body: { error: "not-found" } };
      const now = Date.now(), day = utcDayKey(now);
      g.gifts = giftsToday(g.gifts, day);
      r.gifts = giftsToday(r.gifts, day);
      const why = giftRefusal({ id: g.id, friends: g.social.friends, createdAt: g.createdAt, gamesPlayed: g.gamesPlayed, gifts: g.gifts }, { id: r.id, friends: r.social.friends, gifts: r.gifts }, now);
      if (why) return { status: 400, body: { error: why } };
      g.gifts = { ...g.gifts, sentTo: [...g.gifts.sentTo, r.id] };
      r.gifts = { ...r.gifts, received: r.gifts.received + 1 };
      r.coins += FRIEND_GIFT.coins;
      await c.repo.saveUser(r);
      await c.repo.saveUser(g);
      return { status: 200, body: { ok: true, coins: FRIEND_GIFT.coins } };
    });
    res.status(out.status).json(out.body);
  });
}
