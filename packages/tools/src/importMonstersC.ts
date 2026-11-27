/**
 * C-style monsters (Google Flow, 2026-11-28): art-source/monsters/<id>.png, 1376x768 on flat magenta, one row of
 * 3 poses (idle, attack, hurt). "<id>-alt.png" files are spares and are skipped.
 *   npm run art:monsters-c
 * For each sheet: hard magenta key; the 3 biggest shapes are the 3 poses, every smaller piece (the gatekeeper's
 * floating rune letters, sparks) joins the pose it is closest to, specks under MIN_PIECE pixels are dropped;
 * all poses share one frame size, feet on the same line; downscaled by an exact factor (nearest) so the pixels
 * stay square; turned to face left (the player stands on the left) when the art faces right.
 * Writes packages/client/public/assets/monstersC/<id>.png (3 frames in a row) and manifest "monstersC".
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { hardKey } from "./importFurnitureC.js";
import { readPng, writePng } from "./png.js";
import type { Image } from "./sprite.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = `${ROOT}art-source/monsters/`;
const OUT = `${ROOT}packages/client/public/assets/monstersC/`;
const MANIFEST = `${ROOT}packages/client/public/assets/manifest.json`;
/** Exact downscale factor (source pixels per output pixel): ~150-170 px tall in battle; small monsters keep more. */
const DOWN_DEFAULT = 3;
const DOWN_BY_ID: Record<string, number> = { waxCrab: 2, paperBat: 2, gatekeeper: 2, stationmaster: 2, seasonKeeper: 2 };
const MIN_PIECE = 40;
/** Sheets whose art faces right (checked by eye) are mirrored so every monster faces the player. */
const FACES_RIGHT = new Set(["candleGhost", "stoneGolem", "clockkeeper"]);

interface Piece { pixels: number[]; cx: number }

function pieces(img: Image): Piece[] {
  const W = img.width, H = img.height, seen = new Uint8Array(W * H), out: Piece[] = [];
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
    out.push({ pixels: px, cx: px.reduce((a, i) => a + (i % W), 0) / px.length });
  }
  return out;
}

export function splitPoses(img: Image, DOWN: number): Image[] {
  const W = img.width;
  const all = pieces(img).filter((p) => p.pixels.length >= MIN_PIECE).sort((a, b) => b.pixels.length - a.pixels.length);
  if (all.length < 3) throw new Error("fewer than 3 shapes");
  const bodies = all.slice(0, 3).sort((a, b) => a.cx - b.cx);
  const groups: number[][] = bodies.map((b) => [...b.pixels]);
  for (const p of all.slice(3)) {
    let best = 0;
    for (let k = 1; k < 3; k++) if (Math.abs(p.cx - bodies[k].cx) < Math.abs(p.cx - bodies[best].cx)) best = k;
    groups[best].push(...p.pixels);
  }
  // one frame size for all poses; each pose centred horizontally, feet on the bottom edge
  const boxes = groups.map((g) => {
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (const i of g) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x0, y0, x1, y1 };
  });
  const fw = Math.ceil(Math.max(...boxes.map((b) => b.x1 - b.x0 + 1)) / DOWN) * DOWN + 2 * DOWN;
  const fh = Math.ceil(Math.max(...boxes.map((b) => b.y1 - b.y0 + 1)) / DOWN) * DOWN + DOWN;
  return groups.map((g, k) => {
    const b = boxes[k], o: Image = { width: fw, height: fh, data: new Uint8Array(fw * fh * 4) };
    const ox = Math.floor((fw - (b.x1 - b.x0 + 1)) / 2) - b.x0, oy = fh - 1 - b.y1;
    for (const i of g) {
      const x = (i % W) + ox, y = ((i / W) | 0) + oy, d = (y * fw + x) * 4;
      o.data.set(img.data.subarray(i * 4, i * 4 + 4), d);
    }
    return o;
  });
}

/** Nearest downscale by an exact factor: each output pixel takes the most common opaque colour of its block. */
export function downscale(img: Image, f: number): Image {
  const w = img.width / f, h = img.height / f, o: Image = { width: w, height: h, data: new Uint8Array(w * h * 4) };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const counts = new Map<number, number>();
    let opaque = 0;
    for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) {
      const i = ((y * f + dy) * img.width + (x * f + dx)) * 4;
      if (img.data[i + 3] === 0) continue;
      opaque++;
      const key = (img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2];
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    if (opaque * 2 < f * f) continue; // mostly transparent block stays transparent
    let best = 0, bestN = -1;
    for (const [k, n] of counts) if (n > bestN) { best = k; bestN = n; }
    const d = (y * w + x) * 4;
    o.data[d] = best >> 16; o.data[d + 1] = (best >> 8) & 255; o.data[d + 2] = best & 255; o.data[d + 3] = 255;
  }
  return o;
}

function mirror(img: Image): Image {
  const o: Image = { ...img, data: new Uint8Array(img.data.length) };
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const s = (y * img.width + x) * 4, d = (y * img.width + (img.width - 1 - x)) * 4;
    o.data.set(img.data.subarray(s, s + 4), d);
  }
  return o;
}

export function run(): string[] {
  if (!existsSync(SRC)) return [];
  const ids = readdirSync(SRC).filter((f) => f.endsWith(".png") && !f.includes("-alt")).map((f) => f.slice(0, -4)).sort();
  const entries: { id: string; file: string; frameWidth: number; frameHeight: number }[] = [];
  const log: string[] = [];
  for (const id of ids) {
    const down = DOWN_BY_ID[id] ?? DOWN_DEFAULT;
    const frames = splitPoses(hardKey(readPng(`${SRC}${id}.png`)), down).map((f) => downscale(f, down)).map((f) => (FACES_RIGHT.has(id) ? mirror(f) : f));
    const fw = frames[0].width, fh = frames[0].height;
    const strip: Image = { width: fw * 3, height: fh, data: new Uint8Array(fw * 3 * fh * 4) };
    frames.forEach((f, k) => { for (let y = 0; y < fh; y++) strip.data.set(f.data.subarray(y * fw * 4, (y + 1) * fw * 4), (y * fw * 3 + k * fw) * 4); });
    writePng(`${OUT}${id}.png`, strip);
    entries.push({ id, file: `monstersC/${id}.png`, frameWidth: fw, frameHeight: fh });
    log.push(`${id}: 3 poses, frame ${fw}x${fh}${FACES_RIGHT.has(id) ? " (mirrored to face left)" : ""}`);
  }
  const m = JSON.parse(readFileSync(MANIFEST, "utf8")) as Record<string, unknown>;
  m.monstersC = entries;
  writeFileSync(MANIFEST, JSON.stringify(m, null, 2) + "\n");
  return log;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(run().join("\n"));
