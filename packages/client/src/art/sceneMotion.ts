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
