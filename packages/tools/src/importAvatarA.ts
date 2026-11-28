/**
 * Style A characters (chosen 2026-11-28: classic two-head-tall chibi): a finished, fully coloured character
 * sheet (not layered yet). Figures are found as connected shapes and named in reading order.
 *   npx tsx packages/tools/src/importAvatarA.ts [--scale 6] [--compare <png>]     (npm run art:avatar-a)
 * Sharpness: the art is drawn with ~6 source px per "pixel" but not on an exact grid, so each figure is
 * resampled by majority vote on that pitch back to its native size (a standing figure ~27 px tall), and the
 * game shows it only at whole-number screen scales (x2 / x3), never smoothed.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readPng, writePng } from "./png.js";
import { createImage, crop, type Image } from "./sprite.js";
import { anchoredDownsample, removeGreyBackground } from "./importAvatar.js";
import { findFigures } from "./importAvatarC.js";
import { fixFaces } from "./avatarAFaces.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
export const A_FRAME = 44;

/** 27 figures in reading order (checked by eye on 2026-11-28). */
export const A_POSES = [
  "frontStand", "frontWalkA", "frontWalkB", "backStand", "backWalkA", "backWalkB", "sideStand",
  "sideWalkA", "sideWalkB", "sideWalkC", "sit", "sitDoze", "stretch", "wave",
  "cheer", "cheer2", "happyJump", "sad", "scratch", "hit", "bow",
  "think", "think2", "point", "sitChair", "lieSleep", "surprised",
] as const;

/**
 * Sampling pitch per pose where the source draws that figure bigger: the three side-walk figures are ~13% larger
 * than side-standing in the source sheet, so at one pitch the character grew 4 rows taller while walking
 * (小黑's play-test, 2026-11-28). Cutting them at a proportionally larger pitch gives every standing / walking pose
 * the same body height (head top and feet on the same rows).
 */
export const POSE_PITCH: Partial<Record<(typeof A_POSES)[number], number>> = {
  sideWalkA: 34 / 30, sideWalkB: 34 / 30, sideWalkC: 34 / 30,
};

export function cutFigures(sheetPath: string, scale: number): { frames: Image[]; found: number } {
  const img = removeGreyBackground(readPng(sheetPath));
  const labels = new Int32Array(img.width * img.height);
  const figs = findFigures(img, 4, 1500, labels);
  const frames = figs.map((f, k) => {
    const pitch = scale * (POSE_PITCH[A_POSES[k]] ?? 1);
    const o: Image = { ...img, data: img.data.slice() };
    for (let i = 0; i < labels.length; i++) if (labels[i] !== f.id) o.data[i * 4 + 3] = 0;
    const pad = 10, x0 = Math.max(0, f.x0 - pad), y0 = Math.max(0, f.y0 - pad);
    const c = crop(o, x0, y0, Math.min(img.width - x0, f.x1 - f.x0 + 1 + 2 * pad), Math.min(img.height - y0, f.y1 - f.y0 + 1 + 2 * pad));
    return anchoredDownsample(c, pitch, (f.x0 + f.x1 + 1) / 2 - x0, f.y1 + 1 - y0, A_FRAME - 2, 1, A_FRAME, A_FRAME);
  });
  return { frames, found: figs.length };
}

const strip = (frames: Image[]) => {
  const s = createImage(A_FRAME * frames.length, A_FRAME);
  frames.forEach((f, i) => { for (let y = 0; y < A_FRAME; y++) s.data.set(f.data.subarray(y * A_FRAME * 4, (y + 1) * A_FRAME * 4), (y * s.width + i * A_FRAME) * 4); });
  return s;
};

/** Upscaled (nearest) rows of the first 14 poses at several sampling pitches, to pick the sharpest. */
function compare(path: string, scales: number[]): Image {
  const K = 4, n = 14, rows = scales.map((sc) => cutFigures(path, sc).frames.slice(0, n));
  const out = createImage(n * A_FRAME * K, rows.length * A_FRAME * K);
  for (let i = 0; i < out.data.length; i += 4) out.data.set([216, 216, 216, 255], i);
  rows.forEach((fr, r) => fr.forEach((f, p) => {
    for (let y = 0; y < A_FRAME; y++) for (let x = 0; x < A_FRAME; x++) {
      const i = (y * A_FRAME + x) * 4;
      if (f.data[i + 3] < 128) continue;
      for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) out.data.set(f.data.subarray(i, i + 4), (((r * A_FRAME + y) * K + a) * out.width + (p * A_FRAME + x) * K + b) * 4);
    }
  }));
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const sheet = `${ROOT}art-source/avatar/styleA-full-01.png`;
  const ci = process.argv.indexOf("--compare");
  if (ci > 0) { writePng(process.argv[ci + 1], compare(sheet, [5.5, 6, 6.5])); process.exit(0); }
  const si = process.argv.indexOf("--scale");
  const scale = si > 0 ? Number(process.argv[si + 1]) : 5.5;
  const { frames, found } = cutFigures(sheet, scale);
  if (found !== A_POSES.length) throw new Error(`found ${found} figures, expected ${A_POSES.length}`);
  mkdirSync(`${ROOT}packages/client/public/assets/avatarA`, { recursive: true });
  // hand-fixed eyes (avatarAFaces.ts): the downsample loses 1-pixel eyes on the front poses
  writePng(`${ROOT}packages/client/public/assets/avatarA/full.png`, fixFaces(strip(frames)));
  const mp = `${ROOT}packages/client/public/assets/manifest.json`;
  const manifest = JSON.parse(readFileSync(mp, "utf8")) as Record<string, unknown>;
  manifest.avatarA = { frame: A_FRAME, poses: A_POSES, file: "avatarA/full.png", scale };
  writeFileSync(mp, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`style A: ${found} figures, sampling pitch ${scale} -> ${A_FRAME}x${A_FRAME} frames (standing ~${Math.round(162 / scale)} px tall)`);
}
