import { describe, expect, it } from "vitest";
import { ANTI_CHEAT, assessBattle, median, needsReview } from "../src/index.js";

describe("anti-cheat heuristics", () => {
  it("median", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
  it("a normal fast human is not suspicious", () => {
    const r = assessBattle([1400, 1800, 2200, 1100, 2500, 1600, 1900, 1300, 2100, 1700], 9);
    expect(r).toMatchObject({ fastAnswers: 0, suspicious: false });
  });
  it("a scripted client (fast AND accurate) is", () => {
    const r = assessBattle([300, 320, 310, 500, 400, 330, 290, 350, 410, 380], 10);
    expect(r.suspicious).toBe(true);
    expect(r.fastAnswers).toBeGreaterThan(3);
  });
  it("fast but inaccurate guessing is not a pattern hit (it already loses)", () => {
    expect(assessBattle(Array(10).fill(400), 3).suspicious).toBe(false);
  });
  it("review thresholds and moderator clearance", () => {
    expect(needsReview({ fastAnswers: ANTI_CHEAT.reviewFastAnswers, reviewed: false })).toBe(true);
    expect(needsReview({ fastAnswers: 0, suspiciousBattles: ANTI_CHEAT.reviewSuspiciousBattles, reviewed: false })).toBe(true);
    expect(needsReview({ fastAnswers: 100, reviewed: true })).toBe(false);
    expect(needsReview({ fastAnswers: 2, reviewed: false })).toBe(false);
  });
});
