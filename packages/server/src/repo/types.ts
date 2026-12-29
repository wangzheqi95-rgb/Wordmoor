import { newHouse, type ReviewItem, type ReviewLogEntry, type Cefr, type DailyGoalsState, type GiftState, type GuestNote, type HouseState, type HouseVisits, type LearningLang, type NativeLang, type OfflineDaily, type WeeklyStats } from "@lingo/shared";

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
  /** Supabase Auth user id once the guest links a real login. */
  authUserId?: string;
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
  /** When each band was last set by a placement quiz (ms); retakes are rate-limited. */
  bandsSetAt?: Partial<Record<LearningLang, number>>;
  daily: DailyCounters;
  /** Anti-cheat counters (inhumanly fast answers etc.). */
  flags: {
    fastAnswers: number;
    suspiciousBattles?: number;
    /** Set by anti-cheat thresholds; hides the account from leaderboards until cleared. */
    underReview?: boolean;
    /** Moderator cleared the account. */
    reviewed: boolean;
    mutedUntil?: number;
    /** Chat reports (kept 7 days): who, when, and the reported line. */
    reports?: { by: string; at: number; text?: string }[];
    /** Set by a moderator: the account cannot sign in or play online until then (ms). */
    bannedUntil?: number;
    /** Moderator actions on this account, newest last (kept 20). */
    modLog?: { at: number; action: string; note?: string }[];
  };
  house: HouseState;
  social: SocialState;
  settings: UserSettings;
  /** Season id the ratings belong to (ratings reset softly at season change). */
  season: number;
  /** Rated games per language in the current season (ladder eligibility). */
  seasonGames?: Partial<Record<LearningLang, number>>;
  /** Prompt word ids of the last ranked matches (newest first), so words do not repeat across 5 matches. */
  recentPrompts?: string[];
  /** Today's 3 daily goals and the streak (design doc §6.5 v3.6). */
  goals?: DailyGoalsState;
  /** Adventure progress: best stars per stage / boss id, per learning language. */
  adventure?: Partial<Record<LearningLang, Record<string, number>>>;
  /** This week's correct answers and battles (friends' weekly board). */
  weekly?: WeeklyStats;
  /** Friend gifts sent / received today. */
  gifts?: GiftState;
  /**
   * Spaced repetition per learning language (spec 12/26): the review cards (u = server time it last changed, for
   * syncing other devices) and the newest answer records.
   */
  srs?: Partial<Record<LearningLang, { items: (ReviewItem & { u: number })[]; log: ReviewLogEntry[] }>>;
  /** Offline adventure battles credited to the weekly board today (anti-inflation cap). */
  offlineDaily?: OfflineDaily;
}

export interface SocialState {
  friends: string[];
  /** Pending friend requests received (user ids). */
  requests: string[];
  blocked: string[];
  likesReceived: number;
  /** UTC day + user ids this user has liked that day (one like per house per day). */
  likesGiven: { day: string; ids: string[] };
  /** Notes visitors left in this user's house (newest first). */
  guestbook?: GuestNote[];
}

export interface UserSettings {
  chatFreeText: boolean;
  /** Who may visit the house (and write on its board); default everyone (teens: friends, design doc §16.2). */
  houseVisits?: HouseVisits;
}

/** Fill fields added after a record was first written (forward-compatible storage). */
export function withDefaults(u: UserRecord): UserRecord {
  u.house ??= newHouse();
  u.social ??= { friends: [], requests: [], blocked: [], likesReceived: 0, likesGiven: { day: "", ids: [] } };
  u.settings ??= { chatFreeText: true };
  u.flags ??= { fastAnswers: 0, reviewed: false };
  u.season ??= 1;
  u.bandsSetAt ??= {};
  return u;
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
  findUserByAuthId(authUserId: string): Promise<UserRecord | null>;
  saveUser(u: UserRecord): Promise<void>;
  addMatch(m: MatchRecord): Promise<void>;
  /** Matches between two specific users since `since` (ms). */
  countMatchesBetween(a: string, b: string, since: number): Promise<number>;
  /** Top ratings for a language among players active in `season`. */
  leaderboard(lang: LearningLang, limit: number, season: number): Promise<LeaderboardRow[]>;
  /**
   * Moderation queue: with `q`, accounts whose id equals it or whose name contains it; without, accounts with
   * recent reports, a mute, a ban or an anti-cheat review flag. Most recently seen first.
   */
  listForModeration(opts: { q?: string; limit: number; now: number }): Promise<UserRecord[]>;
  /** Remove an account and everything stored under it; its past matches keep only an empty seat. */
  deleteUser(id: string): Promise<void>;
  close(): Promise<void>;
}
