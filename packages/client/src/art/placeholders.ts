import Phaser from "phaser";
import { PALETTE } from "./palette";
import { PIXEL_ART } from "./sprites";

export interface ManifestEntry {
  key: string;
  kind: "battle" | "town" | "tile" | "furniture";
  file: string;
  provided: boolean;
  frameWidth: number;
  frameHeight: number;
}

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

const px = (ctx: CanvasRenderingContext2D, key: string, x: number, y: number, w = 1, h = 1) => {
  ctx.fillStyle = PALETTE[key];
  ctx.fillRect(x, y, w, h);
};

/** Procedural tiles + furniture (drawn at native 16px-grid size). */
const PAINTERS: Record<string, Painter> = {
  tile_grass: (c) => {
    px(c, "b", 0, 0, 16, 16);
    for (const [x, y] of [[2, 3], [9, 1], [13, 7], [5, 11], [11, 13], [1, 14]]) px(c, "c", x, y, 1, 2);
    px(c, "a", 7, 8);
  },
  tile_floor: (c) => {
    px(c, "k", 0, 0, 16, 16);
    for (let y = 3; y < 16; y += 4) px(c, "j", 0, y, 16, 1);
    px(c, "j", 6, 0, 1, 3); px(c, "j", 12, 4, 1, 3); px(c, "j", 3, 8, 1, 3); px(c, "j", 10, 12, 1, 3);
  },
  tile_wall: (c) => {
    px(c, "s", 0, 0, 16, 16);
    for (let y = 0; y < 16; y += 5) px(c, "r", 0, y, 16, 1);
    px(c, "r", 7, 1, 1, 4); px(c, "r", 3, 6, 1, 4); px(c, "r", 11, 6, 1, 4); px(c, "r", 7, 11, 1, 5);
    px(c, "t", 1, 2, 3, 1); px(c, "t", 9, 7, 3, 1);
  },
  furn_straw_bed: (c) => {
    px(c, "i", 0, 4, 32, 12); px(c, "j", 1, 5, 30, 10); px(c, "8", 2, 6, 28, 7);
    px(c, "4", 2, 6, 8, 6); px(c, "f", 12, 6, 18, 8); px(c, "i", 0, 0, 2, 16);
  },
  furn_plank_table: (c) => {
    px(c, "i", 0, 2, 32, 6); px(c, "k", 1, 3, 30, 4); px(c, "i", 2, 8, 3, 8); px(c, "i", 27, 8, 3, 8);
  },
  furn_stool: (c) => {
    px(c, "i", 3, 5, 10, 4); px(c, "k", 4, 6, 8, 2); px(c, "i", 4, 9, 2, 6); px(c, "i", 10, 9, 2, 6);
  },
  furn_potted_fern: (c) => {
    px(c, "6", 4, 10, 8, 6); px(c, "5", 4, 10, 8, 1);
    px(c, "b", 7, 2, 2, 8); px(c, "c", 3, 4, 4, 2); px(c, "c", 9, 3, 4, 2); px(c, "b", 2, 7, 5, 2); px(c, "b", 9, 6, 5, 2);
  },
};

export function generatePlaceholder(scene: Phaser.Scene, e: ManifestEntry): void {
  if (scene.textures.exists(e.key)) scene.textures.remove(e.key);
  const art = PIXEL_ART[e.key];
  const tex = scene.textures.createCanvas(e.key, e.frameWidth, e.frameHeight);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  if (art) {
    const rows = art.rows;
    const offX = Math.floor((e.frameWidth - 16 * art.scale) / 2);
    const offY = Math.floor((e.frameHeight - rows.length * art.scale) / 2);
    rows.forEach((row, y) => {
      [...row.padEnd(16, ".").slice(0, 16)].forEach((ch, x) => {
        if (ch === "." || ch === " ") return;
        const key = art.recolor?.[ch] ?? ch;
        if (!PALETTE[key]) return;
        px(ctx, key, offX + x * art.scale, offY + y * art.scale, art.scale, art.scale);
      });
    });
  } else if (PAINTERS[e.key]) {
    PAINTERS[e.key](ctx, e.frameWidth, e.frameHeight);
  } else if (e.kind === "furniture") {
    genericFurniture(ctx, e.key, e.frameWidth, e.frameHeight);
  } else {
    px(ctx, "p", 0, 0, e.frameWidth, e.frameHeight); // obvious "missing art" magenta
  }
  tex.refresh();
}

/** Simple boxy furniture in a colour derived from the key, for items without a painter yet. */
function genericFurniture(c: CanvasRenderingContext2D, key: string, w: number, h: number): void {
  const fills = ["k", "j", "6", "f", "u", "o", "8", "s"];
  let hsh = 0;
  for (const ch of key) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
  const body = fills[hsh % fills.length];
  px(c, "0", 1, 3, w - 2, h - 4);
  px(c, body, 2, 4, w - 4, h - 6);
  px(c, "4", 3, 5, Math.max(1, (w - 6) / 3), 1);
  px(c, "0", 2, h - 2, 2, 2);
  px(c, "0", w - 4, h - 2, 2, 2);
  if (key.includes("lamp") || key.includes("candle")) px(c, "9", w / 2 - 1, 1, 2, 3);
  if (key.includes("banner")) px(c, "9", w / 2 - 2, 6, 4, 4);
  if (key.includes("egg")) { px(c, "c", w / 2 - 3, 2, 6, 7); px(c, "d", w / 2 - 2, 3, 2, 2); }
}
