/** Daily goals on the server: progress is counted here (battles, town) or reported by the client (review). */
import { addGoalProgress, rollGoals, utcDayKey, type GoalKind } from "@lingo/shared";
import type { UserRecord } from "./repo/types.js";

/** Bring the user's goals to today and add progress. Returns true if the record changed. */
export function countGoal(u: UserRecord, kind: GoalKind, n: number, now = Date.now()): boolean {
  const before = u.goals;
  u.goals = rollGoals(u.goals, u.id, utcDayKey(now));
  return addGoalProgress(u.goals, kind, n) || u.goals !== before;
}
