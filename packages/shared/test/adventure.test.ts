import { describe, expect, it } from "vitest";
import { BattleSession, CHAPTER5_DRAFT, CHAPTER5_ENABLED, CHAPTERS, chapterUnlocked, createRng, MSG, stageStars, stageUnlocked, bossUnlocked, type MatchStartMsg, type RoundStartMsg, type WordEntry } from "../src/index.js";

const tr = (i: number) => ({ en: `word ${i}`, "zh-Hant": `字${i}`, "zh-Hans": `字${i}`, ja: `語${i}`, es: `palabra ${i}` });
const bank: WordEntry[] = Array.from({ length: 50 }, (_, i) => ({ id: `en:w${i}x:noun`, lang: "en", lemma: `w${i}x`, pos: "noun", cefr: "A1", translations: tr(i) }) as unknown as WordEntry);

describe("adventure stages", () => {
  it("stars: win, 80%+ right, no timeouts; stages unlock in order; boss after the last", () => {
    expect(stageStars(false, { rounds: 10, correct: 10, timeouts: 0, avgCorrectMs: 1, fastestMs: 1, fastestLemma: "a" })).toBe(0);
    expect(stageStars(true, { rounds: 10, correct: 8, timeouts: 0, avgCorrectMs: 1, fastestMs: 1, fastestLemma: "a" })).toBe(3);
    expect(stageStars(true, { rounds: 10, correct: 7, timeouts: 1, avgCorrectMs: 1, fastestMs: 1, fastestLemma: "a" })).toBe(1);
    const ch = CHAPTERS[0];
    expect(stageUnlocked(ch, 0, {})).toBe(true);
    expect(stageUnlocked(ch, 1, {})).toBe(false);
    expect(stageUnlocked(ch, 1, { "1-1": 1 })).toBe(true);
    expect(bossUnlocked(ch, { "1-5": 3 })).toBe(false);
    expect(bossUnlocked(ch, { "1-6": 1 })).toBe(true);
    // chapter 2 opens after the chapter 1 boss
    const ch2 = CHAPTERS.find((c) => c.id === "ch2")!;
    expect(chapterUnlocked(ch, {})).toBe(true);
    expect(chapterUnlocked(ch2, { "1-6": 3 })).toBe(false);
    expect(chapterUnlocked(ch2, { "ch1-boss": 3 })).toBe(true);
  });

  it("a stage battle uses the monster's HP and asks only the chapter's words", () => {
    let t = 0;
    const timers: { at: number; fn: () => void }[] = [];
    let match: MatchStartMsg | null = null;
    const asked: string[] = [];
    let winner: unknown = undefined;
    const words = bank.slice(0, 12).map((e) => e.id);
    let s!: BattleSession;
    s = new BattleSession({
      bank, rng: createRng(4), now: () => t,
      setTimer: (fn, ms) => { const h = { at: t + ms, fn }; timers.push(h); return h; },
      clearTimer: (h) => { const i = timers.indexOf(h as never); if (i >= 0) timers.splice(i, 1); },
      send: (side, type, payload) => {
        if (side !== 0) return;
        if (type === MSG.matchStart) match = payload as MatchStartMsg;
        if (type === MSG.roundStart) {
          const m = payload as RoundStartMsg;
          asked.push(m.question.lemma);
          const e = bank.find((w) => w.lemma === m.question.lemma)!;
          timers.push({ at: t + 1500, fn: () => s.answer(0, m.round, m.question.options.indexOf(e.translations.en!)) });
        }
      },
    }, {
      learning: "en", levels: ["A1"], foe: { hp: 60 }, wordIds: words, kinds: ["meaning"],
      participants: [
        { native: "en", card: { name: "you", rating: 1000, isBot: false, sprite: "hero" } },
        { native: "en", card: { name: "bat", rating: 900, isBot: true, sprite: "paperBat" }, bot: { rating: 900, accuracy: 0.4, meanMs: 5000 } },
      ],
    });
    s.onFinish = (x) => { winner = x.state.winner; };
    s.start();
    for (let n = 0; n < 5000 && winner === undefined; n++) { timers.sort((a, b) => a.at - b.at); const nx = timers.shift(); if (!nx) break; t = nx.at; nx.fn(); }
    expect(match!.opponentMaxHp).toBe(60);
    expect(asked.length).toBeGreaterThan(0);
    for (const l of asked) expect(words).toContain(`en:${l}:noun`);
    expect(winner).toBe(0); // a perfect player beats a 60-HP bat
  });

  describe("words and stages (docs/單字與關卡.md)", () => {
    const all = [...CHAPTERS, ...(CHAPTERS.includes(CHAPTER5_DRAFT) ? [] : [CHAPTER5_DRAFT])];
    for (const ch of all) it(`${ch.id}: 4 sub-themes of 3 new words, two mixed stages that bring every sub-theme back once, gently harder`, () => {
      expect(ch.stages).toHaveLength(6);
      const subs = ch.stages.slice(0, 4);
      for (const s of subs) {
        expect(s.newWords, s.id).toHaveLength(3);
        if (s.ownWords) expect(s.ownWords, s.id).toEqual(s.newWords);
      }
      expect(subs.flatMap((s) => s.newWords).sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
      const groups = subs.map((s) => [...s.newWords].sort((a, b) => a - b).join(","));
      const used: string[] = [];
      for (const s of ch.stages.slice(4)) {
        expect(s.newWords, s.id).toEqual([]);
        const own = s.ownWords ?? [];
        expect(own, s.id).toHaveLength(6);
        const a = [...own.slice(0, 3)].sort((x, y) => x - y).join(","), b = [...own.slice(3)].sort((x, y) => x - y).join(",");
        expect(groups, `${s.id} first half is a sub-theme`).toContain(a);
        expect(groups, `${s.id} second half is a sub-theme`).toContain(b);
        used.push(a, b);
      }
      expect(used.sort()).toEqual([...groups].sort());
      for (let i = 1; i < 6; i++) {
        const p = ch.stages[i - 1], s = ch.stages[i];
        expect(s.hp, s.id).toBeGreaterThan(p.hp);
        expect(s.bot.accuracy, s.id).toBeGreaterThanOrEqual(p.bot.accuracy);
        expect(s.bot.meanMs, s.id).toBeLessThan(p.bot.meanMs);
      }
    });

    it("chapters start a little harder than the one before", () => {
      const list = [...CHAPTERS, ...(CHAPTERS.includes(CHAPTER5_DRAFT) ? [] : [CHAPTER5_DRAFT])];
      for (let i = 1; i < list.length; i++) {
        const p = list[i - 1].stages[0], s = list[i].stages[0];
        expect(s.hp).toBeGreaterThan(p.hp);
        expect(s.bot.accuracy).toBeGreaterThan(p.bot.accuracy);
        expect(s.bot.meanMs).toBeLessThan(p.bot.meanMs);
      }
    });

    it("chapter 1 is regrouped into toast island, milk-tea river, cloud orchard, lunchbox island", () => {
      const ch = CHAPTERS[0];
      const en = (ix: number[]) => ix.map((i) => ch.words.en[i]);
      expect(ch.stages.slice(0, 4).map((s) => en(s.newWords))).toEqual([
        ["bread", "egg", "breakfast"], ["milk", "tea", "water"], ["apple", "fruit", "coffee"], ["rice", "fish", "meat"],
      ]);
      expect(en(ch.stages[4].ownWords!)).toEqual(["bread", "egg", "breakfast", "milk", "tea", "water"]);
      expect(en(ch.stages[5].ownWords!)).toEqual(["apple", "fruit", "coffee", "rice", "fish", "meat"]);
      expect(ch.stages.map((s) => s.monster)).toEqual(["breadBun", "teapotSprite", "appleCaterpillar", "bentoMimic", "milkToastBunny", "stoneGolem"]);
    });

    it("chapter 5 is ready but stays out of the playable list until its art and boss exist", () => {
      expect(CHAPTER5_ENABLED).toBe(false);
      expect(CHAPTERS.map((c) => c.id)).not.toContain("ch5");
      expect(CHAPTER5_DRAFT.requires).toBe("ch4");
      for (const lang of ["en", "ja", "es", "zh"] as const) {
        expect(CHAPTER5_DRAFT.words[lang]).toHaveLength(12);
        expect(new Set(CHAPTER5_DRAFT.words[lang]).size).toBe(12);
      }
    });
  });
});
