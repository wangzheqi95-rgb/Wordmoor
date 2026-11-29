/**
 * Layered avatar specification (docs/avatar-spec.md). Shared by the client renderer
 * and the art import tool so both agree on canvas, layers, cells and colour keys.
 */
export const AVATAR_W = 24;
export const AVATAR_H = 32;
/** Hip line: for the body sheet, rows above come from the upper-pose cell, rows from here down from the leg-pose cell. */
export const AVATAR_HIP_Y = 24;

/** Back-to-front draw order. */
export const AVATAR_LAYERS = ["hairBack", "body", "bottom", "shoes", "top", "face", "hairFront", "accessory"] as const;
export type AvatarLayer = (typeof AVATAR_LAYERS)[number];

export type View = "front" | "side" | "back";

/** Upper-body poses (arms/torso) and leg poses: the shared "skeleton" every clothing part is drawn against. */
export const UPPER_POSES = ["down", "up", "half", "slump", "scratch", "recoil", "oneUp", "out", "sideA", "sideB", "sideStand", "backA", "backB", "backStand"] as const;
export type UpperPose = (typeof UPPER_POSES)[number];
export const LEG_POSES = ["stand", "stepA", "stepB", "tuck", "wide", "sit", "sideA", "sideB", "sideStand", "backA", "backB", "backStand"] as const;
export type LegPose = (typeof LEG_POSES)[number];
/** Leg poses whose whole figure cell is used as-is (body posed differently, so no hip-line split). */
export const FULL_FIGURE_LEG_POSES: readonly LegPose[] = ["sit", "tuck"];

/** Head-anchored layers are drawn once per view and tilt, then moved by the frame's head offset. */
export const HEAD_CELLS = ["front", "frontTilt", "side", "sideTilt", "back", "backTilt"] as const;
export type HeadCell = (typeof HEAD_CELLS)[number];

export const EXPRESSIONS = ["calm", "happy", "excited", "surprised", "nervous", "sad", "sleepy", "focused", "angry"] as const;
export type Expression = (typeof EXPRESSIONS)[number];
/** Face sheet cells: 9 front expressions + 2 side faces. */
export const FACE_CELLS = [...EXPRESSIONS, "sideCalm", "sideHappy"] as const;

/** Which cells a part sheet of each layer contains (left to right). */
export function sheetCells(layer: AvatarLayer): readonly string[] {
  switch (layer) {
    case "body": return [...UPPER_POSES, ...LEG_POSES];
    case "top": return UPPER_POSES;
    case "bottom":
    case "shoes": return LEG_POSES;
    case "face": return FACE_CELLS;
    default: return HEAD_CELLS;
  }
}

export interface FramePose {
  view: View;
  upper: UpperPose;
  legs: LegPose;
  /** Whole-body vertical offset (bob/jump), px. */
  dy: number;
  /** Head offset from its standard position, px; tilt picks the tilted head cell. */
  head: { dx: number; dy: number; tilt: boolean };
  expr: Expression;
  flip?: boolean;
}

const F = (view: View, upper: UpperPose, legs: LegPose, dy: number, hdx: number, hdy: number, tilt: boolean, expr: Expression): FramePose =>
  ({ view, upper, legs, dy, head: { dx: hdx, dy: hdy, tilt }, expr });

/** Actions with frame counts within the design doc caps (§3.3). Tier 1 = battle reactions (must-have). */
export const AVATAR_ACTIONS: Record<string, { tier: 1 | 2 | 3; fps: number; loop: boolean; frames: FramePose[] }> = {
  // tier 1: battle (front view)
  idle: { tier: 1, fps: 4, loop: true, frames: [F("front", "down", "stand", 0, 0, 0, false, "calm"), F("front", "down", "stand", 0, 0, 0, false, "calm"), F("front", "down", "stand", 1, 0, 1, false, "calm"), F("front", "down", "stand", 1, 0, 1, false, "calm")] },
  correct: { tier: 1, fps: 10, loop: false, frames: [F("front", "half", "stand", 1, 0, 1, false, "happy"), F("front", "up", "tuck", -3, 0, -3, false, "excited"), F("front", "up", "tuck", -5, 0, -5, true, "excited"), F("front", "up", "tuck", -3, 0, -3, false, "excited"), F("front", "half", "stand", 0, 0, 0, false, "happy"), F("front", "down", "stand", 0, 0, 0, false, "happy")] },
  wrong: { tier: 1, fps: 6, loop: false, frames: [F("front", "down", "stand", 0, 0, 1, false, "surprised"), F("front", "slump", "stand", 1, 0, 2, true, "sad"), F("front", "slump", "stand", 2, 0, 3, true, "sad"), F("front", "slump", "stand", 2, 0, 3, true, "sad")] },
  timeout: { tier: 1, fps: 6, loop: false, frames: [F("front", "scratch", "stand", 0, 0, 0, false, "nervous"), F("front", "scratch", "stand", 0, 1, 0, true, "nervous"), F("front", "scratch", "stand", 0, 0, 0, false, "surprised")] },
  idk: { tier: 1, fps: 6, loop: false, frames: [F("front", "scratch", "stand", 0, 0, 0, false, "focused"), F("front", "scratch", "stand", 0, 0, 1, true, "focused"), F("front", "down", "stand", 0, 0, 1, false, "calm")] },
  hit: { tier: 1, fps: 10, loop: false, frames: [F("front", "recoil", "wide", 0, -1, 1, true, "angry"), F("front", "recoil", "wide", 1, -2, 2, true, "angry"), F("front", "down", "stand", 0, 0, 0, false, "nervous")] },
  win: { tier: 1, fps: 8, loop: false, frames: [F("front", "half", "stand", 0, 0, 0, false, "happy"), F("front", "oneUp", "stand", -1, 0, -1, false, "excited"), F("side", "sideStand", "sideStand", -2, 0, -2, false, "excited"), F("back", "backStand", "backStand", -2, 0, -2, false, "excited"), F("side", "sideStand", "sideStand", -2, 0, -2, false, "excited"), F("front", "up", "tuck", -4, 0, -4, true, "excited"), F("front", "up", "tuck", -2, 0, -2, false, "excited"), F("front", "oneUp", "stand", 0, 0, 0, false, "happy")] },
  lose: { tier: 1, fps: 5, loop: false, frames: [F("front", "slump", "stand", 1, 0, 2, true, "sad"), F("front", "slump", "wide", 3, 0, 4, true, "sad"), F("front", "slump", "sit", 6, 0, 7, true, "sad"), F("front", "slump", "sit", 6, 0, 8, true, "sleepy")] },
  card: { tier: 1, fps: 8, loop: false, frames: [F("front", "half", "stand", 0, 0, 0, false, "focused"), F("front", "oneUp", "stand", -1, 0, -1, false, "focused"), F("front", "oneUp", "stand", -1, 0, -1, false, "excited")] },
  // tier 2: town
  idleUp: { tier: 2, fps: 3, loop: true, frames: [F("back", "backStand", "backStand", 0, 0, 0, false, "calm")] },
  idleSide: { tier: 2, fps: 3, loop: true, frames: [F("side", "sideStand", "sideStand", 0, 0, 0, false, "calm")] },
  idleDown: { tier: 2, fps: 3, loop: true, frames: [F("front", "down", "stand", 0, 0, 0, false, "calm"), F("front", "down", "stand", 1, 0, 1, false, "calm")] },
  walkDown: { tier: 2, fps: 8, loop: true, frames: [F("front", "down", "stepA", 0, 0, 0, false, "calm"), F("front", "down", "stand", -1, 0, -1, false, "calm"), F("front", "down", "stepB", 0, 0, 0, false, "calm"), F("front", "down", "stand", -1, 0, -1, false, "calm")] },
  walkSide: { tier: 2, fps: 8, loop: true, frames: [F("side", "sideA", "sideA", 0, 0, 0, false, "calm"), F("side", "sideStand", "sideStand", -1, 0, -1, false, "calm"), F("side", "sideB", "sideB", 0, 0, 0, false, "calm"), F("side", "sideStand", "sideStand", -1, 0, -1, false, "calm")] },
  walkUp: { tier: 2, fps: 8, loop: true, frames: [F("back", "backA", "backA", 0, 0, 0, false, "calm"), F("back", "backStand", "backStand", -1, 0, -1, false, "calm"), F("back", "backB", "backB", 0, 0, 0, false, "calm"), F("back", "backStand", "backStand", -1, 0, -1, false, "calm")] },
  /** sitting and dozing (title page, idle town); the scene adds floating "z"s */
  doze: { tier: 2, fps: 1.5, loop: true, frames: [F("front", "slump", "sit", 6, 0, 8, true, "sleepy"), F("front", "slump", "sit", 6, 0, 9, true, "sleepy")] },
  stretch: { tier: 2, fps: 4, loop: false, frames: [F("front", "half", "stand", 0, 0, 0, false, "sleepy"), F("front", "up", "stand", -1, 0, -1, true, "sleepy"), F("front", "up", "stand", -1, 0, -1, true, "sleepy"), F("front", "down", "stand", 0, 0, 0, false, "calm")] },
};

/**
 * Colour keys: parts are drawn with these reserved colours; the renderer swaps them for the
 * player's chosen ramp. Any other colour in a part is kept as-is (outline, eyes, details).
 */
export const COLOR_KEYS = {
  skin: ["#ff00ff", "#c000c0", "#800080"],
  hair: ["#00ffff", "#00c0c0", "#008080"],
  top: ["#ffff00", "#c0c000", "#808000"],
  bottom: ["#00ff00", "#00c000", "#008000"],
  shoes: ["#ff8000", "#c06000"],
  accessory: ["#0080ff", "#0060c0"],
} as const;
export type ColorChannel = keyof typeof COLOR_KEYS;

/** The fixed outline colour; battle mode adds a bold outer stroke, town mode softens it. */
export const OUTLINE_KEY = "#1a1423";
export const SOFT_OUTLINE = "#5b4a63";
/** Non-key colours parts may use. */
export const AVATAR_FIXED_COLORS = [OUTLINE_KEY, "#f2ecf7", "#3b2d4a", "#e0703a", "#f29bb8", "#a6dcef"];

export const RAMPS: Record<ColorChannel, string[][]> = {
  skin: [["#fde3cf", "#f2c4a3", "#d69a77"], ["#f6d2b0", "#e3ad84", "#bf855c"], ["#e8b98f", "#cc9066", "#a46a44"], ["#c98e62", "#a96f45", "#7f4d2c"], ["#9c6a44", "#7c4f30", "#56341d"], ["#6e4a32", "#553722", "#3a2414"]],
  hair: [["#4a3a33", "#33261f", "#201510"], ["#8a5a35", "#6b4126", "#4a2b17"], ["#d9b06a", "#b88a48", "#8c6430"], ["#e0703a", "#b5532a", "#80381b"], ["#f2ecf7", "#c9bfd3", "#9a8fa6"], ["#4f9bd1", "#2f5d8a", "#1f3354"], ["#c25a8a", "#9a3f6a", "#6e2a4a"], ["#8cb33f", "#5f8a2c", "#3e5e1d"]],
  top: [["#4f9bd1", "#2f5d8a", "#1f3354"], ["#3fa39a", "#2c7a73", "#1c524d"], ["#c25a8a", "#9a3f6a", "#6e2a4a"], ["#f5b453", "#d08a2e", "#9c621c"], ["#8cb33f", "#5f8a2c", "#3e5e1d"], ["#f2ecf7", "#c9bfd3", "#9a8fa6"], ["#a3412f", "#7a2e21", "#521e15"], ["#6b5b7b", "#4b3f58", "#2f2638"]],
  bottom: [["#6e4a2f", "#523621", "#3a2617"], ["#2f5d8a", "#1f3f5e", "#13283d"], ["#4a4a4a", "#333333", "#1f1f1f"], ["#b8b5a8", "#8f8c80", "#66645b"], ["#7a3f63", "#5a2d49", "#3c1d30"], ["#4f7a3a", "#3a5c2b", "#263d1c"]],
  shoes: [["#6e4a2f", "#3e2a1f"], ["#4a4a4a", "#1f1f1f"], ["#a3412f", "#5c2b29"], ["#f2ecf7", "#a99bb5"]],
  accessory: [["#7a3f63", "#4b2640"], ["#f5b453", "#b5832e"], ["#4a4a4a", "#1f1f1f"], ["#3fa39a", "#1c524d"]],
};

export interface AvatarConfig {
  hair: string;
  eyes: string;
  top: string;
  bottom: string;
  shoes: string;
  accessory: string; // "none" allowed
  colors: Record<ColorChannel, number>; // ramp index per channel
}
