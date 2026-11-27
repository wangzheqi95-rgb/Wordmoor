/**
 * Light and shadow helpers (one light from the top-left, golden-hour daylight):
 * soft drop shadows cast to the lower right, warm additive glows (lamps, windows),
 * and a full-view light overlay (warm light top-left, cool shade bottom-right, vignette).
 */
import Phaser from "phaser";

const SHADOW = "fx_shadow", GLOW = "fx_glow";

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number, paint: (c: CanvasRenderingContext2D) => void): string {
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  paint(canvas.getContext("2d")!);
  scene.textures.addCanvas(key, canvas);
  return key;
}

function ensure(scene: Phaser.Scene): void {
  canvasTexture(scene, SHADOW, 64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, "rgba(28,22,58,0.85)"); g.addColorStop(0.55, "rgba(28,22,58,0.5)"); g.addColorStop(1, "rgba(28,22,58,0)");
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  });
  canvasTexture(scene, GLOW, 64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,226,150,0.9)"); g.addColorStop(0.35, "rgba(255,190,110,0.4)"); g.addColorStop(1, "rgba(255,170,90,0)");
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  });
}

/** Soft elliptical shadow at a footprint: (x, bottom) is the object's bottom centre, w its width on screen. */
export function addShadow(scene: Phaser.Scene, x: number, bottom: number, w: number, alpha = 0.32): Phaser.GameObjects.Image {
  ensure(scene);
  const h = Math.max(4, w * 0.3);
  return scene.add.image(x + w * 0.1, bottom - h * 0.25, SHADOW).setDisplaySize(w, h).setAlpha(alpha);
}

/** Warm light glow (additive) with a gentle flicker. */
export function addGlow(scene: Phaser.Scene, x: number, y: number, radius: number, alpha = 0.55): Phaser.GameObjects.Image {
  ensure(scene);
  const img = scene.add.image(x, y, GLOW).setDisplaySize(radius * 2, radius * 2).setBlendMode(Phaser.BlendModes.ADD).setAlpha(alpha);
  scene.tweens.add({ targets: img, alpha: alpha * 0.75, duration: 900 + Math.random() * 500, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
  return img;
}

/** Full-view light overlay (w x h screen px): warm sun from the top-left, cool shade bottom-right, soft vignette. */
export function lightOverlay(scene: Phaser.Scene, w: number, h: number): string {
  const W = Math.max(8, Math.round(w)), H = Math.max(8, Math.round(h));
  return canvasTexture(scene, `fx_light_${W}x${H}`, W, H, (c) => {
    const sun = c.createRadialGradient(W * 0.1, -H * 0.1, 0, W * 0.1, -H * 0.1, Math.hypot(W, H) * 0.7);
    sun.addColorStop(0, "rgba(255,236,170,0.22)"); sun.addColorStop(1, "rgba(255,236,170,0)");
    c.fillStyle = sun; c.fillRect(0, 0, W, H);
    const shade = c.createLinearGradient(W * 0.3, H * 0.2, W, H);
    shade.addColorStop(0, "rgba(40,36,110,0)"); shade.addColorStop(1, "rgba(40,36,110,0.18)");
    c.fillStyle = shade; c.fillRect(0, 0, W, H);
    const vig = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    vig.addColorStop(0, "rgba(22,16,40,0)"); vig.addColorStop(1, "rgba(22,16,40,0.38)");
    c.fillStyle = vig; c.fillRect(0, 0, W, H);
  });
}

/** Where warm light comes from on an object (relative to its bottom centre, in object pixels at 1x). */
export const OBJECT_LIGHTS: Record<string, { dx: number; dy: number; r: number }[]> = {
  obj_lamp: [{ dx: 0, dy: -26, r: 22 }],
  obj_cottage: [{ dx: -12, dy: -40, r: 9 }, { dx: 14, dy: -26, r: 8 }],
};
