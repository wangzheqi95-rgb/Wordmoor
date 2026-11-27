/**
 * Procedural town ground, v3 "bright & cute" (2026-11-27, 小黑: sunny, clean pixel art, saturated
 * yellow-green, crisp small shadows; no haze, no vignette, no cool colour wash).
 * - Each material has 3-4 clean tones with a slight hue shift (shade leans teal, light leans yellow).
 * - Thin dark outlines where materials meet height: cliff faces (brown), water edges (teal).
 * - Light from the top-left; cast shadows are short, crisp bands of a darker same-family colour.
 * - Terrain: "cliff" tiles are the face of raised ground (raised grass is a touch brighter);
 *   water has a bank on the far shore and a light rim on the near shore.
 */
import { LOOK } from "./look";

export type GroundKind = "grass" | "path" | "water" | "cliff";

const BRIGHT = {
  grass: ["#3e9a5c", "#62b548", "#86cc3f", "#aee050"], // shade (teal-green) -> light (yellow-green)
  tuftDark: "#4ea64e",
  tuftLight: "#d4f06a",
  bloom: ["#ff8fb0", "#ffe066", "#ffffff", "#9fd0ff"],
  path: ["#c98b4f", "#e5b072", "#f0c98c", "#f9e0aa"], // shade, base, light, highlight
  pathEdge: "#b8783f",
  pebble: ["#b98a5e", "#fff1c8"],
  water: ["#2f8fc4", "#41a9db", "#63c4ea", "#9fe0f5", "#ffffff"], // deep, base, shallow, light, foam
  waterLine: "#1f6f86",
  earth: ["#8a4f2c", "#ad6838", "#cc8546", "#e3a35c"], // cliff face: shade -> light
  earthLine: "#5c3220",
  castGrass: "#3a8f56", // shadow colour on grass
  castPath: "#c48446",
};

const MID = {
  grass: ["#2f7356", "#4c9450", "#6dab4b", "#93c556"], // halfway between bright and the richer version
  tuftDark: "#468f4c",
  tuftLight: "#c6e472",
  bloom: ["#f79ab6", "#fbe07a", "#ffffff", "#aec8f6"],
  path: ["#b98252", "#d6a46e", "#e6bd86", "#f2d6a2"],
  pathEdge: "#a8703f",
  pebble: ["#a98058", "#f8e8c0"],
  water: ["#356fa8", "#4590c6", "#5fb0dc", "#93d3ee", "#f4fcfe"],
  waterLine: "#245e78",
  earth: ["#6e432e", "#93593a", "#b67348", "#d2925c"],
  earthLine: "#4e2c22",
  castGrass: "#2c6a4a",
  castPath: "#ab7140",
};

export const GROUND_COLORS: typeof BRIGHT = LOOK === "mid" ? MID : BRIGHT;

/** Small integer hash -> [0, 1). */
function hash(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise with cells of `s` pixels. */
function noise(x: number, y: number, s: number, seed: number): number {
  const gx = Math.floor(x / s), gy = Math.floor(y / s), fx = x / s - gx, fy = y / s - gy;
  const sm = (t: number) => t * t * (3 - 2 * t);
  const a = hash(gx, gy, seed), b = hash(gx + 1, gy, seed), c = hash(gx, gy + 1, seed), d = hash(gx + 1, gy + 1, seed);
  const u = sm(fx), v = sm(fy);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

/** Distance (pixels) from a pixel to the nearest other-kind area, capped; rounded outer and inner corners. */
function edgeDistance(kindAt: (tx: number, ty: number) => GroundKind, tx: number, ty: number, lx: number, ly: number, T: number, cap: number): number {
  const k = kindAt(tx, ty);
  const other = (dx: number, dy: number) => kindAt(tx + dx, ty + dy) !== k;
  const L = other(-1, 0), R = other(1, 0), U = other(0, -1), D = other(0, 1);
  const cx = lx + 0.5, cy = ly + 0.5;
  const dl = L ? cx : cap, dr = R ? T - cx : cap, du = U ? cy : cap, dd = D ? T - cy : cap;
  let d = Math.min(dl, dr, du, dd, cap);
  const corner = (ex: number, ey: number) => { if (ex < cap && ey < cap) d = Math.min(d, Math.max(0, cap - Math.hypot(cap - ex, cap - ey))); };
  if (L && U) corner(dl, du);
  if (R && U) corner(dr, du);
  if (L && D) corner(dl, dd);
  if (R && D) corner(dr, dd);
  const inner = (sx: number, sy: number, ex: number, ey: number) => { if (!other(sx, 0) && !other(0, sy) && other(sx, sy)) d = Math.min(d, Math.hypot(ex, ey)); };
  inner(-1, -1, cx, cy); inner(1, -1, T - cx, cy); inner(-1, 1, cx, T - cy); inner(1, 1, T - cx, T - cy);
  return d;
}

const rgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Paint the ground for a `cols` x `rows` tile map onto a canvas of cols*T x rows*T pixels. */
export function paintGround(ctx: CanvasRenderingContext2D, cols: number, rows: number, kindOf: (tx: number, ty: number) => GroundKind, T = 16, seed = 1): void {
  const kindAt = (tx: number, ty: number): GroundKind => kindOf(Math.max(0, Math.min(cols - 1, tx)), Math.max(0, Math.min(rows - 1, ty)));
  const W = cols * T, H = rows * T, f = T / 16;
  const img = ctx.createImageData(W, H);
  const G = GROUND_COLORS;
  const C = {
    grass: G.grass.map(rgb), tuftD: rgb(G.tuftDark), tuftL: rgb(G.tuftLight), bloom: G.bloom.map(rgb),
    path: G.path.map(rgb), pathEdge: rgb(G.pathEdge), pebble: G.pebble.map(rgb),
    water: G.water.map(rgb), waterLine: rgb(G.waterLine), earth: G.earth.map(rgb), earthLine: rgb(G.earthLine),
    castGrass: rgb(G.castGrass), castPath: rgb(G.castPath),
  };
  const kindPx = (x: number, y: number): GroundKind => kindAt(Math.floor(x / T), Math.floor(y / T));
  const put = (x: number, y: number, c: number[]) => { if (x >= 0 && y >= 0 && x < W && y < H) img.data.set([c[0], c[1], c[2], 255], (y * W + x) * 4); };

  // raised ground: count cliff faces below in this column (raised grass is a little brighter)
  const tierCache = new Map<number, number>();
  const tier = (tx: number, ty: number) => {
    const key = ty * cols + tx;
    let v = tierCache.get(key);
    if (v === undefined) {
      v = 0;
      for (let k = 1; ty + k < rows; k++) { const kk = kindAt(tx, ty + k); if (kk === "cliff" && kindAt(tx, ty + k - 1) !== "cliff") v++; if (kk === "water") break; }
      tierCache.set(key, v);
    }
    return v;
  };
  /** Clean grass: mostly the base tone, broad lighter patches, small darker patches. */
  const grassAt = (x: number, y: number) => {
    const n = noise(x, y, 24 * f, seed) * 0.75 + noise(x, y, 9 * f, seed + 7) * 0.25;
    let i = n < 0.22 ? 1 : n < 0.7 ? 2 : 3;
    if (tier(Math.floor(x / T), Math.floor(y / T)) > 0 && i < 3 && noise(x, y, 12 * f, seed + 8) > 0.45) i++;
    return C.grass[i];
  };

  // ---- base pass --------------------------------------------------------------------------
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const tx = Math.floor(x / T), ty = Math.floor(y / T), lx = x % T, ly = y % T;
    const k = kindAt(tx, ty);
    const jitter = Math.round(noise(x, y, 4 * f, seed + 3) * 2 * f);
    // short crisp shadow cast by a cliff face directly above
    let cast = false;
    if (k !== "cliff" && k !== "water") for (let s = 1; s <= Math.round(3 * f); s++) if (kindPx(x, y - s) === "cliff" && kindPx(x, y - s + T) !== "cliff") { cast = true; break; }
    if (k === "grass") { put(x, y, cast ? C.castGrass : grassAt(x, y)); continue; }
    if (k === "cliff" && kindAt(tx, ty + 1) === "cliff" && kindAt(tx - 1, ty) !== "cliff" && kindAt(tx + 1, ty) !== "cliff") {
      // side edge of raised ground (seen from above): raised grass with a thin earth strip and outline on the low side
      const lowLeft = kindAt(tx - 1, ty) !== "cliff";
      const e = lowLeft ? lx : T - 1 - lx;
      const wob = noise(0, y, 4 * f, seed + 6) > 0.5 ? f : 0;
      if (e < f) put(x, y, C.earthLine);
      else if (e < 3 * f + wob) put(x, y, e < 2 * f ? C.earth[1] : C.earth[2]);
      else if (e < 4 * f + wob) put(x, y, C.earthLine);
      else put(x, y, C.grass[3]);
      continue;
    }
    if (k === "cliff") {
      // vertical earth face: grass lip with an outline on top, clean bands, dark outline at the bottom and the ends
      const top = kindAt(tx, ty - 1) !== "cliff";
      const bottom = kindAt(tx, ty + 1) !== "cliff";
      const lip = top ? Math.round(3 * f) + (noise(x, 0, 3 * f, seed + 4) > 0.55 ? Math.round(f) : 0) : 0;
      const leftEnd = kindAt(tx - 1, ty) !== "cliff", rightEnd = kindAt(tx + 1, ty) !== "cliff";
      if (ly < lip) { put(x, y, ly === lip - 1 ? C.earthLine : ly < f ? C.grass[3] : C.grass[2]); continue; }
      if ((bottom && ly >= T - f) || (leftEnd && lx < f) || (rightEnd && lx >= T - f)) { put(x, y, C.earthLine); continue; }
      const depth = (ly - lip) / Math.max(1, T - lip);
      let i = depth < 0.3 ? 3 : depth < 0.7 ? 2 : 1;
      if (rightEnd && lx >= T - 3 * f) i = Math.max(0, i - 1); // turned away from the light
      if (((y + Math.round(noise(x, y, 8 * f, seed + 12) * 2 * f)) % Math.round(6 * f)) === 0) i = Math.max(0, i - 1); // strata line
      put(x, y, C.earth[i]);
      continue;
    }
    if (k === "path") {
      const d = edgeDistance(kindAt, tx, ty, lx, ly, T, 6 * f);
      if (d < 0.5 * f + jitter * 0.5) { put(x, y, grassAt(x, y)); continue; } // irregular grass edge
      if (d < 1 * f + jitter * 0.5) { put(x, y, C.pathEdge); continue; } // thin darker rim
      const upOther = kindAt(tx, ty - 1) !== "path" && kindAt(tx, ty - 1) !== "water";
      if (cast || (upOther && ly < 2.5 * f && d < 3 * f)) { put(x, y, C.castPath); continue; } // grass lip shadow
      const n = noise(x, y, 10 * f, seed + 15);
      put(x, y, n > 0.7 ? C.path[2] : n < 0.22 ? C.path[0] : C.path[1]);
      continue;
    }
    // water
    const d = edgeDistance(kindAt, tx, ty, lx, ly, T, T * 0.6);
    if (d < 0.5 * f + jitter * 0.4) { put(x, y, grassAt(x, y)); continue; }
    const upOther = kindAt(tx, ty - 1) !== "water", downOther = kindAt(tx, ty + 1) !== "water";
    const bd = d - 0.5 * f - jitter * 0.4;
    if (bd < f) { put(x, y, C.waterLine); continue; } // thin teal outline all round
    const topNearest = upOther && ly + 0.5 <= d + 1.5 * f;
    if (topNearest && bd < 3 * f) { put(x, y, bd < 2 * f ? C.earth[2] : C.earth[1]); continue; } // far bank
    if (topNearest && bd < 4.5 * f) { put(x, y, C.water[0]); continue; } // bank shadow on the water
    if (downOther && bd < 2 * f && T - ly < 3 * f) { put(x, y, C.water[3]); continue; } // lit near shore
    put(x, y, bd < 3 * f ? C.water[2] : noise(x, y, 12 * f, seed + 5) > 0.68 ? C.water[0] : C.water[1]);
  }

  // ---- detail pass: tufts, flowers, pebbles, water glints (same density per tile at any resolution) ----
  for (let y = 2; y < H - 3; y++) for (let x = 2; x < W - 2; x++) {
    const k = kindPx(x, y), r = hash(x, y, seed + 21);
    if (k === "grass") {
      if (kindPx(x, y + 3) !== "grass" || kindPx(x + 2, y) !== "grass" || kindPx(x - 2, y) !== "grass" || kindPx(x, y - 3) !== "grass") continue;
      if (r < 0.012 / (f * f)) { // tuft: bright tips, darker base
        put(x - 1, y, C.tuftL); put(x + 1, y, C.tuftL); put(x - 1, y + 1, C.tuftD); put(x, y + 1, C.tuftD); put(x + 1, y + 1, C.tuftD);
      } else if (r > 1 - 0.0015 / (f * f)) { // tiny flower: 4 petals + centre
        const b = C.bloom[Math.floor(hash(x, y, seed + 22) * C.bloom.length)];
        put(x, y - 1, b); put(x - 1, y, b); put(x + 1, y, b); put(x, y + 1, b); put(x, y, C.bloom[1]);
      }
    } else if (k === "path" && r < 0.008 / (f * f)) {
      put(x, y, C.pebble[1]); put(x + 1, y, C.path[2]); put(x, y + 1, C.pebble[0]); put(x + 1, y + 1, C.pebble[0]);
    } else if (k === "water" && r < 0.006 / (f * f)) {
      put(x, y, C.water[4]); put(x + 1, y, C.water[3]); put(x - 1, y, C.water[3]);
    }
  }
  ctx.putImageData(img, 0, 0);
}
