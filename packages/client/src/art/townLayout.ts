/**
 * How the shared town map is drawn: which ground each tile sits on, which object sprites stand
 * on it (bottom-centre anchors, in tiles) and which tiles get a stairs/bridge piece. Used by the
 * town scene and by the art sample page, so the sample shows exactly what the game shows.
 */
import { LEGACY_TOWN_H as TOWN_H, LEGACY_TOWN_W as TOWN_W, type TownTile } from "@lingo/shared";
import type { GroundKind } from "./ground";

export const GROUND_OF: Record<TownTile, GroundKind> = {
  g: "grass", p: "path", w: "water", t: "grass", h: "grass", d: "grass", f: "path", b: "path", l: "grass", c: "cliff", s: "cliff", k: "water",
};

export interface TownSprite { key: string; cx: number; bottom: number }

/** Decoration that does not block movement (thin props on grass or path edges). */
const DECOR: TownSprite[] = [
  { key: "obj_lamp", cx: 20.5, bottom: 13 }, { key: "obj_lamp", cx: 28.5, bottom: 20 }, { key: "obj_lamp", cx: 34.8, bottom: 10 },
  { key: "obj_lamp", cx: 16.5, bottom: 14.6 }, { key: "obj_bench", cx: 29.5, bottom: 17.9 }, { key: "obj_bench", cx: 37, bottom: 7 },
];

export function townSprites(m: TownTile[][], has: (key: string) => boolean): TownSprite[] {
  const at = (x: number, y: number): TownTile => (x >= 0 && y >= 0 && x < TOWN_W && y < TOWN_H ? m[y][x] : "g");
  const border = (x: number, y: number) => x === 0 || y === 0 || x === TOWN_W - 1 || y === TOWN_H - 1;
  const out: TownSprite[] = [];
  for (let y = 0; y < TOWN_H; y++) for (let x = 0; x < TOWN_W; x++) {
    const t = m[y][x];
    if ((t === "h" || t === "d") && has("obj_cottage")) {
      const house = (tt: TownTile) => tt === "h" || tt === "d";
      if (!house(at(x - 1, y)) && !house(at(x, y - 1))) out.push({ key: "obj_cottage", cx: x + 2, bottom: y + 3 });
    } else if (t === "t" && has("obj_tree")) out.push({ key: border(x, y) && (x + y) % 2 === 1 && has("obj_bush") ? "obj_bush" : "obj_tree", cx: x + 0.5, bottom: y + 1 });
    else if (t === "f" && has("obj_fountain")) { if (at(x - 1, y) !== "f" && at(x, y - 1) !== "f") out.push({ key: "obj_fountain", cx: x + 1, bottom: y + 2 }); }
    else if (t === "b" && has("obj_board")) out.push({ key: "obj_board", cx: x + 0.5, bottom: y + 1 });
  }
  for (const d of DECOR) if (has(d.key)) out.push(d);
  return out;
}

/** Tiles that keep a 16px placeholder tile when no sprite art covers them. */
export function needsTile(t: TownTile, has: (key: string) => boolean): boolean {
  if (t === "g" || t === "p" || t === "w" || t === "c" || t === "s" || t === "k") return false;
  if ((t === "h" || t === "d") && has("obj_cottage")) return false;
  if (t === "t" && has("obj_tree")) return false;
  if (t === "f" && has("obj_fountain")) return false;
  if (t === "b" && has("obj_board")) return false;
  return true;
}
