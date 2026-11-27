import { describe, expect, it } from "vitest";
import {
  computeReward, ECONOMY, ELO, expectedScore, kFactor, recordCorrect, recordMiss, reviewWeights, updateRating,
  botProfileFor, botAnswer, createRng, DEFAULT_BATTLE_CONFIG, IDK_CHOICE, cefrForRating, cefrNeighbourhood,
} from "../src/index.js";

describe("elo", () => {
  it("expected score is symmetric", () => {
    expect(expectedScore(1200, 1000) + expectedScore(1000, 1200)).toBeCloseTo(1);
    expect(expectedScore(1000, 1000)).toBe(0.5);
  });
  it("winner gains, loser loses, zero-sum for equal K", () => {
    const a = updateRating(1000, 1000, 1, 24);
    const b = updateRating(1000, 1000, 0, 24);
    expect(a).toBe(1012);
    expect(b).toBe(988);
  });
  it("K factor: provisional, normal and bot", () => {
    expect(kFactor(0, false)).toBe(ELO.kNew);
    expect(kFactor(50, false)).toBe(ELO.kNormal);
    expect(ELO.provisionalGames).toBe(10);
    expect(kFactor(0, true)).toBe(ELO.kBot);
  });
  it("respects the rating floor", () => {
    expect(updateRating(ELO.floor, 3000, 0, 40)).toBe(ELO.floor);
  });
});

describe("rewards / anti-farming", () => {
  const base = {
    result: "win" as const, vsBot: false, correct: 8, answeredRounds: 9, roundsPlayed: 10,
    opponentForfeited: false, earnedToday: 0, earnedTodayFromBots: 0, recentMatchesVsOpponent: 0, hadWinToday: true,
  };
  it("human win pays win coins + per-correct", () => {
    expect(computeReward(base).coins).toBe(ECONOMY.winCoins + 8 * ECONOMY.perCorrectCoin);
  });
  it("first win of the day bonus", () => {
    expect(computeReward({ ...base, hadWinToday: false }).coins).toBe(ECONOMY.winCoins + 8 * ECONOMY.perCorrectCoin + ECONOMY.firstWinBonus);
  });
  it("bot matches pay less and are unrated", () => {
    const r = computeReward({ ...base, vsBot: true });
    expect(r.coins).toBe(Math.floor((ECONOMY.winCoins + 8 * ECONOMY.perCorrectCoin) * ECONOMY.botMultiplier));
    expect(r.rated).toBe(false);
  });
  it("bot earnings have their own daily cap", () => {
    const r = computeReward({ ...base, vsBot: true, earnedTodayFromBots: ECONOMY.botDailyCap - 3 });
    expect(r.coins).toBe(3);
    expect(r.capped).toBe(true);
  });
  it("owner economy numbers", () => {
    expect(computeReward(base).coins).toBe(50);
    expect(computeReward({ ...base, result: "loss" }).coins).toBe(15);
    expect(computeReward({ ...base, hadWinToday: false }).coins).toBe(150);
  });
  it("idle players earn nothing", () => {
    expect(computeReward({ ...base, answeredRounds: 1 }).coins).toBe(0);
  });
  it("daily cap clamps", () => {
    const r = computeReward({ ...base, earnedToday: ECONOMY.dailyCap - 5 });
    expect(r.coins).toBe(5);
    expect(r.capped).toBe(true);
    expect(computeReward({ ...base, earnedToday: ECONOMY.dailyCap }).coins).toBe(0);
  });
  it("farming the same opponent is reduced and unrated", () => {
    const r = computeReward({ ...base, recentMatchesVsOpponent: ECONOMY.repeatOpponentFreeMatches });
    expect(r.rated).toBe(false);
    expect(r.coins).toBeLessThan(ECONOMY.winCoins);
  });
  it("early forfeit win pays only the loss payout", () => {
    const r = computeReward({ ...base, opponentForfeited: true, roundsPlayed: 1, answeredRounds: 3 });
    expect(r.coins).toBe(ECONOMY.lossCoins + 8 * ECONOMY.perCorrectCoin);
  });
});

describe("spaced repetition", () => {
  it("miss adds a due item; correct when due promotes; graduates after last box", () => {
    let items = recordMiss([], "en:cat:noun", 0);
    expect(items[0]).toMatchObject({ box: 0, dueAt: 0, lapses: 1 });
    expect(reviewWeights(items, 0).get("en:cat:noun")).toBeGreaterThan(1);
    items = recordCorrect(items, "en:cat:noun", 10);
    expect(items[0].box).toBe(1);
    expect(items[0].dueAt).toBeGreaterThan(10);
    // not due -> no promotion
    expect(recordCorrect(items, "en:cat:noun", 11)[0].box).toBe(1);
    let t = 0;
    for (let i = 0; i < 10 && items.length; i++) { t += 1e12; items = recordCorrect(items, "en:cat:noun", t); }
    expect(items.length).toBe(0);
  });
  it("missing again resets to box 0 and counts lapses", () => {
    let items = recordMiss([], "x", 0);
    items = recordCorrect(items, "x", 1);
    items = recordMiss(items, "x", 2);
    expect(items[0]).toMatchObject({ box: 0, lapses: 2 });
  });
});

describe("bot + cefr", () => {
  it("stronger players face more accurate, faster bots", () => {
    const weak = botProfileFor(800), strong = botProfileFor(1800);
    expect(strong.accuracy).toBeGreaterThan(weak.accuracy);
    expect(strong.meanMs).toBeLessThan(weak.meanMs);
    expect(strong.accuracy).toBeLessThan(1);
  });
  it("bot answers are valid and within the time limit", () => {
    const rng = createRng(7);
    const p = botProfileFor(1000);
    let correct = 0, idk = 0;
    for (let i = 0; i < 500; i++) {
      const a = botAnswer(p, 2, 4, DEFAULT_BATTLE_CONFIG, rng);
      if (a.choice !== null && a.choice !== IDK_CHOICE) expect(a.choice).toBeGreaterThanOrEqual(0);
      if (a.choice !== null) expect(a.choice).toBeLessThan(4);
      if (a.choice === IDK_CHOICE) idk++;
      expect(a.elapsedMs).toBeLessThanOrEqual(DEFAULT_BATTLE_CONFIG.roundTimeMs);
      if (a.choice === 2) correct++;
    }
    expect(correct / 500).toBeGreaterThan(p.accuracy - 0.1);
    expect(correct / 500).toBeLessThan(p.accuracy + 0.1);
    expect(idk).toBeGreaterThan(0); // unsure bots sometimes say "I don't know"
  });
  it("cefr helpers", () => {
    expect(cefrForRating(1000)).toBe("A1");
    expect(cefrForRating(1160)).toBe("A2");
    expect(cefrForRating(5000)).toBe("C2");
    expect(cefrNeighbourhood("A1", 1)).toEqual(["A1", "A2"]);
  });
});
