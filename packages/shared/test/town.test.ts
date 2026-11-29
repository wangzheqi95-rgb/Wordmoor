import { describe, expect, it } from "vitest";
import { findPath, isLegacyWalkable, isWalkable, townMap, TOWN_GRID, TOWN_H, TOWN_SPAWN, TOWN_W } from "../src/index.js";

describe("town map (C backdrop grid)", () => {
  it("is 48x26, bordered, spawn is walkable, the well blocks", () => {
    expect(TOWN_W).toBe(48);
    expect(TOWN_H).toBe(26);
    expect(TOWN_GRID.every((r) => r.length === TOWN_W && /^[01]+$/.test(r))).toBe(true);
    expect(isWalkable(0, 0)).toBe(false);
    expect(isWalkable(TOWN_SPAWN.x, TOWN_SPAWN.y)).toBe(true);
    expect(isWalkable(24, 13)).toBe(false); // well
    expect(isWalkable(13, 15)).toBe(false); // river
    expect(isWalkable(-1, 3)).toBe(false);
    expect(isWalkable(1.5, 3)).toBe(false);
  });
  it("every walkable cell, door step, stair and the bridge is reachable from spawn", () => {
    const places = { cottageTL: [10, 8], houseTop: [24, 7], houseTR: [36, 8], roundCottage: [9, 20], eastCottage: [39, 21], stall: [32, 12],
      northStairs: [24, 9], eastStairs: [39, 10], southStairs: [24, 21], bridge: [14, 11] } as const;
    for (const [name, [x, y]] of Object.entries(places)) {
      expect(isWalkable(x, y), name).toBe(true);
      expect(findPath(TOWN_SPAWN, { x, y }).length, name).toBeGreaterThan(0);
    }
    let walkable = 0;
    for (let y = 0; y < TOWN_H; y++) for (let x = 0; x < TOWN_W; x++) if (isWalkable(x, y)) {
      walkable++;
      if (x === TOWN_SPAWN.x && y === TOWN_SPAWN.y) continue;
      expect(findPath(TOWN_SPAWN, { x, y }, 10_000).length, `${x},${y}`).toBeGreaterThan(0);
    }
    expect(walkable).toBeGreaterThan(300);
  });
  it("paths are single steps over walkable cells", () => {
    const path = findPath(TOWN_SPAWN, { x: 9, y: 20 });
    expect(path.length).toBeGreaterThan(10);
    for (const p of path) expect(isWalkable(p.x, p.y)).toBe(true);
    for (let i = 1; i < path.length; i++) expect(Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y)).toBe(1);
    expect(findPath(TOWN_SPAWN, { x: 0, y: 0 })).toEqual([]);
  });
  it("legacy procedural map (art sample page) still works", () => {
    expect(townMap()).toHaveLength(32);
    expect(isLegacyWalkable(0, 0)).toBe(false);
    expect(isLegacyWalkable(22, 17)).toBe(true);
  });
});

describe("town entrances (house door -> in front of the house)", () => {
  it("spawns at a known entrance, else the plaza; entrances are walkable", async () => {
    const { townSpawn, TOWN_SPAWN, TOWN_ENTRANCES, isWalkable } = await import("../src/index.js");
    expect(townSpawn("home")).toEqual(TOWN_ENTRANCES.home);
    expect(townSpawn(undefined)).toEqual(TOWN_SPAWN);
    expect(townSpawn("toString")).toEqual(TOWN_SPAWN);
    expect(townSpawn({ x: 1 })).toEqual(TOWN_SPAWN);
    for (const e of Object.values(TOWN_ENTRANCES)) expect(isWalkable(e.x, e.y)).toBe(true);
    // where you left: a walkable cell is kept, anything else falls back to the plaza; an entrance wins
    expect(townSpawn(undefined, { x: 38, y: 21 })).toEqual({ x: 38, y: 21 });
    expect(townSpawn(undefined, { x: 0, y: 0 })).toEqual(TOWN_SPAWN);
    expect(townSpawn(undefined, { x: 3.5, y: 4 })).toEqual(TOWN_SPAWN);
    expect(townSpawn(undefined, "x")).toEqual(TOWN_SPAWN);
    expect(townSpawn("home", { x: 38, y: 21 })).toEqual(TOWN_ENTRANCES.home);
  });
});
