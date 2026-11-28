import { describe, expect, it } from "vitest";
import { buildQuestion, CHAPTERS, createRng, topicsOf } from "@lingo/shared";
import { loadSeedBank } from "../src/index.js";
import { rates, sample } from "../scripts/distractor-sample.js";

describe("wrong options on the real word bank (all four languages)", () => {
  it("almost always the same part of speech, level and topic", () => {
    const r = rates(sample(50, 7));
    expect(r.samePos).toBeGreaterThanOrEqual(0.97);
    expect(r.nearLevel).toBeGreaterThanOrEqual(0.97);
    expect(r.sameTopic).toBeGreaterThanOrEqual(0.8);
  });
  it("every word has a topic", () => {
    const missing = loadSeedBank().filter((e) => topicsOf(e).length === 0);
    expect(missing.map((e) => e.id)).toEqual([]);
  });
  it("the chapter 4 boss question 'cloud' gets weather words as wrong options", () => {
    const bank = loadSeedBank();
    const ch4 = CHAPTERS.find((c) => c.id === "ch4")!;
    const ids = new Set(ch4.words.en.map((l) => bank.find((e) => e.lang === "en" && e.lemma === l)!.id));
    const cloud = bank.find((e) => e.lang === "en" && e.lemma === "cloud")!;
    for (let seed = 1; seed <= 20; seed++) {
      const q = buildQuestion(bank, cloud, ["zh-Hant"], createRng(seed), "meaning", ids);
      const wrong = q.optionIds.filter((id) => id !== cloud.id).map((id) => bank.find((e) => e.id === id)!);
      expect(wrong.every((e) => e.pos === "noun" && topicsOf(e).includes("weather"))).toBe(true);
    }
  });
});
