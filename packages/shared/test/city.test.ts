import { describe, expect, it } from "vitest";
import { DEFAULT_LOBBY, DISTRICT_GRIDS, TOWN_SPAWN, lobbyPath, lobbyWalkable } from "../src/index.js";

describe("main city districts (art in 2026-12-26)", () => {
  it("the market, 麵包谷 and 浮空學院 have walk grids", () => {
    expect(Object.keys(DISTRICT_GRIDS).sort()).toEqual(["ch1", "ch2", "market"]);
    expect(DISTRICT_GRIDS.ch2.x0).toBe(-48);
    expect(DISTRICT_GRIDS.ch2.y0).toBe(-27);
    expect(DISTRICT_GRIDS.market.y0).toBe(-27);
    expect(DISTRICT_GRIDS.ch1.x0).toBe(-48);
  });
  it("the server lets you walk from the plaza up the north steps into the market", () => {
    expect(lobbyWalkable(DEFAULT_LOBBY, 29, 0)).toBe(true); // the widened steps at the plaza's top edge
    const path = lobbyPath(DEFAULT_LOBBY, TOWN_SPAWN, { x: 24, y: -4 });
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual({ x: 24, y: -4 });
  });
  it("the server lets you walk out of the plaza's west edge into 麵包谷 (opened 12/26)", () => {
    const path = lobbyPath(DEFAULT_LOBBY, TOWN_SPAWN, { x: -4, y: 17 });
    expect(path.length).toBeGreaterThan(0);
  });
  it("other lobbies are not widened by the city", () => {
    expect(lobbyWalkable("ch2", 29, 0)).toBe(false);
  });
});
