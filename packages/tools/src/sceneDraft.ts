/**
 * First draft of a scene's walkable area and occlusion, guessed from colours (to be corrected by hand
 * on the preview page).
 *   npx tsx packages/tools/src/sceneDraft.ts <name> [--force]       (npm run art:scene-draft -- town)
 * Walkable: grass (yellow-green), sand path, light stone (steps, plaza stones), wooden planks with water
 * on both sides (bridges). Blocked: everything else (water, trees, roofs, walls, cliffs, fences, crops).
 * Occluding (drawn over characters behind them): dark-green tree crowns and orange/red roofs.
 * Writes art-source/scenes/<name>.walk.json and <name>.occ.json (refuses to overwrite without --force).
 */
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readPng } from "./png.js";
import type { Image } from "./sprite.js";
import { gridSize, type WalkGrid } from "./importScenes.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = `${ROOT}art-source/scenes/`;

type Kind = "grass" | "sand" | "stone" | "wood" | "water" | "crown" | "roof" | "floor" | "other";

export function classify(r: number, g: number, b: number): Kind {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), v = mx / 255, s = mx === 0 ? 0 : (mx - mn) / mx;
  let h = 0;
  if (mx !== mn) {
    if (mx === r) h = (60 * ((g - b) / (mx - mn)) + 360) % 360;
    else if (mx === g) h = 60 * ((b - r) / (mx - mn)) + 120;
    else h = 60 * ((r - g) / (mx - mn)) + 240;
  }
  if (h >= 180 && h <= 230 && s > 0.35 && v > 0.45) return "water";
  // this art's grass is yellow-green (hue ~55-75); tree crowns are a cooler green (hue ~78+)
  if (h >= 78 && h <= 170 && s > 0.3) return "crown";
  if (h >= 45 && h < 78 && s > 0.35 && v >= 0.45) return "grass";
  if (h < 22 && s > 0.5 && v > 0.45) return "roof";
  if (h >= 22 && h <= 48 && s >= 0.15 && s <= 0.5 && v > 0.72) return "sand";
  if (h >= 28 && h <= 45 && s > 0.5 && v > 0.75) return "floor";
  if (h >= 15 && h <= 40 && s > 0.35 && v > 0.35 && v <= 0.75) return "wood";
  if (s < 0.2 && v > 0.62) return "stone";
  return "other";
}

function fractions(img: Image, x0: number, y0: number, w: number, h: number): Record<Kind, number> {
  const out = { grass: 0, sand: 0, stone: 0, wood: 0, water: 0, crown: 0, roof: 0, floor: 0, other: 0 } as Record<Kind, number>;
  let n = 0;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(img.height, Math.ceil(y0 + h)); y += 2) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(img.width, Math.ceil(x0 + w)); x += 2) {
    const i = (y * img.width + x) * 4;
    out[classify(img.data[i], img.data[i + 1], img.data[i + 2])]++;
    n++;
  }
  for (const k of Object.keys(out) as Kind[]) out[k] /= Math.max(1, n);
  return out;
}

export function draft(name: string, img: Image): { walk: WalkGrid; occ: WalkGrid } {
  const { cols, rows, cell, ox, oy } = gridSize(name, img.width, img.height);
  const interior = name.startsWith("house");
  const f: Record<Kind, number>[][] = [];
  for (let r = 0; r < rows; r++) { f.push([]); for (let c = 0; c < cols; c++) f[r].push(fractions(img, ox + c * cell, oy + r * cell, cell, cell)); }
  const walkable = (k: Record<Kind, number>) => (interior ? k.floor + k.sand + k.wood * 0.5 : k.grass + k.sand + k.floor + k.stone) >= 0.6;
  const water = (r: number, c: number) => r >= 0 && c >= 0 && r < rows && c < cols && f[r][c].water > 0.3;
  const near = (r: number, c: number, dr: number, dc: number) => water(r + dr, c + dc) || water(r + 2 * dr, c + 2 * dc);
  const walk: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = "";
    for (let c = 0; c < cols; c++) {
      const k = f[r][c];
      const bridge = !interior && k.wood > 0.35 && ((near(r, c, 0, -1) && near(r, c, 0, 1)) || (near(r, c, -1, 0) && near(r, c, 1, 0)));
      line += walkable(k) || bridge ? "1" : "0";
    }
    walk.push(line);
  }
  const occ: string[] = [];
  for (let r = 0; r < rows * 2; r++) {
    let line = "";
    for (let c = 0; c < cols * 2; c++) {
      const k = fractions(img, ox + (c * cell) / 2, oy + (r * cell) / 2, cell / 2, cell / 2);
      line += !interior && k.crown + k.roof >= 0.5 ? "1" : "0";
    }
    occ.push(line);
  }
  return { walk: { cols, rows, cells: walk }, occ: { cols: cols * 2, rows: rows * 2, cells: occ } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const name = process.argv[2];
  if (!name || !/^[a-z0-9-]+$/.test(name)) { console.error("usage: sceneDraft.ts <name> [--force]"); process.exit(1); }
  const force = process.argv.includes("--force");
  const { walk, occ } = draft(name, readPng(`${SRC}${name}.png`));
  for (const [kind, g] of [["walk", walk], ["occ", occ]] as const) {
    const path = `${SRC}${name}.${kind}.json`;
    if (existsSync(path) && !force) { console.log(`${path} exists (use --force to replace)`); continue; }
    writeFileSync(path, JSON.stringify(g) + "\n");
    console.log(`${name}.${kind}.json: ${g.cols}x${g.rows}, ${g.cells.join("").split("1").length - 1} marked`);
  }
}
