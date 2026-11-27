import { describe, expect, it } from "vitest";
import {
  canUseCard, createBattle, damageFor, decideWinner, useCard, DEFAULT_BATTLE_CONFIG as C, effectiveElapsed, forfeit, IDK_CHOICE, newV3State,
  penaltyFor, resolveRound, resolveV3, V3, type RoundAnswer, type V3Action,
} from "../src/index.js";
import { createRng } from "../src/rng.js";

const ans = (choice: number | null, elapsedMs = 3000): RoundAnswer => ({ choice, elapsedMs });

describe("damage and penalties (design doc v3)", () => {
  it("correct: base + speed bonus, times the combo multiplier", () => {
    expect(damageFor(0, 0, C)).toBe(13); // (10 + 3) x 1
    expect(damageFor(C.roundTimeMs, 0, C)).toBe(10);
    expect(damageFor(C.roundTimeMs, 2, C)).toBe(12); // x1.2
    expect(damageFor(C.roundTimeMs, 50, C)).toBe(14); // combo bonus capped at +0.4
  });
  it("wrong costs 6 (x mult), a very fast wrong costs 10, I-don't-know 1, timeout 6 (x mult)", () => {
    expect(penaltyFor("wrong", 3000, 0, C)).toBe(6);
    expect(penaltyFor("wrong", 500, 0, C)).toBe(10);
    expect(penaltyFor("wrong", 3000, 4, C)).toBe(8); // 6 x 1.4 = 8.4
    expect(penaltyFor("idk", 0, 4, C)).toBe(1);
    expect(penaltyFor("timeout", 0, 2, C)).toBe(7); // 6 x 1.2 = 7.2
  });
});

describe("resolveRound", () => {
  it("correct damages the opponent and builds combo; wrong costs the answerer and resets combo", () => {
    let s = createBattle();
    expect(s.players[0].hp).toBe(120);
    let r = resolveRound(s, 2, [ans(2, 0), ans(1)]);
    expect(r.results[0]).toMatchObject({ outcome: "correct", damageDealt: 13, combo: 1, selfDamage: 0 });
    expect(r.results[1]).toMatchObject({ outcome: "wrong", damageDealt: 0, combo: 0, selfDamage: 6, reason: "wrong" });
    expect(r.state.players[1].hp).toBe(120 - 13 - 6);
    expect(r.state.players[0].hp).toBe(120);
    s = r.state;
    r = resolveRound(s, 0, [ans(3), ans(0, C.roundTimeMs)]);
    expect(r.results[0].combo).toBe(0);
    expect(r.results[0].selfDamage).toBe(7); // wrong with combo 1 before: 6 x 1.1 = 6.6
  });
  it("I don't know is cheap and resets combo", () => {
    const r = resolveRound(createBattle(), 0, [ans(IDK_CHOICE, 800), ans(null)]);
    expect(r.results[0]).toMatchObject({ outcome: "idk", selfDamage: 1, reason: "idk" });
    expect(r.results[1]).toMatchObject({ outcome: "timeout", selfDamage: 6 });
    expect(r.state.players[0].idks).toBe(1);
    expect(r.state.players[0].answered).toBe(0);
  });
  it("answers slower than the limit count as timeout", () => {
    const r = resolveRound(createBattle(), 0, [ans(0, C.roundTimeMs + 1), ans(0, 10)]);
    expect(r.results[0].outcome).toBe("timeout");
  });
  it("comeback bonus (v3.6): far behind after round 8 with 4+ correct and accuracy close to the rival's adds +6", () => {
    const step = (a: RoundAnswer, b: RoundAnswer) => { s = resolveRound(s, 0, [a, b]).state; };
    let s = createBattle();
    for (let i = 0; i < 4; i++) step(ans(0, C.roundTimeMs), ans(0, 0)); // both right; the rival faster with combo
    step(ans(1), ans(0, 0)); // side 0 misses once
    step(ans(IDK_CHOICE), ans(1)); // the rival misses once
    step(ans(IDK_CHOICE), ans(IDK_CHOICE));
    step(ans(IDK_CHOICE), ans(IDK_CHOICE));
    expect(s.players[1].hp - s.players[0].hp).toBeGreaterThanOrEqual(20);
    expect(s.players[0].pursuit).toBe(true); // 4/5 = 80% vs 5/6 = 83%
    const r = resolveRound(s, 0, [ans(0, C.roundTimeMs), ans(1)]);
    expect(r.results[0].pursuitBonus).toBe(6);
  });
  it("comeback bonus is not given for throwing rounds (accuracy far below the rival's)", () => {
    let s = createBattle();
    for (let i = 0; i < 4; i++) s = resolveRound(s, 0, [ans(1, 500), ans(0, 0)]).state; // side 0 answers wrong on purpose
    for (let i = 0; i < 4; i++) s = resolveRound(s, 0, [ans(0, C.roundTimeMs), ans(IDK_CHOICE)]).state;
    expect(s.players[1].hp - s.players[0].hp).toBeGreaterThanOrEqual(20);
    expect(s.players[0].pursuit).toBe(false); // 4/8 = 50% vs the rival's 4/4
  });
  it("is pure (does not mutate input)", () => {
    const s = createBattle();
    resolveRound(s, 0, [ans(0), ans(0)]);
    expect(s.players[0].hp).toBe(C.maxHp);
    expect(s.round).toBe(0);
  });
  it("ends when HP reaches zero", () => {
    let s = createBattle();
    while (!s.finished) s = resolveRound(s, 0, [ans(0, 0), ans(1)]).state;
    expect(s.winner).toBe(0);
    expect(s.players[1].hp).toBe(0);
    expect(s.round).toBeLessThan(C.rounds);
  });
  it("ends after the configured number of rounds", () => {
    let s = createBattle();
    for (let i = 0; i < C.rounds; i++) s = resolveRound(s, 0, [ans(IDK_CHOICE), ans(IDK_CHOICE)]).state;
    expect(s.finished).toBe(true);
    expect(s.winner).toBe("draw");
    expect(() => resolveRound(s, 0, [ans(0), ans(0)])).toThrow();
  });
  it("matches the simulator's rules (battleV3, no cards) over many random rounds", () => {
    const rng = createRng(7);
    for (let game = 0; game < 300; game++) {
      let s = createBattle();
      let v = newV3State();
      while (!s.finished) {
        const pick = (): [RoundAnswer, V3Action] => {
          const r = rng(), ms = Math.floor(rng() * 7500);
          if (r < 0.1) return [ans(null), { kind: "timeout" }];
          if (r < 0.2) return [ans(IDK_CHOICE, Math.min(ms, C.roundTimeMs)), { kind: "idk" }];
          if (ms > C.roundTimeMs) return [ans(0, ms), { kind: "timeout" }];
          const correct = r < 0.65;
          return [ans(correct ? 0 : 1, ms), { kind: "answer", correct, ms }];
        };
        const a = pick(), b = pick();
        s = resolveRound(s, 0, [a[0], b[0]]).state;
        v = resolveV3(v, [a[1], b[1]], [{}, {}], V3).state;
        expect([s.players[0].hp, s.players[1].hp]).toEqual([Math.max(0, v.hp[0]), Math.max(0, v.hp[1])]);
      }
      expect(s.winner).toBe(v.winner);
    }
  });
});

describe("decideWinner / forfeit", () => {
  it("v3.6 end rules: double KO draw; then HP; then damage dealt; else draw", () => {
    const s = createBattle();
    s.players[0].hp = 0; s.players[1].hp = 0;
    expect(decideWinner(s)).toBe("draw");
    s.players[0].hp = 30; s.players[1].hp = 20;
    expect(decideWinner(s)).toBe(0);
    s.players[1].hp = 30; s.players[0].dealt = 90; s.players[1].dealt = 95;
    expect(decideWinner(s)).toBe(1);
    s.players[0].dealt = 95; s.players[0].correct = 9;
    expect(decideWinner(s)).toBe("draw"); // correct answers and speed no longer break ties
  });
  it("the same round KO-ing both players is a draw", () => {
    let s = createBattle();
    for (let i = 0; i < 9 && !s.finished; i++) s = resolveRound(s, 0, [ans(1, 3000), ans(1, 3000)]).state; // both lose 6 a round
    s = { ...s, players: [{ ...s.players[0], hp: 5 }, { ...s.players[1], hp: 5 }] };
    const r = resolveRound(s, 0, [ans(1), ans(1)]);
    expect(r.state.finished).toBe(true);
    expect(r.state.winner).toBe("draw");
  });
  it("forfeit gives the win to the other side", () => {
    expect(forfeit(createBattle(), 0).winner).toBe(1);
  });
});

describe("effectiveElapsed", () => {
  it("forgives latency up to the cap", () => {
    expect(effectiveElapsed(3000, 1000, 100, C)).toBe(1900);
    expect(effectiveElapsed(3000, 1000, 5000, C)).toBe(2000 - C.latencyAllowanceMaxMs);
    expect(effectiveElapsed(1000, 1000, 100, C)).toBe(0);
  });
});

describe("cards (v3.6)", () => {
  it("shield: the next damage taken is x0.6 (rounded), spent once, does not stack", () => {
    let s = useCard(createBattle(), 1, "shield");
    let r = resolveRound(s, 0, [ans(0, 0), ans(1)]); // 13 damage -> 8
    expect(r.results[0].damageDealt).toBe(8);
    expect(r.results[1].blocked).toBe(5);
    s = r.state;
    expect(s.players[1].shieldReady).toBe(false);
    r = resolveRound(s, 0, [ans(0, 0), ans(1)]);
    expect(r.results[0].damageDealt).toBe(14); // combo 1 -> x1.1, no shield left
    expect(canUseCard(s, 1, "shield")).toBe(false);
  });
  it("strike: +4 flat on the next correct answer; a wrong answer costs 3 more; I don't know keeps it armed", () => {
    let s = useCard(createBattle(), 0, "strike");
    let r = resolveRound(s, 0, [ans(IDK_CHOICE), ans(1)]);
    expect(r.results[0].selfDamage).toBe(1);
    expect(r.state.players[0].strikeReady).toBe(true);
    r = resolveRound(r.state, 0, [ans(0, 0), ans(1)]);
    expect(r.results[0].damageDealt).toBe(13 + 4);
    expect(r.results[0].strike).toBe(4);
    s = useCard(createBattle(), 0, "strike");
    r = resolveRound(s, 0, [ans(1, 3000), ans(1)]);
    expect(r.results[0].selfDamage).toBe(6 + 3);
    expect(r.results[0].strike).toBe(-3);
  });
  it("each card once per match", () => {
    const s = useCard(createBattle(), 0, "remove");
    expect(canUseCard(s, 0, "remove")).toBe(false);
    expect(() => useCard(s, 0, "remove")).toThrow();
    expect(canUseCard(s, 1, "remove")).toBe(true);
  });
});

