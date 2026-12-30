import { describe, expect, it } from "vitest";
import { pveRules, ADVENTURE_REWARDS, adventureRewardFor, baseId, bossStarId, clearAllowed, clearRewardItem, deepestFogTier, startTierForBand, fogTierOf, fogTierUnlocked, recordClear, stageAtTier, withTier, BattleSession, CHAPTER5_DRAFT, CHAPTER5_ENABLED, CHAPTERS, chapterUnlocked, createRng, MSG, stageStars, stageUnlocked, bossUnlocked, type MatchStartMsg, type RoundStartMsg, type WordEntry } from "../src/index.js";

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

  it("adventure fights mix in due review words on given rounds (srs spec 12/26); HP and rounds unchanged", () => {
    const run = (reviewRounds?: { round: number; entryId: string }[]) => {
      let t = 0;
      const timers: { at: number; fn: () => void }[] = [];
      let match: MatchStartMsg | null = null;
      const asked: string[] = [];
      let done = false;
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
        learning: "en", levels: ["A1"], foe: { hp: 60 }, wordIds: bank.slice(0, 12).map((e) => e.id), kinds: ["meaning"],
        pve: pveRules("small"), ...(reviewRounds ? { reviewRounds } : {}),
        participants: [
          { native: "en", card: { name: "you", rating: 1000, isBot: false, sprite: "hero" } },
          { native: "en", card: { name: "bat", rating: 900, isBot: true, sprite: "paperBat" }, bot: { rating: 900, accuracy: 0.4, meanMs: 5000 } },
        ],
      });
      s.onFinish = () => { done = true; };
      s.start();
      for (let n = 0; n < 5000 && !done; n++) { timers.sort((a, b) => a.at - b.at); const nx = timers.shift(); if (!nx) break; t = nx.at; nx.fn(); }
      return { asked, match: match! };
    };
    const plain = run();
    const mixed = run([{ round: 2, entryId: bank[40].id }]);
    expect(mixed.asked[2]).toBe(bank[40].lemma); // a word from outside the chapter, on the third question
    expect(mixed.match.opponentMaxHp).toBe(plain.match.opponentMaxHp);
    expect(mixed.match.rounds).toBe(plain.match.rounds);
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
      expect(ch.stages.map((s) => s.monster)).toEqual(["breadBun", "teapotSprite", "appleCaterpillar", "bentoMimic", "milkToastBunny", "jamCrow"]);
    });

    it("chapter 5 has its art and boss now, so it joins the chapter list (still locked in the client like 3 and 4)", () => {
      expect(CHAPTER5_ENABLED).toBe(true);
      expect(CHAPTERS.map((c) => c.id)).toContain("ch5");
      expect(CHAPTER5_DRAFT.requires).toBe("ch4");
      for (const lang of ["en", "ja", "es", "zh"] as const) {
        expect(CHAPTER5_DRAFT.words[lang]).toHaveLength(12);
        expect(new Set(CHAPTER5_DRAFT.words[lang]).size).toBe(12);
      }
    });
  });
});

describe("fog tiers", () => {
  const ch = CHAPTERS[0];
  const allStages = (tier: number, stars: Record<string, number>) => { for (const s of ch.stages) stars[withTier(s.id, tier)] = 1; };
  it("placement opens deeper fog from the start (小黑 12/27); its boss opens the next chapter and gives the furniture", () => {
    expect([startTierForBand(undefined), startTierForBand("A1"), startTierForBand("A2"), startTierForBand("B1"), startTierForBand("B2"), startTierForBand("C1"), startTierForBand("C2")]).toEqual([0, 0, 1, 2, 3, 4, 4]);
    const stars: Record<string, number> = {}, b1 = startTierForBand("B1");
    expect(deepestFogTier(ch, stars, b1)).toBe(2);
    expect(fogTierUnlocked(ch, 1, stars, b1)).toBe(true); // shallower tiers stay open
    expect(fogTierUnlocked(ch, 3, stars, b1)).toBe(false);
    expect(clearAllowed("1-1@2", stars, b1)).toBe(true);
    expect(clearAllowed("1-1@2", stars)).toBe(false); // an A1 player cannot skip ahead
    allStages(2, stars); stars["ch1-boss@2"] = 1;
    expect(chapterUnlocked(CHAPTERS[1], stars)).toBe(true);
    expect(clearRewardItem("ch1-boss@2")).toBe(ch.rewardItem);
  });
  it("tier 1 opens after the tier-0 boss and keeps its own stars", () => {
    const stars: Record<string, number> = {};
    expect(fogTierUnlocked(ch, 1, stars)).toBe(false);
    expect(clearAllowed("1-1@1", stars)).toBe(false);
    allStages(0, stars); stars["ch1-boss"] = 1;
    expect(deepestFogTier(ch, stars)).toBe(1);
    expect(clearAllowed("1-1@1", stars)).toBe(true);
    expect(clearAllowed("1-2@1", stars)).toBe(false); // previous stage of the same tier first
    expect(recordClear(stars, "1-1@1", 2)).toBe(ADVENTURE_REWARDS.stage);
    expect(clearAllowed("1-2@1", stars)).toBe(true);
    expect(clearAllowed("ch1-boss@1", stars)).toBe(false);
    allStages(1, stars);
    expect(clearAllowed("ch1-boss@1", stars)).toBe(true);
    expect(clearRewardItem("ch1-boss@1")).toBe(ch.rewardItem); // any tier names it; the server gives it once (12/27)
  });
  it("refuses ids that are not a tier", () => {
    for (const id of ["1-1@0", "1-1@5", "1-1@1@1", "ch1-boss@9"]) expect(adventureRewardFor(id)).toBeNull();
  });
  it("a stage at a tier keeps its monster under a tier id", () => {
    const s = stageAtTier(ch.stages[0], 2);
    expect(s.id).toBe("1-1@2");
    expect(s.monster).toBe(ch.stages[0].monster);
    expect(fogTierOf(s.id)).toBe(2);
    expect(baseId(s.id)).toBe("1-1");
    expect(bossStarId("ch1", 3)).toBe("ch1-boss@3");
  });
});
