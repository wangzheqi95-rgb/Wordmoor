import { describe, expect, it } from "vitest";
import { createRng, pickPrompt, recordMiss, REVIEW_SHARE, reviewPriorityWeights, type WordEntry } from "../src/index.js";

describe("missed words come back in solo play (spaced repetition priority)", () => {
  const tr = (i: number) => ({ en: `w${i}`, "zh-Hant": `字${i}`, "zh-Hans": `字${i}`, ja: `語${i}`, es: `p${i}` });
  const bank = Array.from({ length: 3000 }, (_, i) => ({ id: `en:word${i}:noun`, lang: "en", lemma: `word${i}`, pos: "noun", cefr: "A2", translations: tr(i) }) as unknown as WordEntry);
  it("due review words make up about 30% of the questions, even in a 3,000-word bank", () => {
    const now = 1_000_000;
    let items = [] as ReturnType<typeof recordMiss>;
    for (const i of [5, 50, 500, 1500, 2500]) items = recordMiss(items, `en:word${i}:noun`, now);
    const weights = reviewPriorityWeights(items, now + 2 * 86_400_000, bank.length) // a missed word is due the next day;
    const due = new Set(items.map((i) => i.entryId));
    const rng = createRng(4);
    let hits = 0;
    const N = 2000;
    for (let k = 0; k < N; k++) if (due.has(pickPrompt(bank, "en", ["zh-Hant"], rng, { levels: ["A2"], weights }).id)) hits++;
    expect(hits / N).toBeGreaterThan(REVIEW_SHARE - 0.05);
    expect(hits / N).toBeLessThan(REVIEW_SHARE + 0.05);
  });
  it("no due words: nothing changes", () => {
    expect(reviewPriorityWeights([], 0, 3000).size).toBe(0);
  });
});
