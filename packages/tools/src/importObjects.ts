/**
 * Town objects and house furniture from the Gemini sheets (4x2 cells, light grey background and grid lines).
 *   npx tsx packages/tools/src/importObjects.ts [--dry] [--compare <png>]
 * Each object is cut out, resampled to its game size (1x, the 16px grid) and to double size
 * (2x, for the 32px comparison on the art sample page), and quantised to its own palette.
 * --compare writes a side-by-side image: Gemini source | 1x | 2x, all shown at the same height.
 */
import { fileURLToPath } from "node:url";
import { readPng, writePng } from "./png.js";
import { bounds, createImage, crop, detectGrid, fitDownsample, quantiseAdaptive, type Image } from "./sprite.js";
import { upsertManifestEntry } from "./manifest.js";
import { removeGreyBackground } from "./importAvatar.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = `${ROOT}art-source/`;
const ASSETS = `${ROOT}packages/client/public/assets/`;

/** [manifest key, max width, max height] in 16px-grid pixels; the object keeps its aspect inside this box. */
type Obj = readonly [string, number, number];
export const OBJECT_SHEETS: readonly { file: string; kind: "town" | "furniture"; cells: readonly Obj[] }[] = [
  { file: "A-town-objects-01.png", kind: "town", cells: [
    ["obj_cottage", 64, 64], ["obj_tree", 32, 48], ["obj_bush", 24, 24], ["obj_lamp", 16, 32],
    ["obj_board", 32, 32], ["obj_well", 32, 32], ["obj_bench", 32, 24], ["obj_fountain", 48, 48],
  ] },
  { file: "A-house-furniture-01.png", kind: "furniture", cells: [
    ["furn_straw_bed", 32, 32], ["furn_plank_table", 32, 24], ["furn_stool", 16, 16], ["furn_bookshelf", 32, 40],
    ["furn_woven_rug", 48, 32], ["furn_potted_fern", 16, 32], ["furn_mirror", 16, 32], ["furn_desk", 32, 32],
  ] },
];

/** Cut one cell: drop the grid lines (inset) and the flat grey background, keep everything else. */
export function cutCell(sheet: Image, cols: number, rows: number, k: number): Image {
  const cw = sheet.width / cols, ch = sheet.height / rows;
  const inset = Math.round(Math.min(cw, ch) * 0.03);
  const c = crop(sheet, Math.round((k % cols) * cw) + inset, Math.round(Math.floor(k / cols) * ch) + inset, Math.round(cw) - 2 * inset, Math.round(ch) - 2 * inset);
  const noBg = removeGreyBackground(c);
  const b = bounds(noBg);
  return b ? crop(noBg, b.x, b.y, b.w, b.h) : noBg;
}

export function sizeFor(src: Image, maxW: number, maxH: number, r: number): Image {
  const small = fitDownsample(src, maxW * r, maxH * r);
  return quantiseAdaptive(small, 32).image;
}

export interface ObjectReport { key: string; source: string; nativeGrid: number; nativeSize: string; size1x: string; size2x: string }

export function run(dry = false, comparePath?: string): ObjectReport[] {
  const report: ObjectReport[] = [];
  const rowsForCompare: Image[][] = [];
  for (const sheet of OBJECT_SHEETS) {
    const img = readPng(SRC + sheet.file);
    sheet.cells.forEach(([key, w, h], k) => {
      const src = cutCell(img, 4, 2, k);
      const one = sizeFor(src, w, h, 1), two = sizeFor(src, w, h, 2);
      const g = detectGrid(src, 12, 0.6).size; // Gemini's own pixel size (approximate)
      report.push({ key, source: `${src.width}x${src.height}`, nativeGrid: g, nativeSize: g > 1 ? `${Math.round(src.width / g)}x${Math.round(src.height / g)}` : "?", size1x: `${one.width}x${one.height}`, size2x: `${two.width}x${two.height}` });
      rowsForCompare.push([src, one, two]);
      if (dry) return;
      writePng(`${ASSETS}objects/${key}.png`, one);
      writePng(`${ASSETS}objects2x/${key}.png`, two);
      upsertManifestEntry(`${ASSETS}manifest.json`, { key, kind: sheet.kind === "town" ? "town" : "furniture", file: `objects/${key}.png`, provided: true, frameWidth: one.width, frameHeight: one.height });
      upsertManifestEntry(`${ASSETS}manifest.json`, { key: key.replace(/^(obj|furn)_/, "$12x_"), kind: sheet.kind === "town" ? "town" : "furniture", file: `objects2x/${key}.png`, provided: true, frameWidth: two.width, frameHeight: two.height });
    });
  }
  if (comparePath) writePng(comparePath, compareSheet(rowsForCompare));
  return report;
}

/** Source | 1x | 2x side by side, each scaled (nearest) to 160 px tall, 4 objects per row. */
function compareSheet(rows: Image[][]): Image {
  const H = 160, gap = 12, colW = 3 * (H + gap) + gap * 2;
  const perRow = 4, nRows = Math.ceil(rows.length / perRow);
  const out = createImage(perRow * colW, nRows * (H + gap * 2));
  for (let i = 0; i < out.data.length; i += 4) out.data.set([230, 230, 230, 255], i);
  rows.forEach((set, n) => {
    const ox0 = (n % perRow) * colW + gap, oy = Math.floor(n / perRow) * (H + gap * 2) + gap;
    set.forEach((im, j) => {
      const s = H / Math.max(im.height, im.width);
      const w = Math.round(im.width * s), h = Math.round(im.height * s);
      const ox = ox0 + j * (H + gap) + Math.floor((H - w) / 2), oyy = oy + (H - h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const si = (Math.min(im.height - 1, Math.floor(y / s)) * im.width + Math.min(im.width - 1, Math.floor(x / s))) * 4;
        if (im.data[si + 3] < 128) continue;
        out.data.set(im.data.subarray(si, si + 4), ((oyy + y) * out.width + ox + x) * 4);
      }
    });
  });
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const ci = process.argv.indexOf("--compare");
  for (const r of run(process.argv.includes("--dry"), ci > 0 ? process.argv[ci + 1] : undefined)) console.log(JSON.stringify(r));
}
