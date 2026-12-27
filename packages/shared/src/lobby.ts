/**
 * Every chapter has its own lobby (小黑 2026-12-03: "進入不同章節大廳會不同，但房屋內部保留"; design doc §24).
 * A lobby is a town scene: its picture and layers (client), its walkable cells (server and client), where you appear,
 * the house door. The house itself is the same in every lobby. A lobby without a walk grid is not built yet (its art
 * is still to come): it cannot be entered.
 * Unlocking: chapter N's lobby opens when chapter N-1's boss is beaten (chapter 1's is always open).
 */
import { TOWN_ENTRANCES, TOWN_SPAWN, feetInCell } from "./town.js";
import { TOWN_GRID } from "./townGrid.js";
import { CITY_CELLS, districtWalkable } from "./city.js";

export interface LobbyDef {
  id: string;
  /** The adventure chapter it belongs to. */
  chapter: number;
  /** Scene name in the asset manifest (the art-direction D version "<name>-d" wins when imported). */
  scene: string;
  /** Walkable cells ("1"), one string per row; null = not built yet. */
  grid: readonly string[] | null;
  spawn: { x: number; y: number };
  /** Where you appear walking out of a building (the house door). */
  entrances: Record<string, { x: number; y: number }>;
}

export const LOBBIES: readonly LobbyDef[] = [
  { id: "ch1", chapter: 1, scene: "town", grid: TOWN_GRID, spawn: TOWN_SPAWN, entrances: TOWN_ENTRANCES },
  { id: "ch2", chapter: 2, scene: "lobby-ch2", grid: null, spawn: { x: 0, y: 0 }, entrances: {} },
  { id: "ch3", chapter: 3, scene: "lobby-ch3", grid: null, spawn: { x: 0, y: 0 }, entrances: {} },
  { id: "ch4", chapter: 4, scene: "lobby-ch4", grid: null, spawn: { x: 0, y: 0 }, entrances: {} },
  { id: "ch5", chapter: 5, scene: "lobby-ch5", grid: null, spawn: { x: 0, y: 0 }, entrances: {} },
];
export const DEFAULT_LOBBY = "ch1";

export function lobbyById(id: unknown): LobbyDef | null {
  return LOBBIES.find((l) => l.id === id) ?? null;
}

/** Built (its art and walk grid exist), so it can be entered. */
export function lobbyReady(id: unknown): boolean { return !!lobbyById(id)?.grid; }

/** A lobby id that can be entered: the one asked for if built, else chapter 1's. */
export function lobbyOrDefault(id: unknown): LobbyDef {
  const l = lobbyById(id);
  return l && l.grid ? l : (lobbyById(DEFAULT_LOBBY) as LobbyDef);
}

export function lobbyWalkable(id: string, x: number, y: number): boolean {
  const g = lobbyById(id)?.grid;
  if (!g || !Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (y >= 0 && y < g.length && x >= 0 && x < g[0].length && (g[y][x] === "1" || id !== DEFAULT_LOBBY)) return g[y][x] === "1";
  // the main city (2026-12-04): districts around the plaza with their walk grid in
  return id === DEFAULT_LOBBY && districtWalkable(x, y);
}

/** Shortest walkable path in a lobby (4-neighbour BFS over the whole city), excluding the start; [] if unreachable. */
export function lobbyPath(id: string, from: { x: number; y: number }, to: { x: number; y: number }, maxNodes = 20000): { x: number; y: number }[] {
  if (!lobbyWalkable(id, to.x, to.y)) return [];
  const W = CITY_CELLS.x1 - CITY_CELLS.x0;
  const key = (x: number, y: number) => (y - CITY_CELLS.y0) * W + (x - CITY_CELLS.x0);
  const cell = (k: number) => ({ x: (k % W) + CITY_CELLS.x0, y: Math.floor(k / W) + CITY_CELLS.y0 });
  const prev = new Map<number, number>();
  const start = key(from.x, from.y), end = key(to.x, to.y);
  const queue = [start];
  prev.set(start, -1);
  for (let i = 0; i < queue.length && prev.size < maxNodes; i++) {
    const k = queue[i];
    if (k === end) break;
    const { x, y } = cell(k);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, nk = key(nx, ny);
      if (!prev.has(nk) && lobbyWalkable(id, nx, ny)) { prev.set(nk, k); queue.push(nk); }
    }
  }
  if (!prev.has(end)) return [];
  const path: { x: number; y: number }[] = [];
  for (let k = end; k !== start; k = prev.get(k)!) path.unshift(cell(k));
  return path;
}

/** Unlocked for a player whose adventure stars (stage / boss id -> 1..3) are these. */
export function lobbyUnlocked(id: string, stars: Readonly<Record<string, number>> | undefined): boolean {
  const l = lobbyById(id);
  if (!l) return false;
  if (l.chapter <= 1) return true;
  return Object.keys(stars ?? {}).some((k) => (k === `ch${l.chapter - 1}-boss` || k.startsWith(`ch${l.chapter - 1}-boss@`)) && (stars![k] ?? 0) > 0);
}

/**
 * Spawn cell in lobby `id`: an entrance (walking out of the house), else a remembered walkable cell, else the
 * lobby's spawn.
 */
export function lobbySpawn(id: string, at?: unknown, pos?: unknown): { x: number; y: number; px?: number; py?: number } {
  const l = lobbyOrDefault(id);
  if (typeof at === "string" && Object.prototype.hasOwnProperty.call(l.entrances, at)) return l.entrances[at];
  const p = pos as { x?: unknown; y?: unknown; px?: unknown; py?: unknown } | null | undefined;
  if (p && Number.isInteger(p.x) && Number.isInteger(p.y) && lobbyWalkable(l.id, p.x as number, p.y as number)) {
    const x = p.x as number, y = p.y as number, f = feetInCell(x, y, p.px, p.py);
    return f ? { x, y, ...f } : { x, y };
  }
  return l.spawn;
}
