/** Daily goals on the server: progress is counted here (battles, town) or reported by the client (review). */
import { addGoalProgress, bumpWeekly, rollGoals, utcDayKey, type GoalKind } from "@lingo/shared";
import type { UserRecord } from "./repo/types.js";

/** Bring the user's goals to today and add progress. Returns true if the goals changed (weekly numbers may change too; callers that count battles save anyway). */
export function countGoal(u: UserRecord, kind: GoalKind, n: number, now = Date.now()): boolean {
  // friends' weekly board counts the same battles and correct answers
  if (kind === "battle" || kind === "correct") u.weekly = bumpWeekly(u.weekly, now, kind === "battle" ? { battles: n } : { correct: n });
  const before = u.goals;
  u.goals = rollGoals(u.goals, u.id, utcDayKey(now));
  return addGoalProgress(u.goals, kind, n) || u.goals !== before;
}
