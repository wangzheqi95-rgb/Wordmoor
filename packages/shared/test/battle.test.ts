import { describe, expect, it } from "vitest";
import {
  createBattle, damageFor, decideWinner, DEFAULT_BATTLE_CONFIG as C, effectiveElapsed, forfeit, resolveRound,
} from "../src/index.js";

const ans = (choice: number | null, elapsedMs = 1000) => ({ choice, elapsedMs });

describe("damageFor", () => {
  it("instant answer gets full speed bonus, last-moment answer gets base", () => {
    expect(damageFor(0, 0, C)).toBe(C.baseDamage + C.maxSpeedBonus);
    expect(damageFor(C.roundTimeMs, 0, C)).toBe(C.baseDamage);
  });
  it("combo multiplier grows and is capped", () => {
    expect(damageFor(C.roundTimeMs, 2, C)).toBe(Math.round(C.baseDamage * 1.2));
    expect(damageFor(C.roundTimeMs, 50, C)).toBe(Math.round(C.baseDamage * (1 + C.maxComboBonus)));
  });
});

describe("resolveRound", () => {
  it("correct answer damages the opponent and builds combo; wrong resets combo", () => {
    let s = createBattle();
    let r = resolveRound(s, 2, [ans(2, 0), ans(1)]);
    expect(r.results[0]).toMatchObject({ outcome: "correct", damageDealt: 20, combo: 1 });
    expect(r.results[1]).toMatchObject({ outcome: "wrong", damageDealt: 0, combo: 0 });
    expect(r.state.players[1].hp).toBe(80);
    expect(r.state.players[0].hp).toBe(100);
    s = r.state;
    r = resolveRound(s, 0, [ans(3), ans(0, C.roundTimeMs)]);
    expect(r.results[0].combo).toBe(0);
    expect(r.state.players[0].hp).toBe(90);
  });
  it("timeouts cost self damage", () => {
    const r = resolveRound(createBattle(), 0, [ans(null), ans(null)]);
    expect(r.results[0].outcome).toBe("timeout");
    expect(r.state.players[0].hp).toBe(C.maxHp - C.timeoutSelfDamage);
  });
  it("answers slower than the limit count as timeout", () => {
    const r = resolveRound(createBattle(), 0, [ans(0, C.roundTimeMs + 1), ans(0, 10)]);
    expect(r.results[0].outcome).toBe("timeout");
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
    for (let i = 0; i < C.rounds; i++) s = resolveRound(s, 0, [ans(1), ans(2)]).state;
    expect(s.finished).toBe(true);
    expect(s.winner).toBe("draw");
    expect(() => resolveRound(s, 0, [ans(0), ans(0)])).toThrow();
  });
});

describe("decideWinner / forfeit", () => {
  it("ties broken by correct count then speed", () => {
    const s = createBattle();
    s.players[0].correct = 3; s.players[1].correct = 2;
    expect(decideWinner(s)).toBe(0);
    s.players[1].correct = 3; s.players[0].correctTimeMs = 5000; s.players[1].correctTimeMs = 4000;
    expect(decideWinner(s)).toBe(1);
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
