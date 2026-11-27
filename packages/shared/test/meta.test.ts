import { describe, expect, it } from "vitest";
import {
  CHAT, ProfanityFilter, containsUrl, takeToken, validateChatText, isNearby,
  cefrCompatible, questionLevels, dailyRotation, HOUSE_TIERS, FURNITURE, sellBackPrice, canBuyHouse, SHOP,
  levelForXp, xpForLevel, xpForMatch, startPlacement, placementAnswer, placementDone, placementLevel, placementResult,
  PLACEMENT_QUESTIONS,
} from "../src/index.js";

describe("cefr gate", () => {
  it("same or adjacent only; question levels are the overlap", () => {
    expect(cefrCompatible("A1", "A2")).toBe(true);
    expect(cefrCompatible("A1", "B1")).toBe(false);
    expect(questionLevels("A2", "A1")).toEqual(["A1", "A2"]);
    expect(questionLevels("B1", "B1")).toEqual(["B1"]);
    expect(() => questionLevels("A1", "B2")).toThrow();
  });
});

describe("economy", () => {
  it("house ladder matches the design", () => {
    expect(HOUSE_TIERS.map((h) => h.price)).toEqual([0, 2000, 8000, 25000]);
    for (let i = 1; i < HOUSE_TIERS.length; i++) {
      expect(HOUSE_TIERS[i].grid.w * HOUSE_TIERS[i].grid.h).toBeGreaterThan(HOUSE_TIERS[i - 1].grid.w * HOUSE_TIERS[i - 1].grid.h);
      expect(HOUSE_TIERS[i].minLevel).toBeGreaterThan(HOUSE_TIERS[i - 1].minLevel);
    }
    expect(canBuyHouse(HOUSE_TIERS[1], 5000, 1)).toBe(false);
  });
  it("furniture prices in range, sell-back 30%, no trading", () => {
    for (const f of FURNITURE.filter((x) => !x.rewardOnly)) { // adventure rewards are not sold
      expect(f.price).toBeGreaterThanOrEqual(100);
      expect(f.price).toBeLessThanOrEqual(3000);
    }
    expect(sellBackPrice(FURNITURE[0])).toBe(30);
    expect(SHOP.allowTrading).toBe(false);
    expect(SHOP.allowGifting).toBe(false);
  });
  it("daily rotation is deterministic per day", () => {
    expect(dailyRotation("2026-11-27")).toEqual(dailyRotation("2026-11-27"));
    expect(dailyRotation("2026-11-27")).toHaveLength(SHOP.dailyRotationSize);
  });
});

describe("progression", () => {
  it("levels grow with xp", () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(xpForLevel(5))).toBe(5);
    expect(levelForXp(xpForLevel(5) - 1)).toBe(4);
    expect(xpForMatch("win", true, 10)).toBe(15);
    expect(xpForMatch("win", false, 1)).toBe(0);
  });
});

describe("placement", () => {
  it("a strong player climbs to the top level; a weak one stays at A1", () => {
    let s = startPlacement("B1");
    while (!placementDone(s)) s = placementAnswer(s, true);
    expect(s.asked).toHaveLength(PLACEMENT_QUESTIONS);
    expect(placementResult(s)).toBe("B1");
    let w = startPlacement("B1");
    while (!placementDone(w)) w = placementAnswer(w, false);
    expect(placementResult(w)).toBe("A1");
    expect(placementLevel(w)).toBe("A1");
  });
  it("an alternating player lands in the middle", () => {
    let s = startPlacement("B1");
    let i = 0;
    while (!placementDone(s)) s = placementAnswer(s, placementLevel(s) === "A1" || (placementLevel(s) === "A2" && i++ % 2 === 0));
    expect(["A1", "A2"]).toContain(placementResult(s));
  });
});

describe("chat", () => {
  it("rejects long, empty and URL messages", () => {
    expect(validateChatText("")).toBe("empty");
    expect(validateChatText("a".repeat(CHAT.maxChars + 1))).toBe("too-long");
    expect(validateChatText("字".repeat(CHAT.maxChars))).toBeNull();
    expect(validateChatText("join www.example.com")).toBe("url");
    expect(containsUrl("go to example . com now")).toBe(true);
    expect(validateChatText("good game!")).toBeNull();
  });
  it("masks filtered words even with separators", () => {
    const f = new ProfanityFilter(["badword"]);
    expect(f.clean("you b.a.d.w.o.r.d").flagged).toBe(true);
    expect(f.clean("hello").flagged).toBe(false);
  });
  it("rate limits bursts", () => {
    let b;
    const results: boolean[] = [];
    for (let i = 0; i < 5; i++) { const r = takeToken(b, 0); results.push(r.ok); b = r.bucket; }
    expect(results).toEqual([true, true, true, false, false]);
    expect(takeToken(b, CHAT.refillMs).ok).toBe(true);
  });
  it("nearby radius", () => {
    expect(isNearby({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(true);
    expect(isNearby({ x: 0, y: 0 }, { x: 30, y: 0 })).toBe(false);
  });
});

import { seasonAt, seasonBounds, softReset, daysLeftInSeason, SEASON } from "../src/index.js";
describe("seasons", () => {
  it("numbers seasons from the epoch", () => {
    expect(seasonAt(SEASON.epoch)).toBe(1);
    expect(seasonAt(SEASON.epoch - 1)).toBe(1);
    const s2 = seasonBounds(2);
    expect(seasonAt(s2.start)).toBe(2);
    expect(seasonAt(s2.end - 1)).toBe(2);
    expect(daysLeftInSeason(s2.start)).toBe(SEASON.lengthDays);
  });
  it("soft reset halves the distance to 1000", () => {
    expect(softReset(1400)).toBe(1200);
    expect(softReset(800)).toBe(900);
    expect(softReset(1000)).toBe(1000);
  });
});
