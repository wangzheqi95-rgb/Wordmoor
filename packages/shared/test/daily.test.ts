import { describe, expect, it } from "vitest";
import { addGoalProgress, claimGoal, DAILY_GOALS, goalsForDay, rollGoals } from "../src/index.js";

describe("daily goals (design doc §6.5 v3.6)", () => {
  it("3 different goals per day, stable for a player and day, varying across days", () => {
    const g = goalsForDay("u1", "2026-11-28");
    expect(g).toHaveLength(3);
    expect(new Set(g.map((x) => x.kind)).size).toBe(3);
    expect(goalsForDay("u1", "2026-11-28")).toEqual(g);
    const sets = new Set(Array.from({ length: 20 }, (_, i) => goalsForDay("u1", `2026-12-${String(i + 1).padStart(2, "0")}`).map((x) => x.kind).join()));
    expect(sets.size).toBeGreaterThan(1);
  });

  it("progress caps at the target; claiming pays once and only when done", () => {
    const s = rollGoals(undefined, "u1", "2026-11-28");
    s.goals = [{ kind: "battle", target: 1, progress: 0, claimed: false }, { kind: "correct", target: 15, progress: 0, claimed: false }, { kind: "town", target: 1, progress: 0, claimed: false }];
    expect(addGoalProgress(s, "review", 5)).toBe(false); // not one of today's goals
    expect(claimGoal(s, 1)).toEqual({ ok: false, error: "not-done" });
    addGoalProgress(s, "correct", 9); addGoalProgress(s, "correct", 9);
    expect(s.goals[1].progress).toBe(15);
    expect(claimGoal(s, 1)).toEqual({ ok: true, coins: DAILY_GOALS.coins, streak: 1 });
    expect(claimGoal(s, 1)).toEqual({ ok: false, error: "claimed" });
    expect(claimGoal(s, 7)).toEqual({ ok: false, error: "no-goal" });
    addGoalProgress(s, "battle");
    expect(claimGoal(s, 0)).toMatchObject({ ok: true, streak: 1 }); // second claim the same day: streak unchanged
  });

  it("streak grows on consecutive days and resets after a missed day", () => {
    let s = rollGoals(undefined, "u1", "2026-11-28");
    const finishOne = () => { const g = s.goals[0]; g.progress = g.target; return claimGoal(s, 0); };
    expect(finishOne()).toMatchObject({ streak: 1 });
    s = rollGoals(s, "u1", "2026-11-29");
    expect(s.goals.every((g) => g.progress === 0 && !g.claimed)).toBe(true);
    expect(finishOne()).toMatchObject({ streak: 2 });
    s = rollGoals(s, "u1", "2026-12-01"); // skipped the 30th
    expect(s.streak).toBe(0);
    expect(finishOne()).toMatchObject({ streak: 1 });
    expect(rollGoals(s, "u1", "2026-12-01")).toBe(s); // same day: unchanged
  });
});
