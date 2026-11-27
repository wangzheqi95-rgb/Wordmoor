/**
 * Art post-processing: raw upscaled pixel art on a flat light background ->
 * game-ready sprite (transparent, logical resolution, fixed palette, centred).
 * Pure functions over RGBA buffers so they can be unit-tested without files.
 */
import { paletteRgb } from "@lingo/shared";

export interface Image {
  width: number;
  height: number;
  /** RGBA, row-major */
  data: Uint8Array;
}

export function createImage(width: number, height: number): Image {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

const idx = (img: Image, x: number, y: number) => (y * img.width + x) * 4;

function dist2(a: ArrayLike<number>, ai: number, b: readonly number[]): number {
  const dr = a[ai] - b[0], dg = a[ai + 1] - b[1], db = a[ai + 2] - b[2];
  return dr * dr + dg * dg + db * db;
}

/** Median colour of the outer border = the flat background colour. */
export function estimateBackground(img: Image): [number, number, number] {
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  const push = (x: number, y: number) => { const i = idx(img, x, y); rs.push(img.data[i]); gs.push(img.data[i + 1]); bs.push(img.data[i + 2]); };
  for (let x = 0; x < img.width; x++) { push(x, 0); push(x, img.height - 1); }
  for (let y = 0; y < img.height; y++) { push(0, y); push(img.width - 1, y); }
  const med = (v: number[]) => v.sort((p, q) => p - q)[v.length >> 1];
  return [med(rs), med(gs), med(bs)];
}

/**
 * Flood-fill from the image border through pixels close to the background
 * colour and make them transparent. Interior light pixels that are not
 * connected to the border (e.g. eye highlights) are kept.
 */
export function removeBackground(img: Image, tolerance = 28): Image {
  const out: Image = { ...img, data: img.data.slice() };
  const bg = estimateBackground(img);
  const tol2 = tolerance * tolerance;
  const seen = new Uint8Array(img.width * img.height);
  const stack: number[] = [];
  const tryPush = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
    const p = y * img.width + x;
    if (seen[p]) return;
    seen[p] = 1;
    if (img.data[p * 4 + 3] < 128 || dist2(img.data, p * 4, bg) <= tol2) stack.push(p);
  };
  for (let x = 0; x < img.width; x++) { tryPush(x, 0); tryPush(x, img.height - 1); }
  for (let y = 0; y < img.height; y++) { tryPush(0, y); tryPush(img.width - 1, y); }
  while (stack.length) {
    const p = stack.pop()!;
    out.data[p * 4 + 3] = 0;
    const x = p % img.width, y = (p / img.width) | 0;
    tryPush(x + 1, y); tryPush(x - 1, y); tryPush(x, y + 1); tryPush(x, y - 1);
  }
  return out;
}

function sameColour(img: Image, a: number, b: number, tol2: number): boolean {
  const ta = img.data[a + 3] < 128, tb = img.data[b + 3] < 128;
  if (ta || tb) return ta === tb;
  const dr = img.data[a] - img.data[b], dg = img.data[a + 1] - img.data[b + 1], db = img.data[a + 2] - img.data[b + 2];
  return dr * dr + dg * dg + db * db <= tol2;
}

export interface Grid {
  size: number;
  offX: number;
  offY: number;
}

/**
 * Detect the logical pixel size (block size) and offset: colour transitions in
 * upscaled pixel art only happen on block boundaries. Picks the LARGEST block
 * size where most transitions align (so 2x of a 4x grid isn't chosen).
 */
export function detectGrid(img: Image, maxSize = 32, minScore = 0.85): Grid {
  const tol2 = 24 * 24;
  const xs: number[] = [], ys: number[] = [];
  for (let y = 0; y < img.height; y++) for (let x = 1; x < img.width; x++) {
    if (!sameColour(img, idx(img, x, y), idx(img, x - 1, y), tol2)) xs.push(x);
  }
  for (let y = 1; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    if (!sameColour(img, idx(img, x, y), idx(img, x, y - 1), tol2)) ys.push(y);
  }
  const best = (pos: number[]) => {
    let pick = { size: 1, off: 0 };
    if (pos.length === 0) return pick;
    for (let k = 2; k <= maxSize; k++) {
      const counts = new Array(k).fill(0);
      for (const p of pos) counts[p % k]++;
      const off = counts.indexOf(Math.max(...counts));
      if (counts[off] / pos.length >= minScore) pick = { size: k, off };
    }
    return pick;
  };
  const bx = best(xs), by = best(ys);
  // Use a common size (the grid is square); prefer the one both axes agree on.
  const size = bx.size === by.size ? bx.size : Math.min(bx.size, by.size) > 1 ? gcd(bx.size, by.size) : Math.max(bx.size, by.size);
  return { size, offX: bx.off % size, offY: by.off % size };
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

/** Downsample by majority vote in each grid cell (centre region, ignoring edge bleed). */
export function downsample(img: Image, g: Grid): Image {
  const startX = g.offX - g.size * Math.ceil(g.offX / g.size);
  const startY = g.offY - g.size * Math.ceil(g.offY / g.size);
  const w = Math.ceil((img.width - startX) / g.size), h = Math.ceil((img.height - startY) / g.size);
  const out = createImage(w, h);
  const inset = g.size >= 4 ? 1 : 0;
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const votes = new Map<string, { n: number; rgba: number[] }>();
    let transparent = 0, total = 0;
    for (let y = startY + cy * g.size + inset; y < startY + (cy + 1) * g.size - inset; y++) {
      for (let x = startX + cx * g.size + inset; x < startX + (cx + 1) * g.size - inset; x++) {
        if (x < 0 || y < 0 || x >= img.width || y >= img.height) { transparent++; total++; continue; }
        const i = idx(img, x, y);
        total++;
        if (img.data[i + 3] < 128) { transparent++; continue; }
        const key = `${img.data[i] >> 3},${img.data[i + 1] >> 3},${img.data[i + 2] >> 3}`;
        const v = votes.get(key) ?? { n: 0, rgba: [img.data[i], img.data[i + 1], img.data[i + 2], 255] };
        v.n++;
        votes.set(key, v);
      }
    }
    const o = idx(out, cx, cy);
    if (transparent * 2 >= total || votes.size === 0) continue;
    const win = [...votes.values()].sort((p, q) => q.n - p.n)[0];
    out.data.set(win.rgba, o);
  }
  return out;
}

/** Snap every opaque pixel to the nearest palette colour. Returns the image and the max error seen. */
export function quantise(img: Image): { image: Image; maxError: number } {
  const pal = paletteRgb();
  const out: Image = { ...img, data: img.data.slice() };
  let maxError = 0;
  for (let p = 0; p < img.width * img.height; p++) {
    const i = p * 4;
    if (out.data[i + 3] < 128) { out.data[i + 3] = 0; continue; }
    let best = pal[0], bestD = Infinity;
    for (const c of pal) {
      // weighted RGB distance (human eye is more sensitive to green)
      const dr = out.data[i] - c.rgb[0], dg = out.data[i + 1] - c.rgb[1], db = out.data[i + 2] - c.rgb[2];
      const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (d < bestD) { bestD = d; best = c; }
    }
    maxError = Math.max(maxError, Math.sqrt(bestD / 9));
    out.data.set([...best.rgb, 255], i);
  }
  return { image: out, maxError };
}

export function bounds(img: Image): { x: number; y: number; w: number; h: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    if (img.data[idx(img, x, y) + 3] >= 128) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Trim to content and place into a frameW x frameH canvas (centred; bottom-aligned for characters). */
export function trimAndPlace(img: Image, frameW: number, frameH: number, align: "center" | "bottom"): Image {
  const b = bounds(img);
  const out = createImage(frameW, frameH);
  if (!b) return out;
  if (b.w > frameW || b.h > frameH) {
    throw new Error(`Sprite content ${b.w}x${b.h} does not fit in ${frameW}x${frameH} (check --size or the source grid)`);
  }
  const ox = Math.floor((frameW - b.w) / 2);
  const oy = align === "bottom" ? frameH - b.h - 1 >= 0 ? frameH - b.h - 1 : 0 : Math.floor((frameH - b.h) / 2);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const s = idx(img, b.x + x, b.y + y), d = idx(out, ox + x, oy + y);
    out.data.set(img.data.subarray(s, s + 4), d);
  }
  return out;
}

/** Copy a sub-rectangle of an image. */
export function crop(img: Image, x: number, y: number, w: number, h: number): Image {
  const out = createImage(w, h);
  for (let yy = 0; yy < h; yy++) {
    const sy = y + yy;
    if (sy < 0 || sy >= img.height) continue;
    for (let xx = 0; xx < w; xx++) {
      const sx = x + xx;
      if (sx < 0 || sx >= img.width) continue;
      const s = idx(img, sx, sy), d = idx(out, xx, yy);
      out.data.set(img.data.subarray(s, s + 4), d);
    }
  }
  return out;
}

/**
 * Fallback for art whose pixel grid is not a clean integer upscale (typical of AI-generated
 * "pixel art"): trim to content, then downsample with a majority vote per output pixel so the
 * result fits inside maxW x maxH. Keeps hard pixel edges (no averaging/blur).
 */
export function fitDownsample(img: Image, maxW: number, maxH: number, forcedScale?: number): Image {
  const b = bounds(img);
  if (!b) return createImage(1, 1);
  const s = forcedScale ?? Math.max(b.w / maxW, b.h / maxH, 1);
  const w = Math.max(1, Math.round(b.w / s)), h = Math.max(1, Math.round(b.h / s));
  const out = createImage(w, h);
  for (let oy = 0; oy < h; oy++) for (let ox = 0; ox < w; ox++) {
    const x0 = b.x + Math.floor(ox * s), x1 = Math.max(x0 + 1, b.x + Math.floor((ox + 1) * s));
    const y0 = b.y + Math.floor(oy * s), y1 = Math.max(y0 + 1, b.y + Math.floor((oy + 1) * s));
    const votes = new Map<string, { n: number; rgba: number[] }>();
    let transparent = 0, total = 0;
    // sample the centre of the region to avoid edge bleed between source pixels
    const ix = Math.max(0, Math.floor((x1 - x0) / 4)), iy = Math.max(0, Math.floor((y1 - y0) / 4));
    for (let y = y0 + iy; y < y1 - iy; y++) for (let x = x0 + ix; x < x1 - ix; x++) {
      const i = idx(img, x, y);
      total++;
      if (img.data[i + 3] < 128) { transparent++; continue; }
      const key = `${img.data[i] >> 4},${img.data[i + 1] >> 4},${img.data[i + 2] >> 4}`;
      const v = votes.get(key) ?? { n: 0, rgba: [img.data[i], img.data[i + 1], img.data[i + 2], 255] };
      v.n++;
      votes.set(key, v);
    }
    if (total === 0 || transparent * 2 > total || votes.size === 0) continue;
    out.data.set([...votes.values()].sort((p, q) => q.n - p.n)[0].rgba, idx(out, ox, oy));
  }
  return out;
}

export interface ProcessOptions {
  frameW: number;
  frameH: number;
  align: "center" | "bottom";
  tolerance?: number;
  /** Source pixels per output pixel; use the same value for every frame of one character. */
  scale?: number;
}

export interface ProcessResult {
  image: Image;
  grid: Grid;
  maxPaletteError: number;
}

export function processSprite(src: Image, o: ProcessOptions): ProcessResult {
  const noBg = removeBackground(src, o.tolerance);
  const grid = detectGrid(noBg);
  let small = downsample(noBg, grid);
  const b = bounds(small);
  // Irregular grid (no clean upscale found) or content still too big: majority-vote fit instead.
  const margin = o.align === "bottom" ? 1 : 0;
  if (o.scale || grid.size < 3 || !b || b.w > o.frameW || b.h > o.frameH - margin) {
    small = fitDownsample(noBg, o.frameW, o.frameH - margin, o.scale);
  }
  const { image, maxError } = quantise(small);
  return { image: trimAndPlace(image, o.frameW, o.frameH, o.align), grid, maxPaletteError: maxError };
}

/**
 * Median-cut quantisation to at most `n` colours chosen from the image itself. Used for
 * backgrounds, whose warm skies have no good match in the shared 32-colour sprite palette.
 */
export function quantiseAdaptive(img: Image, n = 32): { image: Image; colours: number } {
  const px: number[][] = [];
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] >= 128) px.push([img.data[i], img.data[i + 1], img.data[i + 2]]);
  let boxes: number[][][] = [px];
  while (boxes.length < n) {
    // split the box with the widest channel range
    let bi = -1, bc = 0, br = -1;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let c = 0; c < 3; c++) {
        let lo = 255, hi = 0;
        for (const p of b) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; }
        if (hi - lo > br) { br = hi - lo; bi = i; bc = c; }
      }
    });
    if (bi < 0 || br <= 0) break;
    const b = boxes[bi].sort((p, q) => p[bc] - q[bc]);
    const mid = b.length >> 1;
    boxes = [...boxes.slice(0, bi), b.slice(0, mid), b.slice(mid), ...boxes.slice(bi + 1)];
  }
  const palette = boxes.filter((b) => b.length).map((b) => [0, 1, 2].map((c) => Math.round(b.reduce((s, p) => s + p[c], 0) / b.length)));
  const out: Image = { ...img, data: img.data.slice() };
  for (let i = 0; i < out.data.length; i += 4) {
    if (out.data[i + 3] < 128) { out.data[i + 3] = 0; continue; }
    let best = palette[0], bd = Infinity;
    for (const c of palette) {
      const d = (out.data[i] - c[0]) ** 2 + (out.data[i + 1] - c[1]) ** 2 + (out.data[i + 2] - c[2]) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    out.data.set([...best, 255], i);
  }
  return { image: out, colours: palette.length };
}
