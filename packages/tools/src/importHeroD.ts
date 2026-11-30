/**
 * Art direction D hero (Google Flow, 2026-11-29; 小黑 approved the sample): art-source/d/
 *  - hero-sheet-a.png: 3 rows x 5 (front / back / side facing right; stand + 4 walk frames each), magenta ground.
 *  - battle-hero-a.png: 5 battle poses seen from behind (idle, attack, dodge, hurt, victory).
 * "-b" sheets are spares (a broken cell of "a" can be taken from "b" with FROM_B below).
 *   npx tsx packages/tools/src/importHeroD.ts
 * Steps: hard magenta key (+ fringe clean-up), split into shapes (the biggest N are the poses, smaller pieces such as
 * hair strands join the nearest pose), one frame size for all poses with the feet on the bottom line and the head
 * centred, then a nearest downscale by the art's own pixel size (measured: ~4.4 source px per art px) so the pixels
 * come out square. Writes packages/client/public/assets/avatarD/{hero,battle}.png and manifest "avatarD".
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { hardKey } from "./importFurnitureC.js";
import { readPng, writePng } from "./png.js";
import type { Image } from "./sprite.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = `${ROOT}art-source/d/`;
const OUT = `${ROOT}packages/client/public/assets/avatarD/`;
const MANIFEST = `${ROOT}packages/client/public/assets/manifest.json`;

export const HERO_POSES = [
  "frontStand", "frontWalk1", "frontWalk2", "frontWalk3", "frontWalk4",
  "backStand", "backWalk1", "backWalk2", "backWalk3", "backWalk4",
  "sideStand", "sideWalk1", "sideWalk2", "sideWalk3", "sideWalk4",
];
export const BATTLE_POSES = ["idle", "attack", "dodge", "hurt", "victory"];
/** Cells of sheet "a" to take from sheet "b" instead (index into HERO_POSES), if one comes out broken. */
const FROM_B: number[] = [];

interface Shape { px: number[]; cx: number; cy: number }

function shapes(img: Image, min = 30): Shape[] {
  const W = img.width, H = img.height, seen = new Uint8Array(W * H), out: Shape[] = [];
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || img.data[s * 4 + 3] === 0) continue;
    const st = [s], px: number[] = []; seen[s] = 1;
    while (st.length) {
      const i = st.pop()!; px.push(i);
      const x = i % W;
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        if (j < 0 || j >= W * H || seen[j] || img.data[j * 4 + 3] === 0) continue;
        if (Math.abs((j % W) - x) > 1) continue;
        seen[j] = 1; st.push(j);
      }
    }
    if (px.length < min) continue;
    let sx = 0, sy = 0;
    for (const i of px) { sx += i % W; sy += (i / W) | 0; }
    out.push({ px, cx: sx / px.length, cy: sy / px.length });
  }
  return out;
}

/** The poses of a sheet: the `n` biggest shapes in reading order (rows of `perRow`), smaller pieces joined. */
function poses(img: Image, n: number, perRow: number): number[][] {
  const all = shapes(img).sort((a, b) => b.px.length - a.px.length);
  if (all.length < n) throw new Error(`expected ${n} poses, found ${all.length} shapes`);
  const bodies = all.slice(0, n);
  const rows = Math.ceil(n / perRow);
  bodies.sort((a, b) => a.cy - b.cy);
  const ordered: Shape[] = [];
  for (let r = 0; r < rows; r++) ordered.push(...bodies.slice(r * perRow, (r + 1) * perRow).sort((a, b) => a.cx - b.cx));
  const groups = ordered.map((b) => [...b.px]);
  for (const p of all.slice(n)) {
    let best = 0, bd = Infinity;
    ordered.forEach((b, k) => { const d = Math.hypot(p.cx - b.cx, p.cy - b.cy); if (d < bd) { bd = d; best = k; } });
    if (bd < 160) groups[best].push(...p.px); // far-away specks are dropped
  }
  return groups;
}

/** Fractional nearest downscale: each output pixel takes the most common opaque colour around its centre. */
function downscale(img: Image, f: number): Image {
  const w = Math.round(img.width / f), h = Math.round(img.height / f);
  const o: Image = { width: w, height: h, data: new Uint8Array(w * h * 4) };
  const r = Math.max(1, Math.floor(f / 2) - 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cx = Math.floor((x + 0.5) * f), cy = Math.floor((y + 0.5) * f);
    const counts = new Map<number, number>();
    let opaque = 0, total = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const sx = cx + dx, sy = cy + dy;
      if (sx < 0 || sy < 0 || sx >= img.width || sy >= img.height) continue;
      total++;
      const i = (sy * img.width + sx) * 4;
      if (img.data[i + 3] === 0) continue;
      opaque++;
      const key = (img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2];
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    if (opaque * 2 < total) continue;
    let best = 0, bn = -1;
    for (const [k, c] of counts) if (c > bn) { best = k; bn = c; }
    const d = (y * w + x) * 4;
    o.data[d] = best >> 16; o.data[d + 1] = (best >> 8) & 255; o.data[d + 2] = best & 255; o.data[d + 3] = 255;
  }
  return o;
}

/** Most common run length of equal colours along rows (the art's pixel size in source pixels). */
export function pixelPitch(img: Image): number {
  const runs = new Map<number, number>();
  for (let y = 0; y < img.height; y += 2) {
    let r = 1;
    for (let x = 1; x < img.width; x++) {
      const i = (y * img.width + x) * 4, j = i - 4;
      if (img.data[i + 3] === 0 || img.data[j + 3] === 0) { r = 1; continue; }
      const d = Math.abs(img.data[i] - img.data[j]) + Math.abs(img.data[i + 1] - img.data[j + 1]) + Math.abs(img.data[i + 2] - img.data[j + 2]);
      if (d < 18) r++; else { if (r >= 3 && r <= 14) runs.set(r, (runs.get(r) ?? 0) + 1); r = 1; }
    }
  }
  // weighted mean of the runs around the most common short run (AI art is resampled: ~4-5 px, not exact)
  const top = [...runs].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 4;
  let s = 0, n = 0;
  for (const [k, c] of runs) if (Math.abs(k - top) <= 1) { s += k * c; n += c; }
  return n ? s / n : top;
}

/** One frame size for all poses: feet on the bottom line, the head (top 35%) centred; then downscale. */
function frames(img: Image, groups: number[][], f: number): Image[] {
  const W = img.width;
  const info = groups.map((g) => {
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (const i of g) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const headLine = y0 + (y1 - y0) * 0.35;
    let hs = 0, hn = 0;
    for (const i of g) if (((i / W) | 0) <= headLine) { hs += i % W; hn++; }
    return { x0, y0, x1, y1, hx: hn ? hs / hn : (x0 + x1) / 2 };
  });
  const half = Math.ceil(Math.max(...info.map((b) => Math.max(b.hx - b.x0, b.x1 - b.hx)))) + Math.ceil(f) * 2;
  const fw = Math.ceil((half * 2) / f) * Math.ceil(f) + 0, fh = Math.ceil((Math.max(...info.map((b) => b.y1 - b.y0 + 1)) + f * 2) / f) * Math.ceil(f);
  const cw = Math.round(fw), ch = Math.round(fh);
  return groups.map((g, k) => {
    const b = info[k], o: Image = { width: cw, height: ch, data: new Uint8Array(cw * ch * 4) };
    const ox = Math.round(cw / 2 - b.hx), oy = ch - 1 - Math.ceil(f / 2) - b.y1;
    for (const i of g) {
      const x = (i % W) + ox, y = ((i / W) | 0) + oy;
      if (x < 0 || y < 0 || x >= cw || y >= ch) continue;
      o.data.set(img.data.subarray(i * 4, i * 4 + 4), (y * cw + x) * 4);
    }
    return downscale(o, f);
  });
}

function strip(fs: Image[]): Image {
  const fw = fs[0].width, fh = fs[0].height;
  const s: Image = { width: fw * fs.length, height: fh, data: new Uint8Array(fw * fs.length * fh * 4) };
  fs.forEach((f, k) => { for (let y = 0; y < fh; y++) s.data.set(f.data.subarray(y * fw * 4, (y + 1) * fw * 4), (y * fw * fs.length + k * fw) * 4); });
  return s;
}

/** Bottom-most opaque row of a frame (feet line) and top-most (head top). */
export function extent(f: Image): { top: number; feet: number } {
  let top = f.height, feet = -1;
  for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) if (f.data[(y * f.width + x) * 4 + 3]) { top = Math.min(top, y); feet = Math.max(feet, y); }
  return { top, feet };
}

export function run(): string[] {
  const log: string[] = [];
  if (!existsSync(`${SRC}hero-sheet-a.png`)) return ["no art-source/d/hero-sheet-a.png"];
  mkdirSync(OUT, { recursive: true });
  const a = hardKey(readPng(`${SRC}hero-sheet-a.png`));
  const f = pixelPitch(a);
  let heroFrames = frames(a, poses(a, 15, 5), f);
  if (FROM_B.length && existsSync(`${SRC}hero-sheet-b.png`)) {
    const b = hardKey(readPng(`${SRC}hero-sheet-b.png`));
    const fb = frames(b, poses(b, 15, 5), f);
    heroFrames = heroFrames.map((x, i) => (FROM_B.includes(i) && fb[i].width === x.width && fb[i].height === x.height ? fb[i] : x));
  }
  writePng(`${OUT}hero.png`, strip(heroFrames));
  const ex = heroFrames.map(extent);
  log.push(`hero: 15 poses, pitch ${f.toFixed(2)} src px/art px, frame ${heroFrames[0].width}x${heroFrames[0].height}`);
  log.push(`  head top / feet per pose: ${HERO_POSES.map((p, i) => `${p} ${ex[i].top}/${ex[i].feet}`).join(", ")}`);

  const entry: Record<string, unknown> = { file: "avatarD/hero.png", frameW: heroFrames[0].width, frameH: heroFrames[0].height, poses: HERO_POSES, pitch: Math.round(f * 100) / 100 };
  if (existsSync(`${SRC}battle-hero-a.png`)) {
    const bimg = hardKey(readPng(`${SRC}battle-hero-a.png`));
    const bf = pixelPitch(bimg);
    const bFrames = frames(bimg, poses(bimg, 5, 5), bf);
    writePng(`${OUT}battle.png`, strip(bFrames));
    entry.battle = { file: "avatarD/battle.png", frameW: bFrames[0].width, frameH: bFrames[0].height, poses: BATTLE_POSES, pitch: Math.round(bf * 100) / 100 };
    log.push(`battle: 5 poses, pitch ${bf.toFixed(2)}, frame ${bFrames[0].width}x${bFrames[0].height}; ${BATTLE_POSES.map((p, i) => { const e = extent(bFrames[i]); return `${p} ${e.top}/${e.feet}`; }).join(", ")}`);
  }
  const m = JSON.parse(readFileSync(MANIFEST, "utf8")) as Record<string, unknown>;
  m.avatarD = entry;
  writeFileSync(MANIFEST, JSON.stringify(m, null, 2) + "\n");
  return log;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(run().join("\n"));
