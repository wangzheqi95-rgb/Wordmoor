/**
 * The shared town map (deterministic, so the server validates movement against
 * exactly what the client draws) and the town message protocol.
 */
import type { Emote, PresetPhrase } from "./chat.js";
import type { LearningLang, NativeLang } from "./types.js";

export const TOWN_W = 48;
export const TOWN_H = 32;

/** Tile codes: g grass, p path, w water, t tree, h house wall, d house door, f fountain, b board, l flowers */
export type TownTile = "g" | "p" | "w" | "t" | "h" | "d" | "f" | "b" | "l";

const BLOCKING = new Set<TownTile>(["w", "t", "h", "f", "b"]);

let cached: TownTile[][] | null = null;

export function townMap(): TownTile[][] {
  if (cached) return cached;
  const m: TownTile[][] = Array.from({ length: TOWN_H }, () => Array.from({ length: TOWN_W }, () => "g" as TownTile));
  const set = (x: number, y: number, t: TownTile) => { if (x >= 0 && y >= 0 && x < TOWN_W && y < TOWN_H) m[y][x] = t; };
  // border of trees
  for (let x = 0; x < TOWN_W; x++) { set(x, 0, "t"); set(x, TOWN_H - 1, "t"); }
  for (let y = 0; y < TOWN_H; y++) { set(0, y, "t"); set(TOWN_W - 1, y, "t"); }
  // main roads (a cross through the square)
  for (let x = 1; x < TOWN_W - 1; x++) { set(x, 15, "p"); set(x, 16, "p"); }
  for (let y = 1; y < TOWN_H - 1; y++) { set(23, y, "p"); set(24, y, "p"); }
  // town square with a fountain
  for (let y = 12; y <= 19; y++) for (let x = 20; x <= 27; x++) set(x, y, "p");
  for (let y = 15; y <= 16; y++) for (let x = 23; x <= 24; x++) set(x, y, "f");
  set(26, 12, "b"); // notice board
  // a pond in the south-west
  for (let y = 22; y <= 27; y++) for (let x = 5; x <= 12; x++) if ((x - 8.5) ** 2 / 14 + (y - 24.5) ** 2 / 8 <= 1) set(x, y, "w");
  // cottages (3x3 walls with a door on the bottom middle) along the roads
  const cottage = (x0: number, y0: number) => {
    for (let y = y0; y < y0 + 3; y++) for (let x = x0; x < x0 + 4; x++) set(x, y, "h");
    set(x0 + 1, y0 + 2, "d");
    set(x0 + 1, y0 + 3, "p");
  };
  for (const [x, y] of [[4, 4], [10, 4], [30, 4], [37, 4], [4, 9], [30, 9], [37, 9], [32, 21], [39, 21], [16, 22]]) cottage(x, y);
  // tree clumps and flower beds
  for (const [x, y] of [[16, 5], [17, 5], [16, 6], [42, 13], [43, 13], [42, 14], [18, 27], [19, 27], [40, 28], [8, 18], [9, 18]]) set(x, y, "t");
  for (const [x, y] of [[19, 13], [28, 13], [19, 18], [28, 18], [13, 15], [34, 16]]) set(x, y, "l");
  cached = m;
  return m;
}

export function isWalkable(x: number, y: number): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= TOWN_W || y >= TOWN_H) return false;
  return !BLOCKING.has(townMap()[y][x]);
}

export const TOWN_SPAWN = { x: 22, y: 17 };

/** Shortest walkable path (4-neighbour BFS), excluding the start; [] if unreachable. */
export function findPath(from: { x: number; y: number }, to: { x: number; y: number }, maxNodes = 4000): { x: number; y: number }[] {
  if (!isWalkable(to.x, to.y)) return [];
  const key = (x: number, y: number) => y * TOWN_W + x;
  const prev = new Map<number, number>();
  const queue = [key(from.x, from.y)];
  prev.set(queue[0], -1);
  while (queue.length && prev.size < maxNodes) {
    const k = queue.shift()!;
    const x = k % TOWN_W, y = (k / TOWN_W) | 0;
    if (x === to.x && y === to.y) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, nk = key(nx, ny);
      if (!prev.has(nk) && isWalkable(nx, ny)) { prev.set(nk, k); queue.push(nk); }
    }
  }
  const end = key(to.x, to.y);
  if (!prev.has(end)) return [];
  const path: { x: number; y: number }[] = [];
  for (let k = end; k !== key(from.x, from.y); k = prev.get(k)!) path.unshift({ x: k % TOWN_W, y: (k / TOWN_W) | 0 });
  return path;
}

export const TOWN = {
  maxPlayersPerRoom: 50,
  /** Minimum ms between accepted single-tile steps (anti speed-hack). */
  minStepMs: 90,
};

// ---- protocol -------------------------------------------------------------

export interface TownPlayer {
  id: string; // userId
  name: string;
  x: number;
  y: number;
  sprite: string;
  learning: LearningLang;
  native: NativeLang;
}

export interface TownInitMsg {
  you: TownPlayer;
  players: TownPlayer[];
  friends: { id: string; name: string; online: boolean }[];
  requests: { id: string; name: string }[];
  blocked: string[];
}

export const TOWN_MSG = {
  init: "townInit",
  joined: "playerJoined",
  left: "playerLeft",
  move: "move",
  moved: "playerMoved",
  moveRejected: "moveRejected",
  chat: "chat",
  bubble: "bubble",
  chatRejected: "chatRejected",
  moderation: "moderation",
  friend: "friend",
  friendUpdate: "friendUpdate",
  invite: "invite",
  invited: "invited",
  inviteAnswer: "inviteAnswer",
  inviteResult: "inviteResult",
  matched: "matched",
} as const;

export type FriendAction = { kind: "request" | "accept" | "decline" | "remove"; userId: string };
export type InviteAnswer = { fromId: string; accept: boolean };
export type InviteResult = { ok: boolean; reason?: "offline" | "different-language" | "declined" | "busy" | "blocked" };

export type { Emote, PresetPhrase };
