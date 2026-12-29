import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import type { LearningLang } from "@lingo/shared";
import { withDefaults, type LeaderboardRow, type MatchRecord, type Repository, type UserRecord } from "./types.js";

interface DbFile {
  version: 1;
  users: Record<string, UserRecord>;
  matches: MatchRecord[];
}

/**
 * Local single-process repository: keeps everything in memory and writes a
 * JSON file atomically (tmp + rename) shortly after changes. Pass path=null
 * for a pure in-memory store (tests). Not for multi-instance production.
 */
export class LocalJsonRepository implements Repository {
  private db: DbFile = { version: 1, users: {}, matches: [] };
  private byToken = new Map<string, string>();
  private timer: NodeJS.Timeout | null = null;

  constructor(private path: string | null, private maxMatches = 50_000) {
    if (path && existsSync(path)) {
      this.db = JSON.parse(readFileSync(path, "utf8")) as DbFile;
      for (const u of Object.values(this.db.users)) this.byToken.set(u.tokenHash, u.id);
    }
  }

  private clone<T>(v: T): T {
    return structuredClone(v);
  }

  private schedule(): void {
    if (!this.path || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 200);
  }

  flush(): void {
    if (!this.path) return;
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.db));
    renameSync(tmp, this.path);
  }

  async createUser(u: UserRecord): Promise<void> {
    if (this.db.users[u.id]) throw new Error("user exists");
    this.db.users[u.id] = this.clone(u);
    this.byToken.set(u.tokenHash, u.id);
    this.schedule();
  }

  async getUser(id: string): Promise<UserRecord | null> {
    const u = this.db.users[id];
    return u ? withDefaults(this.clone(u)) : null;
  }

  async findUserByTokenHash(hash: string): Promise<UserRecord | null> {
    const id = this.byToken.get(hash);
    return id ? this.getUser(id) : null;
  }

  async findUserByAuthId(authUserId: string): Promise<UserRecord | null> {
    const u = Object.values(this.db.users).find((x) => x.authUserId === authUserId);
    return u ? this.getUser(u.id) : null;
  }

  async saveUser(u: UserRecord): Promise<void> {
    const prev = this.db.users[u.id];
    if (!prev) throw new Error("unknown user");
    if (prev.tokenHash !== u.tokenHash) { this.byToken.delete(prev.tokenHash); this.byToken.set(u.tokenHash, u.id); }
    this.db.users[u.id] = this.clone(u);
    this.schedule();
  }

  async addMatch(m: MatchRecord): Promise<void> {
    this.db.matches.push(this.clone(m));
    if (this.db.matches.length > this.maxMatches) this.db.matches.splice(0, this.db.matches.length - this.maxMatches);
    this.schedule();
  }

  async countMatchesBetween(a: string, b: string, since: number): Promise<number> {
    let n = 0;
    for (const m of this.db.matches) {
      if (m.at < since) continue;
      if ((m.players[0] === a && m.players[1] === b) || (m.players[0] === b && m.players[1] === a)) n++;
    }
    return n;
  }

  async leaderboard(lang: LearningLang, limit: number, season: number): Promise<LeaderboardRow[]> {
    return Object.values(this.db.users)
      .filter((u) => u.season === season && (u.seasonGames?.[lang] ?? 0) > 0 && !u.flags?.underReview)
      .map((u) => ({ userId: u.id, name: u.name, rating: u.ratings[lang] ?? 1000 }))
      .sort((x, y) => y.rating - x.rating)
      .slice(0, limit);
  }

  async listForModeration(opts: { q?: string; limit: number; now: number }): Promise<UserRecord[]> {
    const q = opts.q?.trim().toLowerCase();
    const weekAgo = opts.now - 7 * 86_400_000;
    const hit = (u: UserRecord) => q
      ? u.id === q || u.name.toLowerCase().includes(q)
      : (u.flags.reports ?? []).some((r) => r.at > weekAgo) || (u.flags.mutedUntil ?? 0) > opts.now || (u.flags.bannedUntil ?? 0) > opts.now || !!u.flags.underReview;
    return Object.values(this.db.users).filter(hit).sort((a, b) => b.lastSeenAt - a.lastSeenAt).slice(0, opts.limit).map((u) => this.clone(u));
  }

  async deleteUser(id: string): Promise<void> {
    const u = this.db.users[id];
    if (!u) return;
    this.byToken.delete(u.tokenHash);
    delete this.db.users[id];
    for (const m of this.db.matches) m.players = m.players.map((p) => (p === id ? null : p)) as MatchRecord["players"];
    this.schedule();
  }

  async close(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.flush();
  }
}
