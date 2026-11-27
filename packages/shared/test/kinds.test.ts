import { describe, expect, it } from "vitest";
import {
  BattleSession, BLANK, blankSentence, buildQuestion, misspellings, spellingOf, buildSpellPuzzle, checkSpell, createRng, KIND_TIME_MS, MSG, planKinds,
  spellTiles, toPlayerQuestion, type RoundStartMsg, type WordEntry,
} from "../src/index.js";

const tr = (i: number) => ({ en: `word ${i}`, "zh-Hant": `字${i}`, "zh-Hans": `字${i}`, ja: `語${i}`, es: `palabra ${i}` });
const en = (i: number, lemma: string, example?: string, cefr = "A2"): WordEntry =>
  ({ id: `en:${lemma}:noun`, lang: "en", lemma, pos: "noun", cefr, translations: tr(i), ...(example ? { example } : {}) }) as unknown as WordEntry;

describe("question types (design doc §4.7)", () => {
  it("blanks the word in its example only when it appears exactly once as written", () => {
    expect(blankSentence(en(1, "cat", "The cat sleeps."))).toBe(`The ${BLANK} sleeps.`);
    expect(blankSentence(en(1, "cat", "Cats like fish."))).toBeNull(); // inflected: skipped
    expect(blankSentence(en(1, "cat", "My cat and your cat."))).toBeNull();
    expect(blankSentence(en(1, "art", "The party starts now."))).toBeNull(); // not inside another word
    expect(blankSentence(en(1, "get up", "I get up at six."))).toBe(`I ${BLANK} at six.`);
    const ja = { ...en(1, "猫"), id: "ja:猫:noun", lang: "ja", example: "猫が好きです。" } as WordEntry;
    expect(blankSentence(ja)).toBeNull(); // one character: could sit inside a longer word
    const ja2 = { ...ja, id: "ja:学校:noun", lemma: "学校", example: "学校に行きます。" } as WordEntry;
    expect(blankSentence(ja2)).toBe(`${BLANK}に行きます。`);
    expect(blankSentence({ ...ja2, tags: ["fill:no"] } as WordEntry)).toBeNull();
  });

  it("fill questions show the sentence, the meaning as a hint, and words as options", () => {
    const bank = [en(1, "cat", "The cat sleeps."), en(2, "dog"), en(3, "bird"), en(4, "fish")];
    const q = buildQuestion(bank, bank[0], ["zh-Hant"], createRng(1), "fill");
    expect(q.kind).toBe("fill");
    const pq = toPlayerQuestion(q, new Map(bank.map((e) => [e.id, e])), "zh-Hant");
    expect(pq.sentence).toBe(`The ${BLANK} sleeps.`);
    expect(pq.hint).toBe("字1");
    expect(pq.options.sort()).toEqual(["bird", "cat", "dog", "fish"]);
    // no usable sentence -> falls back to a meaning question
    expect(buildQuestion(bank, bank[1], ["zh-Hant"], createRng(1), "fill").kind).toBe("meaning");
  });

  it("plans 3 warm-up rounds, then a mix of 2-3 types; no fill at A1 only", () => {
    for (let seed = 1; seed < 40; seed++) {
      const p = planKinds(10, ["A1", "A2"], createRng(seed));
      expect(p.slice(0, 3)).toEqual(["meaning", "meaning", "meaning"]);
      const kinds = new Set(p);
      expect(kinds.size).toBeGreaterThanOrEqual(2);
      expect(kinds.size).toBeLessThanOrEqual(3);
      expect(planKinds(10, ["A1"], createRng(seed))).not.toContain("fill");
    }
  });
});

describe("battle session uses the type's time limit", () => {
  it("sends each round's limit and still accepts a 9 s answer on a fill question", async () => {
    const bank = Array.from({ length: 40 }, (_, i) => en(i, `w${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`, undefined));
    for (const e of bank) (e as { example?: string }).example = `I see the ${e.lemma} here.`;
    let t = 0;
    const timers: { at: number; fn: () => void }[] = [];
    const starts: RoundStartMsg[] = [];
    const accepted: boolean[] = [];
    let s!: BattleSession;
    s = new BattleSession({
      bank, rng: createRng(5), now: () => t,
      setTimer: (fn, ms) => { const h = { at: t + ms, fn }; timers.push(h); return h; },
      clearTimer: (h) => { const i = timers.indexOf(h as never); if (i >= 0) timers.splice(i, 1); },
      send: (side, type, payload) => {
        if (type !== MSG.roundStart || side !== 0) return;
        const m = payload as RoundStartMsg;
        starts.push(m);
        // answer at 9 s: valid only on a fill (10 s) question
        timers.push({ at: t + 9000, fn: () => { accepted.push(s.answer(0, m.round, 0)); s.answer(1, m.round, 0); } });
      },
    }, {
      learning: "en", levels: ["A2"],
      participants: [{ native: "zh-Hant", card: { name: "a", rating: 1000, isBot: false, sprite: "hero" } }, { native: "zh-Hant", card: { name: "b", rating: 1000, isBot: false, sprite: "hero" } }],
    } as never);
    s.start();
    for (let n = 0; n < 2000 && (s.isRunning || timers.length); n++) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers.shift();
      if (!next) break;
      t = next.at; next.fn();
    }
    expect(starts.length).toBeGreaterThan(3);
    expect(starts.some((m) => m.question.kind === "fill")).toBe(true);
    starts.forEach((m, i) => {
      expect(m.timeLimitMs).toBe(KIND_TIME_MS[m.question.kind]);
      expect(accepted[i]).toBe(m.question.kind === "fill");
    });
  });
});

describe("tile spelling", () => {
  it("splits letters / kana and checks an answer", () => {
    const apple = en(1, "apple");
    expect(spellTiles(apple)).toEqual(["a", "p", "p", "l", "e"]);
    const ja = { ...en(1, "写真"), lang: "ja", reading: "しゃしん" } as WordEntry;
    expect(spellTiles(ja)).toEqual(["しゃ", "し", "ん"]);
    expect(spellTiles({ ...en(1, "get up") })).toBeNull();
    expect(spellTiles({ ...en(1, "猫"), lang: "zh" } as WordEntry)).toBeNull();
    const p = buildSpellPuzzle(apple, createRng(2), 2)!;
    expect(p.tiles).toHaveLength(7);
    expect(p.tiles.slice(0, 5).join("")).not.toBe("apple");
    // pick tiles in answer order; the two p tiles are interchangeable
    const used = new Set<number>();
    const pick = p.answer.map((ch) => { const i = p.tiles.findIndex((x, j) => x === ch && !used.has(j)); used.add(i); return i; });
    expect(checkSpell(p, pick)).toBe(true);
    expect(checkSpell(p, [...pick].reverse())).toBe(false);
    expect(checkSpell(p, pick.slice(0, 4))).toBe(false);
  });
});

describe("spelling questions (boss seal, design doc §5.2.3 rule 6)", () => {
  it("misspellings are 3 distinct non-words; the question has exactly one right spelling", () => {
    const words = ["water", "breakfast", "library"].map((w, i) => en(i, w));
    const bank = [...words, en(9, "waters"), en(10, "walter")];
    const avoid = new Set(bank.map((e) => e.lemma));
    for (let seed = 1; seed < 30; seed++) {
      const m = misspellings("water", "en", createRng(seed), avoid);
      expect(m).toHaveLength(3);
      expect(new Set(m).size).toBe(3);
      for (const x of m) { expect(x).not.toBe("water"); expect(avoid.has(x)).toBe(false); }
    }
    const q = buildQuestion(bank, words[1], ["zh-Hant"], createRng(3), "spell");
    expect(q.kind).toBe("spell");
    expect(q.optionTexts!.filter((x) => x === "breakfast")).toHaveLength(1);
    expect(q.optionTexts![q.correctIndex]).toBe("breakfast");
    const pq = toPlayerQuestion(q, new Map(bank.map((e) => [e.id, e])), "zh-Hant");
    expect(pq.hint).toBe("字1");
    expect(pq.options).toEqual(q.optionTexts);
  });
  it("Japanese spells the kana reading, Mandarin the toned pinyin; short words fall back to a meaning question", () => {
    const ja = { ...en(1, "勉強"), id: "ja:勉強:noun", lang: "ja", reading: "べんきょう" } as WordEntry;
    expect(spellingOf(ja)).toBe("べんきょう");
    const kana = misspellings("べんきょう", "ja", createRng(2), new Set());
    expect(kana).toHaveLength(3);
    const zh = { ...en(1, "学校"), lang: "zh", reading: "xuéxiào" } as WordEntry;
    expect(spellingOf(zh)).toBe("xuéxiào");
    const short = en(2, "tea");
    expect(buildQuestion([short, en(3, "milk"), en(4, "bread"), en(5, "rice")], short, ["en"], createRng(1), "spell").kind).toBe("meaning");
  });
});


import { toneVariants as _tv, spellingOf as _so, misspellings as _ms, createRng as _rng } from "../src/index.js";
describe("Mandarin pinyin-tone question", () => {
  it("changes only tones, never syllables", () => {
    const v = _tv("píngguǒ");
    expect(v.length).toBeGreaterThanOrEqual(3);
    const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
    for (const x of v) { expect(x).not.toBe("píngguǒ"); expect(strip(x)).toBe("pingguo"); }
  });
  it("one-syllable words get the other three tones", () => {
    expect(new Set(_tv("chá"))).toEqual(new Set(["chā", "chǎ", "chà"]));
  });
  it("zh words are spellable via pinyin and give 3 wrong options", () => {
    const e = { id: "zh:茶:noun", lang: "zh", lemma: "茶", reading: "chá", pos: "noun", cefr: "A1", translations: { en: "tea" } } as never;
    expect(_so(e)).toBe("chá");
    expect(_ms("chá", "zh", _rng(1), new Set())).toHaveLength(3);
  });
});

import { BattleSession as _BS, createRng as _r2, MSG as _MSG, type RoundStartMsg as _RS, type WordEntry as _WE } from "../src/index.js";
describe("single-player time scale (accessibility)", () => {
  it("multiplies the answer time, clamped to x1-x2", () => {
    const tr = (i: number) => ({ en: `w${i}`, "zh-Hant": `字${i}`, "zh-Hans": `字${i}`, ja: `語${i}`, es: `p${i}` });
    const bank = Array.from({ length: 20 }, (_, i) => ({ id: `en:word${i}x:noun`, lang: "en", lemma: `word${i}x`, pos: "noun", cefr: "A1", translations: tr(i) }) as unknown as _WE);
    const limit = (timeScale?: number) => {
      let got = 0;
      const queue: (() => void)[] = [];
      const s = new _BS({ bank, rng: _r2(1), now: () => 0, setTimer: (fn) => { queue.push(fn); return 0; }, clearTimer: () => {}, send: (side, type, p) => { if (side === 0 && type === _MSG.roundStart && !got) got = (p as _RS).timeLimitMs; } },
        { learning: "en", levels: ["A1"], introMs: 0, ...(timeScale ? { timeScale } : {}), participants: [
          { native: "en", card: { name: "a", rating: 1000, isBot: false, sprite: "hero" } },
          { native: "en", card: { name: "b", rating: 1000, isBot: true, sprite: "x" }, bot: { rating: 1000, accuracy: 0.5, meanMs: 4000 } }] });
      s.start();
      for (let i = 0; i < 5 && !got; i++) queue.shift()?.();
      return got;
    };
    expect(limit()).toBe(7000);
    expect(limit(1.5)).toBe(10500);
    expect(limit(5)).toBe(14000);
  });
});
