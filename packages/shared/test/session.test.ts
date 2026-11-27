import { describe, expect, it } from "vitest";
import { BattleSession, createRng, MSG, type RoundStartMsg, type WordEntry } from "../src/index.js";

const mk = (i: number): WordEntry => ({
  id: `es:w${i}`, lang: "es", lemma: `palabra${i}`, pos: "noun", cefr: "A1",
  translations: { en: `word ${i}`, "zh-Hant": `字${i}`, "zh-Hans": `字${i}`, ja: `語${i}`, es: `palabra${i}` },
} as unknown as WordEntry);

/** Run a full match with both sides answering instantly (fake clock and timers), collecting the prompts. */
function play(bank: WordEntry[], avoid: string[]): string[] {
  let t = 0;
  const timers: { at: number; fn: () => void }[] = [];
  const asked: string[] = [];
  let session!: BattleSession;
  session = new BattleSession({
    bank, rng: createRng(3), now: () => t,
    setTimer: (fn, ms) => { const h = { at: t + ms, fn }; timers.push(h); return h; },
    clearTimer: (h) => { const i = timers.indexOf(h as never); if (i >= 0) timers.splice(i, 1); },
    send: (side, type, payload) => {
      if (type === MSG.roundStart && side === 0) {
        const m = payload as RoundStartMsg;
        asked.push(m.question.lemma);
        queueMicrotask(() => { session.answer(0, m.round, 0); session.answer(1, m.round, 1); });
      }
    },
  }, {
    learning: "es", levels: ["A1"], avoid,
    participants: [{ native: "en", card: { name: "a", rating: 1000, isBot: false, sprite: "hero" } }, { native: "en", card: { name: "b", rating: 1000, isBot: false, sprite: "hero" } }],
  } as never);
  session.start();
  return new Promise<string[]>((resolve) => {
    const tick = () => {
      if (!session.isRunning && timers.length === 0) { resolve(asked); return; }
      timers.sort((a, b) => a.at - b.at);
      const next = timers.shift();
      if (next) { t = next.at; next.fn(); }
      setTimeout(tick, 0);
    };
    session.onFinish = () => resolve(asked);
    tick();
  }) as unknown as string[];
}

describe("battle session: recent words are avoided (v3.6)", () => {
  it("skips words from the last matches when enough others remain", async () => {
    const bank = Array.from({ length: 60 }, (_, i) => mk(i));
    const avoid = bank.slice(0, 25).map((e) => e.id);
    const asked = await play(bank, avoid);
    expect(asked.length).toBeGreaterThan(0);
    for (const lemma of asked) expect(Number(lemma.replace("palabra", ""))).toBeGreaterThanOrEqual(25);
  });
  it("ignores the list when the bank would get too thin", async () => {
    const bank = Array.from({ length: 32 }, (_, i) => mk(i));
    const avoid = bank.slice(0, 25).map((e) => e.id); // only 7 left < 3 x 10 rounds
    const asked = await play(bank, avoid);
    expect(asked.some((l) => Number(l.replace("palabra", "")) < 25)).toBe(true);
  });
});

describe("battle session: cards (v3.6)", () => {
  it("one card per round, before answering; remove hides a wrong option and answering it is refused", () => {
    const bank = Array.from({ length: 40 }, (_, i) => mk(i));
    const sent: { side: number; type: string; payload: unknown }[] = [];
    const timers: (() => void)[] = [];
    const s = new BattleSession({
      bank, rng: createRng(5), now: () => 0, setTimer: (fn) => { timers.push(fn); return fn; }, clearTimer: () => {},
      send: (side, type, payload) => sent.push({ side, type, payload }),
    }, { learning: "es", levels: ["A1"], participants: [{ native: "en", card: { name: "a", rating: 1000, isBot: false, sprite: "hero" } }, { native: "en", card: { name: "b", rating: 1000, isBot: false, sprite: "hero" } }] } as never);
    s.start();
    timers.shift()!(); // intro -> round 1
    expect(s.currentRound).toBe(1);
    expect(s.useCard(0, 1, "remove")).toBe(true);
    expect(s.useCard(0, 1, "shield")).toBe(false); // one per round
    const mine = sent.find((m) => m.type === MSG.cardUsed && m.side === 0)!.payload as { removed: number };
    const theirs = sent.find((m) => m.type === MSG.cardUsed && m.side === 1)!.payload as { removed?: number; by: string };
    expect(theirs.by).toBe("opponent");
    expect(theirs.removed).toBeUndefined(); // the rival does not learn which option
    expect(s.answer(0, 1, mine.removed)).toBe(false);
    expect(s.answer(1, 1, 0)).toBe(true);
    expect(s.useCard(1, 1, "strike")).toBe(false); // already answered
  });
});
