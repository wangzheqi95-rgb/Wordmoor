import { describe, expect, it } from "vitest";
import { LOBBIES, lobbyOrDefault, lobbyReady, lobbySpawn, lobbyUnlocked, lobbyWalkable, TOWN_SPAWN, isWalkable } from "../src/index.js";

describe("chapter lobbies (design doc §24)", () => {
  it("one lobby per chapter; chapter 1 is built, unbuilt ones fall back to it", () => {
    expect(LOBBIES.map((l) => l.chapter)).toEqual([1, 2, 3, 4, 5]);
    expect(lobbyReady("ch1")).toBe(true);
    expect(lobbyReady("ch2")).toBe(false);
    expect(lobbyOrDefault("ch3").id).toBe("ch1");
    expect(lobbyOrDefault("nope").id).toBe("ch1");
  });
  it("chapter 1's lobby walks like the town", () => {
    expect(lobbyWalkable("ch1", TOWN_SPAWN.x, TOWN_SPAWN.y)).toBe(true);
    expect(lobbyWalkable("ch1", 0, 0)).toBe(isWalkable(0, 0));
    expect(lobbyWalkable("ch2", TOWN_SPAWN.x, TOWN_SPAWN.y)).toBe(false);
    expect(lobbySpawn("ch1", "home")).toEqual({ x: 20, y: 8 });
    expect(lobbySpawn("ch1", undefined, { x: 0, y: 0 })).toEqual(TOWN_SPAWN);
  });
  it("chapter N's lobby opens after chapter N-1's boss", () => {
    expect(lobbyUnlocked("ch1", {})).toBe(true);
    expect(lobbyUnlocked("ch2", {})).toBe(false);
    expect(lobbyUnlocked("ch2", { "ch1-boss": 2 })).toBe(true);
    expect(lobbyUnlocked("ch3", { "ch1-boss": 3 })).toBe(false);
  });
});
