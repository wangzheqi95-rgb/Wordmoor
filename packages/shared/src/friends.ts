/**
 * Friends: a weekly leaderboard among friends and a small daily gift (design doc §16, 2026-11-28).
 * Weeks are ISO weeks in UTC (Monday to Sunday). Gift coins are new coins (the giver loses nothing); limits keep
 * alt accounts from farming them. Under-13s have no server account, so neither feature reaches them.
 */
export const FRIEND_GIFT = {
  coins: 20,
  /** Gifts a player may send per UTC day (to one friend each). */
  sendPerDay: 1,
  /** Gifts a player may receive per UTC day (more are refused, the giver may pick someone else). */
  receivePerDay: 5,
  /** The giver's account must be this old and have played this many games (anti-farm). */
  minAccountDays: 3,
  minGames: 5,
} as const;

/** ISO week key in UTC, e.g. "2026-W48". */
export function weekKey(now: number): string {
  const d = new Date(now);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  const thursday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3);
  const year = new Date(thursday).getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const firstThursday = Date.UTC(year, 0, 4 - ((jan4.getUTCDay() + 6) % 7) + 3);
  const week = 1 + Math.round((thursday - firstThursday) / (7 * 86400000));
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export interface WeeklyStats { week: string; correct: number; battles: number }

/** Add to this week's numbers (a new week starts from zero). Returns the new record. */
export function bumpWeekly(w: WeeklyStats | undefined, now: number, add: { correct?: number; battles?: number }): WeeklyStats {
  const week = weekKey(now);
  const base = w && w.week === week ? w : { week, correct: 0, battles: 0 };
  return { week, correct: base.correct + Math.max(0, add.correct ?? 0), battles: base.battles + Math.max(0, add.battles ?? 0) };
}

/** This week's numbers (zero when the record is from an earlier week). */
export function weeklyNow(w: WeeklyStats | undefined, now: number): { correct: number; battles: number } {
  return w && w.week === weekKey(now) ? { correct: w.correct, battles: w.battles } : { correct: 0, battles: 0 };
}

export interface GiftState { day: string; sentTo: string[]; received: number }

export interface FriendWeeklyRow {
  id: string;
  name: string;
  me: boolean;
  correct: number;
  battles: number;
  /** Whether I could send this friend a gift right now. */
  canGift: boolean;
  /** I already sent this friend today's gift. */
  giftedToday?: boolean;
}

export interface FriendWeeklyResponse {
  week: string;
  rows: FriendWeeklyRow[];
  /** Gifts I can still send today, and why not if 0. */
  giftsLeft: number;
  giftBlocked?: "new-account";
}

/** Rank by correct answers this week, then battles, then name. */
export function rankWeekly(rows: FriendWeeklyRow[]): FriendWeeklyRow[] {
  return [...rows].sort((a, b) => b.correct - a.correct || b.battles - a.battles || a.name.localeCompare(b.name));
}

/** Why a gift from `giver` to `receiver` is refused (null = allowed). Caller has brought both gift states to today. */
export function giftRefusal(
  giver: { id: string; friends: readonly string[]; createdAt: number; gamesPlayed: number; gifts: GiftState },
  receiver: { id: string; friends: readonly string[]; gifts: GiftState },
  now: number,
): string | null {
  if (giver.id === receiver.id) return "self";
  if (!giver.friends.includes(receiver.id) || !receiver.friends.includes(giver.id)) return "not-friends";
  if (now - giver.createdAt < FRIEND_GIFT.minAccountDays * 86400000 || giver.gamesPlayed < FRIEND_GIFT.minGames) return "new-account";
  if (giver.gifts.sentTo.length >= FRIEND_GIFT.sendPerDay) return "sent-today";
  if (receiver.gifts.received >= FRIEND_GIFT.receivePerDay) return "receiver-full";
  return null;
}

/** Gift state for `day` (resets each UTC day). */
export function giftsToday(g: GiftState | undefined, day: string): GiftState {
  return g && g.day === day ? g : { day, sentTo: [], received: 0 };
}
