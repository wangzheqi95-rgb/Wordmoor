/**
 * Scene motion without redrawing the picture (小黑 2026-11-30: keep our scenes; make trees sway, water shimmer):
 *  - SwayFX: a camera post effect that, where the scene's motion mask says so, samples the picture a pixel or two to
 *    the side (whole world pixels, so pixel art stays crisp): leaves and reeds sway, rooted at the bottom, each tree
 *    with its own phase; water pixels get small moving glints.
 *    Mask: assets/scenes/<name>.sway.png (R = sway weight, G = phase, B = water; packages/tools/src/swayMask.ts).
 *  - Particles: falling leaves from the big tree (day/dusk), fireflies at night, flickering lamp light.
 * Off with "reduce motion". WebGL only (the canvas renderer shows the still picture).
 */
import Phaser from "phaser";
import { motionOK } from "../state";

const FRAG = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform sampler2D uMask;
uniform vec2 uResolution;
uniform vec2 uScroll;
uniform float uZoom;
uniform vec2 uMapSize;
uniform float uTime;
varying vec2 outTexCoord;
void main() {
  vec2 sp = vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uResolution;
  vec2 wp = uScroll + sp / uZoom;
  vec4 col = texture2D(uMainSampler, outTexCoord);
  if (wp.x < 0.0 || wp.y < 0.0 || wp.x >= uMapSize.x || wp.y >= uMapSize.y) { gl_FragColor = col; return; }
  vec4 m = texture2D(uMask, (floor(wp) + 0.5) / uMapSize);
  if (m.r > 0.01) {
    float ph = m.g * 6.2831;
    float s = sin(uTime * 1.3 + ph + wp.y * 0.03) * 0.65 + sin(uTime * 2.1 + ph * 1.7 + wp.x * 0.015) * 0.35;
    float off = floor(s * 2.2 * m.r + 0.5);
    vec2 swp = vec2(wp.x - off, wp.y);
    vec2 suv = (swp - uScroll) * uZoom / uResolution;
    col = texture2D(uMainSampler, vec2(suv.x, 1.0 - suv.y));
  }
  if (m.b > 0.5) {
    vec2 q = floor(wp / 2.0);
    float g = sin(q.x * 0.43 + uTime * 1.6) * sin(q.y * 1.07 - uTime * 1.2) * sin((q.x - q.y) * 0.19 + uTime * 0.7);
    if (g > 0.78) col.rgb = mix(col.rgb, vec3(1.0, 1.0, 0.95), 0.45);
    else col.rgb *= 0.97 + 0.03 * sin(wp.x * 0.05 + wp.y * 0.08 + uTime * 0.9);
  }
  gl_FragColor = col;
}`;

export class SwayPipeline extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  mask: Phaser.Textures.Texture | null = null;
  cam: Phaser.Cameras.Scene2D.Camera | null = null;
  mapSize = { w: 1, h: 1 };
  constructor(game: Phaser.Game) { super({ game, name: "SwayFX", fragShader: FRAG }); }
  onPreRender(): void {
    const c = this.cam;
    this.set1f("uTime", this.game.loop.time / 1000);
    if (c) {
      this.set2f("uScroll", c.worldView.x, c.worldView.y);
      this.set1f("uZoom", c.zoom);
      this.set2f("uResolution", c.width, c.height);
    }
    this.set2f("uMapSize", this.mapSize.w, this.mapSize.h);
  }
  onDraw(target: Phaser.Renderer.WebGL.RenderTarget): void {
    const src = this.mask?.source[0] as unknown as { glTexture?: Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper } | undefined;
    if (src?.glTexture) { this.bindTexture(src.glTexture, 1); this.set1i("uMask", 1); }
    this.bindAndDraw(target);
  }
}

/** Put the sway effect on a camera for scene `name` (mask must be loaded as `scene_<name>_sway`). */
export function addSway(scene: Phaser.Scene, cam: Phaser.Cameras.Scene2D.Camera, name: string, mapW: number, mapH: number): boolean {
  if (!motionOK() || scene.game.renderer.type !== Phaser.WEBGL || !scene.textures.exists(`scene_${name}_sway`)) return false;
  const r = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  if (!r.pipelines.getPostPipeline("SwayFX")) r.pipelines.addPostPipeline("SwayFX", SwayPipeline);
  cam.setPostPipeline(SwayPipeline);
  const p = cam.getPostPipeline(SwayPipeline) as SwayPipeline | SwayPipeline[];
  const fx = Array.isArray(p) ? p[0] : p;
  if (!fx) return false;
  fx.mask = scene.textures.get(`scene_${name}_sway`);
  fx.cam = cam;
  fx.mapSize = { w: mapW, h: mapH };
  return true;
}

function dot(scene: Phaser.Scene, key: string, colors: string[], size: number): string {
  if (scene.textures.exists(key)) return key;
  const c = document.createElement("canvas");
  c.width = size * colors.length; c.height = size;
  const g = c.getContext("2d")!;
  colors.forEach((col, i) => { g.fillStyle = col; g.fillRect(i * size, 0, size, size); });
  scene.textures.addCanvas(key, c);
  const t = scene.textures.get(key);
  colors.forEach((_, i) => t.add(i, 0, i * size, 0, size, size));
  return key;
}

/** Particle areas per scene (picture pixels). */
const LEAF_AREAS: Record<string, { x0: number; x1: number; y0: number; y1: number }[]> = {
  "town-d": [{ x0: 870, x1: 1360, y0: 60, y1: 290 }, { x0: 20, x1: 330, y0: 20, y1: 100 }],
};
const FIREFLY_AREAS: Record<string, { x0: number; x1: number; y0: number; y1: number }[]> = {
  "town-d": [{ x0: 880, x1: 1370, y0: 430, y1: 700 }, { x0: 1000, x1: 1360, y0: 260, y1: 420 }, { x0: 60, x1: 340, y0: 520, y1: 740 }],
};

/**
 * Falling leaves (more by day, a few at night) and fireflies (night only). `night` 0..1. Returns the emitters so the
 * caller can put them on the right camera (fireflies glow: draw them unshaded).
 */
export function addParticles(scene: Phaser.Scene, name: string, night: number): { leaves: Phaser.GameObjects.Particles.ParticleEmitter[]; fireflies: Phaser.GameObjects.Particles.ParticleEmitter[] } {
  const out = { leaves: [] as Phaser.GameObjects.Particles.ParticleEmitter[], fireflies: [] as Phaser.GameObjects.Particles.ParticleEmitter[] };
  if (!motionOK()) return out;
  const leafKey = dot(scene, "fx_leafbits", ["#d9773a", "#e8a24a", "#8fae4f", "#c75a2e"], 2);
  for (const a of LEAF_AREAS[name] ?? []) {
    const e = scene.add.particles(0, 0, leafKey, {
      frame: [0, 1, 2, 3],
      x: { min: a.x0, max: a.x1 }, y: { min: a.y0, max: a.y1 },
      lifespan: 6500, speedY: { min: 7, max: 14 }, speedX: { min: -6, max: 6 },
      scale: { min: 1, max: 1.5 }, rotate: { min: 0, max: 360 },
      alpha: { start: 1, end: 0, ease: "Quad.easeIn" },
      frequency: night > 0.6 ? 2600 : 900, quantity: 1,
      emitCallback: (p: Phaser.GameObjects.Particles.Particle) => { p.accelerationX = Math.random() < 0.5 ? -3 : 3; },
    }).setDepth(5200);
    out.leaves.push(e);
  }
  if (night > 0.35) {
    const ffKey = dot(scene, "fx_firefly", ["#fff3a0", "#e9ff8a"], 2);
    for (const a of FIREFLY_AREAS[name] ?? []) {
      const e = scene.add.particles(0, 0, ffKey, {
        frame: [0, 1],
        x: { min: a.x0, max: a.x1 }, y: { min: a.y0, max: a.y1 },
        lifespan: { min: 3000, max: 5500 }, speedX: { min: -8, max: 8 }, speedY: { min: -6, max: 4 },
        scale: { min: 1, max: 1.5 }, alpha: { values: [0, 1, 0.4, 1, 0] },
        frequency: 450 / night, quantity: 1, blendMode: Phaser.BlendModes.ADD,
      }).setDepth(5600);
      out.fireflies.push(e);
    }
  }
  return out;
}

/** Make glow images flicker a little, like a flame (on top of their slow pulse). */
export function flicker(scene: Phaser.Scene, glows: Phaser.GameObjects.Image[]): void {
  if (!motionOK() || !glows.length) return;
  scene.time.addEvent({
    delay: 110, loop: true,
    callback: () => { for (const g of glows) if (g.active && Math.random() < 0.35) { const s0 = g.getData("s0") as number; g.setScale(s0 * (0.95 + Math.random() * 0.1)); } },
  });
  for (const g of glows) g.setData("s0", g.scaleX);
}

/** Chimney tops, ripple areas (water) and flower areas per scene (picture pixels). */
const CHIMNEYS: Record<string, { x: number; y: number }[]> = { "town-d": [{ x: 30, y: 118 }] };
const RIPPLE_AREAS: Record<string, { x0: number; x1: number; y0: number; y1: number }[]> = {
  "town-d": [{ x0: 1000, x1: 1330, y0: 590, y1: 740 }, { x0: 880, x1: 990, y0: 700, y1: 760 }],
};
const FLOWER_AREAS: Record<string, { x0: number; x1: number; y0: number; y1: number }[]> = {
  "town-d": [{ x0: 1160, x1: 1370, y0: 280, y1: 380 }, { x0: 1100, x1: 1260, y0: 440, y1: 540 }, { x0: 380, x1: 760, y0: 150, y1: 270 }, { x0: 740, x1: 880, y0: 580, y1: 700 }],
};

function ringTexture(scene: Phaser.Scene): string {
  const key = "fx_ripple";
  if (scene.textures.exists(key)) return key;
  // a pixel ellipse ring (wider than tall: water seen from above at an angle)
  const w = 24, h = 10, c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e9fff6";
  for (let a = 0; a < Math.PI * 2; a += 0.05) g.fillRect(Math.round(w / 2 - 0.5 + Math.cos(a) * (w / 2 - 1)), Math.round(h / 2 - 0.5 + Math.sin(a) * (h / 2 - 1)), 1, 1);
  scene.textures.addCanvas(key, c);
  return key;
}

function butterflyTexture(scene: Phaser.Scene): string {
  const key = "fx_butterfly";
  if (scene.textures.exists(key)) return key;
  // 2 frames (wings open / closed), 3 colours: white, yellow, pink
  const cols = ["#fbf6ea", "#f5d36a", "#f2a7c3"], c = document.createElement("canvas");
  c.width = 5 * 2 * cols.length; c.height = 4;
  const g = c.getContext("2d")!;
  cols.forEach((col, k) => {
    const x0 = k * 10;
    g.fillStyle = col; g.fillRect(x0, 0, 2, 3); g.fillRect(x0 + 3, 0, 2, 3); // open
    g.fillStyle = "#3a2a2a"; g.fillRect(x0 + 2, 1, 1, 3);
    g.fillStyle = col; g.fillRect(x0 + 6, 0, 1, 3); g.fillRect(x0 + 8, 0, 1, 3); // closed
    g.fillStyle = "#3a2a2a"; g.fillRect(x0 + 7, 1, 1, 3);
  });
  scene.textures.addCanvas(key, c);
  const t = scene.textures.get(key);
  cols.forEach((_, k) => { t.add(`${k}a`, 0, k * 10, 0, 5, 4); t.add(`${k}b`, 0, k * 10 + 5, 0, 5, 4); });
  return key;
}

/**
 * Small life in the scene (小黑 2026-12-01): chimney smoke, ripples on the pond, butterflies over the flowers by day.
 * Returns the objects (the caller puts them on the world camera).
 */
export function addAmbient(scene: Phaser.Scene, name: string, night: number): Phaser.GameObjects.GameObject[] {
  const out: Phaser.GameObjects.GameObject[] = [];
  if (!motionOK()) return out;
  const smokeKey = dot(scene, "fx_smoke", ["#d8d2cc", "#c4bdb6", "#e8e3de"], 3);
  for (const ch of CHIMNEYS[name] ?? []) {
    out.push(scene.add.particles(ch.x, ch.y, smokeKey, {
      frame: [0, 1, 2], lifespan: 4200, speedY: { min: -11, max: -7 }, speedX: { min: 2, max: 6 },
      scale: { start: 1, end: 3.2 }, alpha: { start: 0.55, end: 0 }, frequency: 520, quantity: 1,
      x: { min: -2, max: 2 },
    }).setDepth(5150));
  }
  const ring = ringTexture(scene);
  for (const a of RIPPLE_AREAS[name] ?? []) {
    scene.time.addEvent({
      delay: 1400, loop: true, callback: () => {
        if (Math.random() < 0.35) return;
        const r = scene.add.image(a.x0 + Math.random() * (a.x1 - a.x0), a.y0 + Math.random() * (a.y1 - a.y0), ring).setDepth(-0.4).setScale(0.3).setAlpha(0.7);
        scene.events.emit("ambient-added", r);
        scene.tweens.add({ targets: r, scale: 1.6, alpha: 0, duration: 2200, ease: "Sine.easeOut", onComplete: () => r.destroy() });
      },
    });
  }
  if (night < 0.5) {
    const bf = butterflyTexture(scene);
    for (const a of FLOWER_AREAS[name] ?? []) {
      const k = Math.floor(Math.random() * 3);
      const b = scene.add.sprite(a.x0 + Math.random() * (a.x1 - a.x0), a.y0 + Math.random() * (a.y1 - a.y0), bf, `${k}a`).setDepth(5180);
      out.push(b);
      let flap = false;
      scene.time.addEvent({ delay: 140, loop: true, callback: () => { flap = !flap; b.setFrame(`${k}${flap ? "b" : "a"}`); } });
      const hop = () => {
        const tx = Phaser.Math.Clamp(b.x + (Math.random() - 0.5) * 70, a.x0, a.x1), ty = Phaser.Math.Clamp(b.y + (Math.random() - 0.5) * 40, a.y0, a.y1);
        scene.tweens.add({ targets: b, x: tx, y: ty, duration: 1600 + Math.random() * 1600, ease: "Sine.easeInOut", onComplete: () => { if (b.active) scene.time.delayedCall(Math.random() * 1500, hop); } });
      };
      hop();
    }
  }
  return out;
}
