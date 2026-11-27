/**
 * Procedural town ground, v2 (2026-11-27, after "too stiff: colour ramps, terrain, lighting").
 * - Hue-shifted ramps: shadows lean blue/teal, highlights lean yellow (no flat single greens).
 * - One light direction (top-left): edges facing the light get a bright lip, edges away get shade.
 * - Terrain: "cliff" tiles are the vertical face of raised ground (earth strata, grass lip on top,
 *   cast shadow onto the ground below); water has a visible bank, shallows and depth.
 * Painted per pixel for a whole map so transitions are soft; deterministic for a given map.
 */
export type GroundKind = "grass" | "path" | "water" | "cliff";

export const GROUND_COLORS = {
  grass: ["#2f6b55", "#4a8a52", "#6aa652", "#8cc25a", "#b5d86a"], // deep shade -> highlight (hue-shifted)
  tuftDark: "#3f7a4e",
  tuftLight: "#c8e27c",
  bloom: ["#f7a8c0", "#ffe08a", "#ffffff", "#b9a4f0"],
  path: ["#a9764e", "#c99a68", "#dcb27c", "#ecca94"], // shade, base-dark, base, light
  pebble: ["#8f6a52", "#f3dcb0"],
  water: ["#3b78ad", "#4b92c4", "#64b0d8", "#93d3ea", "#effbfd"], // deep, mid, shallow, light, foam
  earth: ["#4a2f2a", "#6b4232", "#8a5a3c", "#a97650"], // cliff and bank: dark -> light
} as const;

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
    path: G.path.map(rgb), pebble: G.pebble.map(rgb), water: G.water.map(rgb), earth: G.earth.map(rgb),
  };
  const kindPx = (x: number, y: number): GroundKind => kindAt(Math.floor(x / T), Math.floor(y / T));
  const put = (x: number, y: number, c: number[]) => { if (x >= 0 && y >= 0 && x < W && y < H) img.data.set([c[0], c[1], c[2], 255], (y * W + x) * 4); };

  /** Grass tone: large soft patches + fine variation; `shade` (0..2) darkens toward the blue-green end. */
  // raised ground (grass with a cliff face below it in the same column) catches more light
  const raised = (tx: number, ty: number) => { for (let k = 1; k <= 3; k++) { const kk = kindAt(tx, ty + k); if (kk === "cliff") return true; if (kk !== "grass") return false; } return false; };
  const grassAt = (x: number, y: number, shade = 0) => {
    const n = noise(x, y, 20 * f, seed) * 0.7 + noise(x, y, 7 * f, seed + 7) * 0.3;
    // dither only where two tones meet, so patches have soft but pixel-clean borders
    const d = (hash(x, y, seed + 9) - 0.5) * 0.05;
    let i = n + d < 0.24 ? 1 : n + d < 0.52 ? 2 : n + d < 0.84 ? 3 : 4;
    if (raised(Math.floor(x / T), Math.floor(y / T))) i += 1;
    i = Math.max(0, Math.min(4, i - shade));
    return C.grass[i];
  };

  // ---- base pass --------------------------------------------------------------------------
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const tx = Math.floor(x / T), ty = Math.floor(y / T), lx = x % T, ly = y % T;
    const k = kindAt(tx, ty);
    const jitter = noise(x, y, 3 * f, seed + 3) * 1.6 * f;
    // cast shadow from a cliff face above (light from the top-left)
    let cast = 0;
    if (k !== "cliff") for (let s = 1; s <= Math.round(5 * f); s++) if (kindPx(x - Math.round(s / 2), y - s) === "cliff") { cast = s <= 2 * f ? 2 : 1; break; }
    if (k === "grass") { put(x, y, grassAt(x, y, cast)); continue; }
    if (k === "cliff") {
      // vertical earth face: grass lip on top, strata, darker toward the bottom, shade on the right end
      const up = kindAt(tx, ty - 1) !== "cliff";
      const lip = up ? Math.round((2 + noise(x, 0, 3 * f, seed + 4) * 2) * f) : 0;
      if (ly < lip) { put(x, y, ly < lip - f ? C.grass[3] : C.grass[1]); continue; }
      const depth = (ly - lip) / (T - lip);
      let i = depth < 0.25 ? 3 : depth < 0.6 ? 2 : 1;
      if ((y + Math.round(noise(x, y, 6 * f, seed + 12) * 3 * f)) % Math.round(5 * f) === 0) i = Math.max(0, i - 1); // strata
      if (kindAt(tx + 1, ty) !== "cliff" && T - lx <= 2 * f) i = 0; // right end turns away from the light
      if (kindAt(tx - 1, ty) !== "cliff" && lx < f) i = 3;
      if (hash(x, y, seed + 13) < 0.03) i = Math.min(3, i + 1);
      put(x, y, C.earth[i]);
      continue;
    }
    const d = edgeDistance(kindAt, tx, ty, lx, ly, T, k === "water" ? T * 0.6 : 5 * f);
    const upOther = kindAt(tx, ty - 1) !== k, downOther = kindAt(tx, ty + 1) !== k;
    if (k === "path") {
      if (d < 0.7 * f + jitter) { put(x, y, grassAt(x, y)); continue; } // ragged grass edge
      // shade just inside the edge under the grass on the light side (top/left), lighter worn centre
      const nearTop = upOther && ly < 2.5 * f + jitter, nearLeft = kindAt(tx - 1, ty) !== k && lx < 2 * f + jitter;
      const n = noise(x, y, 9 * f, seed + 15);
      let c = n > 0.74 ? C.path[3] : n < 0.2 ? C.path[1] : C.path[2];
      if (nearTop || nearLeft || cast === 2) c = C.path[0];
      else if (d < 1.8 * f + jitter || cast === 1) c = C.path[1];
      put(x, y, c);
      // occasional grass patch growing in the path
      if (noise(x, y, 6 * f, seed + 16) > 0.93 && d > 3 * f && d < 5 * f) put(x, y, grassAt(x, y));
      continue;
    }
    // water: bank (earth) on the top edge seen from 3/4 view, then shadowed shallows, depth by distance
    const bankW = 3 * f;
    if (d < 0.6 * f + jitter * 0.4) { put(x, y, grassAt(x, y)); continue; }
    // the far (top) shore shows its earth bank; follows the rounded outline (d), not the tile edge
    const topIsNearest = upOther && ly + 0.5 <= d + 1.5 * f;
    const bd = d - 0.6 * f - jitter * 0.4;
    if (topIsNearest && bd < bankW) { put(x, y, bd < f ? C.earth[3] : bd < 2 * f ? C.earth[2] : C.earth[1]); continue; }
    let wi = d < 2 * f ? 3 : d < 4 * f ? 2 : noise(x, y, 8 * f, seed + 5) > 0.5 ? 1 : 0;
    if (topIsNearest && bd < bankW + 2 * f) wi = Math.max(0, wi - 2); // shadow under the bank
    if (downOther && T - ly < 1.5 * f) wi = 4; // foam on the near shore (lit)
    put(x, y, C.water[wi]);
  }

  // ---- detail pass: tufts with light/shade, pebbles, flowers, water glints ----------------------
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const k = kindPx(x, y), r = hash(x, y, seed + 21);
    if (k === "grass") {
      if (kindPx(x, y + 3) !== "grass" || kindPx(x + 2, y) !== "grass" || kindPx(x - 2, y) !== "grass" || kindPx(x, y - 3) !== "grass") continue;
      if (r < 0.014 / (f * f)) { // tuft (same density per tile at any resolution): two blades, lit tip, dark base
        put(x, y, C.tuftL); put(x - 1, y + 1, C.grass[3]); put(x + 1, y + 1, C.grass[3]); put(x, y + 1, C.tuftD); put(x - 1, y + 2, C.tuftD); put(x + 1, y + 2, C.tuftD);
      } else if (r > 1 - 0.003 / (f * f)) {
        const b = C.bloom[Math.floor(hash(x, y, seed + 22) * C.bloom.length)];
        put(x, y, b); put(x, y + 1, C.tuftD);
      }
    } else if (k === "path" && r < 0.01 / (f * f)) {
      put(x, y, C.pebble[1]); put(x + 1, y, C.path[3]); put(x, y + 1, C.pebble[0]); put(x + 1, y + 1, C.pebble[0]);
    } else if (k === "water" && r < 0.008 / (f * f)) {
      put(x, y, C.water[4]); put(x + 1, y, C.water[3]); put(x - 1, y, C.water[3]);
    }
  }
  ctx.putImageData(img, 0, 0);
}
