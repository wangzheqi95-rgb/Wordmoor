/**
 * Light and shadow helpers, "bright & cute" daytime (2026-11-27): short crisp pixel shadows in a
 * darker same-family colour, no blur, no vignette, no colour wash. Lamp/window glows exist for a
 * later night mode but are off in daytime (DAYTIME).
 */
import Phaser from "phaser";
import { LOOK } from "./look";

export const DAYTIME = true;
const GLOW = "fx_glow";

/** Crisp pixel ellipse (no gradient), cached per size and colour. */
function shadowTexture(scene: Phaser.Scene, w: number, h: number, color: string): string {
  const key = `fx_shadow_${w}x${h}_${color}`;
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext("2d")!;
  c.fillStyle = color;
  const rx = w / 2, ry = h / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x + 0.5 - rx) / rx, dy = (y + 0.5 - ry) / ry;
    if (dx * dx + dy * dy <= 1) c.fillRect(x, y, 1, 1);
  }
  scene.textures.addCanvas(key, canvas);
  return key;
}

/**
 * Small crisp shadow at a footprint. (x, bottom) = the object's bottom centre in screen px,
 * w = its width in art pixels, scale = the art's zoom (so shadow pixels match art pixels).
 * Default colour is a neutral dark (it used to be grass green, which showed as a green patch under the feet on
 * floors, rugs and stone - 2026-11-28 play-test); pass a colour for a special ground.
 */
export function addShadow(scene: Phaser.Scene, x: number, bottom: number, w: number, scale = 1, color = "#2b1d33", alpha = 0.35): Phaser.GameObjects.Image {
  const sw = Math.max(4, Math.round(w * 0.7)), sh = Math.max(2, Math.round(sw * 0.28));
  return scene.add.image(Math.round(x + scale * sw * 0.08), Math.round(bottom + scale), shadowTexture(scene, sw, sh, color))
    .setOrigin(0.5, 1).setScale(scale).setAlpha(alpha);
}

/** Warm light glow (additive) for night scenes; returns null in daytime. */
export function addGlow(scene: Phaser.Scene, x: number, y: number, radius: number, alpha = 0.55): Phaser.GameObjects.Image | null {
  if (DAYTIME) return null;
  if (!scene.textures.exists(GLOW)) {
    const canvas = document.createElement("canvas");
    canvas.width = 64; canvas.height = 64;
    const c = canvas.getContext("2d")!;
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,226,150,0.9)"); g.addColorStop(0.35, "rgba(255,190,110,0.4)"); g.addColorStop(1, "rgba(255,170,90,0)");
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    scene.textures.addCanvas(GLOW, canvas);
  }
  const img = scene.add.image(x, y, GLOW).setDisplaySize(radius * 2, radius * 2).setBlendMode(Phaser.BlendModes.ADD).setAlpha(alpha);
  scene.tweens.add({ targets: img, alpha: alpha * 0.75, duration: 900 + Math.random() * 500, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
  return img;
}

/** Where warm light comes from on an object at night (relative to its bottom centre, 1x art pixels). */
export const OBJECT_LIGHTS: Record<string, { dx: number; dy: number; r: number }[]> = {
  obj_lamp: [{ dx: 0, dy: -26, r: 22 }],
  obj_cottage: [{ dx: -12, dy: -40, r: 9 }, { dx: 14, dy: -26, r: 8 }],
};

/** "mid" look only: a soft warm sunlight from the top-left over the view (no vignette, no cool tint). Returns a texture key or null. */
export function sunOverlay(scene: Phaser.Scene, w: number, h: number): string | null {
  if (LOOK !== "mid") return null;
  const W = Math.max(8, Math.round(w)), H = Math.max(8, Math.round(h)), key = `fx_sun_${W}x${H}`;
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext("2d")!;
  const g = c.createRadialGradient(W * 0.15, -H * 0.15, 0, W * 0.15, -H * 0.15, Math.hypot(W, H) * 0.8);
  g.addColorStop(0, "rgba(255,226,150,0.26)"); g.addColorStop(0.6, "rgba(255,226,150,0.08)"); g.addColorStop(1, "rgba(255,232,160,0)");
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  scene.textures.addCanvas(key, canvas);
  return key;
}
