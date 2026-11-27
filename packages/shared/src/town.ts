/**
 * The shared town map (deterministic, so the server validates movement against
 * exactly what the client draws) and the town message protocol.
 */
import type { Emote, PresetPhrase } from "./chat.js";
import type { LearningLang, NativeLang } from "./types.js";

export const TOWN_W = 48;
export const TOWN_H = 32;

/**
 * Tile codes: g grass, p path, w water, t tree, h house wall, d house door, f fountain, b board, l flowers,
 * c cliff face (edge of raised ground), s stairs (up a cliff), k bridge (over water).
 */
export type TownTile = "g" | "p" | "w" | "t" | "h" | "d" | "f" | "b" | "l" | "c" | "s" | "k";

const BLOCKING = new Set<TownTile>(["w", "t", "h", "f", "b", "c"]);

let cached: TownTile[][] | null = null;

export function townMap(): TownTile[][] {
  if (cached) return cached;
  const m: TownTile[][] = Array.from({ length: TOWN_H }, () => Array.from({ length: TOWN_W }, () => "g" as TownTile));
  const set = (x: number, y: number, t: TownTile) => { if (x >= 0 && y >= 0 && x < TOWN_W && y < TOWN_H) m[y][x] = t; };
  const rect = (x0: number, y0: number, x1: number, y1: number, t: TownTile) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, t); };
  // raised ground in the north-east (tier 1) with a higher lookout on top of it (tier 2);
  // a cliff face runs along each tier's south edge and west side, with stairs up
  rect(26, 1, 26, 8, "c"); rect(26, 8, 46, 8, "c"); set(32, 8, "s"); set(33, 8, "s");
  rect(40, 1, 40, 4, "c"); rect(40, 4, 46, 4, "c"); set(43, 4, "s");
  // winding main roads, two tiles wide, shifting a row/column now and then so they never look ruled
  const road = (x: number, y: number) => { set(x, y, "p"); set(x, y + 1, "p"); };
  for (let x = 1; x <= 46; x++) road(x, x <= 6 ? 16 : x <= 27 ? 15 : x <= 35 ? 14 : 15);
  const roadV = (x: number, y: number) => { set(x, y, "p"); set(x + 1, y, "p"); };
  for (let y = 1; y <= 30; y++) roadV(y <= 6 ? 21 : y <= 19 ? 22 : y <= 24 ? 23 : 24, y);
  for (const [x, y] of [[4, 15], [10, 17], [39, 14], [44, 17], [21, 22], [25, 27]]) set(x, y, "p"); // bulges
  // town square with a fountain (corners left as grass so it is not a perfect box)
  rect(20, 12, 27, 19, "p"); set(20, 12, "g"); set(27, 19, "g"); set(27, 12, "g");
  rect(23, 15, 24, 16, "f");
  set(26, 12, "b"); // notice board
  // footpaths: from the stairs down to the main road, and along the top of tier 1
  rect(32, 9, 33, 13, "p");
  for (let x = 27; x <= 44; x++) set(x, 7, "p");
  set(43, 5, "p"); set(43, 6, "p");
  // a river from the north edge, under a bridge, bending west into the pond
  rect(17, 1, 18, 19, "w"); rect(12, 18, 18, 19, "w"); rect(12, 20, 13, 22, "w"); set(11, 22, "w");
  for (let y = 22; y <= 27; y++) for (let x = 5; x <= 12; x++) if ((x - 8.5) ** 2 / 14 + (y - 24.5) ** 2 / 8 <= 1) set(x, y, "w");
  for (let y = 0; y < TOWN_H; y++) for (const x of [17, 18]) if (m[y][x] === "w" && (y === 15 || y === 16)) set(x, y, "k");
  // cottages (4x3 walls with a door on the bottom middle)
  const cottage = (x0: number, y0: number) => {
    rect(x0, y0, x0 + 3, y0 + 2, "h");
    set(x0 + 1, y0 + 2, "d");
    set(x0 + 1, y0 + 3, "p");
  };
  for (const [x, y] of [[4, 4], [10, 4], [28, 3], [34, 3], [4, 9], [35, 10], [41, 10], [32, 21], [39, 21], [16, 22]]) cottage(x, y);
  // trees (some right beside cottages so the crowns overlap the roofs), flower beds
  for (const [x, y] of [[14, 6], [8, 11], [32, 5], [38, 5], [14, 9], [15, 9], [14, 10], [45, 12], [45, 13], [44, 13], [42, 2], [45, 3], [18, 27], [19, 27], [40, 28], [8, 18], [9, 18], [20, 6], [36, 24]]) set(x, y, "t");
  for (const [x, y] of [[19, 13], [28, 11], [19, 21], [28, 18], [13, 13], [34, 17], [44, 2], [30, 6]]) set(x, y, "l");
  // border of trees last, so nothing runs off the map
  for (let x = 0; x < TOWN_W; x++) { set(x, 0, "t"); set(x, TOWN_H - 1, "t"); }
  for (let y = 0; y < TOWN_H; y++) { set(0, y, "t"); set(TOWN_W - 1, y, "t"); }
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
