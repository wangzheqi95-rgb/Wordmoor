/**
 * The shared main city (小黑 2026-12-04: one city for everyone, chapters are its districts; up to ~50 players per
 * channel). 3x3 districts of 1376x768 px each; the plaza (the current town) sits in the middle, so its own coordinates
 * stay as they are and its neighbours lie at negative / larger offsets. A district without art yet is drawn as fog
 * and is not walkable. Art spec for the districts: /mnt/project-files (art thread), main-line memo 12/04.
 */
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
  { id: "ch2", at: [1, 0], chapter: 2 }, // 浮空學院 (north)
  { id: "ch3", at: [2, 1], chapter: 3 }, // 蝸牛鐵道 (east)
  { id: "ch4", at: [1, 2], chapter: 4 }, // 天氣工坊 (south)
  { id: "ch5", at: [2, 2], chapter: 5 }, // 鯨背港 (south-east, the coast)
  { id: "woods-nw", at: [0, 0], chapter: -1 },
  { id: "woods-ne", at: [2, 0], chapter: -1 },
  { id: "woods-sw", at: [0, 2], chapter: -1 },
];

/** Top-left of a district in plaza coordinates (the plaza's own top-left is 0, 0). */
export function districtOrigin(d: CityDistrict): { x: number; y: number } {
  return { x: (d.at[0] - 1) * CITY.districtW, y: (d.at[1] - 1) * CITY.districtH };
}

/**
 * How much fog still covers a district for a player with these adventure stars: 1 = locked (thick fog), 0.5 = its
 * chapter is open but its boss still stands (thin fog), 0 = clear. The woods follow the lowest neighbouring chapter.
 */
export function districtFog(d: CityDistrict, stars: Readonly<Record<string, number>> | undefined): number {
  if (d.chapter === 0) return 0;
  if (d.chapter < 0) return 1;
  const open = d.chapter === 1 || (stars?.[`ch${d.chapter - 1}-boss`] ?? 0) > 0;
  if (!open) return 1;
  return (stars?.[`ch${d.chapter}-boss`] ?? 0) > 0 ? 0 : 0.5;
}
