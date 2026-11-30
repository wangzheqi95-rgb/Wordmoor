/**
 * Pixel speech bubble for the town (小黑 2026-11-29: pixel-style chat bubbles; our own design, not copied):
 * white body, 2-pixel dark outline, stepped (pixel) round corners, a small stepped tail at the bottom left pointing
 * down to the speaker, and pixel-crisp text (drawn small and snapped to whole pixels, so CJK and Latin both get a
 * pixel-font look without shipping a font). Width follows the text; long text wraps to at most 2 lines ("..." after).
 * Emotes use the same bubble with the glyph kept in colour.
 * Drawn in art pixels; the caller scales the image (1 art pixel = the town's character pixel).
 */
import Phaser from "phaser";
import { FONT } from "../ui";

const INK = "#1a1423";
const FILL = "#fbf8ff";
const SHADE = "#d9d0e6";
/** Text size and the widest line, in art pixels. */
const FS = 10, MAX_W = 92, LINE_H = 12, PAD_X = 5, PAD_Y = 4, OUTLINE = 2, TAIL = 5;

/** Split into lines no wider than MAX_W: CJK breaks between characters, other scripts between words. */
export function wrapBubbleText(ctx: CanvasRenderingContext2D, s: string, maxLines = 2): string[] {
  const tokens = s.match(/[　-鿿가-힯＀-￯]|[^\s　-鿿가-힯＀-￯]+|\s+/g) ?? [s];
  const lines: string[] = [];
  let cur = "";
  for (const tok of tokens) {
    const tryLine = cur + tok;
    if (ctx.measureText(tryLine.trimEnd()).width <= MAX_W || !cur.trim()) {
      // a single word wider than the bubble: cut it by characters
      if (ctx.measureText(tryLine.trimEnd()).width > MAX_W) {
        for (const ch of [...tok]) {
          if (ctx.measureText(cur + ch).width > MAX_W && cur) { lines.push(cur.trimEnd()); cur = ""; }
          cur += ch;
        }
      } else cur = tryLine;
    } else { lines.push(cur.trimEnd()); cur = tok.trimStart(); }
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  if (lines.length > maxLines) {
    let last = lines[maxLines - 1];
    while (last && ctx.measureText(`${last}…`).width > MAX_W) last = [...last].slice(0, -1).join("");
    return [...lines.slice(0, maxLines - 1), `${last}…`];
  }
  return lines;
}

/** Texture key of a bubble for `content` (cached); `glyph` = an emote (kept in colour). */
export function bubbleTexture(scene: Phaser.Scene, content: string, glyph = false): { key: string; w: number; h: number; tailX: number; k: number } {
  const key = `bubble_${glyph ? "g" : "t"}_${content}`;
  const measure = document.createElement("canvas").getContext("2d")!;
  measure.font = `${glyph ? 11 : FS}px ${FONT}`;
  const lines = glyph ? [content] : wrapBubbleText(measure, content);
  const textW = Math.max(...lines.map((l) => Math.ceil(measure.measureText(l).width)), glyph ? 11 : 6);
  const bw = textW + PAD_X * 2 + OUTLINE * 2, bh = lines.length * LINE_H + PAD_Y * 2 + OUTLINE * 2 - 2;
  const w = bw, h = bh + TAIL, tailX = 6;
  // drawn at K times the art pixel: the frame keeps its pixel look (K x K blocks) and Chinese / Japanese strokes survive
  // (at 1x, snapping 10-px glyphs to whole pixels dropped strokes: 「再來」 came out as wrong characters, 2026-11-30)
  const K = 2;
  if (scene.textures.exists(key)) return { key, w: w * K, h: h * K, tailX: tailX * K, k: K };

  const canvas = document.createElement("canvas");
  canvas.width = w * K; canvas.height = h * K;
  const c = canvas.getContext("2d")!;
  c.scale(K, K);
  c.imageSmoothingEnabled = false;
  const rect = (x: number, y: number, rw: number, rh: number, col: string) => { c.fillStyle = col; c.fillRect(x, y, rw, rh); };
  // body: outline then fill, corners cut in 2 steps (stepped round corner)
  const body = (inset: number, col: string) => {
    const x0 = inset, y0 = inset, x1 = bw - inset, y1 = bh - inset;
    rect(x0 + 3, y0, x1 - x0 - 6, y1 - y0, col);
    rect(x0 + 1, y0 + 1, x1 - x0 - 2, y1 - y0 - 2, col);
    rect(x0, y0 + 3, x1 - x0, y1 - y0 - 6, col);
  };
  body(0, INK);
  body(OUTLINE, FILL);
  // soft pixel shading along the bottom inside edge
  rect(OUTLINE + 3, bh - OUTLINE - 1, bw - OUTLINE * 2 - 6, 1, SHADE);
  // tail: a little staircase from the bottom-left of the body down-left toward the speaker
  for (let r = 0; r < TAIL; r++) {
    const x0 = tailX - r, x1 = Math.max(x0 + 2, tailX + 7 - 2 * r);
    rect(x0, bh + r, x1 - x0, 1, INK);
    if (x1 - x0 > 4) rect(x0 + 2, bh + r, x1 - x0 - 4, 1, FILL);
  }
  rect(tailX + 2, bh - OUTLINE, 3, OUTLINE, FILL); // open the outline where the tail joins the body

  // text, snapped to whole pixels (alpha threshold) for a pixel-font look; emotes keep their colours
  const tc = document.createElement("canvas");
  tc.width = w * K; tc.height = bh * K;
  const t = tc.getContext("2d")!;
  t.font = `${(glyph ? 11 : FS) * K}px ${FONT}`;
  t.textBaseline = "top";
  t.fillStyle = INK;
  lines.forEach((l, i) => t.fillText(l, (OUTLINE + PAD_X) * K, (OUTLINE + PAD_Y - 1 + i * LINE_H) * K));
  if (!glyph) {
    const img = t.getImageData(0, 0, tc.width, tc.height), d = img.data;
    for (let i = 3; i < d.length; i += 4) {
      const on = d[i] >= 110;
      d[i - 3] = 0x1a; d[i - 2] = 0x14; d[i - 1] = 0x23; d[i] = on ? 255 : 0;
    }
    t.putImageData(img, 0, 0);
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(tc, 0, 0);
  scene.textures.addCanvas(key, canvas);
  return { key, w: w * K, h: h * K, tailX: tailX * K, k: K };
}
