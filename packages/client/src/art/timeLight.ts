/**
 * Light by the real time of day (小黑 2026-11-29, decision A): the backdrops are painted in daylight and the engine
 * grades them by the player's local clock -
 *   dawn 5-8 (cool cyan-blue, a light haze), day 8-16 (as painted), dusk 16-19 (warm gold-orange),
 *   night 19-5 (deep blue, darker; street lamps and windows glow warm).
 * Neighbouring phases blend over ~25 minutes around each boundary. Each scene picks a profile: outdoor (full),
 * interior (milder, the light from the window changes), battle (outdoor, a little gentler so words stay readable).
 * Characters and monsters get the same grade, plus a soft rim light at night so they never sink into the dark.
 * Settings: follow real time (default) or always day; dev: ?time=dawn|day|dusk|night for screenshots.
 * WebGL only (colour matrix effects); the canvas renderer simply shows daylight.
 */
import Phaser from "phaser";
import { state } from "../state";

export type Phase = "dawn" | "day" | "dusk" | "night";
export type LightProfile = "outdoor" | "interior" | "battle";
export const PHASES: readonly Phase[] = ["dawn", "day", "dusk", "night"];

/** Phase start hours (local time) and the blend width (minutes) around each boundary. */
const STARTS: [Phase, number][] = [["dawn", 5], ["day", 8], ["dusk", 16], ["night", 19]];
const BLEND_MIN = 25;

/** Colour matrix per phase: [r gain, g gain, b gain, saturation, r add, g add, b add] (adds in 0-255). */
const GRADE: Record<Phase, number[]> = {
  dawn: [0.9, 0.97, 1.06, 0.85, 10, 16, 26],
  day: [1, 1, 1, 1, 0, 0, 0],
  dusk: [1.08, 0.9, 0.72, 1.05, 14, 4, -4],
  night: [0.42, 0.5, 0.74, 0.7, 4, 8, 22],
};
/** How strongly each profile follows the grade (interior: walls shelter it). */
const STRENGTH: Record<LightProfile, number> = { outdoor: 1, interior: 0.45, battle: 0.8 };

/** Weights of the four phases at `date` (sum 1): around each boundary the two phases cross-fade over BLEND_MIN. */
export function phaseWeights(date: Date): Record<Phase, number> {
  const h = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  const w: Record<Phase, number> = { dawn: 0, day: 0, dusk: 0, night: 0 };
  const half = BLEND_MIN / 120; // half the blend, in hours
  for (let i = 0; i < STARTS.length; i++) {
    const [next, b] = STARTS[i], prev = STARTS[(i + STARTS.length - 1) % STARTS.length][0];
    let d = h - b; if (d > 12) d -= 24; if (d < -12) d += 24; // signed hours from this boundary
    if (Math.abs(d) < half) { const k = (d + half) / (2 * half); w[prev] = 1 - k; w[next] = k; return w; }
  }
  // inside a phase: the last start at or before now
  let cur: Phase = "night";
  for (const [p, start] of STARTS) if (h >= start) cur = p;
  w[cur] = 1;
  return w;
}

/** The phase to show: ?time= (dev), the "always day" setting, else the clock. */
export function currentWeights(now = new Date()): Record<Phase, number> {
  const forced = typeof location !== "undefined" ? new URLSearchParams(location.search).get("time") : null;
  if (forced && (PHASES as readonly string[]).includes(forced)) return { dawn: 0, day: 0, dusk: 0, night: 0, [forced]: 1 } as Record<Phase, number>;
  if (state.settings.lighting === "day") return { dawn: 0, day: 1, dusk: 0, night: 0 };
  return phaseWeights(now);
}

/** 4x5 colour matrix (Phaser order) for blended weights and a profile strength. */
export function gradeMatrix(w: Record<Phase, number>, profile: LightProfile, scale = 1): number[] {
  const g = [0, 0, 0, 0, 0, 0, 0];
  for (const p of PHASES) GRADE[p].forEach((v, i) => { g[i] += v * w[p]; });
  const s = STRENGTH[profile] * scale, mix = (v: number, id: number) => id + (v - id) * s;
  const [rG, gG, bG, sat, rA, gA, bA] = [mix(g[0], 1), mix(g[1], 1), mix(g[2], 1), mix(g[3], 1), g[4] * s, g[5] * s, g[6] * s];
  // saturation around luminance, then the per-channel gain, then the lift
  const lr = 0.2126 * (1 - sat), lg = 0.7152 * (1 - sat), lb = 0.0722 * (1 - sat);
  return [
    (lr + sat) * rG, lg * rG, lb * rG, 0, rA / 255,
    lr * gG, (lg + sat) * gG, lb * gG, 0, gA / 255,
    lr * bG, lg * bG, (lb + sat) * bG, 0, bA / 255,
    0, 0, 0, 1, 0,
  ];
}

/** Night amount 0..1 (dusk counts half): drives the glows and the rim light. */
export function nightAmount(w: Record<Phase, number>): number { return Math.min(1, w.night + w.dusk * 0.35 + w.dawn * 0.15); }

type ColorMatrixFx = { set(v: number[]): unknown };
const isWebGL = (scene: Phaser.Scene) => scene.game.renderer.type === Phaser.WEBGL;

/**
 * Keep a scene graded by the clock: the whole world camera (town: its UI has its own camera) or a set of objects
 * (house, battle: panels must stay ungraded). Re-evaluated every 30 s. Returns a function to add objects later.
 */
export function timeLight(scene: Phaser.Scene, profile: LightProfile, target: Phaser.Cameras.Scene2D.Camera | null): {
  add: (o: Phaser.GameObjects.GameObject, rim?: boolean, soft?: boolean) => void; weights: () => Record<Phase, number>; clear: () => void;
} {
  const fxs: ColorMatrixFx[] = [];
  /** Characters and monsters: half the grade, so their key colours (a yolk, a scarf) survive dawn haze and dusk. */
  const softFxs: ColorMatrixFx[] = [];
  const rims: { o: Phaser.GameObjects.Image; fx: { outerStrength: number; color: number } }[] = [];
  let w = currentWeights();
  const apply = () => {
    w = currentWeights();
    const m = gradeMatrix(w, profile);
    for (const fx of fxs) fx.set(m);
    const ms = gradeMatrix(w, profile, 0.5);
    for (const fx of softFxs) fx.set(ms);
    const n = nightAmount(w);
    for (const r of rims) r.fx.outerStrength = 2.2 * n;
  };
  if (isWebGL(scene) && target) fxs.push(target.postFX.addColorMatrix() as unknown as ColorMatrixFx);
  apply();
  scene.time.addEvent({ delay: 30_000, loop: true, callback: apply });
  return {
    weights: () => w,
    /** Forget per-object effects (the scene redraws its objects). */
    clear: () => { if (!target) fxs.length = 0; softFxs.length = 0; rims.length = 0; },
    add: (o, rim = false, soft = false) => {
      if (!isWebGL(scene)) return;
      const img = o as Phaser.GameObjects.Image;
      if (!img.preFX) return;
      if (!target) (soft ? softFxs : fxs).push(img.preFX.addColorMatrix() as unknown as ColorMatrixFx);
      if (rim) rims.push({ o: img, fx: img.preFX.addGlow(0xffe9c4, 0, 0, false, 0.12, 6) as unknown as { outerStrength: number; color: number } });
      apply();
    },
  };
}

/** Warm light points (street lamps, windows) per scene, in backdrop pixels; r = glow radius. */
export const LIGHT_POINTS: Record<string, { x: number; y: number; r: number }[]> = {
  "town-d": [
    { x: 905, y: 228, r: 70 },   // street lamp
    { x: 449, y: 133, r: 34 },   // middle house, side window
    { x: 588, y: 52, r: 26 },    // middle house, round window
    { x: 228, y: 185, r: 26 },   // left house, gable window
    { x: 90, y: 307, r: 30 },    // left house, window
    { x: 179, y: 318, r: 30 },   // left house, window
  ],
  "house-hut-d": [{ x: 290, y: 250, r: 120 }], // window: daylight in, lamp-like warm glow at night
};

/** A soft warm glow texture (radial), cached. */
function glowTexture(scene: Phaser.Scene): string {
  const key = "fx_timeglow2";
  if (scene.textures.exists(key)) return key;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  // 3 warm hard rings in 2-px blocks (art direction 2026-12-02: a smooth blob read as fog; square blocks read as a box)
  const rings: [number, number][] = [[64, 0.07], [44, 0.14], [24, 0.25]];
  for (const [r, a] of rings) {
    g.fillStyle = `rgba(255,207,122,${a})`;
    for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 2) if ((x + 1 - 64) ** 2 + (y + 1 - 64) ** 2 <= r * r) g.fillRect(x, y, 2, 2);
  }
  scene.textures.addCanvas(key, c);
  return key;
}

/**
 * Glows for a scene's light points (a "<name>.glow.png" layer from the art can replace them later): visible from
 * dusk, full at night. `toScreen` maps backdrop pixels to the scene's coordinates. Returns the images.
 */
export function addTimeGlows(scene: Phaser.Scene, sceneName: string, w: Record<Phase, number>, toScreen: (x: number, y: number, r: number) => { x: number; y: number; r: number }, depth: number): Phaser.GameObjects.Image[] {
  const n = nightAmount(w);
  if (n <= 0.02) return [];
  return (LIGHT_POINTS[sceneName] ?? []).map((p) => {
    const s = toScreen(p.x, p.y, p.r);
    const img = scene.add.image(s.x, s.y, glowTexture(scene)).setDisplaySize(Math.min(s.r, 48) * 2, Math.min(s.r, 48) * 2).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.85 * n).setDepth(depth);
    scene.tweens.add({ targets: img, alpha: 0.7 * n, duration: 1400 + Math.random() * 600, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    return img;
  });
}
