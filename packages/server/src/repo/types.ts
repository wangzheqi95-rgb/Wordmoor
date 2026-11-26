import type { Cefr, LearningLang, NativeLang } from "@lingo/shared";

export interface DailyCounters {
  /** UTC day key YYYY-MM-DD */
  day: string;
  earned: number;
  earnedFromBots: number;
  hadHumanWin: boolean;
}

export interface UserRecord {
  id: string;
  name: string;
  tokenHash: string;
  native: NativeLang;
  createdAt: number;
  lastSeenAt: number;
  coins: number;
  xp: number;
  ratings: Partial<Record<LearningLang, number>>;
  /** Rated (human) games per learning language, drives the ELO K-factor. */
  ratedGames: Partial<Record<LearningLang, number>>;
  gamesPlayed: number;
  bands: Partial<Record<LearningLang, Cefr>>;
  daily: DailyCounters;
  /** Anti-cheat counters (inhumanly fast answers etc.). */
  flags: { fastAnswers: number; reviewed: boolean };
}

export interface MatchRecord {
  id: string;
  at: number;
  learning: LearningLang;
  /** userId or null for the bot. */
  players: [string | null, string | null];
  winner: 0 | 1 | "draw";
  reason: "hp" | "rounds" | "forfeit";
  rounds: number;
  ratingAfter: [number | null, number | null];
  coins: [number, number];
}

export interface LeaderboardRow {
  userId: string;
  name: string;
  rating: number;
}

/**
 * Persistence boundary. LocalJsonRepository is used today; SupabaseRepository
 * (see supabase/migrations) implements the same interface later.
 */
export interface Repository {
  createUser(u: UserRecord): Promise<void>;
  getUser(id: string): Promise<UserRecord | null>;
  findUserByTokenHash(hash: string): Promise<UserRecord | null>;
  saveUser(u: UserRecord): Promise<void>;
  addMatch(m: MatchRecord): Promise<void>;
  /** Matches between two specific users since `since` (ms). */
  countMatchesBetween(a: string, b: string, since: number): Promise<number>;
  leaderboard(lang: LearningLang, limit: number): Promise<LeaderboardRow[]>;
  close(): Promise<void>;
}
