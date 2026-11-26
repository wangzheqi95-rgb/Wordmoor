import express, { type Request, type Response } from "express";
import cors from "cors";
import {
  isCefr, isLearningLang, ECONOMY, levelForXp, seasonAt, daysLeftInSeason, type ProfileResponse, type GuestResponse,
} from "@lingo/shared";
import { createGuest, rollDaily, userFromToken } from "./auth.js";
import type { AppContext } from "./context.js";
import { mountShopRoutes } from "./shopRoutes.js";
import { mountAccountRoutes } from "./accountRoutes.js";
import { withUserLock } from "./locks.js";

export function createHttpApp(c: AppContext): express.Express {
  const app = express();
  app.disable("x-powered-by");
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
    const { user, token } = await createGuest(c.repo, req.body?.native);
    const body: GuestResponse = { userId: user.id, token, name: user.name };
    res.json(body);
  });

  app.get("/api/me", async (req: Request, res: Response) => {
    const u = await auth(req);
    if (!u) { res.status(401).json({ error: "unauthorized" }); return; }
    await withUserLock(u.id, async () => {
      const fresh = (await c.repo.getUser(u.id))!;
      rollDaily(fresh, Date.now());
      await c.repo.saveUser(fresh);
      Object.assign(u, fresh);
    });
    const body: ProfileResponse = {
      userId: u.id, name: u.name, coins: u.coins, ratings: u.ratings, gamesPlayed: u.gamesPlayed,
      earnedToday: u.daily.earned, dailyCap: ECONOMY.dailyCap, xp: u.xp, level: levelForXp(u.xp), bands: u.bands, house: u.house,
    };
    res.json(body);
  });

  /** Store the placement result. Only accepted once per language (later changes come from play). */
  app.post("/api/placement", async (req: Request, res: Response) => {
    const u = await auth(req);
    if (!u) { res.status(401).json({ error: "unauthorized" }); return; }
    const { learning, band } = req.body ?? {};
    if (!isLearningLang(learning) || !isCefr(band)) { res.status(400).json({ error: "bad-request" }); return; }
    if (!u.bands[learning]) {
      u.bands[learning] = band;
      await c.repo.saveUser(u);
    }
    res.json({ band: u.bands[learning] });
  });

  /** Per-account settings that the server enforces (e.g. chat filtering in town). */
  app.post("/api/settings", async (req: Request, res: Response) => {
    const u = await auth(req);
    if (!u) { res.status(401).json({ error: "unauthorized" }); return; }
    const out = await withUserLock(u.id, async () => {
      const fresh = (await c.repo.getUser(u.id))!;
      if (typeof req.body?.chatFreeText === "boolean") fresh.settings.chatFreeText = req.body.chatFreeText;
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
  mountAccountRoutes(app, c, auth);

  return app;
}
