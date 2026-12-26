import { describe, expect, it } from "vitest";
import {
  computeReward, ECONOMY, ELO, expectedScore, kFactor, dueCount, dueItems, gradeAnswer, mergeReview, migrateReview, review, type ReviewItem, updateRating,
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

describe("spaced repetition (FSRS, spec 12/26)", () => {
  const DAY = 86_400_000;
  const d0 = 100 * DAY;
  it("a first answer (right or wrong) makes a card due the next day", () => {
    for (const g of ["good", "again", "hard"] as const) {
      const [it] = review([], "en:cat:noun", g, d0);
      expect(it.dueAt).toBe(d0 + DAY);
      expect(it.s).toBeGreaterThan(0);
    }
  });
  it("right every time: 1 -> about a week -> about a month", () => {
    let items = review([], "w", "good", d0);
    let t = items[0].dueAt;
    items = review(items, "w", "good", t);
    const gap2 = (items[0].dueAt - t) / DAY;
    expect(gap2).toBeGreaterThanOrEqual(5); expect(gap2).toBeLessThanOrEqual(9);
    t = items[0].dueAt;
    items = review(items, "w", "good", t);
    expect((items[0].dueAt - t) / DAY).toBeGreaterThan(20);
  });
  it("a miss brings it back soon and counts a lapse; only the first answer of a day counts", () => {
    let items = review([], "w", "good", d0);
    let t = items[0].dueAt;
    items = review(items, "w", "good", t);
    t = items[0].dueAt;
    const before = items[0];
    items = review(items, "w", "again", t);
    expect(items[0].lapses).toBe(1);
    expect(items[0].dueAt - t).toBeLessThan(before.dueAt - before.lr!);
    const same = review(items, "w", "good", t + 1000);
    expect(same[0].dueAt).toBe(items[0].dueAt); // same day: not counted again
  });
  it("grades: wrong/idk/timeout again, slow or remove card hard, else good, under 0.6 s not counted", () => {
    expect(gradeAnswer({ outcome: "wrong", elapsedMs: 3000, limitMs: 7000 })).toBe("again");
    expect(gradeAnswer({ outcome: "idk", elapsedMs: 100, limitMs: 7000 })).toBe("again");
    expect(gradeAnswer({ outcome: "timeout", elapsedMs: 7000, limitMs: 7000 })).toBe("again");
    expect(gradeAnswer({ outcome: "correct", elapsedMs: 5000, limitMs: 7000 })).toBe("hard");
    expect(gradeAnswer({ outcome: "correct", elapsedMs: 2000, limitMs: 7000, eliminated: true })).toBe("hard");
    expect(gradeAnswer({ outcome: "correct", elapsedMs: 2000, limitMs: 7000 })).toBe("good");
    expect(gradeAnswer({ outcome: "correct", elapsedMs: 400, limitMs: 7000 })).toBeNull();
  });
  it("due words: at most 50 a day, the most likely forgotten first", () => {
    let items: ReviewItem[] = [];
    for (let k = 0; k < 80; k++) items = review(items, `w${k}`, "good", d0 + k * 1000);
    expect(dueCount(items, d0 + 30 * DAY)).toBe(50);
    expect(dueItems(items, d0 + 30 * DAY).length).toBe(50);
    const hard = review(review([], "a", "good", d0), "a", "again", d0 + DAY);
    const easy = review(review([], "b", "good", d0), "b", "good", d0 + DAY);
    expect(dueItems([...easy, ...hard], d0 + 60 * DAY)[0].entryId).toBe("a");
  });
  it("the daily 50 counts the due words already reviewed today (review 50 of 120: none left today; 10: 40 left)", () => {
    let items: ReviewItem[] = [];
    for (let k = 0; k < 120; k++) items = review(items, `w${k}`, "good", d0 + k * 1000);
    const t = d0 + 30 * DAY;
    let ten = items;
    for (const it of dueItems(items, t).slice(0, 10)) ten = review(ten, it.entryId, "good", t);
    expect(dueCount(ten, t)).toBe(40);
    expect(dueItems(ten, t).length).toBe(40);
    let all = items;
    for (const it of dueItems(items, t)) all = review(all, it.entryId, "good", t);
    expect(dueCount(all, t)).toBe(0);
    expect(dueItems(all, t)).toEqual([]);
    expect(dueCount(all, t + DAY)).toBe(50); // the next day brings the next 50
  });
  it("due by local day: a word learned at 20:00 is due at 19:30 the next evening (Taipei, UTC+8)", () => {
    const tz = -480, H = 3_600_000;
    const learnedAt = d0 + 12 * H; // 20:00 in Taipei
    const items = review([], "w", "good", learnedAt, Math.floor((learnedAt + 8 * H) / DAY), tz);
    expect(dueCount(items, d0 + 15.98 * H, tz)).toBe(0); // 23:59 the same evening
    expect(dueCount(items, d0 + DAY + 11.5 * H, tz)).toBe(1); // 19:30 the next day
    expect(dueCount(items, d0 + DAY - 7.9 * H, tz)).toBe(1); // 00:06 the next day
  });
  it("moving over: old items and learned words become cards due within 14 days, spread out", () => {
    const old = [{ entryId: "x", box: 2, dueAt: 0, lapses: 1, lastSeenAt: 0 }];
    const ids = Array.from({ length: 200 }, (_, k) => `en:w${k}:noun`);
    const out = migrateReview(old, ids, d0);
    expect(out.length).toBe(201);
    const days = new Set(out.map((i) => Math.round((i.dueAt - d0) / DAY)));
    for (const d of days) { expect(d).toBeGreaterThanOrEqual(1); expect(d).toBeLessThanOrEqual(14); }
    expect(days.size).toBeGreaterThan(10);
    expect(migrateReview(out, ids, d0)).toBe(out); // nothing left to move
    // a moved card behaves like a new one: its first answer makes it due the next day
    const [first] = review(out, "x", "good", d0 + 3 * DAY).filter((i) => i.entryId === "x");
    expect(first.dueAt).toBe(d0 + 4 * DAY);
  });
  it("merging two devices: the copy answered last wins", () => {
    const a = review([], "w", "good", d0);
    const b = review(a, "w", "again", d0 + 2 * DAY);
    expect(mergeReview(a, b)[0].lr).toBe(d0 + 2 * DAY);
    expect(mergeReview(b, a)[0].lr).toBe(d0 + 2 * DAY);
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
