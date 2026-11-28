/**
 * The town is the lobby (小黑, 2026-11-28 decided): game features are places in the town you walk up to. Each row is
 * one interactive spot on the C town backdrop. To add one: give it an `action`, the picture point its marker floats
 * over (`at`, backdrop pixels), the walkable cell you stand on to use it (`stand`, TOWN_GRID) and how close counts
 * (`reach`, cells). Actions are carried out by TownScene.openSpot().
 */
import type { I18nKey } from "@lingo/shared";

export type SpotAction = "adventure" | "duel" | "shop" | "board" | "goals" | "review" | "house" | "look";

export interface TownSpot {
  id: string;
  action: SpotAction;
  labelKey: I18nKey;
  /** Small sign shown over the spot. */
  icon: string;
  /** Where the marker floats (backdrop pixels). */
  at: { x: number; y: number };
  /** A walkable cell next to it (where a tap walks you to). */
  stand: { x: number; y: number };
  /** Within this many cells (any direction) the "press Space" prompt shows. */
  reach: number;
}

export const TOWN_SPOTS: readonly TownSpot[] = [
  { id: "gate", action: "adventure", labelKey: "spot.adventure", icon: "🗺", at: { x: 705, y: 690 }, stand: { x: 24, y: 25 }, reach: 2 },
  { id: "bridge", action: "duel", labelKey: "spot.duel", icon: "⚔", at: { x: 430, y: 330 }, stand: { x: 15, y: 12 }, reach: 2 },
  { id: "stall", action: "shop", labelKey: "spot.shop", icon: "🛒", at: { x: 935, y: 260 }, stand: { x: 32, y: 12 }, reach: 2 },
  { id: "board", action: "board", labelKey: "spot.board", icon: "🏆", at: { x: 795, y: 290 }, stand: { x: 26, y: 11 }, reach: 2 },
  { id: "goalsBoard", action: "goals", labelKey: "spot.goals", icon: "🎯", at: { x: 800, y: 505 }, stand: { x: 27, y: 19 }, reach: 2 },
  { id: "well", action: "review", labelKey: "spot.review", icon: "📖", at: { x: 705, y: 370 }, stand: { x: 24, y: 15 }, reach: 2 },
  { id: "home", action: "house", labelKey: "spot.house", icon: "🏠", at: { x: 1150, y: 470 }, stand: { x: 39, y: 21 }, reach: 2 },
  { id: "tailor", action: "look", labelKey: "spot.look", icon: "👕", at: { x: 230, y: 470 }, stand: { x: 9, y: 20 }, reach: 2 },
];

/** The spot within reach of a cell (nearest first), if any. */
export function spotNear(cell: { x: number; y: number }): TownSpot | null {
  let best: TownSpot | null = null, bd = Infinity;
  for (const s of TOWN_SPOTS) {
    const d = Math.max(Math.abs(s.stand.x - cell.x), Math.abs(s.stand.y - cell.y));
    if (d <= s.reach && d < bd) { best = s; bd = d; }
  }
  return best;
}
