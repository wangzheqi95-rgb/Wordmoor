/**
 * Hand fixes for the style-A faces (2026-11-28, 小黑's play-test: "the eyes look wrong"). The majority-vote
 * downsample in importAvatarA loses 1-pixel eyes: on the front poses the left eye ran into the bangs as one dark
 * column and the right eye shrank to a single grey dot. Each patch redraws both eyes as 1x2 dark pixels at
 * symmetric columns, with a row of skin above and below them (so they never touch the bangs), and removes stray
 * dark pixels on the eye rows; side poses get a dark eye, and the front left ear gets its missing outline.
 * Coordinates are inside one 44x44 frame. Idempotent: running it twice changes nothing.
 *   npx tsx packages/tools/src/avatarAFaces.ts      (re-patches packages/client/public/assets/avatarA/full.png)
 */
import { fileURLToPath } from "node:url";
import { readPng, writePng } from "./png.js";
import type { Image } from "./sprite.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
export const A_FRAME = 44;
const EYE = [42, 27, 36, 255];

/** Per frame index: the top pixel of each eye [x, y] (two rows tall). Checked by eye on enlarged frames. */
export const FACE_PATCHES: Record<number, [[number, number], [number, number]]> = {
  0: [[18, 25], [25, 25]], // frontStand
  1: [[18, 24], [25, 24]], // frontWalkA (head one row higher in this step)
  2: [[18, 25], [25, 25]], // frontWalkB
  13: [[18, 20], [24, 20]], // wave (head leaning left)
};

/** Side poses (facing right): the eye was a pale grey pixel; it becomes a dark 1x2 eye at [x, y] (top pixel). */
export const SIDE_EYES: Record<number, [number, number]> = {
  6: [26, 24], // sideStand
  7: [25, 22], // sideWalkA (re-cut at the side-walk pitch, importAvatarA POSE_PITCH)
  8: [27, 22], // sideWalkB
};

/**
 * Front poses: the left ear stuck out past the head outline with no dark edge, so its pinkish-orange pixels read as
 * a stray spot beside the head (the right ear already sits inside the outline). These pixels become outline.
 */
export const OUTLINE_FIXES: Record<number, [number, number][]> = {
  0: [[13, 26], [13, 27]],
  1: [[13, 25]],
};
const OUTLINE = [38, 26, 40, 255];

const at = (img: Image, x: number, y: number) => (y * img.width + x) * 4;
const isSkin = (d: Uint8Array, i: number) => d[i + 3] > 127 && d[i] > 200 && d[i + 1] > 150 && d[i + 2] > 100;
const isDark = (d: Uint8Array, i: number) => d[i + 3] > 127 && d[i] < 110 && d[i + 1] < 90 && d[i + 2] < 100;

/** Apply the patches to a strip of frames (x offset = frame index * A_FRAME). */
export function fixFaces(strip: Image): Image {
  const d = strip.data;
  for (const [k, eyes] of Object.entries(FACE_PATCHES)) {
    const ox = Number(k) * A_FRAME;
    const [[lx, ey], [rx]] = eyes;
    // a skin colour from this face (the pixel between the eyes, one row below them)
    let skin = [248, 196, 160, 255];
    for (let x = lx + 1; x < rx; x++) { const i = at(strip, ox + x, ey + 2); if (isSkin(d, i)) { skin = [...d.subarray(i, i + 4)]; break; } }
    const put = (x: number, y: number, c: number[]) => d.set(c, at(strip, ox + x, y));
    // stray dark pixels on the eye rows and the two rows below (old eye fragments, dark cheek pixels) become skin: any dark pixel with skin
    // within 3 pixels on both sides is inside the face; the face outline (skin on one side only) is kept
    const eyeX = new Set(eyes.map(([x]) => x));
    const skinNear = (x: number, y: number, dir: number) => { for (let s = 1; s <= 3; s++) { const xx = x + dir * s; if (eyeX.has(xx)) continue; if (isSkin(d, at(strip, ox + xx, y))) return true; } return false; };
    for (let y = ey; y <= ey + 3; y++) for (let x = lx - 3; x <= rx + 3; x++) {
      const i = at(strip, ox + x, y);
      if (!eyeX.has(x) && isDark(d, i) && skinNear(x, y, -1) && skinNear(x, y, 1)) d.set(skin, i);
    }
    for (const [x] of eyes) {
      put(x, ey, EYE); put(x, ey + 1, EYE);
      // a row of skin above (apart from the bangs) and below each eye
      put(x, ey - 1, skin); put(x, ey + 2, skin);
    }
  }
  for (const [k, [x, y]] of Object.entries(SIDE_EYES)) {
    const ox = Number(k) * A_FRAME;
    d.set(EYE, at(strip, ox + x, y)); d.set(EYE, at(strip, ox + x, y + 1));
  }
  for (const [k, pts] of Object.entries(OUTLINE_FIXES)) {
    const ox = Number(k) * A_FRAME;
    for (const [x, y] of pts) d.set(OUTLINE, at(strip, ox + x, y));
  }
  return strip;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const p = `${ROOT}packages/client/public/assets/avatarA/full.png`;
  writePng(p, fixFaces(readPng(p)));
  console.log(`patched faces in ${p}: frames ${Object.keys(FACE_PATCHES).join(", ")}`);
}
