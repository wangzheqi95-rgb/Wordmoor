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
import { AVATAR_H, AVATAR_LAYERS, AVATAR_W, AVATAR_FIXED_COLORS, COLOR_KEYS, OUTLINE_KEY, sheetCells, type AvatarLayer } from "@lingo/shared";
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

/** Body base: skin keys + outline + white underwear only (keeps edge blends from turning into pink/blue specks). */
export const BODY_PALETTE: number[][] = [...COLOR_KEYS.skin.map(hex), hex(OUTLINE_KEY), hex("#f2ecf7")];

export function snapToAvatarPalette(img: Image, palette: number[][] = AVATAR_PALETTE): Image {
  const o: Image = { ...img, data: img.data.slice() };
  for (let i = 0; i < o.data.length; i += 4) {
    if (o.data[i + 3] < 128) { o.data[i + 3] = 0; continue; }
    let best = palette[0], bd = Infinity;
    for (const c of palette) {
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

// ---- full-figure sheets (the body base): per-cell cleanup + feet/centre anchoring ------------

export interface CellAnchor { cx: number; bottom: number; scale: number; cellX: number; cellY: number; cellW: number; cellH: number }

/** Measured head box (top-left of a 12x12 head) in 24x32 space, per cell. */
export function measureHead(img: Image): { x: number; y: number } {
  let top = -1;
  for (let y = 0; y < img.height && top < 0; y++) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] >= 128) { top = y; break; }
  if (top < 0) return { x: 6, y: 6 };
  let sx = 0, cnt = 0;
  for (let y = top; y < Math.min(img.height, top + 5); y++) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] >= 128) { sx += x; cnt++; }
  return { x: Math.round((cnt ? sx / cnt : 12) - 5.5), y: top };
}

/** Remove flat light greys (sheet background and the grid lines Gemini draws between cells). */
export function removeGreyBackground(img: Image): Image {
  // Flood from the cell border through light, colourless greys only: interior greys (e.g. shading on
  // white clothes) are kept because they are not connected to the border.
  const o: Image = { ...img, data: img.data.slice() };
  const { width: w, height: h } = img;
  const isBg = (p: number) => {
    const i = p * 4, r = img.data[i], g = img.data[i + 1], b = img.data[i + 2];
    return img.data[i + 3] < 128 || (Math.abs(r - g) < 14 && Math.abs(g - b) < 14 && Math.abs(r - b) < 14 && r >= 140 && r <= 232);
  };
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const p = y * w + x; if (seen[p] || !isBg(p)) return; seen[p] = 1; stack.push(p); };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const p = stack.pop()!;
    o.data[p * 4 + 3] = 0;
    const x = p % w, y = (p / w) | 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
  return o;
}

/** Keep only the largest 8-connected opaque component (drops stray symbols like "!!" or "zZ"). */
export function keepLargestComponent(img: Image): Image {
  const { width: w, height: h, data } = img;
  const label = new Int32Array(w * h).fill(-1);
  let best = -1, bestSize = 0, id = 0;
  const sizes: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (label[start] !== -1 || data[start * 4 + 3] < 128) continue;
    const stack = [start];
    label[start] = id;
    let size = 0;
    while (stack.length) {
      const p = stack.pop()!;
      size++;
      const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (label[q] === -1 && data[q * 4 + 3] >= 128) { label[q] = id; stack.push(q); }
      }
    }
    sizes.push(size);
    if (size > bestSize) { bestSize = size; best = id; }
    id++;
  }
  const out: Image = { ...img, data: data.slice() };
  for (let p = 0; p < w * h; p++) if (label[p] !== best) out.data[p * 4 + 3] = 0;
  return out;
}

function bbox(img: Image) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    if (img.data[(y * img.width + x) * 4 + 3] >= 128) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** Resample with a fixed scale so the content's feet sit on row `footRow` and its centre on x=12. */
export function anchoredDownsample(cell: Image, scale: number, cx: number, bottom: number, footRow = AVATAR_H - 2, r = 1, outW?: number, outH?: number): Image {
  const AW = outW ?? AVATAR_W * r, AH = outH ?? AVATAR_H * r;
  const out = createImage(AW, AH);
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
    const sx0 = cx + (x - AW / 2) * scale, sy0 = bottom - (footRow + 1 - y) * scale;
    const votes = new Map<string, { n: number; c: number[] }>();
    let transparent = 0, total = 0;
    for (let yy = Math.floor(sy0 + scale * 0.25); yy < Math.ceil(sy0 + scale * 0.75); yy++) for (let xx = Math.floor(sx0 + scale * 0.25); xx < Math.ceil(sx0 + scale * 0.75); xx++) {
      total++;
      if (xx < 0 || yy < 0 || xx >= cell.width || yy >= cell.height) { transparent++; continue; }
      const i = (yy * cell.width + xx) * 4;
      if (cell.data[i + 3] < 128) { transparent++; continue; }
      const k = `${cell.data[i] >> 4},${cell.data[i + 1] >> 4},${cell.data[i + 2] >> 4}`;
      const v = votes.get(k) ?? { n: 0, c: [cell.data[i], cell.data[i + 1], cell.data[i + 2]] };
      v.n++; votes.set(k, v);
    }
    if (total === 0 || transparent * 2 >= total || votes.size === 0) continue;
    out.data.set([...[...votes.values()].sort((a, b) => b.n - a.n)[0].c, 255], (y * AW + x) * 4);
  }
  return out;
}

/** Body layer only: paint over eyes/mouth drawn into the base (interior non-skin pixels in the head) with mid skin. */
export function stripFace(img: Image, headRows = 12, halfWidth = 5): Image {
  const o: Image = { ...img, data: img.data.slice() };
  const skin = COLOR_KEYS.skin.map(hex);
  const isSkin = (i: number) => skin.some((c) => o.data[i] === c[0] && o.data[i + 1] === c[1] && o.data[i + 2] === c[2]);
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < o.width && y < o.height && img.data[(y * o.width + x) * 4 + 3] >= 128;
  const top = (() => { for (let y = 0; y < o.height; y++) for (let x = 0; x < o.width; x++) if (opaque(x, y)) return y; return 0; })();
  // head centre = mean x of the top 5 opaque rows
  let sx = 0, cnt = 0;
  for (let y = top; y < Math.min(o.height, top + 5); y++) for (let x = 0; x < o.width; x++) if (opaque(x, y)) { sx += x; cnt++; }
  const hc = cnt ? Math.round(sx / cnt) : 12;
  for (let y = top; y < Math.min(o.height, top + headRows); y++) for (let x = Math.max(0, hc - halfWidth); x <= Math.min(o.width - 1, hc + halfWidth); x++) {
    const i = (y * o.width + x) * 4;
    if (o.data[i + 3] < 128) continue;
    // the head's main skin is the light key; eyes, mouth and shading inside the head become light skin
    if (o.data[i] === skin[0][0] && o.data[i + 1] === skin[0][1] && o.data[i + 2] === skin[0][2]) continue;
    // interior = all 4 neighbours opaque (the silhouette outline stays)
    if (opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1)) o.data.set([...skin[0], 255], i);
  }
  return o;
}

/** Make every silhouette edge pixel the outline colour (clean 1px outline after shrinking). */
export function outlineSilhouette(img: Image): Image {
  const o: Image = { ...img, data: img.data.slice() };
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < img.width && y < img.height && img.data[(y * img.width + x) * 4 + 3] >= 128;
  const ol = hex(OUTLINE_KEY);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    if (!solid(x, y)) continue;
    if (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1)) o.data.set([...ol, 255], (y * img.width + x) * 4);
  }
  return o;
}

/**
 * Full-figure sheet (body base): per cell remove background (inset past grid lines), keep the
 * main figure, then resample with ONE scale for the whole sheet, anchored at feet + centre.
 * Returns the 24x32 strip and the per-cell anchors (reused to align clothing sheets later).
 */
export function processFullFigureSheet(src: Image, n: number, opts: { stripFace?: boolean } = {}): { image: Image; anchors: CellAnchor[]; heads: { x: number; y: number }[] } {
  const { cols, rows } = detectLayout(src.width, src.height, n);
  const cw = src.width / cols, chh = src.height / rows;
  const inset = Math.max(2, Math.round(Math.min(cw, chh) * 0.02));
  const scale = chh / AVATAR_H; // one logical pixel = cell height / 32
  const out = createImage(AVATAR_W * n, AVATAR_H);
  const anchors: CellAnchor[] = [];
  const heads: { x: number; y: number }[] = [];
  for (let k = 0; k < n; k++) {
    const cellX = Math.round((k % cols) * cw) + inset, cellY = Math.round(Math.floor(k / cols) * chh) + inset;
    const cellW = Math.round(cw) - inset * 2, cellH = Math.round(chh) - inset * 2;
    const cell = keepLargestComponent(removeGreyBackground(crop(src, cellX, cellY, cellW, cellH)));
    const b = bbox(cell);
    if (!b) { anchors.push({ cx: cellW / 2, bottom: cellH, scale, cellX, cellY, cellW, cellH }); heads.push({ x: 6, y: 6 }); continue; }
    const anchor = { cx: (b.x0 + b.x1 + 1) / 2, bottom: b.y1 + 1, scale, cellX, cellY, cellW, cellH };
    anchors.push(anchor);
    let small = snapToAvatarPalette(anchoredDownsample(cell, scale, anchor.cx, anchor.bottom), opts.stripFace ? BODY_PALETTE : AVATAR_PALETTE);
    if (opts.stripFace) small = outlineSilhouette(stripFace(small));
    heads.push(measureHead(small));
    for (let y = 0; y < AVATAR_H; y++) out.data.set(small.data.subarray(y * AVATAR_W * 4, (y + 1) * AVATAR_W * 4), (y * out.width + k * AVATAR_W) * 4);
  }
  return { image: out, anchors, heads };
}

// ---- dressed sheets: the base figure re-drawn by Gemini wearing ONE part, in that part's key colours ----

/**
 * Key colours Gemini uses for each dressed sheet (source) and the game channel they map to.
 * Index i of the source ramp maps to index min(i, len-1) of the game ramp.
 */
export const DRESSED_SOURCE_KEYS: Record<string, { channel: keyof typeof COLOR_KEYS; keys: string[] }> = {
  top: { channel: "top", keys: ["#ffff00", "#c0c000", "#808000"] },
  bottom: { channel: "bottom", keys: ["#00ffff", "#00c0c0", "#008080"] },
  shoes: { channel: "shoes", keys: ["#0000ff", "#0000c0", "#000080"] },
  hair: { channel: "hair", keys: ["#00ff00", "#00c000", "#008000"] },
};

const OTHER_KEYS = [...COLOR_KEYS.skin.map(hex), hex(OUTLINE_KEY), hex("#f2ecf7"), hex("#3b2d4a")];

/**
 * Pull one part out of a dressed full-figure sheet. Uses the BASE sheet's per-cell anchors, so
 * the part lands exactly where the base body is (Gemini's 1-2 source px drift is < 1/3 logical px).
 * Part pixels = cells whose colour snaps to the sheet's key colours; plus the drawn outline next
 * to them (for hair only where it is the silhouette edge, so eyes under the fringe stay out).
 */
export function extractDressedPart(src: Image, anchors: CellAnchor[], kind: keyof typeof DRESSED_SOURCE_KEYS, r = 1): Image {
  const AW = AVATAR_W * r, AH = AVATAR_H * r;
  const { channel, keys } = DRESSED_SOURCE_KEYS[kind];
  const srcKeys = keys.map(hex), dst = COLOR_KEYS[channel].map(hex);
  const palette = [...srcKeys, ...OTHER_KEYS];
  const ol = hex(OUTLINE_KEY);
  const n = anchors.length;
  const out = createImage(AW * n, AH);
  for (let k = 0; k < n; k++) {
    const a = anchors[k];
    const cell = keepLargestComponent(removeGreyBackground(crop(src, a.cellX, a.cellY, a.cellW, a.cellH)));
    const fig = snapToAvatarPalette(anchoredDownsample(cell, a.scale / r, a.cx, a.bottom, AH - 2 * r + (r - 1), r), palette);
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= AW || y >= AH ? -1 : (y * AW + x) * 4);
    const keyIdx = (i: number) => (i < 0 || fig.data[i + 3] < 128 ? -1 : srcKeys.findIndex((c) => c[0] === fig.data[i] && c[1] === fig.data[i + 1] && c[2] === fig.data[i + 2]));
    const isOl = (i: number) => i >= 0 && fig.data[i + 3] >= 128 && fig.data[i] === ol[0] && fig.data[i + 1] === ol[1] && fig.data[i + 2] === ol[2];
    const empty = (x: number, y: number) => { const i = at(x, y); return i < 0 || fig.data[i + 3] < 128; };
    for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
      const i = at(x, y), o = (y * out.width + k * AW + x) * 4;
      const ki = keyIdx(i);
      if (ki >= 0) { out.data.set([...dst[Math.min(ki, dst.length - 1)], 255], o); continue; }
      if (!isOl(i)) continue;
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const touchesPart = nb.some(([dx, dy]) => keyIdx(at(x + dx, y + dy)) >= 0);
      const edge = nb.some(([dx, dy]) => empty(x + dx, y + dy));
      if (touchesPart && (kind !== "hair" || edge)) out.data.set([...ol, 255], o);
    }
    fillPinholes(out, k, r);
  }
  return out;
}

/** Fill 1px gaps inside a part (part pixels on both left+right or both above+below) with the mid key of a neighbour. */
export function fillPinholes(img: Image, cell: number, r = 1): void {
  const AW = AVATAR_W * r, AH = AVATAR_H * r;
  const ox = cell * AW;
  const idx = (x: number, y: number) => (x < 0 || y < 0 || x >= AW || y >= AH ? -1 : (y * img.width + ox + x) * 4);
  const solid = (x: number, y: number) => { const i = idx(x, y); return i >= 0 && img.data[i + 3] >= 128; };
  const ol = hex(OUTLINE_KEY);
  const isOl = (i: number) => img.data[i] === ol[0] && img.data[i + 1] === ol[1] && img.data[i + 2] === ol[2];
  const holes: [number, number, number][] = [];
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
    if (solid(x, y)) continue;
    const pairs: [number, number][] = (solid(x - 1, y) && solid(x + 1, y)) ? [[x - 1, y], [x + 1, y]] : (solid(x, y - 1) && solid(x, y + 1)) ? [[x, y - 1], [x, y + 1]] : [];
    if (!pairs.length) continue;
    const src = pairs.map(([a, b]) => idx(a, b)).find((i) => !isOl(i)) ?? idx(...pairs[0]);
    holes.push([x, y, src]);
  }
  for (const [x, y, src] of holes) img.data.set(img.data.subarray(src, src + 4), idx(x, y));
}

/** Hair from a dressed sheet -> 6 head cells (front, frontTilt, side, sideTilt, back, backTilt), head box at x=6/7, y=6. */
export function hairHeadCells(part: Image, heads: { x: number; y: number }[]): Image {
  const body = sheetCells("body");
  const pick = { front: body.indexOf("down"), side: body.indexOf("sideStand"), back: body.indexOf("backStand") }; // first match = upper-pose cells
  const cells = sheetCells("hairFront");
  const out = createImage(AVATAR_W * cells.length, AVATAR_H);
  cells.forEach((c, j) => {
    const view = c.replace("Tilt", "") as keyof typeof pick;
    const k = pick[view], h = heads[k];
    const sx = (view === "side" ? 7 : 6) - h.x, sy = 6 - h.y;
    for (let y = 0; y < AVATAR_H; y++) for (let x = 0; x < AVATAR_W; x++) {
      const fx = x - sx, fy = y - sy;
      if (fx < 0 || fy < 0 || fx >= AVATAR_W || fy >= AVATAR_H) continue;
      const i = (fy * part.width + k * AVATAR_W + fx) * 4;
      if (part.data[i + 3] >= 128) out.data.set(part.data.subarray(i, i + 4), (y * out.width + j * AVATAR_W + x) * 4);
    }
  });
  return out;
}


/** Double-resolution body (48x64) for the resolution comparison: same anchors, face kept as Gemini drew it. */
export function processBodyHiRes(src: Image, anchors: CellAnchor[], r = 2): Image {
  const AW = AVATAR_W * r, AH = AVATAR_H * r;
  const out = createImage(AW * anchors.length, AH);
  anchors.forEach((a, k) => {
    const cell = keepLargestComponent(removeGreyBackground(crop(src, a.cellX, a.cellY, a.cellW, a.cellH)));
    const small = outlineSilhouette(snapToAvatarPalette(anchoredDownsample(cell, a.scale / r, a.cx, a.bottom, AH - 2 * r + (r - 1), r)));
    for (let y = 0; y < AH; y++) out.data.set(small.data.subarray(y * AW * 4, (y + 1) * AW * 4), (y * out.width + k * AW) * 4);
  });
  return out;
}

if (process.argv[1]?.endsWith("importAvatar.ts")) {
  const dry = process.argv.includes("--dry");
  if (!existsSync(SRC)) { console.log(`no ${SRC} yet — nothing to import`); process.exit(0); }
  const manifestPath = `${ASSETS}manifest.json`;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { avatarParts?: { layer: string; id: string; file: string; provided: boolean; heads?: { x: number; y: number }[] }[] };
  manifest.avatarParts ??= [];
  for (const f of readdirSync(SRC).filter((x) => x.endsWith(".png") && !x.includes("preview"))) {
    const m = /^([a-zA-Z]+)__([\w-]+)\.png$/.exec(f);
    // dressed full-figure sheets (same 7x4 layout as the base): top / bottom / shoes / hair
    if (m && m[1] in DRESSED_SOURCE_KEYS && f !== "body__base.png" && readPng(SRC + f).width === readPng(`${SRC}body__base.png`).width) {
      const anchors = JSON.parse(readFileSync(`${SRC}body__base.anchors.json`, "utf8")) as CellAnchor[];
      const baseHeads = manifest.avatarParts.find((p) => p.layer === "body" && p.id === "base")?.heads ?? [];
      const part = extractDressedPart(readPng(SRC + f), anchors, m[1] as keyof typeof DRESSED_SOURCE_KEYS);
      const layer = (m[1] === "hair" ? "hairFront" : m[1]) as AvatarLayer, id = m[2];
      const img = m[1] === "hair" ? hairHeadCells(part, baseHeads) : part;
      const file = `avatar/${layer}/${id}.png`;
      console.log(`${f}: dressed sheet -> ${file}`);
      if (dry) continue;
      writePng(ASSETS + file, img);
      manifest.avatarParts = manifest.avatarParts.filter((p) => !(p.layer === layer && p.id === id));
      manifest.avatarParts.push({ layer, id, file, provided: true });
      continue;
    }
    if (!m || !(AVATAR_LAYERS as readonly string[]).includes(m[1])) { console.warn(`skip ${f}: name must be <layer>__<id>.png with layer in ${AVATAR_LAYERS.join(", ")}`); continue; }
    const layer = m[1] as AvatarLayer, id = m[2];
    let out: Image;
    let heads: { x: number; y: number }[] | undefined;
    if (layer === "body") {
      const r = processFullFigureSheet(readPng(SRC + f), sheetCells("body").length, { stripFace: true });
      out = r.image;
      heads = r.heads;
      if (!dry) writeFileSync(`${SRC}${f.replace(/\.png$/, ".anchors.json")}`, JSON.stringify(r.anchors, null, 1) + "\n");
    } else out = processAvatarSheet(readPng(SRC + f), layer);
    const file = `avatar/${layer}/${id}.png`;
    console.log(`${f}: ${sheetCells(layer).length} cells -> ${file}`);
    if (dry) continue;
    writePng(ASSETS + file, out);
    manifest.avatarParts = manifest.avatarParts.filter((p) => !(p.layer === layer && p.id === id));
    manifest.avatarParts.push({ layer, id, file, provided: true, ...(heads ? { heads } : {}) });
  }
  // Double-resolution set (48x64) for the 16px-vs-32px comparison on the art sample page.
  if (existsSync(`${SRC}body__base.anchors.json`)) {
    const anchors = JSON.parse(readFileSync(`${SRC}body__base.anchors.json`, "utf8")) as CellAnchor[];
    const hi: { layer: string; id: string; file: string; provided: boolean }[] = [];
    const emit = (layer: string, id: string, img: Image) => {
      const file = `avatar2x/${layer}/${id}.png`;
      console.log(`  2x ${layer}/${id} -> ${file}`);
      if (!dry) writePng(ASSETS + file, img);
      hi.push({ layer, id, file, provided: true });
    };
    emit("body", "base", processBodyHiRes(readPng(`${SRC}body__base.png`), anchors));
    for (const f of readdirSync(SRC).filter((x) => x.endsWith(".png"))) {
      const m = /^([a-zA-Z]+)__([\w-]+)\.png$/.exec(f);
      if (!m || !(m[1] in DRESSED_SOURCE_KEYS) || f === "body__base.png") continue;
      emit(m[1], m[2], extractDressedPart(readPng(SRC + f), anchors, m[1] as keyof typeof DRESSED_SOURCE_KEYS, 2));
    }
    (manifest as Record<string, unknown>).avatarParts2x = hi;
  }
  if (!dry) writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
}
