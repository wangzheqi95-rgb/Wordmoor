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

  async saveUser(u: UserRecord): Promise<void> {
    if (!this.db.users[u.id]) throw new Error("unknown user");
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
    for (let i = this.db.matches.length - 1; i >= 0; i--) {
      const m = this.db.matches[i];
      if (m.at < since) break;
      if ((m.players[0] === a && m.players[1] === b) || (m.players[0] === b && m.players[1] === a)) n++;
    }
    return n;
  }

  async leaderboard(lang: LearningLang, limit: number, season: number): Promise<LeaderboardRow[]> {
    return Object.values(this.db.users)
      .filter((u) => u.season === season && (u.seasonGames?.[lang] ?? 0) > 0)
      .map((u) => ({ userId: u.id, name: u.name, rating: u.ratings[lang] ?? 1000 }))
      .sort((x, y) => y.rating - x.rating)
      .slice(0, limit);
  }

  async close(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.flush();
  }
}
