import { describe, expect, it } from "vitest";
import { NATIVE_LANGS, createRng, buildQuestion, isSameLanguage, toPlayerQuestion, translationsOverlap } from "@lingo/shared";
import { BANK_META, loadSeedBank, parseRowsLenient, validateBank } from "../src/index.js";

describe("seed word bank", () => {
  const bank = loadSeedBank();
  it("is marked as needing human review", () => {
    expect(BANK_META.reviewStatus).toBe("needs-human-review");
  });
  it("meets the size targets", () => {
    const count = (l: string) => bank.filter((e) => e.lang === l).length;
    expect(count("en")).toBeGreaterThanOrEqual(1500); // docs/wordbank-plan.md: round 2, ~1,500 per language
    expect(count("ja")).toBeGreaterThanOrEqual(1500);
    expect(count("zh")).toBeGreaterThanOrEqual(1500);
    expect(count("es")).toBeGreaterThanOrEqual(1500);
  });
  it("passes validation with no errors", { timeout: 180_000 }, () => {
    expect(validateBank(bank).errors).toEqual([]);
  });
  it("every generated question has exactly one correct meaning for every native pair", { timeout: 180_000 }, () => {
    const byId = new Map(bank.map((e) => [e.id, e]));
    const rng = createRng(42);
    // an even sample (about 3,000 words): every word would take minutes at 10,000+ words per language
    const step = Math.max(1, Math.floor(bank.length / 3000));
    for (const e of bank.filter((_, i) => i % step === 0)) {
      const natives = NATIVE_LANGS.filter((n) => !isSameLanguage(e.lang, n));
      const q = buildQuestion(bank, e, natives, rng);
      for (const n of natives) {
        const pq = toPlayerQuestion(q, byId, n);
        const answer = pq.options[q.correctIndex];
        pq.options.forEach((o, i) => {
          if (i !== q.correctIndex) expect(translationsOverlap(o, answer), `${e.id} ${n}`).toBe(false);
        });
      }
    }
  });
  it("reports malformed rows", () => {
    const r = parseRowsLenient("en", "lemma|reading|pos|cefr|zh-Hant|zh-Hans|en|ja|es\ncat||noun|Z9|a|b|c|d\n");
    expect(r.issues.length).toBeGreaterThan(0);
  });
});
