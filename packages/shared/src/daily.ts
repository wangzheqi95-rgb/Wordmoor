/**
 * Daily goals (design doc §6.5, v3.6): a ~10-minute daily loop with at most 3 goals, drawn per player per day
 * from "play a battle / answer words correctly / review words / say hi in town". Rewards are coins only, which
 * buy looks and houses (never battle strength); claiming the first goal of a day extends the streak.
 */
import { createRng, shuffle } from "./rng.js";

export const GOAL_KINDS = ["battle", "correct", "review", "town"] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];

/** How much of each kind completes a goal. */
export const GOAL_TARGET: Record<GoalKind, number> = { battle: 1, correct: 15, review: 5, town: 1 };

export const DAILY_GOALS = {
  perDay: 3,
  /** Coins per claimed goal (design doc §10.2: 3 x 40; outside the 800 battle cap). */
  coins: 40,
  /** Most review progress a client may report in one call (review is done offline). */
  maxReviewReport: 20,
} as const;

export interface DailyGoal { kind: GoalKind; target: number; progress: number; claimed: boolean }
export interface DailyGoalsState {
  day: string;
  goals: DailyGoal[];
  /** Days in a row with at least one claimed goal, and the last such day. */
  streak: number;
  streakDay: string;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** The player's 3 goals for a UTC day (deterministic, so a reload shows the same ones). */
export function goalsForDay(userId: string, day: string): DailyGoal[] {
  const kinds = shuffle(createRng(hash(`${userId}|${day}`)), [...GOAL_KINDS]).slice(0, DAILY_GOALS.perDay);
  // keep a stable display order
  kinds.sort((a, b) => GOAL_KINDS.indexOf(a) - GOAL_KINDS.indexOf(b));
  return kinds.map((kind) => ({ kind, target: GOAL_TARGET[kind], progress: 0, claimed: false }));
}

const prevDay = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Today's state: new goals when the day changed; the streak is dropped when a whole day was missed. */
export function rollGoals(s: DailyGoalsState | undefined, userId: string, day: string): DailyGoalsState {
  if (s && s.day === day) return s;
  const keepStreak = !!s && (s.streakDay === day || s.streakDay === prevDay(day));
  return { day, goals: goalsForDay(userId, day), streak: keepStreak ? s!.streak : 0, streakDay: keepStreak ? s!.streakDay : "" };
}

/** Count progress towards today's goals of that kind (no-op if today has none). Returns true if anything changed. */
export function addGoalProgress(s: DailyGoalsState, kind: GoalKind, n = 1): boolean {
  let changed = false;
  for (const g of s.goals) if (g.kind === kind && g.progress < g.target && n > 0) {
    g.progress = Math.min(g.target, g.progress + Math.floor(n));
    changed = true;
  }
  return changed;
}

export type ClaimResult = { ok: true; coins: number; streak: number } | { ok: false; error: "no-goal" | "not-done" | "claimed" };

/** Claim a finished goal: coins, and the first claim of the day extends the streak. */
export function claimGoal(s: DailyGoalsState, index: number): ClaimResult {
  const g = s.goals[index];
  if (!Number.isInteger(index) || !g) return { ok: false, error: "no-goal" };
  if (g.claimed) return { ok: false, error: "claimed" };
  if (g.progress < g.target) return { ok: false, error: "not-done" };
  g.claimed = true;
  if (s.streakDay !== s.day) { s.streak = s.streakDay === prevDay(s.day) ? s.streak + 1 : 1; s.streakDay = s.day; }
  return { ok: true, coins: DAILY_GOALS.coins, streak: s.streak };
}
