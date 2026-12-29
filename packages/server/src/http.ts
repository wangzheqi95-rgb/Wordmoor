import express, { type Request, type Response } from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";
import {
  isCefr, isLearningLang, isReviewItem, mergeReview, appendLog, type ReviewItem, type ReviewLogEntry, ECONOMY, levelForXp, seasonAt, daysLeftInSeason, claimGoal, rollGoals, utcDayKey, DAILY_GOALS, PVE_TIERS, payFast,
  HOUSE_VISITS, isAgeGroup, adventureRewardFor, clearAllowed, startTierForBand, recordClear, clearRewardItem, MAX_OWNED_ITEMS, type ProfileResponse, type GuestResponse,
} from "@lingo/shared";
import { countGoal } from "./goals.js";
import { createGuest, rollDaily, userFromToken } from "./auth.js";
import type { AppContext } from "./context.js";
import { mountShopRoutes } from "./shopRoutes.js";
import { mountFriendRoutes } from "./friendsRoutes.js";
import { mountAccountRoutes } from "./accountRoutes.js";
import { mountAdminRoutes } from "./adminRoutes.js";
import { withUserLock } from "./locks.js";

/** Review sync limits: items / records per request (the body limit is small), cards and records kept per language. */
const REVIEW_SYNC = { part: 60, maxItems: 20_000, maxLog: 2_000 } as const;

export const PLACEMENT_RETAKE_DAYS = 7;

export function createHttpApp(c: AppContext): express.Express {
  const app = express();
  app.disable("x-powered-by");
  // behind the host's proxy (Render, Fly…): the player's address is in X-Forwarded-For; per-IP limits need it
  if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
  app.use(cors({ origin: c.config.corsOrigins === "*" ? true : c.config.corsOrigins }));
  app.use(express.json({ limit: "16kb" }));

  const guestHits = new Map<string, number[]>();
  const auth = async (req: Request) => {
    const h = req.headers.authorization ?? "";
    return userFromToken(c.repo, h.startsWith("Bearer ") ? h.slice(7) : null);
  };

  app.get("/api/health", (_req, res) => { res.json({ ok: true }); });

  app.post("/api/guest", async (req: Request, res: Response) => {
    const ip = req.ip ?? "?";
    const now = Date.now();
    const hits = (guestHits.get(ip) ?? []).filter((t) => now - t < 3600_000);
    if (hits.length >= c.config.guestsPerIpPerHour) { res.status(429).json({ error: "too-many-guests" }); return; }
    hits.push(now);
    guestHits.set(ip, hits);
    // design doc §16.1: under-13s play offline until a parent agrees, so no account is made for them
    if (req.body?.ageGroup === "child") { res.status(403).json({ error: "parent-consent-required" }); return; }
    const { user, token } = await createGuest(c.repo, req.body?.native, isAgeGroup(req.body?.ageGroup) ? req.body.ageGroup : undefined);
    const body: GuestResponse = { userId: user.id, token, name: user.name };
    res.json(body);
  });

  app.get("/api/me", async (req: Request, res: Response) => {
    const u = await auth(req);
    if (!u) { res.status(401).json({ error: "unauthorized" }); return; }
    await withUserLock(u.id, async () => {
      const fresh = (await c.repo.getUser(u.id))!;
      rollDaily(fresh, Date.now());
      fresh.goals = rollGoals(fresh.goals, fresh.id, utcDayKey(Date.now()));
      await c.repo.saveUser(fresh);
      Object.assign(u, fresh);
    });
    const body: ProfileResponse = {
      userId: u.id, name: u.name, coins: u.coins, ratings: u.ratings, gamesPlayed: u.gamesPlayed,
      earnedToday: u.daily.earned, dailyCap: ECONOMY.dailyCap, xp: u.xp, level: levelForXp(u.xp), bands: u.bands, house: u.house,
      goals: u.goals,
      adventure: u.adventure ?? {},
      linked: !!u.authUserId,
    };
    res.json(body);
  });

  /**
   * Daily goals. Battles and town interactions are counted by the server; reviewing happens offline in the
   * browser, so the client reports it (capped per call; at most 5 count per day anyway).
   */
  app.post("/api/goals/progress", async (req: Request, res: Response) => {
    const u = await auth(req);
    if (!u) { res.status(401).json({ error: "unauthorized" }); return; }
    const n = Number(req.body?.n);
    if (req.body?.kind !== "review" || !Number.isInteger(n) || n < 1 || n > DAILY_GOALS.maxReviewReport) { res.status(400).json({ error: "bad-request" }); return; }
    const goals = await withUserLock(u.id, async () => {
      const fresh = (await c.repo.getUser(u.id))!;
      if (countGoal(fresh, "review", n)) await c.repo.saveUser(fresh);
      return fresh.goals;
    });
    res.json({ goals });
  });

  /**
   * Adventure clear (stages are played offline): keeps the best stars and pays the one-time first-clear reward
   * (design doc §10.2; at most 500 coins per chapter, outside the battle cap).
   */
  app.post("/api/adventure/clear", async (req: Request, res: Response) => {
    const u = await auth(req);
    if (!u) { res.status(401).json({ error: "unauthorized" }); return; }
    const id = String(req.body?.id ?? ""), lang = req.body?.lang, stars = Number(req.body?.stars), fast = Number(req.body?.fast ?? 0);
    if (!isLearningLang(lang) || adventureRewardFor(id) === null || !Number.isInteger(stars) || stars < 1 || stars > 3) { res.status(400).json({ error: "bad-request" }); return; }
    if (!Number.isInteger(fast) || fast < 0 || fast > PVE_TIERS.boss.rounds) { res.status(400).json({ error: "bad-request" }); return; }
    const out = await withUserLock(u.id, async () => {
      const fresh = (await c.repo.getUser(u.id))!;
      fresh.adventure ??= {};
      const mine = (fresh.adventure[lang] ??= {});
      // unlock order is checked here (the battle itself is offline and cannot be seen by the server)
      if (!(mine[id] > 0) && !clearAllowed(id, mine, startTierForBand(fresh.bands[lang]))) return { error: "locked" as const, stars: mine };
      const earned = recordClear(mine, id, stars);
      fresh.coins += earned;
      // quick answers pay on every clear, replays too, up to a daily cap (小黑 12/29)
      const day = utcDayKey(Date.now()), od = fresh.offlineDaily?.day === day ? fresh.offlineDaily : { day, battles: 0, correct: 0 };
      const fp = payFast({ day, n: od.fastCoins ?? 0 }, fast, day);
      if (fp.coins > 0) { fresh.coins += fp.coins; fresh.offlineDaily = { ...od, fastCoins: fp.paid.n }; }
      // first clear of a chapter boss (any fog tier): the chapter's furniture too, once (skipped if the inventory is full)
      const reward = earned > 0 ? clearRewardItem(id) : null;
      const item = reward && !fresh.house.items.some((i) => i.itemId === reward) ? reward : null;
      let gotItem: string | null = null;
      if (item && fresh.house.items.length < MAX_OWNED_ITEMS) {
        fresh.house = { ...fresh.house, items: [...fresh.house.items, { uid: randomUUID(), itemId: item, at: null }] };
        gotItem = item;
      }
      await c.repo.saveUser(fresh);
      return { earned, fastCoins: fp.coins, coins: fresh.coins, stars: mine, ...(gotItem ? { item: gotItem } : {}) };
    });
    res.status("error" in out ? 409 : 200).json(out);
  });

  /**
   * Spaced repetition sync (spec 12/26; the cards are graded on the device, battles there are offline): takes the
   * cards and answer records changed on this device (small parts), keeps per word the copy answered last, and returns
   * the cards changed on the server since `since` (other devices).
   */
  app.post("/api/review/sync", async (req: Request, res: Response) => {
    const u = await auth(req);
    if (!u) { res.status(401).json({ error: "unauthorized" }); return; }
    const lang = req.body?.lang, since = Number(req.body?.since);
    const items: unknown = req.body?.items, log: unknown = req.body?.log;
    const okLog = (e: unknown): e is ReviewLogEntry => !!e && typeof e === "object" && typeof (e as ReviewLogEntry).id === "string" && (e as ReviewLogEntry).id.length < 120
      && Number.isFinite((e as ReviewLogEntry).t) && ["again", "hard", "good", "log", "skip"].includes((e as ReviewLogEntry).g) && Number.isFinite((e as ReviewLogEntry).ms);
    if (!isLearningLang(lang) || !Number.isFinite(since) || !Array.isArray(items) || !Array.isArray(log) || items.length > REVIEW_SYNC.part || log.length > REVIEW_SYNC.part
      || !items.every(isReviewItem) || !log.every(okLog)) { res.status(400).json({ error: "bad-request" }); return; }
    const out = await withUserLock(u.id, async () => {
      const fresh = (await c.repo.getUser(u.id))!;
      fresh.srs ??= {};
      const mine = (fresh.srs[lang] ??= { items: [], log: [] });
      const now = Date.now();
      if (items.length) {
        const merged = mergeReview(mine.items, items as ReviewItem[]);
        const before = new Map(mine.items.map((i) => [i.entryId, i]));
        mine.items = merged.slice(0, REVIEW_SYNC.maxItems).map((i) => (before.get(i.entryId) === i ? (i as ReviewItem & { u: number }) : { ...i, u: now }));
      }
      if (log.length) mine.log = appendLog(mine.log, log as ReviewLogEntry[], REVIEW_SYNC.maxLog);
      if (items.length || log.length) await c.repo.saveUser(fresh);
      return { items: mine.items.filter((i) => i.u > since), now };
    });
    res.json(out);
  });

  app.post("/api/goals/claim", async (req: Request, res: Response) => {
    const u = await auth(req);
    if (!u) { res.status(401).json({ error: "unauthorized" }); return; }
    const out = await withUserLock(u.id, async () => {
      const fresh = (await c.repo.getUser(u.id))!;
      fresh.goals = rollGoals(fresh.goals, fresh.id, utcDayKey(Date.now()));
      const r = claimGoal(fresh.goals, Number(req.body?.index));
      if (!r.ok) return { status: 400, body: { error: r.error, goals: fresh.goals } };
      fresh.coins += r.coins; // outside the battle cap (design doc §10.2)
      await c.repo.saveUser(fresh);
      return { status: 200, body: { coins: fresh.coins, earned: r.coins, streak: r.streak, goals: fresh.goals } };
    });
    res.status(out.status).json(out.body);
  });

  /**
   * Store a placement-quiz result. The first one is always accepted; a retake can change the band at most
   * once every PLACEMENT_RETAKE_DAYS (limits sandbagging into an easier band to farm wins).
   */
  app.post("/api/placement", async (req: Request, res: Response) => {
    const who = await auth(req);
    if (!who) { res.status(401).json({ error: "unauthorized" }); return; }
    const { learning, band } = req.body ?? {};
    if (!isLearningLang(learning) || !isCefr(band)) { res.status(400).json({ error: "bad-request" }); return; }
    const out = await withUserLock(who.id, async () => {
      const u = (await c.repo.getUser(who.id))!;
      const last = u.bandsSetAt?.[learning] ?? 0;
      const now = Date.now();
      const accepted = !u.bands[learning] || now - last >= PLACEMENT_RETAKE_DAYS * 86_400_000;
      if (accepted) {
        u.bands[learning] = band;
        u.bandsSetAt = { ...u.bandsSetAt, [learning]: now };
        await c.repo.saveUser(u);
      }
      return { band: u.bands[learning], accepted };
    });
    res.json(out);
  });

  /** Per-account settings that the server enforces (e.g. chat filtering in town). */
  app.post("/api/settings", async (req: Request, res: Response) => {
    const u = await auth(req);
    if (!u) { res.status(401).json({ error: "unauthorized" }); return; }
    const out = await withUserLock(u.id, async () => {
      const fresh = (await c.repo.getUser(u.id))!;
      if (typeof req.body?.chatFreeText === "boolean") fresh.settings.chatFreeText = req.body.chatFreeText;
      if ((HOUSE_VISITS as readonly string[]).includes(req.body?.houseVisits)) fresh.settings.houseVisits = req.body.houseVisits;
      await c.repo.saveUser(fresh);
      return fresh.settings;
    });
    res.json(out);
  });

  app.get("/api/leaderboard/:lang", async (req: Request, res: Response) => {
    const lang = req.params.lang;
    if (!isLearningLang(lang)) { res.status(400).json({ error: "bad-lang" }); return; }
    const now = Date.now();
    const season = seasonAt(now);
    res.json({ lang, season, daysLeft: daysLeftInSeason(now), rows: await c.repo.leaderboard(lang, 50, season) });
  });

  mountShopRoutes(app, c, auth);
  mountFriendRoutes(app, c, auth);
  mountAccountRoutes(app, c, auth);
  mountAdminRoutes(app, c);

  return app;
}
