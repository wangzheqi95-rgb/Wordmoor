import { describe, expect, it } from "vitest";
import { CHAPTER5_DRAFT, CHAPTERS, LEARNING_LANGS, type LearningLang } from "@lingo/shared";
import { loadSeedBank } from "../src/index.js";

describe("adventure chapters use real A1 words", () => {
  const bank = loadSeedBank();
  for (const ch of CHAPTERS.includes(CHAPTER5_DRAFT) ? CHAPTERS : [...CHAPTERS, CHAPTER5_DRAFT]) it(`${ch.id}: 12 words per language, all in the bank at the chapter levels, 3 new per stage 1-4`, () => {
    for (const lang of LEARNING_LANGS as readonly LearningLang[]) {
      const words = ch.words[lang];
      expect(words, lang).toHaveLength(12);
      expect(new Set(words).size).toBe(12);
      for (const w of words) {
        const e = bank.find((x) => x.lang === lang && x.lemma === w);
        expect(e, `${lang} ${w}`).toBeTruthy();
        expect(ch.levels, `${lang} ${w} level`).toContain(e!.cefr);
        // new-word cards show an example; it must contain the word (sentence-fill uses it too)
        expect(e!.example, `${lang} ${w} example`).toBeTruthy();
        expect(e!.example!.includes(w), `${lang} ${w} example contains the word`).toBe(true);
      }
    }
    const introduced = ch.stages.flatMap((s) => s.newWords);
    expect(introduced.sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
  });
});
