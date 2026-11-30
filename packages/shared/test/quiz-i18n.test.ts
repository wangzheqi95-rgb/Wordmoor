import { describe, expect, it } from "vitest";
import {
  buildQuestion, createRng, DICTIONARIES, NATIVE_LANGS, pickDistractors, pickPrompt, senses, toPlayerQuestion,
  translate, translationsOverlap, detectNativeLang, type WordEntry,
} from "../src/index.js";

const mk = (lemma: string, pos: WordEntry["pos"], cefr: WordEntry["cefr"], en: string, ja: string): WordEntry => ({
  id: `es:${lemma}:${pos}`, lang: "es", lemma, pos, cefr, translations: { en, ja, "zh-Hant": en + "-t" },
});
const bank: WordEntry[] = [
  mk("gato", "noun", "A1", "cat", "猫"),
  mk("perro", "noun", "A1", "dog", "犬"),
  mk("casa", "noun", "A1", "house; home", "家"),
  mk("hogar", "noun", "A2", "home", "家庭"), // overlaps "casa" in en
  mk("libro", "noun", "A1", "book", "本"),
  mk("agua", "noun", "A1", "water", "水"),
  mk("comer", "verb", "A1", "to eat", "食べる"),
  mk("grande", "adj", "A1", "big", "大きい"),
  mk("castillo", "noun", "B2", "castle", "城"),
];

describe("senses / overlap", () => {
  it("splits on separators and ignores parentheses", () => {
    expect(senses("House; Home (place)")).toEqual(["house", "home"]);
    expect(translationsOverlap("house; home", "home")).toBe(true);
    expect(translationsOverlap("cat", "dog")).toBe(false);
  });
});

describe("pickDistractors", () => {
  it("never picks an option that shares a meaning with the answer", () => {
    for (let seed = 0; seed < 50; seed++) {
      const d = pickDistractors(bank, bank[2], ["en", "ja"], createRng(seed));
      expect(d).toHaveLength(3);
      expect(d.map((e) => e.lemma)).not.toContain("hogar");
      expect(d.map((e) => e.lemma)).not.toContain("casa");
    }
  });
  it("prefers same POS and nearby CEFR", () => {
    for (let seed = 0; seed < 20; seed++) {
      const d = pickDistractors(bank, bank[0], ["en"], createRng(seed));
      expect(d.every((e) => e.pos === "noun")).toBe(true);
      expect(d.map((e) => e.lemma)).not.toContain("castillo");
    }
  });
});

describe("buildQuestion", () => {
  it("two players with different native languages see the same question in their own language", () => {
    const rng = createRng(3);
    const q = buildQuestion(bank, bank[0], ["en", "ja"], rng);
    const byId = new Map(bank.map((e) => [e.id, e]));
    const a = toPlayerQuestion(q, byId, "en");
    const b = toPlayerQuestion(q, byId, "ja");
    expect(a.lemma).toBe("gato");
    expect(a.options[q.correctIndex]).toBe("cat");
    expect(b.options[q.correctIndex]).toBe("猫");
    expect(new Set(q.optionIds).size).toBe(4);
  });
  it("is deterministic for a seed", () => {
    const q1 = buildQuestion(bank, bank[1], ["en"], createRng(9));
    const q2 = buildQuestion(bank, bank[1], ["en"], createRng(9));
    expect(q1).toEqual(q2);
  });
  it("pickPrompt honours exclusions and weights", () => {
    const rng = createRng(1);
    const exclude = new Set(bank.slice(1).map((e) => e.id));
    expect(pickPrompt(bank, "es", ["en"], rng, { levels: ["A1"], exclude }).lemma).toBe("gato");
    const weights = new Map([["es:agua:noun", 1000]]);
    let hits = 0;
    for (let i = 0; i < 100; i++) if (pickPrompt(bank, "es", ["en"], rng, { levels: ["A1"], weights }).lemma === "agua") hits++;
    expect(hits).toBeGreaterThan(90);
  });
});

describe("i18n", () => {
  it("every locale defines every key with non-empty text and same placeholders", () => {
    const keys = Object.keys(DICTIONARIES.en) as (keyof typeof DICTIONARIES.en)[];
    for (const lang of NATIVE_LANGS) {
      for (const k of keys) {
        const v = DICTIONARIES[lang][k];
        expect(v, `${lang}.${k}`).toBeTruthy();
        const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
        expect(ph(v), `${lang}.${k} placeholders`).toBe(ph(DICTIONARIES.en[k]));
      }
    }
  });
  it("interpolates params", () => {
    expect(translate("zh-Hant", "battle.round", { n: 2, total: 10 })).toBe("第 2/10 回合");
  });
  it("detects locale", () => {
    expect(detectNativeLang("zh-TW")).toBe("zh-Hant");
    expect(detectNativeLang("zh-CN")).toBe("zh-Hans");
    expect(detectNativeLang("zh")).toBe("zh-Hant");
    expect(detectNativeLang(["zh", "zh-TW", "en"])).toBe("zh-Hant");
    expect(detectNativeLang(["zh-CN", "zh-TW"])).toBe("zh-Hant");
    expect(detectNativeLang(["en-US", "zh-TW"])).toBe("en");
    expect(detectNativeLang("es-MX")).toBe("es");
    expect(detectNativeLang("fr")).toBe("en");
  });
});
