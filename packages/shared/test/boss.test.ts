import { describe, expect, it } from "vitest";
import {
  BattleSession, BOSSES, bossKind, bossPhase, createRng, MSG,
  type MatchStartMsg, type RoundResultMsg, type RoundStartMsg, type WordEntry,
} from "../src/index.js";

const tr = (i: number) => ({ en: `word ${i}`, "zh-Hant": `字${i}`, "zh-Hans": `字${i}`, ja: `語${i}`, es: `palabra ${i}` });
const bank: WordEntry[] = Array.from({ length: 60 }, (_, i) => {
  const lemma = `wo${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}d`;
  return { id: `en:${lemma}:noun`, lang: "en", lemma, pos: "noun", cefr: "A2", translations: tr(i), example: `I see the ${lemma} here.` } as unknown as WordEntry;
});

function playBoss(seed: number) {
  let t = 0;
  const timers: { at: number; fn: () => void }[] = [];
  const starts: RoundStartMsg[] = [], results: RoundResultMsg[] = [];
  let match: MatchStartMsg | null = null;
  let s!: BattleSession;
  s = new BattleSession({
    bank, rng: createRng(seed), now: () => t,
    setTimer: (fn, ms) => { const h = { at: t + ms, fn }; timers.push(h); return h; },
    clearTimer: (h) => { const i = timers.indexOf(h as never); if (i >= 0) timers.splice(i, 1); },
    send: (side, type, payload) => {
      if (side !== 0) return;
      if (type === MSG.matchStart) match = payload as MatchStartMsg;
      if (type === MSG.roundResult) results.push(payload as RoundResultMsg);
      if (type === MSG.roundStart) {
        const m = payload as RoundStartMsg;
        starts.push(m);
        // the player always knows the answer and takes 1 s (index found by matching the prompt's meaning or word)
        const e = bank.find((w) => w.lemma === m.question.lemma)!;
        const correct = m.question.kind === "fill" || m.question.kind === "spell" ? m.question.options.indexOf(e.lemma) : m.question.options.indexOf(e.translations.en!);
        timers.push({ at: t + 1000, fn: () => s.answer(0, m.round, correct) });
      }
    },
  }, {
    learning: "en", levels: ["A2"], boss: BOSSES.gatekeeper,
    participants: [
      { native: "en", card: { name: "you", rating: 1000, isBot: false, sprite: "hero" } },
      { native: "en", card: { name: BOSSES.gatekeeper.nameKey, rating: 1100, isBot: true, sprite: "stoneGolem" }, bot: BOSSES.gatekeeper.bot },
    ],
  });
  let summary: Parameters<NonNullable<BattleSession["onFinish"]>>[0] | null = null;
  s.onFinish = (x) => { summary = x; };
  s.start();
  for (let n = 0; n < 5000 && !summary; n++) {
    timers.sort((a, b) => a.at - b.at);
    const next = timers.shift();
    if (!next) break;
    t = next.at; next.fn();
  }
  return { match: match!, starts, results, summary: summary! };
}

describe("chapter boss (design doc §5.2.1 / §5.2.3 rule 6)", () => {
  it("phases follow the boss HP; kinds per phase", () => {
    expect(bossPhase(140, 140)).toBe(1);
    expect(bossPhase(90, 140)).toBe(2);
    expect(bossPhase(46, 140)).toBe(3);
    expect(bossKind(1, 4, createRng(1))).toBe("meaning");
    expect([bossKind(2, 4, createRng(1)), bossKind(2, 5, createRng(1))].sort()).toEqual(["fill", "listen"]);
  });

  it("a perfect player beats the boss: its own HP, phase 1 recognition, a mute shield in phase 2 broken by listening", () => {
    const { match, starts, results, summary } = playBoss(7);
    expect(match.opponentMaxHp).toBe(BOSSES.gatekeeper.hp);
    expect(match.rounds).toBe(12);
    expect(starts[0].boss).toEqual({ phase: 1, shield: false, seal: false });
    for (const m of starts.filter((x) => x.boss!.phase === 1)) expect(m.question.kind).toBe("meaning");
    const p2 = results.findIndex((r) => r.boss?.event === "phase2");
    expect(p2).toBeGreaterThanOrEqual(0);
    expect(results[p2].boss!.shield).toBe(true);
    // while shielded, a correct non-listening answer is partly blocked; a correct listening answer breaks the shield
    for (let i = p2 + 1; i < results.length; i++) {
      const q = starts[i].question, r = results[i];
      if (!starts[i].boss!.shield || r.you.outcome !== "correct") continue;
      if (q.kind === "listen") { expect(r.boss!.event === "shieldBroken" || r.boss!.event === "phase3").toBe(true); break; }
      expect(r.opponent.blocked).toBeGreaterThan(0);
    }
    expect(summary.state.winner).toBe(0);
    expect(summary.state.players[1].hp).toBeLessThanOrEqual(0);
    // phase 3 puts up the seal; a correct spelling answer breaks it (if the fight lasted long enough to ask one)
    const p3 = results.findIndex((r) => r.boss?.event === "phase3");
    if (p3 >= 0 && p3 < results.length - 1) {
      expect(results[p3].boss!.seal).toBe(true);
      const spellAfter = starts.slice(p3 + 1).findIndex((m) => m.question.kind === "spell");
      if (spellAfter >= 0) expect(results[p3 + 1 + spellAfter].boss!.event).toBe("sealBroken");
    }
  });

  it("a boss still standing after the round limit wins", () => {
    // a player who never answers: the boss survives 12 rounds (or knocks the player out)
    let t = 0;
    const timers: { at: number; fn: () => void }[] = [];
    let winner: unknown = null;
    const s = new BattleSession({
      bank, rng: createRng(3), now: () => t,
      setTimer: (fn, ms) => { const h = { at: t + ms, fn }; timers.push(h); return h; },
      clearTimer: (h) => { const i = timers.indexOf(h as never); if (i >= 0) timers.splice(i, 1); },
      send: () => {},
    }, {
      learning: "en", levels: ["A2"], boss: { ...BOSSES.gatekeeper, bot: { rating: 1, accuracy: 0, meanMs: 3000 } },
      participants: [
        { native: "en", card: { name: "you", rating: 1000, isBot: false, sprite: "hero" } },
        { native: "en", card: { name: "b", rating: 1, isBot: true, sprite: "stoneGolem" }, bot: { rating: 1, accuracy: 0, meanMs: 3000 } },
      ],
    });
    s.onFinish = (x) => { winner = x.state.winner; };
    s.start();
    for (let n = 0; n < 5000 && winner === null; n++) { timers.sort((a, b) => a.at - b.at); const next = timers.shift(); if (!next) break; t = next.at; next.fn(); }
    expect(winner).toBe(1);
  });
});
