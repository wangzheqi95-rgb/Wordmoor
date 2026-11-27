import { describe, expect, it } from "vitest";
import {
  BattleSession, BLANK, blankSentence, buildQuestion, buildSpellPuzzle, checkSpell, createRng, KIND_TIME_MS, MSG, planKinds,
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
