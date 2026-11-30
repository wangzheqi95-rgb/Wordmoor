/**
 * Motion mask for a scene backdrop (小黑 2026-11-30: trees and water should move; keep our own pictures):
 * writes art-source/scenes/<name>.sway.png (same size as the picture), read by the town's sway effect:
 *   R = how much the pixel sways (0 = still, 255 = most; leaves high in a crown, 0 at its trunk/root),
 *   G = phase of that tree / bush (so they do not all move together),
 *   B = water (255 = water surface: gets glints).
 * Regions are listed by hand per scene (picture pixels); inside a region, foliage is told apart from trunk, sky and
 * ground by colour.  npx tsx packages/tools/src/swayMask.ts town-d
 */
import { existsSync, mkdirSync, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readPng, writePng } from "./png.js";
import type { Image } from "./sprite.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = `${ROOT}art-source/scenes/`;
const OUT = `${ROOT}packages/client/public/assets/scenes/`;

type Kind = "crown" | "grass" | "water";
/** x0,y0,x1,y1 = region; root = the y where sway is 0 (crowns: the bottom of the crown; grass: its base). */
interface Region { kind: Kind; x0: number; y0: number; x1: number; y1: number; root?: number; amp?: number; phase: number }

const REGIONS: Record<string, Region[]> = {
  "town-d": [
    { kind: "crown", x0: 840, y0: 0, x1: 1376, y1: 330, root: 340, amp: 1, phase: 0.1 },     // big tree (top right)
    { kind: "crown", x0: 0, y0: 0, x1: 360, y1: 120, root: 130, amp: 0.8, phase: 0.45 },    // trees behind the left house
    { kind: "crown", x0: 370, y0: 0, x1: 560, y1: 60, root: 70, amp: 0.6, phase: 0.7 },     // treetops top middle
    { kind: "crown", x0: 1265, y0: 440, x1: 1376, y1: 560, root: 565, amp: 0.7, phase: 0.3 }, // bush right of the pond
    { kind: "grass", x0: 1075, y0: 520, x1: 1245, y1: 650, root: 650, amp: 0.9, phase: 0.55 }, // reeds in the pond
    { kind: "grass", x0: 1240, y0: 520, x1: 1310, y1: 640, root: 640, amp: 0.9, phase: 0.65 }, // cattails right
    { kind: "grass", x0: 880, y0: 620, x1: 935, y1: 710, root: 710, amp: 0.9, phase: 0.4 },    // reeds by the dock
    { kind: "grass", x0: 120, y0: 560, x1: 340, y1: 768, root: 768, amp: 0.7, phase: 0.85 },   // tall grass bottom left
    { kind: "grass", x0: 760, y0: 560, x1: 860, y1: 640, root: 640, amp: 0.6, phase: 0.2 },    // grass tuft by the path
    { kind: "water", x0: 840, y0: 530, x1: 1376, y1: 768, phase: 0 },                         // pond
  ],
};

function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx / 255];
}
/** Leaves: greens, yellow-greens and autumn oranges with some saturation; not dark-brown trunks, not stone. */
function isFoliage(r: number, g: number, b: number): boolean {
  const [h, s, v] = hsv(r, g, b);
  if (s < 0.22 || v < 0.18) return false;
  if (h >= 55 && h <= 165) return true;                // greens
  if (h >= 22 && h < 55 && s > 0.45 && v > 0.45) return true; // autumn orange / gold leaves
  return false;
}
function isWater(r: number, g: number, b: number): boolean {
  const [h, s, v] = hsv(r, g, b);
  return h >= 130 && h <= 200 && s > 0.15 && s < 0.6 && v > 0.55; // the pond is a soft mint green-teal (hue ~141)
}

export function build(name: string): string {
  const src = `${SRC}${name}.png`;
  if (!existsSync(src)) throw new Error(`no ${src}`);
  const img = readPng(src), W = img.width, H = img.height;
  const out: Image = { width: W, height: H, data: new Uint8Array(W * H * 4) };
  let sway = 0, water = 0;
  // water first, then foliage outside the water (reeds overlap the pond)
  const regions = [...(REGIONS[name] ?? [])].sort((a, b) => (a.kind === "water" ? -1 : 0) - (b.kind === "water" ? -1 : 0));
  for (const rg of regions) {
    for (let y = Math.max(0, rg.y0); y < Math.min(H, rg.y1); y++) for (let x = Math.max(0, rg.x0); x < Math.min(W, rg.x1); x++) {
      const i = (y * W + x) * 4, r = img.data[i], g = img.data[i + 1], b = img.data[i + 2];
      if (rg.kind === "water") {
        if (isWater(r, g, b)) { out.data[i + 2] = 255; water++; }
        continue;
      }
      if (!isFoliage(r, g, b) || out.data[i + 2] === 255) continue;
      // root fixed, tips move most: weight rises with height above the root line
      const root = rg.root ?? rg.y1, span = Math.max(1, root - rg.y0);
      const w = Math.min(1, Math.max(0, (root - y) / span)) ** 0.8 * (rg.amp ?? 1);
      out.data[i] = Math.round(255 * w);
      out.data[i + 1] = Math.round(255 * rg.phase);
      if (w > 0.05) sway++;
    }
  }
  // grow the sway weight 2 px past the leaves, so a crown's edge can move out into the sky (not only shrink)
  for (let pass = 0; pass < 2; pass++) {
    const prev = out.data.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = (y * W + x) * 4;
      if (prev[i] || prev[i + 2] === 255) continue;
      let best = 0, ph = 0;
      for (const j of [i - 4, i + 4, i - W * 4, i + W * 4]) if (prev[j] > best) { best = prev[j]; ph = prev[j + 1]; }
      if (best) { out.data[i] = Math.round(best * 0.8); out.data[i + 1] = ph; }
    }
  }
  for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255;
  writePng(`${SRC}${name}.sway.png`, out);
  mkdirSync(OUT, { recursive: true });
  copyFileSync(`${SRC}${name}.sway.png`, `${OUT}${name}.sway.png`);
  return `${name}: ${sway} swaying pixels, ${water} water pixels -> ${name}.sway.png`;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(build(process.argv[2] ?? "town-d"));
