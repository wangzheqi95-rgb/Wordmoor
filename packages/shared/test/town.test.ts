import { describe, expect, it } from "vitest";
import { findPath, isWalkable, townMap, TOWN_H, TOWN_SPAWN, TOWN_W } from "../src/index.js";

describe("town map", () => {
  it("is deterministic, bordered by trees, spawn is walkable", () => {
    expect(townMap()).toBe(townMap());
    expect(townMap()).toHaveLength(TOWN_H);
    expect(townMap()[0]).toHaveLength(TOWN_W);
    expect(isWalkable(0, 0)).toBe(false);
    expect(isWalkable(TOWN_SPAWN.x, TOWN_SPAWN.y)).toBe(true);
    expect(isWalkable(23, 15)).toBe(false); // fountain
    expect(isWalkable(-1, 3)).toBe(false);
    expect(isWalkable(1.5, 3)).toBe(false);
  });
  it("paths go around obstacles and every door is reachable from spawn", () => {
    const path = findPath(TOWN_SPAWN, { x: 25, y: 14 });
    expect(path.length).toBeGreaterThan(0);
    for (const p of path) expect(isWalkable(p.x, p.y)).toBe(true);
    for (let i = 1; i < path.length; i++) expect(Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y)).toBe(1);
    const m = townMap();
    for (let y = 0; y < TOWN_H; y++) for (let x = 0; x < TOWN_W; x++) {
      if (m[y][x] === "d") expect(findPath(TOWN_SPAWN, { x, y: y + 1 }).length, `door ${x},${y}`).toBeGreaterThan(0);
    }
    expect(findPath(TOWN_SPAWN, { x: 0, y: 0 })).toEqual([]);
  });
});
