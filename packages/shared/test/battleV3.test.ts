import { describe, expect, it } from "vitest";
import { newV3State, resolveV3, V3, multiplier } from "../src/index.js";

const ans = (correct: boolean, ms = 4000) => ({ kind: "answer" as const, correct, ms });

describe("battle v3.3 rules", () => {
  it("correct damage = round((10 + 4*speed) * mult); wrong -6, fast wrong -10", () => {
    const r = resolveV3(newV3State(), [ans(true, 0), ans(false, 3000)]);
    expect(r.results[0].damageDealt).toBe(13);
    expect(r.results[1].selfDamage).toBe(6);
    expect(r.state.hp).toEqual([120, 120 - 13 - 6]);
    const f = resolveV3(newV3State(), [ans(false, 500), { kind: "idk" }]);
    expect(f.results[0]).toMatchObject({ selfDamage: 10, reason: "fast-wrong" });
    expect(f.results[1]).toMatchObject({ selfDamage: 1, reason: "idk" });
  });
  it("idk resets combo; timeout and wrong scale with the multiplier", () => {
    const s = { ...newV3State(), combo: [5, 5] as [number, number] };
    expect(multiplier(5)).toBe(1.4);
    const r = resolveV3(s, [{ kind: "idk" }, { kind: "timeout" }]);
    expect(r.state.combo).toEqual([0, 0]);
    expect(r.results[0].selfDamage).toBe(1);
    expect(r.results[1].selfDamage).toBe(Math.floor(6 * 1.4 + 0.5));
  });
  it("decider multiplier (when configured) boosts only the trailing player's damage and never the penalties", () => {
    const cfg = { ...V3, deciderTrailingMult: 1.25, pursuitBonus: 0 };
    const s = { ...newV3State(cfg), round: 8, hp: [40, 80] as [number, number] };
    const r = resolveV3(s, [ans(true, 3500), ans(true, 3500)], [{}, {}], cfg);
    const plain = Math.floor((10 + 3 * 0.5) + 0.5);
    expect(r.results[0].damageDealt).toBe(Math.floor((10 + 1.5) * 1.25 + 0.5));
    expect(r.results[1].damageDealt).toBe(plain);
    const w = resolveV3(s, [ans(false, 3500), ans(true, 3500)], [{}, {}], cfg);
    expect(w.results[0].selfDamage).toBe(6);
  });
  it("cards: shield takes 60% of incoming, strike +4 / +3", () => {
    const r = resolveV3(newV3State(), [ans(true, 0), ans(true, 0)], [{ strike: true }, { shield: true }]);
    expect(r.results[0].damageDealt).toBe(17);
    expect(r.state.hp[1]).toBe(120 - 10); // 17 * 0.6 = 10.2 -> 10
    const w = resolveV3(newV3State(), [ans(false, 3000), ans(true, 0)], [{ strike: true }, {}]);
    expect(w.results[0].selfDamage).toBe(9);
  });
  it("ends at 10 rounds or KO with tie-breaks", () => {
    let s = newV3State();
    for (let i = 0; i < 10; i++) s = resolveV3(s, [{ kind: "idk" }, { kind: "idk" }]).state;
    expect(s.finished).toBe(true);
    expect(s.winner).toBe("draw");
  });
});

describe("逆境追擊", () => {
  it("activates after round 8 only for a side behind by the deficit with 4+ correct and accuracy near the rival's (v3.6)", () => {
    const cfg = { ...V3, pursuitBonus: 6, deciderTrailingMult: 1, deciderLeadingMult: 1 };
    let s = { ...newV3State(cfg), round: 7, hp: [60, 90] as [number, number], answered: [6, 7] as [number, number], correct: [5, 6] as [number, number] };
    s = resolveV3(s, [{ kind: "idk" }, { kind: "idk" }], [{}, {}], cfg).state;
    expect(s.pursuit).toEqual([true, false]); // 5/6 = 83% vs 6/7 = 86%
    const r = resolveV3(s, [ans(true, 3500), ans(true, 3500)], [{}, {}], cfg);
    expect(r.results[0].damageDealt - r.results[1].damageDealt).toBe(6);
    // too few correct answers -> no pursuit
    let t = { ...newV3State(cfg), round: 7, hp: [60, 90] as [number, number], answered: [6, 7] as [number, number], correct: [3, 6] as [number, number] };
    t = resolveV3(t, [{ kind: "idk" }, { kind: "idk" }], [{}, {}], cfg).state;
    expect(t.pursuit).toEqual([false, false]);
    // accuracy far below the rival's (thrown rounds) -> no pursuit
    let u = { ...newV3State(cfg), round: 7, hp: [60, 90] as [number, number], answered: [8, 7] as [number, number], correct: [4, 7] as [number, number] };
    u = resolveV3(u, [{ kind: "idk" }, { kind: "idk" }], [{}, {}], cfg).state;
    expect(u.pursuit).toEqual([false, false]);
  });
});
