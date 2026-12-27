/**
 * The shared main city (小黑 2026-12-04: one city for everyone, chapters are its districts; up to ~50 players per
 * channel). 3x3 districts of 1376x768 px each; the plaza (the current town) sits in the middle, so its own coordinates
 * stay as they are and its neighbours lie at negative / larger offsets. A district without art yet is drawn as fog
 * and is not walkable. Art spec for the districts: /mnt/project-files (art thread), main-line memo 12/04.
 */
import { DISTRICT_GRID_DATA } from "./cityGrids.js";

export const CITY = { districtW: 1376, districtH: 768, cols: 3, rows: 3 } as const;

export interface CityDistrict {
  id: string;
  /** Column / row in the 3x3 grid; the plaza is (1, 1). */
  at: readonly [number, number];
  /** Adventure chapter that lives here (0 = the plaza, -1 = woods between districts). */
  chapter: number;
}

export const CITY_DISTRICTS: readonly CityDistrict[] = [
  { id: "plaza", at: [1, 1], chapter: 0 },
  { id: "ch1", at: [0, 1], chapter: 1 }, // 麵包谷 (west)
  { id: "market", at: [1, 0], chapter: -1 }, // 市集 (north, joins the plaza; 小黑 2026-12-23 chose market / arena / homes)
  { id: "ch2", at: [0, 0], chapter: 2 }, // 浮空學院 (north-west)
  { id: "ch3", at: [2, 1], chapter: 3 }, // 蝸牛鐵道 (east)
  { id: "ch4", at: [1, 2], chapter: 4 }, // 天氣工坊 (south)
  { id: "ch5", at: [2, 2], chapter: 5 }, // 鯨背港 (south-east, the coast)
  { id: "arena", at: [2, 0], chapter: -1 }, // 對決場 (north-east)
  { id: "homes", at: [0, 2], chapter: -1 }, // 住宅區 (south-west)
];

/**
 * Walkable cells outside the plaza, in plaza cell coordinates (the plaza's cells are TOWN_GRID, x 0..47, y 0..25; the
 * whole city spans x -48..95, y -27..53). One entry per district whose art is in: x0 / y0 is the grid's top-left cell.
 * Generated from each district's walk mask (packages/tools/src/cityDistricts.ts); a district without one is not walkable.
 */
export const DISTRICT_GRIDS: Record<string, { x0: number; y0: number; rows: readonly string[] }> = DISTRICT_GRID_DATA;

/**
 * Plaza cells opened where a district joins it, beyond the plaza's own walk grid, in plaza cells and (for the client's
 * feet) plaza px. The plaza's own walk grid now reaches its north and west edges (art 12/26: the north steps widened
 * to x 810-985 into the market; the west edge opened at y 410-610 into 麵包谷), so no extra cells are needed.
 */
export const CITY_SEAMS: readonly { district: string; cells: readonly [number, number][]; px: readonly [number, number, number, number] }[] = [];

/** Cell range of the whole city in plaza cell coordinates. */
export const CITY_CELLS = { x0: -48, y0: -27, x1: 96, y1: 54 } as const;

/** Walkable outside the plaza (a district with its walk grid in). */
export function districtWalkable(x: number, y: number): boolean {
  for (const s of CITY_SEAMS) if (DISTRICT_GRIDS[s.district] && s.cells.some(([cx, cy]) => cx === x && cy === y)) return true;
  for (const g of Object.values(DISTRICT_GRIDS)) {
    const r = g.rows[y - g.y0];
    if (r !== undefined && x >= g.x0 && x - g.x0 < r.length) return r[x - g.x0] === "1";
  }
  return false;
}

/** Top-left of a district in plaza coordinates (the plaza's own top-left is 0, 0). */
export function districtOrigin(d: CityDistrict): { x: number; y: number } {
  return { x: (d.at[0] - 1) * CITY.districtW, y: (d.at[1] - 1) * CITY.districtH };
}

/**
 * How much fog still covers a district for a player with these adventure stars: 1 = locked (thick fog), 0.5 = its
 * chapter is open but its boss still stands (thin fog), 0 = clear. Market, arena and homes need no chapter.
 */
export function districtFog(d: CityDistrict, stars: Readonly<Record<string, number>> | undefined): number {
  if (d.chapter === 0) return 0;
  if (d.chapter < 0) return DISTRICT_GRIDS[d.id] ? 0 : 1; // market / arena / homes: open to all once built
  // a chapter's boss beaten at any fog tier counts (players placed above A1 start under deeper fog)
  const beaten = (ch: number) => Object.keys(stars ?? {}).some((k) => (k === `ch${ch}-boss` || k.startsWith(`ch${ch}-boss@`)) && (stars![k] ?? 0) > 0);
  const open = d.chapter === 1 || beaten(d.chapter - 1);
  if (!open) return 1;
  return beaten(d.chapter) ? 0 : 0.5;
}
