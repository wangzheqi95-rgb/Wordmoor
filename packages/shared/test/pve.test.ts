import { describe, expect, it } from "vitest";
import { BattleSession, BOSSES, counterDamage, createRng, monsterAttacks, MSG, pveDamage, pvePhase, pveRules, pveStars, payFast, FAST_COINS, speedFactor, tierForStage, type CounterResultMsg, type RoundResultMsg, type RoundStartMsg, type WordEntry } from "../src/index.js";

const tr = (i: number) => ({ en: `word ${i}`, "zh-Hant": `字${i}`, "zh-Hans": `字${i}`, ja: `語${i}`, es: `palabra ${i}` });
const bank = Array.from({ length: 60 }, (_, i) => ({ id: `en:wo${i}rd:noun`, lang: "en", lemma: `wo${i}rd`, pos: "noun", cefr: "A1", translations: tr(i), tags: ["topic:daily"] }) as unknown as WordEntry);

/** Run one adventure battle with a scripted hero: answer(round) -> [correct?, share of the time limit]; dodge -> outcome. */
function run(tier: "small" | "medium" | "boss", answer: (round: number) => [boolean, number], dodge: "dodged" | "hit" | null, noQte = false) {
  let t = 0, end: { won: boolean; stars: number; hp: number; fast: number } | null = null;
  const timers: { at: number; fn: () => void }[] = [];
  const counters: CounterResultMsg[] = [], results: RoundResultMsg[] = [];
  let s!: BattleSession;
  s = new BattleSession({
    bank, rng: createRng(3), now: () => t,
    setTimer: (fn, ms) => { const h = { at: t + ms, fn }; timers.push(h); return h; },
    clearTimer: (h) => { const i = timers.indexOf(h as never); if (i >= 0) timers.splice(i, 1); },
    send: (side, type, p) => {
      if (side !== 0) return;
      if (type === MSG.roundStart) {
        const m = p as RoundStartMsg, e = bank.find((w) => w.lemma === m.question.lemma)!;
        const right = m.question.options.indexOf(m.question.kind === "fill" || m.question.kind === "spell" ? e.lemma : e.translations.en!);
        const [ok, frac] = answer(m.round);
        timers.push({ at: t + frac * m.timeLimitMs, fn: () => s.answer(0, m.round, ok ? right : (right + 1) % 4) });
      }
      if (type === MSG.roundResult) {
        const m = p as RoundResultMsg; results.push(m);
        if (m.counter && dodge && m.counter.windowMs > 0) timers.push({ at: t + 300, fn: () => s.dodge(0, m.round, dodge) });
      }
      if (type === MSG.counterResult) counters.push(p as CounterResultMsg);
    },
  }, {
    learning: "en", levels: ["A1"], introMs: 0, kinds: ["meaning"], pve: pveRules(tier), noQte, ...(tier === "boss" ? { boss: BOSSES.gatekeeper } : {}),
    participants: [
      { native: "en", card: { name: "you", rating: 1000, isBot: false, sprite: "hero" } },
      { native: "en", card: { name: "m", rating: 1000, isBot: true, sprite: "m" }, bot: { rating: 1000, accuracy: 0.9, meanMs: 1000 } },
    ],
  });
  s.onFinish = (sum) => { end = { won: sum.state.winner === 0, stars: sum.sides[0].stats.stars ?? -1, hp: sum.state.players[0].hp, fast: sum.sides[0].stats.fast ?? -1 }; };
  s.start();
  for (let n = 0; n < 5000 && !end; n++) { timers.sort((a, b) => a.at - b.at); const nx = timers.shift(); if (!nx) break; t = nx.at; nx.fn(); }
  return { end: end!, counters, results };
}

describe("adventure battle rules (小黑 12/29: every word asked, only a perfect run knocks it out)", () => {
  it("every right answer hits the same; the monster's HP is exactly questions x hit", () => {
    for (const tier of ["small", "medium", "boss"] as const) {
      const r = pveRules(tier);
      expect(r.monsterHp).toBe(r.rounds * pveDamage(r));
    }
    expect([pveRules("small").rounds, pveRules("medium").rounds, pveRules("boss").rounds]).toEqual([7, 10, 13]);
    expect(speedFactor(0, 7000)).toBe(0);
    expect([0, 1, 2, 3, 4, 5].map(tierForStage)).toEqual(["small", "small", "small", "small", "medium", "medium"]);
  });
  it("stars: all right 3, 80%+ 2, 60%+ 1, less = not cleared; a fallen hero gets none", () => {
    expect(pveStars(7, 7)).toBe(3);
    expect(pveStars(9, 10)).toBe(2);
    expect(pveStars(8, 10)).toBe(2);
    expect(pveStars(7, 10)).toBe(1);
    expect(pveStars(6, 10)).toBe(1);
    expect(pveStars(5, 10)).toBe(0);
    expect(pveStars(10, 10, false)).toBe(0);
    expect(pvePhase(4, 13)).toBe(1); expect(pvePhase(5, 13)).toBe(2); expect(pvePhase(9, 13)).toBe(3); expect(pvePhase(13, 13)).toBe(3);
  });
  it("the monster attacks after a miss; bosses also every 3rd round; dodge / hit / QTE off", () => {
    const r = pveRules("boss");
    expect(monsterAttacks(r, 1, false)).toBe(true);
    expect(monsterAttacks(r, 2, true)).toBe(false);
    expect(monsterAttacks(r, 3, true)).toBe(true);
    expect(monsterAttacks(pveRules("small"), 3, true)).toBe(false);
    expect(counterDamage(r, "dodged")).toBe(0);
    expect(counterDamage(r, "off")).toBe(Math.ceil(r.counter / 2));
    expect(counterDamage(r, "hit", false)).toBe(r.pressure);
  });
  it("a quick, perfect hero asks every question, knocks the monster out on the last one: 3 stars", () => {
    const { end, counters, results } = run("small", () => [true, 0.1], null);
    expect(results).toHaveLength(7);
    expect(results.slice(0, 6).every((m) => m.hp.opponent > 0)).toBe(true);
    expect(results[6].hp.opponent).toBe(0);
    expect(counters).toHaveLength(0);
    expect(end).toMatchObject({ won: true, stars: 3 });
  });
  it("speed does not change the damage", () => {
    const fast = run("small", () => [true, 0.05], null), slow = run("small", () => [true, 0.9], null);
    expect(fast.results.map((m) => m.you.damageDealt)).toEqual(slow.results.map((m) => m.you.damageDealt));
  });
  it("misses: still every question; enough right = cleared with fewer stars, the monster left standing", () => {
    const one = run("medium", (r) => [r !== 4, 0.3], "dodged"); // 9 of 10
    expect(one.results).toHaveLength(10);
    expect(one.end).toMatchObject({ won: true, stars: 2 });
    expect(one.results[9].hp.opponent).toBe(10);
    const four = run("medium", (r) => [r > 4, 0.3], "dodged"); // 6 of 10
    expect(four.end).toMatchObject({ won: true, stars: 1 });
    const five = run("medium", (r) => [r > 5, 0.3], "dodged"); // 5 of 10
    expect(five.results).toHaveLength(10);
    expect(five.end).toMatchObject({ won: false, stars: 0 });
  });
  it("misses: the monster strikes back; dodging avoids it, not dodging hurts, QTE off halves it", () => {
    const miss = (round: number): [boolean, number] => [round > 2, 0.3]; // two misses first
    const dodged = run("small", miss, "dodged");
    expect(dodged.counters.map((c) => c.outcome)).toEqual(["dodged", "dodged"]);
    expect(dodged.end.hp).toBe(100);
    const hit = run("small", miss, "hit");
    expect(hit.counters.every((c) => c.outcome === "hit" && c.damage === pveRules("small").counter)).toBe(true);
    expect(hit.end.hp).toBe(100 - 2 * pveRules("small").counter);
    const off = run("small", miss, null, true);
    expect(off.counters.every((c) => c.outcome === "off" && c.damage === Math.ceil(pveRules("small").counter / 2))).toBe(true);
    const ignored = run("small", miss, null);
    expect(ignored.counters.map((c) => c.outcome)).toEqual(["hit", "hit"]);
  });
  it("HP at 0 = a loss before the questions run out", () => {
    const beaten = run("medium", () => [false, 0.5], "hit");
    expect(beaten.end.won).toBe(false);
    expect(beaten.end.hp).toBe(0);
  });
  it("a boss: every question asked in three phases (4 / 4 / 5); a perfect run beats it on the last one", () => {
    const { end, results } = run("boss", () => [true, 0.5], "dodged");
    expect(results).toHaveLength(13);
    expect(results.map((m) => m.boss?.phase)).toEqual([1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3]);
    expect(results[12].hp.opponent).toBe(0);
    expect(end).toMatchObject({ won: true, stars: 3 });
  });
});

describe("quick answers pay coins (小黑 12/29 card)", () => {
  it("counts right answers in the first half of their time; wrong or slow ones do not count", () => {
    // rounds 1-3 quick and right, 4 quick and wrong, 5-7 slow and right
    const r = run("small", (n) => [n !== 4, n <= 4 ? 0.3 : 0.8], "dodged");
    expect(r.end.fast).toBe(3);
  });
  it("pays per quick answer up to the daily cap, and starts again the next day", () => {
    expect(payFast(undefined, 5, "d1")).toEqual({ coins: 5 * FAST_COINS.perAnswer, paid: { day: "d1", n: 5 * FAST_COINS.perAnswer } });
    const nearly = { day: "d1", n: FAST_COINS.dailyCap - 4 };
    expect(payFast(nearly, 13, "d1").coins).toBe(4);
    expect(payFast({ day: "d1", n: FAST_COINS.dailyCap }, 13, "d1").coins).toBe(0);
    expect(payFast({ day: "d1", n: FAST_COINS.dailyCap }, 3, "d2").coins).toBe(3 * FAST_COINS.perAnswer);
  });
});
