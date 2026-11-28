import { describe, expect, it } from "vitest";
import { BattleSession, BOSSES, counterDamage, createRng, monsterAttacks, MSG, pveDamage, pveRules, pveStars, speedFactor, tierForStage, type CounterResultMsg, type RoundResultMsg, type RoundStartMsg, type WordEntry } from "../src/index.js";

const tr = (i: number) => ({ en: `word ${i}`, "zh-Hant": `字${i}`, "zh-Hans": `字${i}`, ja: `語${i}`, es: `palabra ${i}` });
const bank = Array.from({ length: 60 }, (_, i) => ({ id: `en:wo${i}rd:noun`, lang: "en", lemma: `wo${i}rd`, pos: "noun", cefr: "A1", translations: tr(i), tags: ["topic:daily"] }) as unknown as WordEntry);

/** Run one adventure battle with a scripted hero: answer(round) -> [correct?, share of the time limit]; dodge -> outcome. */
function run(tier: "small" | "medium" | "boss", answer: (round: number) => [boolean, number], dodge: "dodged" | "hit" | null, noQte = false) {
  let t = 0, end: { won: boolean; stars: number; hp: number } | null = null;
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
  s.onFinish = (sum) => { end = { won: sum.state.winner === 0, stars: sum.sides[0].stats.stars ?? -1, hp: sum.state.players[0].hp }; };
  s.start();
  for (let n = 0; n < 5000 && !end; n++) { timers.sort((a, b) => a.at - b.at); const nx = timers.shift(); if (!nx) break; t = nx.at; nx.fn(); }
  return { end: end!, counters, results };
}

describe("adventure battle rules (decision B)", () => {
  it("speed is damage: a faster correct answer hits harder", () => {
    const r = pveRules("small");
    expect(speedFactor(0, 7000)).toBeCloseTo(1.3);
    expect(speedFactor(7000, 7000)).toBeCloseTo(0.7);
    expect(pveDamage(r, 700, 7000)).toBeGreaterThan(pveDamage(r, 5000, 7000));
  });
  it("tiers: small ~4 hits, medium 6-7, boss ~10 at a medium speed", () => {
    expect(Math.ceil(pveRules("small").monsterHp / 10)).toBe(4);
    expect(pveRules("medium").monsterHp / 10).toBeGreaterThanOrEqual(6);
    expect(pveRules("boss").monsterHp / 10).toBe(10);
    expect([0, 1, 2, 3, 4, 5].map(tierForStage)).toEqual(["small", "small", "small", "small", "medium", "medium"]);
  });
  it("the monster attacks after a miss; bosses also every 3rd round; dodge / hit / QTE off", () => {
    const r = pveRules("boss");
    expect(monsterAttacks(r, 1, false)).toBe(true);
    expect(monsterAttacks(r, 2, true)).toBe(false);
    expect(monsterAttacks(r, 3, true)).toBe(true);
    expect(monsterAttacks(pveRules("small"), 3, true)).toBe(false);
    expect(counterDamage(r, "dodged")).toBe(0);
    expect(counterDamage(r, "off")).toBe(Math.ceil(r.counter / 2));
  });
  it("a quick, correct hero beats a small monster in 4 hits, no counter-attacks, 3 stars", () => {
    const { end, counters, results } = run("small", () => [true, 0.2], null);
    expect(end.won).toBe(true);
    expect(results.length).toBeLessThanOrEqual(4);
    expect(counters).toHaveLength(0);
    expect(end.stars).toBe(3);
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
    // no dodge sent while the QTE is on: the attack lands when the window closes
    const ignored = run("small", miss, null);
    expect(ignored.counters.map((c) => c.outcome)).toEqual(["hit", "hit"]);
  });
  it("out of questions before the monster falls = a loss; HP at 0 = a loss", () => {
    const slow = run("small", () => [false, 0.5], "dodged");
    expect(slow.end.won).toBe(false);
    expect(slow.results).toHaveLength(pveRules("small").rounds);
    const beaten = run("medium", () => [false, 0.5], "hit");
    expect(beaten.end.won).toBe(false);
    expect(beaten.end.hp).toBe(0);
  });
  it("stars: win, half HP left, fast answers", () => {
    expect(pveStars(false, 100, 100, 0.1)).toBe(0);
    expect(pveStars(true, 40, 100, 0.6)).toBe(1);
    expect(pveStars(true, 60, 100, 0.6)).toBe(2);
    expect(pveStars(true, 60, 100, 0.3)).toBe(3);
  });
  it("a boss attacks every 3rd round even when answered right", () => {
    const { counters, results } = run("boss", () => [true, 0.5], "hit");
    const attacked = results.filter((m) => m.counter).map((m) => m.round);
    expect(attacked.length).toBeGreaterThan(0);
    expect(attacked.every((r) => r % 3 === 0)).toBe(true);
    expect(counters.length).toBe(attacked.length);
  });
});
