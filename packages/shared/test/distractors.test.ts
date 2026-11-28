import { describe, expect, it } from "vitest";
import { createRng, pickDistractors, type WordEntry } from "../src/index.js";

let n = 0;
const w = (lemma: string, pos: string, cefr: string, topic: string | null, en: string, extra: string[] = []): WordEntry => ({
  id: `en:${lemma}:${pos}`, lang: "en", lemma, pos, cefr,
  translations: { en, "zh-Hant": `${en}字${n}`, "zh-Hans": `${en}字${n}`, ja: `${en}語${n}`, es: `${en}-${n++}` },
  tags: [...(topic ? [`topic:${topic}`] : []), ...extra],
} as unknown as WordEntry);

const bank: WordEntry[] = [
  w("cloud", "noun", "A2", "weather", "cloud"),
  w("rain", "noun", "A1", "weather", "rain"), w("snow", "noun", "A1", "weather", "snow"), w("wind", "noun", "A1", "weather", "wind"),
  w("storm", "noun", "A2", "weather", "storm"),
  w("river", "noun", "A2", "nature", "river"), w("forest", "noun", "A2", "nature", "forest"),
  w("engineer", "noun", "B1", "work", "engineer"), w("shortage", "noun", "B2", "economy", "shortage"),
  w("relief", "noun", "B2", "feelings", "relief of stress"), w("run", "verb", "A1", "sport", "run"),
  w("quickly", "adv", "A2", "daily", "quickly"), w("happy", "adj", "A1", "feelings", "happy"),
  w("rainy", "adj", "A2", "weather", "rainy", ["root:rain"]), w("rainfall", "noun", "B1", "weather", "rainfall", ["root:rain"]),
  w("mist", "noun", "B1", "weather", "cloud"), // same meaning as "cloud": must never be offered
];
const cloud = bank[0];

describe("wrong options (distractors)", () => {
  it("prefer the same part of speech, level and topic", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const d = pickDistractors(bank, cloud, ["zh-Hant", "en"], createRng(seed));
      expect(d).toHaveLength(3);
      expect(d.every((e) => e.pos === "noun")).toBe(true);
      // four weather nouns exist within one level: they are always the ones chosen
      expect(d.every((e) => e.tags?.includes("topic:weather"))).toBe(true);
    }
  });
  it("never a synonym of the answer or a word of the same root", () => {
    const rain = bank[1];
    for (let seed = 1; seed <= 30; seed++) {
      const ids = pickDistractors(bank, cloud, ["en"], createRng(seed)).map((e) => e.id);
      expect(ids).not.toContain("en:mist:noun");
      const forRain = pickDistractors(bank, rain, ["en"], createRng(seed)).map((e) => e.id);
      expect(forRain).not.toContain("en:rainfall:noun");
      expect(forRain).not.toContain("en:rainy:adj");
    }
  });
  it("words from the preferred set (an adventure chapter) come first", () => {
    const prefer = new Set(["en:river:noun", "en:forest:noun", "en:engineer:noun"]);
    const d = pickDistractors(bank, cloud, ["en"], createRng(3), 3, prefer);
    expect(new Set(d.map((e) => e.id))).toEqual(prefer);
  });
  it("falls back when a topic is thin, still same part of speech first", () => {
    const happy = bank.find((e) => e.lemma === "happy")!;
    const d = pickDistractors(bank, happy, ["en"], createRng(1));
    expect(d).toHaveLength(3);
    expect(d[0].pos).toBe("adj"); // rainy is the only other adjective
  });
});
