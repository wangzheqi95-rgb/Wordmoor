/**
 * Reproducible import of the style-A source sheets in /art-source into game assets.
 *   npx tsx packages/tools/src/importStyleA.ts [--dry]
 * - A-monsters-sheet-01.png: 3x2 monsters -> sprites/battle/<key>.png (64x64)
 * - A-hero-poses-01.png: 2x2 poses -> sprites/battle/hero.png as a 4-frame strip (idle, attack, hurt, victory)
 *   plus a recoloured rival strip
 * - A-battle-bg-moor-01.png: battle background (UI band at the bottom removed) -> backgrounds/battle-moor.png
 */
import { fileURLToPath } from "node:url";
import { paletteRgb } from "@lingo/shared";
import { readPng, writePng } from "./png.js";
import { bounds, crop, createImage, fitDownsample, processSprite, quantiseAdaptive, removeBackground, type Image } from "./sprite.js";
import { upsertManifestEntry, type ManifestEntry } from "./manifest.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = `${ROOT}art-source/`;
const ASSETS = `${ROOT}packages/client/public/assets/`;
const dry = process.argv.includes("--dry");
const FRAME = 64;

export const MONSTER_CELLS = [
  ["paperBat", 0, 0], ["grimoire", 1, 0], ["candleGhost", 2, 0],
  ["stoneGolem", 0, 1], ["quillOwl", 1, 1], ["waxCrab", 2, 1],
] as const;

/**
 * Hero sheet -> pose, judged from the image: TR front idle, BL lunge, BR flinch, TL raised quill.
 * Explicit crop boxes (source px) because the lunge's quill crosses the 2x2 cell line.
 */
export const HERO_POSES = [
  ["idle", { x: 520, y: 8, w: 496, h: 500 }],
  ["attack", { x: 8, y: 520, w: 624, h: 496 }],
  ["hurt", { x: 636, y: 520, w: 380, h: 496 }],
  ["victory", { x: 8, y: 8, w: 496, h: 500 }],
] as const;

function cell(img: Image, cols: number, rows: number, cx: number, cy: number, inset = 4): Image {
  const w = Math.floor(img.width / cols), h = Math.floor(img.height / rows);
  return crop(img, cx * w + inset, cy * h + inset, w - inset * 2, h - inset * 2);
}

function out(entry: ManifestEntry, img: Image, report: string[]): void {
  report.push(`${entry.key}: ${img.width}x${img.height} -> ${entry.file}`);
  if (dry) return;
  writePng(ASSETS + entry.file, img);
  upsertManifestEntry(`${ASSETS}manifest.json`, entry);
}

function strip(frames: Image[]): Image {
  const s = createImage(FRAME * frames.length, FRAME);
  frames.forEach((f, i) => {
    for (let y = 0; y < FRAME; y++) s.data.set(f.data.subarray(y * FRAME * 4, (y + 1) * FRAME * 4), (y * s.width + i * FRAME) * 4);
  });
  return s;
}

function recolor(img: Image, from: string, to: string): Image {
  const pal = new Map(paletteRgb().map((p) => [p.key, p.rgb]));
  const [a, b] = [pal.get(from)!, pal.get(to)!];
  const o: Image = { ...img, data: img.data.slice() };
  for (let i = 0; i < o.data.length; i += 4) {
    if (o.data[i + 3] && o.data[i] === a[0] && o.data[i + 1] === a[1] && o.data[i + 2] === a[2]) o.data.set(b, i);
  }
  return o;
}

/** First row (from the bottom up) where the flat dark UI band ends. */
function contentHeight(img: Image): number {
  for (let y = img.height - 1; y > 0; y--) {
    let sum = 0;
    for (let x = 0; x < img.width; x += 8) { const i = (y * img.width + x) * 4; sum += img.data[i] + img.data[i + 1] + img.data[i + 2]; }
    if (sum / (3 * Math.ceil(img.width / 8)) > 60) return y + 1;
  }
  return img.height;
}

export function run(): string[] {
  const report: string[] = [];
  const sheet = readPng(`${SRC}A-monsters-sheet-01.png`);
  for (const [key, cx, cy] of MONSTER_CELLS) {
    const r = processSprite(cell(sheet, 3, 2, cx, cy), { frameW: FRAME, frameH: FRAME, align: "bottom" });
    out({ key, kind: "battle", file: `sprites/battle/${key}.png`, provided: true, frameWidth: FRAME, frameHeight: FRAME }, r.image, report);
    report.push(`  grid ${r.grid.size}px, max palette error ${r.maxPaletteError.toFixed(1)}`);
  }
  const heroSheet = readPng(`${SRC}A-hero-poses-01.png`);
  // One scale for all poses so the hero keeps the same size between frames.
  const crops = HERO_POSES.map(([, box]) => crop(heroSheet, box.x, box.y, box.w, box.h));
  const scale = Math.max(...crops.map((c) => { const b = bounds(removeBackground(c))!; return Math.max(b.w / FRAME, b.h / (FRAME - 1)); }));
  report.push(`  hero: shared scale ${scale.toFixed(2)} source px per pixel`);
  const poses = HERO_POSES.map(([pose], i) => {
    const r = processSprite(crops[i], { frameW: FRAME, frameH: FRAME, align: "bottom", scale });
    report.push(`  hero ${pose}: grid ${r.grid.size}px, max palette error ${r.maxPaletteError.toFixed(1)}`);
    return r.image;
  });
  const heroStrip = strip(poses);
  out({ key: "hero", kind: "battle", file: "sprites/battle/hero.png", provided: true, frameWidth: FRAME, frameHeight: FRAME }, heroStrip, report);
  // Rival: same hero, the whole teal/blue cloak ramp mapped onto a plum ramp (light -> dark).
  let rival = heroStrip;
  for (const [from, to] of [["g", "q"], ["u", "p"], ["f", "o"], ["e", "1"]] as const) rival = recolor(rival, from, to);
  out({ key: "rival", kind: "battle", file: "sprites/battle/rival.png", provided: true, frameWidth: FRAME, frameHeight: FRAME }, rival, report);

  const bgSrc = readPng(`${SRC}A-battle-bg-moor-01.png`);
  const h = contentHeight(bgSrc);
  const logicalW = 344; // source is ~4x upscaled pixel art
  const { image: bg, colours } = quantiseAdaptive(fitDownsample(crop(bgSrc, 0, 0, bgSrc.width, h), logicalW, Math.ceil(h / 4)), 32);
  report.push(`  background: own ${colours}-colour palette (median cut)`);
  out({ key: "bg_battle_moor", kind: "background", file: "backgrounds/battle-moor.png", provided: true, frameWidth: bg.width, frameHeight: bg.height }, bg, report);
  report.push(`  background: removed bottom UI band (${bgSrc.height - h}px of ${bgSrc.height})`);
  return report;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const line of run()) console.log(line);
}
