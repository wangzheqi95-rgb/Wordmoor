/**
 * Import layered avatar parts from art-source/avatar/<layer>__<id>.png into the game.
 *   npx tsx packages/tools/src/importAvatar.ts            (all files)   [--dry]
 * Sheet layout: one row of equal cells in the order given by sheetCells(layer)
 * (docs/avatar-spec.md §6). Cells may be exact 24x32 or any integer upscale on a flat
 * light background. Each cell is resampled on a FIXED grid (no trimming, so layers stay
 * aligned) and every pixel snaps to the colour keys or the fixed avatar colours.
 */
import { readdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { AVATAR_H, AVATAR_LAYERS, AVATAR_W, AVATAR_FIXED_COLORS, COLOR_KEYS, sheetCells, type AvatarLayer } from "@lingo/shared";
import { readPng, writePng } from "./png.js";
import { createImage, crop, removeBackground, type Image } from "./sprite.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = `${ROOT}art-source/avatar/`;
const ASSETS = `${ROOT}packages/client/public/assets/`;

const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const AVATAR_PALETTE: number[][] = [...Object.values(COLOR_KEYS).flat().map(hex), ...AVATAR_FIXED_COLORS.map(hex)];

/** Majority-vote resample of a cell onto an exact w x h grid (fixed scale, no trimming). */
export function gridDownsample(cell: Image, w: number, h: number): Image {
  const out = createImage(w, h);
  const sx = cell.width / w, sy = cell.height / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const votes = new Map<string, { n: number; c: number[] }>();
    let transparent = 0, total = 0;
    const x0 = Math.floor(x * sx + sx * 0.25), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx - sx * 0.25));
    const y0 = Math.floor(y * sy + sy * 0.25), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy - sy * 0.25));
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
      const i = (yy * cell.width + xx) * 4;
      total++;
      if (cell.data[i + 3] < 128) { transparent++; continue; }
      const k = `${cell.data[i] >> 4},${cell.data[i + 1] >> 4},${cell.data[i + 2] >> 4}`;
      const v = votes.get(k) ?? { n: 0, c: [cell.data[i], cell.data[i + 1], cell.data[i + 2]] };
      v.n++; votes.set(k, v);
    }
    if (transparent * 2 >= total || votes.size === 0) continue;
    out.data.set([...[...votes.values()].sort((a, b) => b.n - a.n)[0].c, 255], (y * w + x) * 4);
  }
  return out;
}

export function snapToAvatarPalette(img: Image): Image {
  const o: Image = { ...img, data: img.data.slice() };
  for (let i = 0; i < o.data.length; i += 4) {
    if (o.data[i + 3] < 128) { o.data[i + 3] = 0; continue; }
    let best = AVATAR_PALETTE[0], bd = Infinity;
    for (const c of AVATAR_PALETTE) {
      const d = (o.data[i] - c[0]) ** 2 + (o.data[i + 1] - c[1]) ** 2 + (o.data[i + 2] - c[2]) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    o.data.set([...best, 255], i);
  }
  return o;
}

/**
 * Find the grid layout (columns x rows, row-major) whose cells best match the 24:32 cell shape.
 * Accepts one long row (exact export) or a compact grid (e.g. 7 x 4 for 26 cells from Gemini).
 */
export function detectLayout(width: number, height: number, n: number): { cols: number; rows: number } {
  let best = { cols: n, rows: 1, err: Infinity };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    if (cols * rows - n >= cols) continue; // a whole empty row is not a valid layout
    const aspect = width / cols / (height / rows);
    const err = Math.abs(Math.log(aspect / (AVATAR_W / AVATAR_H)));
    if (err < best.err) best = { cols, rows, err };
  }
  return { cols: best.cols, rows: best.rows };
}

export function processAvatarSheet(src: Image, layer: AvatarLayer): Image {
  const n = sheetCells(layer).length;
  const noBg = removeBackground(src);
  const { cols, rows } = detectLayout(noBg.width, noBg.height, n);
  const cw = Math.floor(noBg.width / cols), chh = Math.floor(noBg.height / rows);
  const out = createImage(AVATAR_W * n, AVATAR_H);
  for (let k = 0; k < n; k++) {
    const cx = (k % cols) * cw, cy = Math.floor(k / cols) * chh;
    const cell = snapToAvatarPalette(gridDownsample(crop(noBg, cx, cy, cw, chh), AVATAR_W, AVATAR_H));
    for (let y = 0; y < AVATAR_H; y++) out.data.set(cell.data.subarray(y * AVATAR_W * 4, (y + 1) * AVATAR_W * 4), (y * out.width + k * AVATAR_W) * 4);
  }
  return out;
}

if (process.argv[1]?.endsWith("importAvatar.ts")) {
  const dry = process.argv.includes("--dry");
  if (!existsSync(SRC)) { console.log(`no ${SRC} yet — nothing to import`); process.exit(0); }
  const manifestPath = `${ASSETS}manifest.json`;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { avatarParts?: { layer: string; id: string; file: string; provided: boolean }[] };
  manifest.avatarParts ??= [];
  for (const f of readdirSync(SRC).filter((x) => x.endsWith(".png"))) {
    const m = /^([a-zA-Z]+)__([\w-]+)\.png$/.exec(f);
    if (!m || !(AVATAR_LAYERS as readonly string[]).includes(m[1])) { console.warn(`skip ${f}: name must be <layer>__<id>.png with layer in ${AVATAR_LAYERS.join(", ")}`); continue; }
    const layer = m[1] as AvatarLayer, id = m[2];
    const out = processAvatarSheet(readPng(SRC + f), layer);
    const file = `avatar/${layer}/${id}.png`;
    console.log(`${f}: ${sheetCells(layer).length} cells -> ${file}`);
    if (dry) continue;
    writePng(ASSETS + file, out);
    manifest.avatarParts = manifest.avatarParts.filter((p) => !(p.layer === layer && p.id === id));
    manifest.avatarParts.push({ layer, id, file, provided: true });
  }
  if (!dry) writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
}
