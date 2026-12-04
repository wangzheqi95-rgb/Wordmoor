/**
 * Whole-scene backdrops (one painted image per scene, e.g. the town or a house interior).
 *   npx tsx packages/tools/src/importScenes.ts [--dry]       (npm run art:scenes)
 * Per scene <name> in art-source/scenes/:
 *   <name>.png        base image (required), kept as painted (no resampling)
 *   <name>.fg.png     optional foreground layer, same size: transparent, or painted on flat magenta
 *                     (#ff00ff, keyed out here) because image generators rarely export real transparency
 *   <name>.walk.json  walkable grid from the dev editor ({cols, rows, cells: ["0101..", ...]}), or
 *   <name>.walk.png   black/white mask, same size (white = walkable), sampled per cell
 *   <name>.grid.json  optional placement of the grid on the picture {ox, oy, cw, ch} (e.g. a room's floor),
 *                     overriding the automatic square fit; cells may then be non-square
 *   <name>.occ.json   optional occlusion grid at twice the walk grid's resolution: cells whose backdrop
 *                     pixels are drawn over characters standing behind them (tree crowns, roofs);
 *                     painted on the preview page, cut from the backdrop at run time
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
export interface SceneEntry { name: string; file: string; fg?: string; walk: string; occ?: string; quad?: string; sway?: string; objects?: string; base?: string; atlas?: string; layers?: string; walkfine?: string; width: number; height: number; cols: number; rows: number; cell: number; ox: number; oy: number; cw?: number; ch?: number }

/**
 * Grid for a scene: square cells, never stretching the image.
 * - town: 48 columns across the full width, rows to match the image (16:9 -> 48x27, 3:2 -> 48x32)
 * - house-<tier>: the tier's floor grid plus one wall row, cells as large as fit, grid centred (any aspect works)
 * - other scenes: cells of about 32 image pixels
 * Returns the cell size in image pixels and the grid's top-left offset in the image.
 */
export function gridSize(name0: string, width: number, height: number): { cols: number; rows: number; cell: number; ox: number; oy: number } {
  // art direction D scenes ("town-d", "house-hut-d", 2026-11-29) use the same grids as the scene they replace
  const name = name0.replace(/-d$/, "");
  const fit = (cols: number, rows: number) => {
    const cell = Math.min(width / cols, height / rows);
    return { cols, rows, cell, ox: (width - cols * cell) / 2, oy: (height - rows * cell) / 2 };
  };
  if (name === "town") { const cell = width / TOWN_W; return { cols: TOWN_W, rows: Math.max(1, Math.floor(height / cell)), cell, ox: 0, oy: 0 }; }
  const tier = HOUSE_TIERS.find((t) => `house-${t.id}` === name);
  if (tier) return fit(tier.grid.w, tier.grid.h + 1);
  return fit(Math.max(1, Math.round(width / 32)), Math.max(1, Math.round(height / 32)));
}

/** Walk grid from a black/white mask: a cell is walkable when most of its centre area is light. */
export function gridFromMask(mask: Image, cols: number, rows: number, cell?: number, ox = 0, oy = 0): WalkGrid {
  const cw = cell ?? mask.width / cols, ch = cell ?? mask.height / rows;
  const cells: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = "";
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor(ox + (c + 0.25) * cw), x1 = Math.ceil(ox + (c + 0.75) * cw);
      const y0 = Math.floor(oy + (r + 0.25) * ch), y1 = Math.ceil(oy + (r + 0.75) * ch);
      let light = 0, total = 0;
      for (let y = Math.max(0, y0); y < Math.min(mask.height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(mask.width, x1); x++) {
        const i = (y * mask.width + x) * 4;
        total++;
        if (mask.data[i + 3] >= 128 && mask.data[i] + mask.data[i + 1] + mask.data[i + 2] > 3 * 128) light++;
      }
      line += total > 0 && light * 2 > total ? "1" : "0";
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
  // walkable backdrops only: battle backgrounds and chapter maps in the same folder have their own import
  for (const f of readdirSync(SRC).filter((x) => /^[a-z0-9-]+\.png$/.test(x) && (/^(town|house-|demo)/.test(x) || /^lobby-ch\d\.png$/.test(x)))) {
    const name = f.replace(/\.png$/, "");
    const base = readPng(SRC + f);
    const auto = gridSize(name, base.width, base.height);
    const over = existsSync(`${SRC}${name}.grid.json`) ? (JSON.parse(readFileSync(`${SRC}${name}.grid.json`, "utf8")) as { ox: number; oy: number; cw: number; ch: number }) : null;
    const { cols, rows } = auto;
    const cell = over ? Math.min(over.cw, over.ch) : auto.cell, ox = over?.ox ?? auto.ox, oy = over?.oy ?? auto.oy;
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
    let occ: WalkGrid | null = null;
    if (existsSync(`${SRC}${name}.occ.json`)) {
      const g = JSON.parse(readFileSync(`${SRC}${name}.occ.json`, "utf8")) as unknown;
      if (!validGrid(g) || g.cols !== cols * 2 || g.rows !== rows * 2) throw new Error(`${name}.occ.json must be ${cols * 2}x${rows * 2} of 0/1`);
      occ = g;
    }
    // isometric room (D houses): the floor's corners, door columns and hero height in picture pixels
    const quad = existsSync(`${SRC}${name}.quad.json`) ? readFileSync(`${SRC}${name}.quad.json`, "utf8") : null;
    // motion mask (tools/swayMask.ts): swaying leaves and water glints
    const sway = existsSync(`${SRC}${name}.sway.png`);
    // objects that cover characters, outlined as polygons (pixel-accurate cut-outs)
    const objects = existsSync(`${SRC}${name}.objects.json`);
    // object layers + fine walk mask (tools/townLayers.ts writes them straight into the assets)
    const layered = existsSync(`${OUT}${name}.layers.json`) && existsSync(`${OUT}${name}.walkfine.json`);
    const entry: SceneEntry = { name, file: `scenes/${name}.png`, ...(sway ? { sway: `scenes/${name}.sway.png` } : {}), ...(objects ? { objects: `scenes/${name}.objects.json` } : {}), ...(layered ? { base: `scenes/${name}.base.webp`, atlas: `scenes/${name}.layers.webp`, layers: `scenes/${name}.layers.json`, walkfine: `scenes/${name}.walkfine.json` } : {}), ...(quad ? { quad: `scenes/${name}.quad.json` } : {}), ...(hasFg ? { fg: `scenes/${name}.fg.png` } : {}), ...(occ ? { occ: `scenes/${name}.occ.json` } : {}), walk: `scenes/${name}.walk.json`, width: base.width, height: base.height, cols, rows, cell, ox, oy, ...(over ? { cw: over.cw, ch: over.ch } : {}) };
    out.push(entry);
    if (dry) continue;
    mkdirSync(OUT, { recursive: true });
    copyFileSync(SRC + f, `${OUT}${name}.png`);
    if (fgImage) writePng(`${OUT}${name}.fg.png`, fgImage);
    writeFileSync(`${OUT}${name}.walk.json`, JSON.stringify(grid) + "\n");
    if (occ) writeFileSync(`${OUT}${name}.occ.json`, JSON.stringify(occ) + "\n");
    if (quad) writeFileSync(`${OUT}${name}.quad.json`, JSON.stringify(JSON.parse(quad)) + "\n");
    if (sway) copyFileSync(`${SRC}${name}.sway.png`, `${OUT}${name}.sway.png`);
    if (objects) copyFileSync(`${SRC}${name}.objects.json`, `${OUT}${name}.objects.json`);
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
