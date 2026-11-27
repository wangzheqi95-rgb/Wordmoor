import { describe, expect, it } from "vitest";
import { BattleSession, CHAPTERS, chapterUnlocked, createRng, MSG, stageStars, stageUnlocked, bossUnlocked, type MatchStartMsg, type RoundStartMsg, type WordEntry } from "../src/index.js";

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
});
