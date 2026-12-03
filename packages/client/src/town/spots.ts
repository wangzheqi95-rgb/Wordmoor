/**
 * The town is the lobby (小黑, 2026-11-28 decided): game features are places in the town you walk up to. Each row is
 * one interactive spot on the town backdrop. To add one: give it an `action`, the picture point its marker floats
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

/**
 * Places on the D town (art-source/scenes/town-d.png, 2026-11-29): stairs at the top = adventure, the bench under the
 * big tree = duel, the market stall = shop, the notice board = leaderboard (left) and today's goals (right), the pond
 * dock = review, the house in the middle = your house, the house on the left = the tailor (your look).
 */
export const TOWN_SPOTS: readonly TownSpot[] = [
  { id: "gate", action: "adventure", labelKey: "spot.adventure", icon: "🗺", at: { x: 860, y: 75 }, stand: { x: 29, y: 2 }, reach: 2 },
  { id: "bridge", action: "duel", labelKey: "spot.duel", icon: "⚔", at: { x: 1065, y: 255 }, stand: { x: 37, y: 12 }, reach: 2 },
  { id: "stall", action: "shop", labelKey: "spot.shop", icon: "🏪", at: { x: 470, y: 520 }, stand: { x: 21, y: 22 }, reach: 2 },
  { id: "board", action: "board", labelKey: "spot.board", icon: "🏆", at: { x: 835, y: 300 }, stand: { x: 27, y: 14 }, reach: 1 },
  { id: "goalsBoard", action: "goals", labelKey: "spot.goals", icon: "🎯", at: { x: 935, y: 425 }, stand: { x: 32, y: 15 }, reach: 1 },
  { id: "well", action: "review", labelKey: "spot.review", icon: "📖", at: { x: 975, y: 570 }, stand: { x: 34, y: 21 }, reach: 2 },
  { id: "home", action: "house", labelKey: "spot.house", icon: "🏠", at: { x: 587, y: 140 }, stand: { x: 20, y: 8 }, reach: 2 },
  { id: "tailor", action: "look", labelKey: "spot.look", icon: "👕", at: { x: 230, y: 235 }, stand: { x: 8, y: 13 }, reach: 2 },
];

/**
 * Places per chapter lobby (design doc §24: every lobby has the same places, each where its own map puts them).
 * Lobbies whose art is not in yet have none.
 */
export const LOBBY_SPOTS: Readonly<Record<string, readonly TownSpot[]>> = { ch1: TOWN_SPOTS };
export function spotsFor(lobby: string): readonly TownSpot[] { return LOBBY_SPOTS[lobby] ?? []; }

/** The spot within reach of a cell (nearest first), if any. */
export function spotNear(cell: { x: number; y: number }, spots: readonly TownSpot[] = TOWN_SPOTS): TownSpot | null {
  let best: TownSpot | null = null, bd = Infinity;
  for (const s of spots) {
    const d = Math.max(Math.abs(s.stand.x - cell.x), Math.abs(s.stand.y - cell.y));
    if (d <= s.reach && d < bd) { best = s; bd = d; }
  }
  return best;
}
