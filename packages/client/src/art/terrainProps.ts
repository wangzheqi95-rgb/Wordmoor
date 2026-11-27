/**
 * Procedural terrain pieces drawn over the ground: stairs up a cliff face and a wooden bridge
 * over water (planks across the walking direction, rails, outline). Same palette as ground.ts.
 */
import Phaser from "phaser";
import { GROUND_COLORS } from "./ground";

const WOOD = ["#8a5232", "#b0703e", "#d2924f", "#ecb36a"]; // shade -> light
const LINE = "#5c3220";

function make(scene: Phaser.Scene, key: string, T: number, paint: (px: (x: number, y: number, w: number, h: number, c: string) => void) => void): string {
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement("canvas");
  canvas.width = T; canvas.height = T;
  const c = canvas.getContext("2d")!;
  paint((x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); });
  scene.textures.addCanvas(key, canvas);
  return key;
}

/** Stone-and-earth steps filling one cliff tile (T px). */
export function stairsTexture(scene: Phaser.Scene, T: number): string {
  const f = T / 16, E = GROUND_COLORS.earth;
  return make(scene, `prop_stairs_${T}`, T, (px) => {
    px(0, 0, T, T, E[1]);
    const steps = 4, sh = T / steps;
    for (let i = 0; i < steps; i++) {
      const y = Math.round(i * sh);
      px(f, y, T - 2 * f, Math.round(sh), GROUND_COLORS.path[1]); // tread
      px(f, y, T - 2 * f, f, GROUND_COLORS.path[3]); // lit edge
      px(f, y + Math.round(sh) - f, T - 2 * f, f, E[0]); // riser shadow
    }
    px(0, 0, f, T, LINE); px(T - f, 0, f, T, LINE);
  });
}

/** Bridge tile: planks run vertically (the road crosses horizontally); rails on the top and bottom. */
export function bridgeTexture(scene: Phaser.Scene, T: number): string {
  const f = T / 16;
  return make(scene, `prop_bridge_${T}`, T, (px) => {
    for (let x = 0; x < T; x += 4 * f) {
      px(x, 2 * f, 4 * f, T - 4 * f, WOOD[2]);
      px(x, 2 * f, f, T - 4 * f, WOOD[3]); // lit left edge of each plank
      px(x + 3 * f, 2 * f, f, T - 4 * f, WOOD[1]); // seam
    }
    px(0, 0, T, 2 * f, WOOD[1]); px(0, 0, T, f, LINE); // top rail
    px(0, T - 2 * f, T, 2 * f, WOOD[0]); px(0, T - f, T, f, LINE); // bottom rail
  });
}
