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
  it("raised ground: cliffs block, stairs and the bridge are walkable, both tiers are reachable", () => {
    const m = townMap();
    const all = (t: string) => m.flatMap((row, y) => row.map((v, x) => ({ v, x, y }))).filter((c) => c.v === t);
    expect(all("c").length).toBeGreaterThan(20);
    for (const c of all("c")) expect(isWalkable(c.x, c.y)).toBe(false);
    for (const t of ["s", "k"]) for (const c of all(t)) {
      expect(isWalkable(c.x, c.y), `${t} ${c.x},${c.y}`).toBe(true);
      expect(findPath(TOWN_SPAWN, { x: c.x, y: c.y }).length).toBeGreaterThan(0);
    }
    expect(findPath(TOWN_SPAWN, { x: 44, y: 2 }).length).toBeGreaterThan(0); // top of tier 2 (via two stairs)
    expect(all("k").length).toBeGreaterThan(0);
  });
});
