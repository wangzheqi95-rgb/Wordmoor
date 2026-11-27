/**
 * Procedural placeholder avatar parts in the reserved KEY colours (docs/avatar-spec.md).
 * Real art replaces any part via the manifest; the renderer treats both the same way.
 */
import { COLOR_KEYS, OUTLINE_KEY, type FramePose, type LegPose, type UpperPose } from "@lingo/shared";

export type Px = (x: number, y: number, w: number, h: number, color: string) => void;

const O = OUTLINE_KEY;
const K = COLOR_KEYS;

/** Filled rectangle with a 1px outline. */
function box(px: Px, x: number, y: number, w: number, h: number, fill: string, shade?: string) {
  px(x, y, w, h, O);
  if (w > 2 && h > 2) {
    px(x + 1, y + 1, w - 2, h - 2, fill);
    if (shade) px(x + 1, y + h - 2, w - 2, 1, shade);
  }
}

export const PLACEHOLDER_PARTS = {
  hair: ["short", "bob", "spiky", "ponytail"],
  eyes: ["round", "gentle"],
  top: ["tunic", "hoodie", "robe"],
  bottom: ["trousers", "pants", "skirt"],
  shoes: ["boots", "sneakers"],
  accessory: ["none", "wizardHat", "glasses"],
} as const;

// ---- geometry -------------------------------------------------------------------
interface Arm { x: number; y: number; w: number; h: number }
function arms(u: UpperPose): [Arm, Arm] {
  const A = (x: number, y: number, w: number, h: number): Arm => ({ x, y, w, h });
  switch (u) {
    case "up": return [A(4, 9, 3, 10), A(17, 9, 3, 10)];
    case "half": return [A(4, 15, 3, 6), A(17, 15, 3, 6)];
    case "slump": return [A(7, 19, 3, 7), A(14, 19, 3, 7)];
    case "scratch": return [A(5, 18, 3, 7), A(16, 9, 3, 10)];
    case "recoil": return [A(3, 17, 3, 6), A(18, 17, 3, 6)];
    case "oneUp": return [A(5, 18, 3, 7), A(17, 8, 3, 11)];
    case "out": return [A(1, 18, 7, 3), A(16, 18, 7, 3)];
    case "sideA": return [A(13, 18, 3, 7), A(13, 18, 3, 7)];
    case "sideB": return [A(9, 18, 3, 7), A(9, 18, 3, 7)];
    case "sideStand": return [A(11, 18, 3, 7), A(11, 18, 3, 7)];
    case "backA": return [A(5, 18, 3, 6), A(16, 18, 3, 8)];
    case "backB": return [A(5, 18, 3, 8), A(16, 18, 3, 6)];
    default: return [A(5, 18, 3, 7), A(16, 18, 3, 7)];
  }
}
interface Leg { x: number; y: number; w: number; h: number }
function legs(l: LegPose): [Leg, Leg] {
  const L = (x: number, y: number, w: number, h: number): Leg => ({ x, y, w, h });
  switch (l) {
    case "stepA": return [L(8, 24, 4, 6), L(12, 24, 4, 4)];
    case "stepB": return [L(8, 24, 4, 4), L(12, 24, 4, 6)];
    case "tuck": return [L(8, 24, 4, 3), L(12, 24, 4, 3)];
    case "wide": return [L(6, 24, 4, 6), L(14, 24, 4, 6)];
    case "sit": return [L(5, 27, 7, 3), L(12, 27, 7, 3)];
    case "sideA": return [L(12, 24, 4, 6), L(8, 24, 4, 5)];
    case "sideB": return [L(9, 24, 4, 6), L(11, 24, 4, 5)];
    case "sideStand": return [L(10, 24, 4, 6), L(10, 24, 4, 6)];
    default: return [L(8, 24, 4, 6), L(12, 24, 4, 6)];
  }
}
const isSide = (p: FramePose) => p.view === "side";
const torso = (p: FramePose) => (isSide(p) ? { x: 9, y: 17, w: 7, h: 8 } : { x: 7, y: 17, w: 10, h: 8 });
export const headBox = (p: FramePose) => ({ x: (isSide(p) ? 7 : 6) + p.head.dx + (p.head.tilt ? 1 : 0), y: 6 + p.dy + p.head.dy, w: isSide(p) ? 11 : 12, h: 12 });

// ---- layers ---------------------------------------------------------------------
export function drawBody(px: Px, p: FramePose) {
  const dy = p.dy;
  for (const l of legs(p.legs)) box(px, l.x, l.y + Math.max(0, dy), l.w, l.h, K.skin[1], K.skin[2]);
  for (const a of arms(p.upper)) box(px, a.x, a.y + dy, a.w, a.h, K.skin[1]);
  const t = torso(p);
  box(px, t.x, t.y + dy, t.w, t.h, K.skin[1]);
  const h = headBox(p);
  box(px, h.x, h.y, h.w, h.h, K.skin[0], K.skin[1]);
  px(h.x, h.y, 1, 1, "transparent"); px(h.x + h.w - 1, h.y, 1, 1, "transparent");
}

export function drawFace(px: Px, p: FramePose, eyes: string) {
  if (p.view === "back") return;
  const h = headBox(p);
  const ink = "#3b2d4a", white = "#f2ecf7", pink = "#f29bb8";
  const ex = isSide(p) ? [h.x + 7] : [h.x + 3, h.x + 7];
  const ey = h.y + 5;
  const e = p.expr;
  for (const x of ex) {
    if (e === "happy" || e === "excited") { px(x, ey + 1, 1, 1, ink); px(x + 1, ey, 1, 1, ink); px(x + 2, ey + 1, 1, 1, ink); }
    else if (e === "sleepy" || e === "sad") { px(x, ey + 1, 3, 1, ink); if (e === "sad") px(x + (x === ex[0] ? 0 : 2), ey, 1, 1, ink); }
    else if (e === "surprised") { px(x, ey - 1, 2, 3, ink); px(x, ey - 1, 1, 1, white); }
    else if (e === "angry") { px(x, ey, 2, 2, ink); px(x - 1 + (x === ex[0] ? 0 : 2), ey - 2, 2, 1, ink); }
    else if (eyes === "gentle") { px(x, ey + 1, 2, 1, ink); px(x, ey, 2, 1, ink); }
    else { px(x, ey, 2, 2, ink); px(x, ey, 1, 1, white); }
  }
  const mx = isSide(p) ? h.x + 8 : h.x + 5, my = h.y + 9;
  if (e === "happy") { px(mx - 1, my, 1, 1, ink); px(mx, my + 1, 2, 1, ink); px(mx + 2, my, 1, 1, ink); }
  else if (e === "excited") { px(mx, my, 2, 2, ink); px(mx, my + 1, 2, 1, pink); }
  else if (e === "surprised") { px(mx, my, 2, 2, ink); }
  else if (e === "sad" || e === "nervous") { px(mx - 1, my + 1, 1, 1, ink); px(mx, my, 2, 1, ink); px(mx + 2, my + 1, 1, 1, ink); }
  else if (e === "angry") { px(mx, my, 3, 1, ink); }
  else px(mx, my, 2, 1, ink);
  if (e === "nervous" || e === "sad") px(h.x + h.w - 2, h.y + 2, 1, 2, "#a6dcef"); // sweat drop
  if (e === "happy" || e === "excited") { px(h.x + 1, h.y + 8, 2, 1, pink); px(h.x + h.w - 3, h.y + 8, 2, 1, pink); }
}

export function drawTop(px: Px, p: FramePose, style: string) {
  const dy = p.dy;
  const t = torso(p);
  const fill = K.top[1], hi = K.top[0], sh = K.top[2];
  // sleeves cover the upper part of each arm
  for (const a of arms(p.upper)) {
    const hh = Math.min(a.h, style === "robe" ? a.h : 4);
    const sy = a.h > a.w ? (a.y < t.y ? a.y + a.h - hh : a.y) : a.y;
    box(px, a.x, sy + dy, a.w, hh, fill);
  }
  const robeExtra = style === "robe" ? 5 : 0;
  box(px, t.x, t.y + dy, t.w, t.h + robeExtra, fill, sh);
  px(t.x + 1, t.y + dy + 1, t.w - 2, 1, hi);
  if (style === "tunic") px(t.x + 1, t.y + dy + t.h - 3, t.w - 2, 1, "#6e4a2f");
  if (style === "hoodie" && p.view !== "back") { px(t.x + 2, t.y + dy, t.w - 4, 2, sh); px(t.x + 3, t.y + dy + 3, 1, 2, "#f2ecf7"); }
  if (style === "hoodie" && p.view === "back") px(t.x + 1, t.y + dy, t.w - 2, 3, sh);
}

export function drawBottom(px: Px, p: FramePose, style: string) {
  const dy = Math.max(0, p.dy);
  const fill = K.bottom[1], sh = K.bottom[2];
  if (style === "skirt" && p.legs !== "sit") {
    const t = torso(p);
    box(px, t.x - 1, 23 + dy, t.w + 2, 4, fill, sh);
    return;
  }
  for (const l of legs(p.legs)) box(px, l.x, l.y + dy, l.w, Math.max(3, l.h - 1), fill, sh);
}

export function drawShoes(px: Px, p: FramePose, style: string) {
  const dy = Math.max(0, p.dy);
  for (const l of legs(p.legs)) {
    if (p.legs === "sit") { box(px, l === legs(p.legs)[0] ? l.x - 1 : l.x + l.w - 2, l.y + dy, 3, 3, K.shoes[0]); continue; }
    box(px, l.x - (style === "boots" ? 0 : 0), l.y + l.h + dy - 2, l.w + (isSide(p) ? 1 : 0), style === "boots" ? 3 : 2, K.shoes[0], K.shoes[1]);
  }
}

export function drawHair(px: Px, p: FramePose, style: string, layer: "back" | "front") {
  const h = headBox(p);
  const c = K.hair;
  if (layer === "back") {
    if (style === "bob" || p.view === "back") box(px, h.x - 1, h.y, h.w + 2, style === "bob" ? 12 : 9, c[1], c[2]);
    if (style === "ponytail") box(px, p.view === "side" ? h.x - 3 : h.x + h.w - 1, h.y + 3, 4, 10, c[1], c[2]);
    return;
  }
  if (p.view === "back") { box(px, h.x - 1, h.y - 1, h.w + 2, style === "short" || style === "spiky" ? 9 : 11, c[1], c[2]); if (style === "spiky") for (let i = 0; i < 4; i++) px(h.x + 1 + i * 3, h.y - 3, 2, 2, c[1]); return; }
  // cap and bangs
  box(px, h.x - 1, h.y - 1, h.w + 2, 5, c[1]);
  px(h.x + 1, h.y, h.w - 2, 1, c[0]);
  if (p.view === "front") { px(h.x + 2, h.y + 4, 2, 1, c[1]); px(h.x + h.w - 4, h.y + 4, 2, 1, c[1]); }
  if (style === "bob") { box(px, h.x - 1, h.y + 2, 3, 9, c[1]); if (p.view === "front") box(px, h.x + h.w - 2, h.y + 2, 3, 9, c[1]); }
  if (style === "spiky") for (let i = 0; i < 4; i++) { px(h.x + 1 + i * 3, h.y - 3, 2, 2, O); px(h.x + 1 + i * 3, h.y - 2, 2, 1, c[1]); }
  if (p.view === "side") box(px, h.x - 1, h.y - 1, 5, 9, c[1], c[2]);
}

export function drawAccessory(px: Px, p: FramePose, style: string) {
  const h = headBox(p);
  const c = K.accessory;
  if (style === "wizardHat") {
    box(px, h.x - 2, h.y, h.w + 4, 3, c[0], c[1]);
    for (let i = 0; i < 6; i++) px(h.x + 3 + Math.floor(i / 2), h.y - 1 - i, h.w - 6 - Math.floor(i / 2) * 2, 1, i === 0 ? O : c[0]);
    px(h.x + 5, h.y - 6, 2, 1, O);
  }
  if (style === "glasses" && p.view !== "back") {
    const ey = h.y + 4;
    const xs = p.view === "side" ? [h.x + 6] : [h.x + 2, h.x + 6];
    for (const x of xs) { px(x, ey, 4, 4, O); px(x + 1, ey + 1, 2, 2, "#a6dcef"); }
    if (p.view === "front") px(h.x + 5, ey + 1, 2, 1, O);
  }
}
