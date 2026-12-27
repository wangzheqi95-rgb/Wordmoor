/**
 * C-style furniture (2026-11-28): art-source/C-house-furniture-01.png, 6x4 items on flat magenta.
 *   npx tsx packages/tools/src/importFurnitureC.ts            (npm run art:furniture-c)
 * Each cell is keyed out with a hard edge (no feathering: alpha is 0 or 255, magenta-tinted rim pixels
 * dropped), trimmed and kept at its native size (same pixel scale as the interior backdrops).
 * Writes packages/client/public/assets/furnitureC/<id>.png and manifest "furnitureC" (id, file, size,
 * and the shop catalogue item it stands for, when there is one).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readPng, writePng } from "./png.js";
import { bounds, crop, type Image } from "./sprite.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/** Items in reading order (checked by eye) -> [id, shop catalogue id or null]. */
export const C_FURNITURE: readonly [string, string | null][] = [
  ["bed_small", "straw_bed"], ["bed_big", null], ["table_round", null], ["table_square", "plank_table"], ["stool", "stool"], ["chair", null],
  ["bookshelf", "bookshelf"], ["dresser", null], ["chest", null], ["fireplace", "stone_hearth"], ["stove", null], ["wardrobe", null],
  ["rug_striped", "woven_rug"], ["rug_round", null], ["plant", "potted_fern"], ["vase_stand", null], ["floor_lamp", "candle_stand"], ["wall_clock", null],
  ["painting", null], ["window", null], ["desk", "map_table"], ["armchair", null], ["barrel", null], ["crate", null],
];

/** Furniture drawn as its own transparent file (art line), not cut from the sheet -> [id, catalogue id]. */
export const SINGLE_FURNITURE: readonly [string, string | null][] = [["harvest_basket", "harvest_basket"]];

/** Hard key: magenta-ish -> transparent; pixels next to transparency that still lean magenta are dropped too. */
export function hardKey(img: Image): Image {
  const o: Image = { ...img, data: img.data.slice() };
  const mag = (i: number) => { const r = o.data[i], g = o.data[i + 1], b = o.data[i + 2]; return r > 150 && b > 150 && g < 110 && Math.abs(r - b) < 90; };
  for (let i = 0; i < o.data.length; i += 4) o.data[i + 3] = mag(i) ? 0 : 255;
  // one pass of fringe clean-up: opaque pixels touching transparency with a magenta cast (r,b >> g)
  const W = o.width, H = o.height, drop: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (o.data[i + 3] === 0) continue;
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx < 0 || ny < 0 || nx >= W || ny >= H || o.data[(ny * W + nx) * 4 + 3] === 0; });
    const r = o.data[i], g = o.data[i + 1], b = o.data[i + 2];
    if (edge && r - g > 60 && b - g > 60) drop.push(i);
  }
  for (const i of drop) o.data[i + 3] = 0;
  return o;
}

/**
 * Drop specks and spill: keep connected shapes of at least 4% of the largest one (multi-part items like
 * a vase on a stand survive), and drop shapes touching the cell edge (parts of the neighbouring item).
 */
export function dropSpecks(img: Image): Image {
  const W = img.width, H = img.height, lab = new Int32Array(W * H), sizes: number[] = [0], edges: boolean[] = [false];
  for (let s0 = 0; s0 < W * H; s0++) {
    if (lab[s0] || img.data[s0 * 4 + 3] === 0) continue;
    const id = sizes.length; let n = 0; const st = [s0]; lab[s0] = id;
    let edge = false;
    while (st.length) {
      const i = st.pop()!, x = i % W, y = (i / W) | 0; n++;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
      for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < W * H && !lab[j] && img.data[j * 4 + 3] !== 0 && Math.abs((j % W) - x) <= 1) { lab[j] = id; st.push(j); }
    }
    sizes.push(n);
    edges.push(edge);
  }
  const big = Math.max(...sizes), o: Image = { ...img, data: img.data.slice() };
  for (let i = 0; i < W * H; i++) if (lab[i] && (sizes[lab[i]] < big * 0.04 || (edges[lab[i]] && sizes[lab[i]] !== big))) o.data[i * 4 + 3] = 0;
  return o;
}

export function run(): string[] {
  const sheet = readPng(`${ROOT}art-source/C-house-furniture-01.png`);
  const cols = 6, rows = 4, cw = sheet.width / cols, ch = sheet.height / rows;
  const out: { id: string; file: string; w: number; h: number; item: string | null }[] = [];
  const lines: string[] = [];
  mkdirSync(`${ROOT}packages/client/public/assets/furnitureC`, { recursive: true });
  C_FURNITURE.forEach(([id, item], k) => {
    const cell = dropSpecks(hardKey(crop(sheet, Math.round((k % cols) * cw), Math.round(Math.floor(k / cols) * ch), Math.round(cw), Math.round(ch))));
    const b = bounds(cell);
    if (!b) { lines.push(`${id}: empty cell!`); return; }
    const img = crop(cell, b.x, b.y, b.w, b.h);
    const file = `furnitureC/${id}.png`;
    writePng(`${ROOT}packages/client/public/assets/${file}`, img);
    out.push({ id, file, w: img.width, h: img.height, item });
    lines.push(`${id}: ${img.width}x${img.height}${item ? ` (shop: ${item})` : ""}`);
  });
  const mp = `${ROOT}packages/client/public/assets/manifest.json`;
  const manifest = JSON.parse(readFileSync(mp, "utf8")) as Record<string, unknown>;
  // pieces drawn one by one (art-source/furniture/<id>.png, e.g. the chapter 1 reward basket) are kept as they are
  for (const [id, item] of SINGLE_FURNITURE) {
    const img = readPng(`${ROOT}art-source/furniture/${id}.png`);
    const file = `furnitureC/${id}.png`;
    writePng(`${ROOT}packages/client/public/assets/${file}`, img);
    out.push({ id, file, w: img.width, h: img.height, item });
    lines.push(`${id}: ${img.width}x${img.height} (single file${item ? `, item: ${item}` : ""})`);
  }
  manifest.furnitureC = out;
  writeFileSync(mp, JSON.stringify(manifest, null, 2) + "\n");
  return lines;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) for (const l of run()) console.log(l);
