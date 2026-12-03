import { describe, expect, it } from "vitest";
import { findPath, isLegacyWalkable, isWalkable, townMap, TOWN_GRID, TOWN_H, TOWN_SPAWN, TOWN_W } from "../src/index.js";

describe("town map (D backdrop grid, from the fine walk mask: tools/townLayers.ts)", () => {
  it("is 48x26, bordered, spawn is walkable, tree trunk / pond / stall block", () => {
    expect(TOWN_W).toBe(48);
    expect(TOWN_H).toBe(26);
    expect(TOWN_GRID.every((r) => r.length === TOWN_W && /^[01]+$/.test(r))).toBe(true);
    expect(isWalkable(0, 0)).toBe(false);
    expect(isWalkable(TOWN_SPAWN.x, TOWN_SPAWN.y)).toBe(true);
    // the big tree's trunk (小黑 2026-11-30: "我甚至可以走在樹上"); in front of the notice board is walkable now (fine mask)
    expect(isWalkable(39, 11)).toBe(false);
    expect(isWalkable(40, 11)).toBe(false);
    expect(isWalkable(40, 22)).toBe(false); // pond
    expect(isWalkable(15, 23)).toBe(false); // market stall
    expect(isWalkable(5, 5)).toBe(false); // house on the left
    expect(isWalkable(-1, 3)).toBe(false);
    expect(isWalkable(1.5, 3)).toBe(false);
  });
  it("every walkable cell and every town place (spots.ts) is reachable from spawn", () => {
    const places = { stairs: [29, 2], bench: [37, 12], stall: [21, 22], board: [27, 14], goals: [32, 15], dock: [34, 21],
      homeDoor: [20, 8], tailorDoor: [8, 13] } as const;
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
    const path = findPath(TOWN_SPAWN, { x: 34, y: 21 });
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
    expect(townSpawn(undefined, { x: 24, y: 15 })).toEqual({ x: 24, y: 15 });
    expect(townSpawn(undefined, { x: 0, y: 0 })).toEqual(TOWN_SPAWN);
    expect(townSpawn(undefined, { x: 3.5, y: 4 })).toEqual(TOWN_SPAWN);
    expect(townSpawn(undefined, "x")).toEqual(TOWN_SPAWN);
    expect(townSpawn("home", { x: 24, y: 15 })).toEqual(TOWN_ENTRANCES.home);
  });
});
