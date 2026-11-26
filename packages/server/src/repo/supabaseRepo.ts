import type { LearningLang } from "@lingo/shared";
import type { LeaderboardRow, MatchRecord, Repository, UserRecord } from "./types.js";

/**
 * Placeholder for the hosted Postgres (Supabase) implementation. The schema
 * lives in /supabase/migrations. Wiring it needs a Supabase project + service
 * key, which only the owner can create (see PROGRESS.md "需要小黑處理").
 */
export class SupabaseRepository implements Repository {
  constructor(private url: string, private serviceKey: string) {}
  private nope(): never {
    throw new Error("SupabaseRepository is not implemented yet: set REPO=local or finish packages/server/src/repo/supabaseRepo.ts");
  }
  async createUser(_u: UserRecord): Promise<void> { this.nope(); }
  async getUser(_id: string): Promise<UserRecord | null> { this.nope(); }
  async findUserByTokenHash(_h: string): Promise<UserRecord | null> { this.nope(); }
  async saveUser(_u: UserRecord): Promise<void> { this.nope(); }
  async addMatch(_m: MatchRecord): Promise<void> { this.nope(); }
  async countMatchesBetween(_a: string, _b: string, _s: number): Promise<number> { this.nope(); }
  async leaderboard(_l: LearningLang, _n: number, _s: number): Promise<LeaderboardRow[]> { this.nope(); }
  async close(): Promise<void> {}
}
