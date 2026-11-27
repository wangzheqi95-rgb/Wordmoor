/**
 * Whole-scene backdrops (one painted image per scene, e.g. the town or a house interior).
 *   npx tsx packages/tools/src/importScenes.ts [--dry]       (npm run art:scenes)
 * Per scene <name> in art-source/scenes/:
 *   <name>.png        base image (required), kept as painted (no resampling)
 *   <name>.fg.png     optional foreground layer, same size: transparent, or painted on flat magenta
 *                     (#ff00ff, keyed out here) because image generators rarely export real transparency
 *   <name>.walk.json  walkable grid from the dev editor ({cols, rows, cells: ["0101..", ...]}), or
 *   <name>.walk.png   black/white mask, same size (white = walkable), sampled per cell
 * The town uses a 48 x 32 cell grid so the server's tile coordinates stay the same; house-<tier>
 * (hut, wooden, stone, manor) uses that tier's floor grid plus one wall row; other scenes default to
 * cells of about 32 image pixels.
 * Writes packages/client/public/assets/scenes/<name>.{png,fg.png,walk.json} and manifest "scenes".
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { HOUSE_TIERS, TOWN_H, TOWN_W } from "@lingo/shared";
import { readPng, writePng } from "./png.js";
import type { Image } from "./sprite.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = `${ROOT}art-source/scenes/`;
const OUT = `${ROOT}packages/client/public/assets/scenes/`;

export interface WalkGrid { cols: number; rows: number; cells: string[] }
export interface SceneEntry { name: string; file: string; fg?: string; walk: string; width: number; height: number; cols: number; rows: number }

export function gridSize(name: string, width: number, height: number): { cols: number; rows: number } {
  if (name === "town") return { cols: TOWN_W, rows: TOWN_H };
  // house interiors: one image per house tier, grid = the tier's floor plus one wall row (furniture uses it)
  const tier = HOUSE_TIERS.find((t) => `house-${t.id}` === name);
  if (tier) return { cols: tier.grid.w, rows: tier.grid.h + 1 };
  return { cols: Math.max(1, Math.round(width / 32)), rows: Math.max(1, Math.round(height / 32)) };
}

/** Walk grid from a black/white mask: a cell is walkable when most of its centre area is light. */
export function gridFromMask(mask: Image, cols: number, rows: number): WalkGrid {
  const cells: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = "";
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor(((c + 0.25) * mask.width) / cols), x1 = Math.ceil(((c + 0.75) * mask.width) / cols);
      const y0 = Math.floor(((r + 0.25) * mask.height) / rows), y1 = Math.ceil(((r + 0.75) * mask.height) / rows);
      let light = 0, total = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * mask.width + x) * 4;
        total++;
        if (mask.data[i + 3] >= 128 && mask.data[i] + mask.data[i + 1] + mask.data[i + 2] > 3 * 128) light++;
      }
      line += light * 2 > total ? "1" : "0";
    }
    cells.push(line);
  }
  return { cols, rows, cells };
}

/** Make magenta-ish pixels (the generator's stand-in for transparency) transparent; keeps real alpha. */
export function keyOutMagenta(img: Image): Image {
  const o: Image = { ...img, data: img.data.slice() };
  for (let i = 0; i < o.data.length; i += 4) {
    const r = o.data[i], g = o.data[i + 1], b = o.data[i + 2];
    if (r > 180 && b > 180 && g < 90 && Math.abs(r - b) < 70) o.data[i + 3] = 0;
  }
  return o;
}

/** Validate a grid (also used by the dev save endpoint): right size, only 0/1. */
export function validGrid(g: unknown): g is WalkGrid {
  const w = g as WalkGrid;
  return !!w && Number.isInteger(w.cols) && Number.isInteger(w.rows) && w.cols > 0 && w.rows > 0 && w.cols <= 512 && w.rows <= 512 &&
    Array.isArray(w.cells) && w.cells.length === w.rows && w.cells.every((l) => typeof l === "string" && l.length === w.cols && /^[01]*$/.test(l));
}

export function run(dry = false): SceneEntry[] {
  if (!existsSync(SRC)) return [];
  const out: SceneEntry[] = [];
  for (const f of readdirSync(SRC).filter((x) => /^[a-z0-9-]+\.png$/.test(x))) {
    const name = f.replace(/\.png$/, "");
    const base = readPng(SRC + f);
    const { cols, rows } = gridSize(name, base.width, base.height);
    let grid: WalkGrid;
    if (existsSync(`${SRC}${name}.walk.json`)) {
      const g = JSON.parse(readFileSync(`${SRC}${name}.walk.json`, "utf8")) as unknown;
      if (!validGrid(g) || g.cols !== cols || g.rows !== rows) throw new Error(`${name}.walk.json must be ${cols}x${rows} of 0/1`);
      grid = g;
    } else if (existsSync(`${SRC}${name}.walk.png`)) grid = gridFromMask(readPng(`${SRC}${name}.walk.png`), cols, rows);
    else grid = { cols, rows, cells: Array.from({ length: rows }, () => "1".repeat(cols)) };
    const hasFg = existsSync(`${SRC}${name}.fg.png`);
    let fgImage: Image | null = null;
    if (hasFg) {
      fgImage = keyOutMagenta(readPng(`${SRC}${name}.fg.png`));
      if (fgImage.width !== base.width || fgImage.height !== base.height) throw new Error(`${name}.fg.png must be ${base.width}x${base.height}`);
    }
    const entry: SceneEntry = { name, file: `scenes/${name}.png`, ...(hasFg ? { fg: `scenes/${name}.fg.png` } : {}), walk: `scenes/${name}.walk.json`, width: base.width, height: base.height, cols, rows };
    out.push(entry);
    if (dry) continue;
    mkdirSync(OUT, { recursive: true });
    copyFileSync(SRC + f, `${OUT}${name}.png`);
    if (fgImage) writePng(`${OUT}${name}.fg.png`, fgImage);
    writeFileSync(`${OUT}${name}.walk.json`, JSON.stringify(grid) + "\n");
  }
  if (!dry) {
    const mp = `${ROOT}packages/client/public/assets/manifest.json`;
    const manifest = JSON.parse(readFileSync(mp, "utf8")) as Record<string, unknown>;
    manifest.scenes = out;
    writeFileSync(mp, JSON.stringify(manifest, null, 2) + "\n");
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const e of run(process.argv.includes("--dry"))) console.log(`${e.name}: ${e.width}x${e.height}, grid ${e.cols}x${e.rows}${e.fg ? ", foreground" : ""}`);
}
