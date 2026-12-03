import Phaser from "phaser";
import { UI } from "./art/palette";
import { sound } from "./sound";

export const FONT =
  '"Noto Sans TC","Noto Sans JP","PingFang TC","PingFang SC","Hiragino Sans","Microsoft JhengHei","Microsoft YaHei",system-ui,sans-serif';

export function text(
  scene: Phaser.Scene, x: number, y: number, s: string, size = 20,
  opts: { color?: string; origin?: number | [number, number]; wrap?: number; align?: string; bold?: boolean } = {},
): Phaser.GameObjects.Text {
  const tx = scene.add.text(x, y, s, {
    fontFamily: FONT,
    fontSize: `${size}px`,
    color: opts.color ?? UI.text,
    fontStyle: opts.bold ? "bold" : "normal",
    align: opts.align ?? "left",
    wordWrap: opts.wrap ? { width: opts.wrap, useAdvancedWrap: true } : undefined,
    resolution: 2,
  });
  const o = opts.origin ?? 0;
  if (Array.isArray(o)) tx.setOrigin(o[0], o[1]);
  else tx.setOrigin(o);
  return tx;
}

/** Pixel-style framed panel (ink outline, light inner border). */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, fill = UI.panel): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  drawFrame(g, x, y, w, h, fill);
  return g;
}

/** Lighter / darker version of a colour (0xRRGGBB), k in -1..1. */
export function shade(c: number, k: number): number {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return (ch((c >> 16) & 255) << 16) | (ch((c >> 8) & 255) << 8) | ch(c & 255);
}

/** A rectangle with its corners cut by `cut` px (a pixel-art rounded corner). */
function cutRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, cut: number): void {
  g.fillRect(x + cut, y, w - cut * 2, h);
  g.fillRect(x, y + cut, w, h - cut * 2);
  if (cut > 1) g.fillRect(x + 1, y + 1, w - 2, h - 2);
}

/**
 * Pixel frame (2026-12-02 redesign): dark ink outline with stepped corners, a 2-px trim in the border colour, and a
 * bevelled fill (light line along the top, shadow along the bottom), like a little wooden sign.
 */
export function drawFrame(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, fill: number, border = UI.border): void {
  g.fillStyle(0x120b07, 0.35).fillRect(x - 2, y + h + 2, w + 4, 3); // drop shadow
  g.fillStyle(0x140d08, 1); cutRect(g, x - 4, y - 4, w + 8, h + 8, 3);
  g.fillStyle(border, 1); cutRect(g, x - 2, y - 2, w + 4, h + 4, 2);
  g.fillStyle(shade(border, -0.35), 1).fillRect(x - 2, y + h, w + 4, 2); // trim shadow
  g.fillStyle(fill, 1).fillRect(x, y, w, h);
  // wood grain (review 2026-12-03: "looks like a dark web card"): planks every ~12 px with a 2-px seam, and short
  // broken grain streaks in one darker step; deterministic per size so a frame never flickers when redrawn
  const seam = shade(fill, -0.16), grain = shade(fill, -0.08), lit = shade(fill, 0.07);
  const xi = Math.round(x), yi = Math.round(y), wi = Math.round(w), hi = Math.round(h);
  let seed = (wi * 73856093) ^ (hi * 19349663);
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let py = yi + 12; py < yi + hi - 6; py += 12) {
    g.fillStyle(seam, 1).fillRect(xi, py, wi, 2);
    g.fillStyle(lit, 1).fillRect(xi, py + 2, wi, 1);
  }
  for (let py = yi + 5; py < yi + hi - 5; py += 4) {
    if (rnd() < 0.45) continue;
    const len = 6 + Math.floor(rnd() * Math.min(28, wi / 3)), px = xi + 2 + Math.floor(rnd() * Math.max(1, wi - len - 4));
    g.fillStyle(grain, 1).fillRect(px, py, len, 1);
  }
  g.fillStyle(shade(fill, 0.14), 1).fillRect(x, y, w, 2);
  g.fillStyle(shade(fill, -0.22), 1).fillRect(x, y + h - 3, w, 3);
  // pixel nails in the corners of anything big enough to be a sign
  if (w >= 60 && h >= 30) {
    g.fillStyle(shade(border, -0.45), 1);
    for (const [nx, ny] of [[x + 3, y + 3], [x + w - 5, y + 3], [x + 3, y + h - 7], [x + w - 5, y + h - 7]]) g.fillRect(nx, ny, 2, 2);
    g.fillStyle(shade(border, 0.3), 1);
    for (const [nx, ny] of [[x + 3, y + 3], [x + w - 5, y + 3], [x + 3, y + h - 7], [x + w - 5, y + h - 7]]) g.fillRect(nx, ny, 1, 1);
  }
}

export interface Button {
  container: Phaser.GameObjects.Container;
  label: Phaser.GameObjects.Text;
  setEnabled(on: boolean): void;
  setLabel(s: string): void;
  setTint(kind: "normal" | "good" | "bad" | "selected"): void;
}

export function button(
  scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, onClick: () => void,
  size = 20,
): Button {
  const g = scene.add.graphics();
  const lbl = text(scene, 0, 0, label, size, { origin: 0.5, align: "center", wrap: w - 16 });
  // long labels (Spanish, narrow phone buttons) shrink to fit instead of spilling out of the frame
  const fit = () => { for (let s = size; s > 10 && (lbl.height > h - 6 || lbl.width > w - 8); s--) lbl.setFontSize(s - 1); };
  fit();
  const c = scene.add.container(x, y, [g, lbl]);
  let enabled = true;
  let kind: "normal" | "good" | "bad" | "selected" = "normal";
  let hover = false;
  const fills = { normal: UI.panel, good: UI.good, bad: UI.bad, selected: UI.panelLight };
  const redraw = () => {
    g.clear();
    const fill = kind !== "normal" ? fills[kind] : hover && enabled ? UI.panelLight : UI.panel;
    drawFrame(g, -w / 2, -h / 2, w, h, fill, kind === "normal" && hover && enabled ? UI.accent : UI.border);
    lbl.setAlpha(enabled ? 1 : 0.45);
    // contrast (WCAG 4.5:1): light text on the green "correct" fill is only 2.1:1, so that one uses dark text
    lbl.setColor(kind === "good" ? "#1a1423" : UI.text);
  };
  const zone = scene.add.zone(0, 0, w + 8, h + 8).setInteractive({ useHandCursor: true });
  c.add(zone);
  zone.on("pointerover", () => { hover = true; redraw(); });
  zone.on("pointerout", () => { hover = false; redraw(); });
  zone.on("pointerup", () => { if (enabled) { sound.play("click"); onClick(); } });
  redraw();
  return {
    container: c,
    label: lbl,
    setEnabled(on) { enabled = on; redraw(); },
    setLabel(s) { lbl.setFontSize(size).setText(s); fit(); },
    setTint(k) { kind = k; redraw(); },
  };
}

export function isPortrait(scene: Phaser.Scene): boolean {
  return scene.scale.height > scene.scale.width;
}

/**
 * Fit a sprite into a box using the largest INTEGER scale that fits (or a
 * fractional downscale for oversized art). Keeps code independent of the final
 * sprite resolution (32px / 64px / 96px candidates).
 */
export function fitSprite<T extends Phaser.GameObjects.Image>(img: T, box: number): T {
  const f = img.frame;
  const size = Math.max(f.realWidth, f.realHeight) || 1;
  const s = size <= box ? Math.max(1, Math.floor(box / size)) : box / size;
  img.setScale(s);
  return img;
}
