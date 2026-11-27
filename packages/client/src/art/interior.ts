/**
 * Procedural house interior (same light as the town: from the top-left, warm).
 * Wall: vertical wood panels, dark top trim, baseboard. Floor: horizontal planks with
 * hue-shifted browns, seams, knots, a shadow band under the wall and a window light patch.
 */
import { LOOK } from "./look";

const rgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

const BRIGHT = {
  wall: ["#e2c79a", "#f0dab0", "#f8e8c6", "#fff6e0"], // cream: shade -> light
  trim: "#a8693c", // warm wood trim and baseboard
  plank: ["#b8733e", "#cf8a4c", "#e0a05e", "#eeb872", "#f8cf8c"], // warm wood: shade -> light
  seam: "#9a5c32",
  sun: "#fff1c4",
};

const MID = {
  wall: ["#cfb08c", "#dfc4a0", "#ecd6b4", "#f6e6ca"],
  trim: "#93583a",
  plank: ["#a8693c", "#bf7d48", "#d39258", "#e2a86a", "#efc282"],
  seam: "#8a5030",
  sun: "#fff0c0",
};

export const INTERIOR_COLORS: typeof BRIGHT = LOOK === "mid" ? MID : BRIGHT;

function hash(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Paint a room `cols` x `rows` tiles; the top `wallRows` rows are wall. `windowAt` = wall column of a window (light patch). */
export function paintRoom(ctx: CanvasRenderingContext2D, cols: number, rows: number, T = 16, wallRows = 1, windowAt = 2, seed = 3): void {
  const W = cols * T, H = rows * T, f = T / 16, wallH = wallRows * T;
  const img = ctx.createImageData(W, H);
  const C = { wall: INTERIOR_COLORS.wall.map(rgb), trim: rgb(INTERIOR_COLORS.trim), plank: INTERIOR_COLORS.plank.map(rgb), seam: rgb(INTERIOR_COLORS.seam), sun: rgb(INTERIOR_COLORS.sun) };
  const put = (x: number, y: number, c: number[], a = 1) => {
    const i = (y * W + x) * 4;
    if (a >= 1) img.data.set([c[0], c[1], c[2], 255], i);
    else for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(img.data[i + k] * (1 - a) + c[k] * a);
  };
  const plankH = Math.round(4 * f), panelW = Math.round(6 * f);
  // window light patch on the floor: a slanted parallelogram down-right from the window
  const winX = windowAt * T + T / 2;
  const inSun = (x: number, y: number) => {
    const dy = y - wallH;
    if (dy < 2 * f || dy > 3.2 * T) return false;
    const cx = winX + dy * 0.55;
    return Math.abs(x - cx) < 0.75 * T && Math.abs(x - cx) + dy * 0.05 < 0.8 * T;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (y < wallH) {
      const ly = y;
      if (ly < 2 * f) { put(x, y, C.trim); continue; }
      if (ly >= wallH - 3 * f) { put(x, y, ly >= wallH - f ? C.trim : C.wall[0]); continue; } // baseboard
      const px = x % panelW;
      let i = px === 0 ? 0 : px === 1 ? 3 : 2;
      if (ly < 4 * f) i = Math.min(i, 1); // shade under the top trim
      if (hash(x, y, seed) < 0.04 && i === 2) i = 1;
      put(x, y, C.wall[i]);
      // window: a bright pane on the wall
      if (Math.abs(x - winX) < 0.45 * T && ly > 4 * f && ly < wallH - 5 * f) {
        const edge = Math.abs(x - winX) > 0.45 * T - f || ly < 5 * f || ly > wallH - 6 * f;
        put(x, y, edge ? C.trim : Math.abs(x - winX) < 0.5 * f || ly === Math.round(wallH / 2) ? C.trim : [210, 236, 246]);
      }
      continue;
    }
    const fy = y - wallH, row = Math.floor(fy / plankH);
    const offset = Math.floor(hash(row, 0, seed + 1) * 5 * T);
    const plankLen = 3 * T;
    const along = (x + offset) % plankLen;
    let i = 2 + Math.floor(hash(Math.floor((x + offset) / plankLen), row, seed + 2) * 2); // per-plank tone 2..3
    if (fy % plankH === 0 || along === 0) { put(x, y, C.seam); continue; }
    if (fy % plankH === 1) i = Math.min(4, i + 1); // lit top edge of each plank
    if (hash(x, y, seed + 4) < 0.006) i = 0; // knot
    else if (hash(Math.floor(x / 3), y, seed + 5) < 0.08) i = Math.max(1, i - 1); // grain
    if (fy < 3 * f) i = Math.max(0, i - 2); // shade under the wall
    else if (fy < 6 * f) i = Math.max(0, i - 1);
    put(x, y, C.plank[i]);
    if (inSun(x, y)) put(x, y, C.sun, 0.45);
  }
  ctx.putImageData(img, 0, 0);
}
