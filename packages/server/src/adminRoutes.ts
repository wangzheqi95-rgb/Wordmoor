import { timingSafeEqual, createHash } from "node:crypto";
import type express from "express";
import type { Request, Response } from "express";
import { levelForXp } from "@lingo/shared";
import type { AppContext } from "./context.js";
import { withUserLock } from "./locks.js";
import type { UserRecord } from "./repo/types.js";
import { adminPage } from "./adminPage.js";

const DAY = 86_400_000;

// ---- client error reports (12/29: no paid error service; the host's logs plus the newest ones here) --------------

export interface ClientError { at: number; message: string; stack?: string; scene?: string; path?: string; version?: string; ua?: string; count: number }
const errors: ClientError[] = [];
const errorHits = new Map<string, { n: number; since: number }>();
const clip = (v: unknown, n: number): string | undefined => (typeof v === "string" && v ? v.slice(0, n) : undefined);

export function recordClientError(body: unknown, ip: string, now = Date.now()): boolean {
  const hit = errorHits.get(ip);
  if (hit && now - hit.since < 3_600_000) { if (++hit.n > 30) return false; } else errorHits.set(ip, { n: 1, since: now });
  if (errorHits.size > 5000) errorHits.clear();
  const b = (body ?? {}) as Record<string, unknown>;
  const message = clip(b.message, 300);
  if (!message) return false;
  const e: ClientError = { at: now, message, stack: clip(b.stack, 2000), scene: clip(b.scene, 40), path: clip(b.path, 120), version: clip(b.version, 40), ua: clip(b.ua, 200), count: 1 };
  // the same error again: count it on the newest copy instead of filling the list
  const same = errors.find((x) => x.message === e.message && x.stack?.slice(0, 200) === e.stack?.slice(0, 200));
  if (same) { same.count++; same.at = now; } else { errors.unshift(e); if (errors.length > 200) errors.pop(); }
  console.warn(JSON.stringify({ kind: "client-error", ...e, count: same?.count ?? 1 }));
  return true;
}

// ---- moderation ---------------------------------------------------------------------------------------------------

/** What a moderator sees of an account: no tokens, no login id, no email. */
export function modView(u: UserRecord, now = Date.now()) {
  return {
    id: u.id, name: u.name, createdAt: u.createdAt, lastSeenAt: u.lastSeenAt, level: levelForXp(u.xp), coins: u.coins,
    gamesPlayed: u.gamesPlayed, signedIn: !!u.authUserId,
    reports: (u.flags.reports ?? []).filter((r) => now - r.at < 7 * DAY).map((r) => ({ at: r.at, text: r.text ?? null })),
    mutedUntil: (u.flags.mutedUntil ?? 0) > now ? u.flags.mutedUntil : null,
    bannedUntil: (u.flags.bannedUntil ?? 0) > now ? u.flags.bannedUntil : null,
    underReview: !!u.flags.underReview, fastAnswers: u.flags.fastAnswers,
    modLog: u.flags.modLog ?? [],
  };
}

export const MOD_ACTIONS = ["mute", "unmute", "ban", "unban", "clear-reports", "clear-review"] as const;
export type ModAction = (typeof MOD_ACTIONS)[number];

export function applyModAction(u: UserRecord, action: ModAction, days: number, note: string | undefined, now = Date.now()): void {
  const d = Math.max(1, Math.min(3650, Math.round(days || 1)));
  if (action === "mute") u.flags.mutedUntil = now + d * DAY;
  if (action === "unmute") delete u.flags.mutedUntil;
  if (action === "ban") u.flags.bannedUntil = now + d * DAY;
  if (action === "unban") delete u.flags.bannedUntil;
  if (action === "clear-reports") u.flags.reports = [];
  if (action === "clear-review") { u.flags.underReview = false; u.flags.reviewed = true; }
  const log = u.flags.modLog ?? [];
  log.push({ at: now, action: action === "mute" || action === "ban" ? `${action} ${d}d` : action, ...(note ? { note: note.slice(0, 200) } : {}) });
  u.flags.modLog = log.slice(-20);
}

/**
 * Minimal operations page (12/29): /admin, and its API under /api/admin, open only when ADMIN_TOKEN (24+ characters,
 * set by the owner on the host) is set. The token goes in the x-admin-token header; wrong tries are slowed per IP.
 */
export function mountAdminRoutes(app: express.Express, c: AppContext): void {
  app.post("/api/client-error", (req: Request, res: Response) => {
    res.status(recordClientError(req.body, req.ip ?? "?") ? 204 : 429).end();
  });

  const token = () => process.env.ADMIN_TOKEN ?? "";
  const fails = new Map<string, { n: number; since: number }>();
  const digest = (s: string) => createHash("sha256").update(s).digest();
  const admin = (req: Request, res: Response): boolean => {
    const want = token();
    if (want.length < 24) { res.status(404).json({ error: "not-found" }); return false; }
    const ip = req.ip ?? "?", now = Date.now(), f = fails.get(ip);
    if (f && now - f.since < 15 * 60_000 && f.n >= 10) { res.status(429).json({ error: "too-many-tries" }); return false; }
    const got = String(req.headers["x-admin-token"] ?? "");
    if (!timingSafeEqual(digest(got), digest(want))) {
      if (f && now - f.since < 15 * 60_000) f.n++; else fails.set(ip, { n: 1, since: now });
      res.status(401).json({ error: "unauthorized" });
      return false;
    }
    return true;
  };

  app.get("/admin", (_req, res) => {
    if (token().length < 24) { res.status(404).end(); return; }
    res.set({ "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "no-store", "referrer-policy": "no-referrer",
      "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'" });
    res.send(adminPage());
  });

  app.get("/api/admin/queue", async (req, res) => {
    if (!admin(req, res)) return;
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 60) : undefined;
    const users = await c.repo.listForModeration({ q, limit: 50, now: Date.now() });
    res.json({ users: users.map((u) => modView(u)) });
  });

  app.post("/api/admin/action", async (req, res) => {
    if (!admin(req, res)) return;
    const { userId, action, days, note } = (req.body ?? {}) as { userId?: unknown; action?: unknown; days?: unknown; note?: unknown };
    if (typeof userId !== "string" || !(MOD_ACTIONS as readonly unknown[]).includes(action)) { res.status(400).json({ error: "bad-request" }); return; }
    let view: ReturnType<typeof modView> | null = null;
    await withUserLock(userId, async () => {
      const u = await c.repo.getUser(userId);
      if (!u) return;
      applyModAction(u, action as ModAction, Number(days) || 1, typeof note === "string" ? note : undefined);
      await c.repo.saveUser(u);
      view = modView(u);
    });
    if (!view) { res.status(404).json({ error: "no-such-user" }); return; }
    console.log(JSON.stringify({ kind: "mod-action", userId, action, days: Number(days) || undefined }));
    res.json({ user: view });
  });

  app.get("/api/admin/errors", (req, res) => {
    if (!admin(req, res)) return;
    res.json({ errors });
  });
}
