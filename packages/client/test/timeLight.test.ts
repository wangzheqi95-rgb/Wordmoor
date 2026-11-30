import { beforeAll, describe, expect, it, vi } from "vitest";

// state.ts reads location/localStorage/navigator at import time; phaser needs a window
const store = new Map<string, string>();
let search = "";
vi.stubGlobal("location", { get search() { return search; } });
vi.stubGlobal("navigator", { language: "en" });
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
vi.mock("phaser", () => ({ default: { WEBGL: 2, BlendModes: { ADD: 1 } } }));

type Mod = typeof import("../src/art/timeLight");
let L: Mod;
let state: typeof import("../src/state").state;
beforeAll(async () => {
  L = await import("../src/art/timeLight");
  state = (await import("../src/state")).state;
});
const at = (h: number, m = 0) => new Date(2026, 10, 30, h, m, 0);
const top = (w: Record<string, number>) => Object.entries(w).sort((a, b) => b[1] - a[1])[0][0];

describe("light by the real time of day (design doc 23 A)", () => {
  it("picks the phase by the local clock", () => {
    expect(top(L.phaseWeights(at(6)))).toBe("dawn");
    expect(top(L.phaseWeights(at(12)))).toBe("day");
    expect(top(L.phaseWeights(at(17, 30)))).toBe("dusk");
    expect(top(L.phaseWeights(at(23)))).toBe("night");
    expect(top(L.phaseWeights(at(2)))).toBe("night");
  });
  it("blends smoothly over ~25 minutes around each boundary, weights sum to 1", () => {
    const before = L.phaseWeights(at(15, 50)), mid = L.phaseWeights(at(16, 0)), after = L.phaseWeights(at(16, 10));
    expect(before.day).toBeGreaterThan(0.5); expect(before.dusk).toBeGreaterThan(0);
    expect(mid.day).toBeCloseTo(0.5, 5); expect(mid.dusk).toBeCloseTo(0.5, 5);
    expect(after.dusk).toBeGreaterThan(0.5);
    expect(L.phaseWeights(at(16, 20)).dusk).toBe(1);
    for (let h = 0; h < 24; h++) for (const m of [0, 7, 12, 20, 40]) {
      const w = L.phaseWeights(at(h, m));
      expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    }
    // midnight wraps (night stays night), 5:00 is half night half dawn
    expect(L.phaseWeights(at(0, 0)).night).toBe(1);
    expect(L.phaseWeights(at(5, 0)).dawn).toBeCloseTo(0.5, 5);
  });
  it("day is the painted picture; night is darker and bluer; interiors change less", () => {
    const day = L.gradeMatrix({ dawn: 0, day: 1, dusk: 0, night: 0 }, "outdoor");
    expect(day).toEqual([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0].map((v, i) => (i % 5 < 3 ? day[i] : v)));
    expect(day[0]).toBeCloseTo(1, 6); expect(day[6]).toBeCloseTo(1, 6); expect(day[12]).toBeCloseTo(1, 6);
    const night = L.gradeMatrix({ dawn: 0, day: 0, dusk: 0, night: 1 }, "outdoor"), nightIn = L.gradeMatrix({ dawn: 0, day: 0, dusk: 0, night: 1 }, "interior");
    const red = (m: number[]) => m[0] + m[1] + m[2], blue = (m: number[]) => m[10] + m[11] + m[12];
    expect(red(night)).toBeLessThan(0.6);
    expect(blue(night)).toBeGreaterThan(red(night));
    expect(red(nightIn)).toBeGreaterThan(red(night)); // the room stays brighter than the street
    expect(L.nightAmount({ dawn: 0, day: 1, dusk: 0, night: 0 })).toBe(0);
    expect(L.nightAmount({ dawn: 0, day: 0, dusk: 0, night: 1 })).toBe(1);
  });
  it("?time= and the always-day setting override the clock", () => {
    search = "?time=night";
    expect(L.currentWeights(at(12)).night).toBe(1);
    search = "";
    state.settings.lighting = "day";
    expect(L.currentWeights(at(23)).day).toBe(1);
    state.settings.lighting = "real";
    expect(L.currentWeights(at(23)).night).toBe(1);
  });
});
