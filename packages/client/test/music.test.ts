import { beforeAll, describe, expect, it, vi } from "vitest";

// state.ts reads location/localStorage/navigator at import time
const store = new Map<string, string>();
vi.stubGlobal("location", { search: "" });
vi.stubGlobal("navigator", { language: "en" });
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });

type Mod = typeof import("../src/music");
let M: Mod;
let state: typeof import("../src/state").state;
beforeAll(async () => {
  M = await import("../src/music");
  state = (await import("../src/state")).state;
});

function fakeAudio() {
  const made: { src: string; volume: number; loop: boolean; playing: boolean }[] = [];
  const make = (src: string) => {
    const a = { src, volume: 1, loop: false, currentTime: 0, playing: false, play() { a.playing = true; return Promise.resolve(); }, pause() { a.playing = false; } };
    made.push(a);
    return a;
  };
  return { made, make };
}

describe("music manager", () => {
  it("placeholders stay silent but remember the scene's track", () => {
    const f = fakeAudio();
    const m = new M.MusicManager(f.make);
    m.register({ town: { file: "music/town.ogg", provided: false } });
    m.unlock();
    m.play("town");
    expect(m.playing).toBe("town");
    expect(f.made).toHaveLength(0);
  });

  it("waits for the first gesture, then fades in; switching fades the old track out", () => {
    vi.useFakeTimers();
    let now = 0;
    const f = fakeAudio();
    const m = new M.MusicManager(f.make, () => now);
    m.register({ town: { file: "music/town.ogg", provided: true }, house: { file: "music/house.ogg", provided: true }, victory: { file: "music/victory.ogg", provided: true } });
    state.settings.music = true; state.settings.musicVolume = 0.5;
    m.play("town");
    expect(f.made).toHaveLength(0); // autoplay blocked until a tap
    m.unlock();
    expect(f.made).toHaveLength(1);
    expect(f.made[0]).toMatchObject({ src: "assets/music/town.ogg", loop: true, playing: true });
    now = M.FADE_IN_MS; vi.advanceTimersByTime(100);
    expect(f.made[0].volume).toBeCloseTo(0.5);
    m.play("town"); // same track: no restart
    expect(f.made).toHaveLength(1);
    m.play("house");
    now += M.FADE_OUT_MS; vi.advanceTimersByTime(100);
    expect(f.made[0].playing).toBe(false);
    expect(f.made[1].playing).toBe(true);
    m.play("victory");
    expect(f.made[2].loop).toBe(false); // stingers play once
    vi.useRealTimers();
  });

  it("follows the settings: off pauses, back on restarts, volume applies", () => {
    const f = fakeAudio();
    const m = new M.MusicManager(f.make);
    m.register({ battle: { file: "music/battle.ogg", provided: true } });
    m.unlock();
    state.settings.music = true;
    m.play("battle");
    state.settings.music = false; m.refresh();
    expect(f.made[0].playing).toBe(false);
    state.settings.music = true; state.settings.musicVolume = 0.8; m.refresh();
    expect(f.made).toHaveLength(2);
    m.refresh();
    expect(f.made[1].volume).toBeCloseTo(0.8);
    m.setHidden(true);
    expect(f.made[1].playing).toBe(false);
  });
});
