/**
 * Procedural town ground (§18 A: soft, bright, low contrast, no outlines).
 * Grass, dirt path and water are painted per pixel for a whole map, so edges between them are
 * soft and rounded without hand-drawn transition tiles. Deterministic: same map -> same pixels.
 */
export type GroundKind = "grass" | "path" | "water";

export const GROUND_COLORS = {
  grass: ["#a9d68c", "#a1cf83", "#b1dc95"], // base, darker blotch, lighter blotch
  tuft: "#93c477",
  bloom: ["#f6c9d6", "#fbe9a6", "#ffffff"],
  path: ["#e6caa0", "#dcbe92"], // base, speckle
  pathEdge: "#cfb486",
  water: ["#93cfe8", "#86c5e1"], // base, ripple
  waterRim: "#bfe5f3",
  sparkle: "#eef9fd",
} as const;

/** Small integer hash -> [0, 1). */
function hash(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise with cells of `s` pixels. */
function noise(x: number, y: number, s: number, seed: number): number {
  const gx = Math.floor(x / s), gy = Math.floor(y / s), fx = (x / s) - gx, fy = (y / s) - gy;
  const sm = (t: number) => t * t * (3 - 2 * t);
  const a = hash(gx, gy, seed), b = hash(gx + 1, gy, seed), c = hash(gx, gy + 1, seed), d = hash(gx + 1, gy + 1, seed);
  const u = sm(fx), v = sm(fy);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

/**
 * Distance (pixels) from a pixel inside a tile of kind `k` to the nearest other-kind area,
 * capped at `cap`. Outer corners are rounded (radius `cap`), inner corners too.
 */
function edgeDistance(kindAt: (tx: number, ty: number) => GroundKind, tx: number, ty: number, lx: number, ly: number, T: number, cap: number): number {
  const k = kindAt(tx, ty);
  const other = (dx: number, dy: number) => kindAt(tx + dx, ty + dy) !== k;
  const L = other(-1, 0), R = other(1, 0), U = other(0, -1), D = other(0, 1);
  const cx = lx + 0.5, cy = ly + 0.5;
  const dl = L ? cx : cap, dr = R ? T - cx : cap, du = U ? cy : cap, dd = D ? T - cy : cap;
  let d = Math.min(dl, dr, du, dd, cap);
  // outer corners: round them
  const corner = (ex: number, ey: number) => {
    if (ex < cap && ey < cap) d = Math.min(d, Math.max(0, cap - Math.hypot(cap - ex, cap - ey)));
  };
  if (L && U) corner(dl, du);
  if (R && U) corner(dr, du);
  if (L && D) corner(dl, dd);
  if (R && D) corner(dr, dd);
  // inner corners (diagonal neighbour differs, both sides same)
  const inner = (sx: number, sy: number, ex: number, ey: number) => { if (!other(sx, 0) && !other(0, sy) && other(sx, sy)) d = Math.min(d, Math.hypot(ex, ey)); };
  inner(-1, -1, cx, cy); inner(1, -1, T - cx, cy); inner(-1, 1, cx, T - cy); inner(1, 1, T - cx, T - cy);
  return d;
}

/** Paint the ground for a `cols` x `rows` tile map onto a canvas of cols*T x rows*T pixels. */
export function paintGround(ctx: CanvasRenderingContext2D, cols: number, rows: number, kindOf: (tx: number, ty: number) => GroundKind, T = 16, seed = 1): void {
  const kindAt = (tx: number, ty: number): GroundKind => kindOf(Math.max(0, Math.min(cols - 1, tx)), Math.max(0, Math.min(rows - 1, ty)));
  const W = cols * T, H = rows * T;
  const img = ctx.createImageData(W, H);
  const rgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const C = {
    grass: GROUND_COLORS.grass.map(rgb), tuft: rgb(GROUND_COLORS.tuft), bloom: GROUND_COLORS.bloom.map(rgb),
    path: GROUND_COLORS.path.map(rgb), pathEdge: rgb(GROUND_COLORS.pathEdge),
    water: GROUND_COLORS.water.map(rgb), rim: rgb(GROUND_COLORS.waterRim), sparkle: rgb(GROUND_COLORS.sparkle),
  };
  const grassAt = (x: number, y: number) => {
    const n = noise(x, y, 7, seed) * 0.7 + noise(x, y, 3, seed + 7) * 0.3;
    return n < 0.36 ? C.grass[1] : n > 0.66 ? C.grass[2] : C.grass[0];
  };
  const put = (x: number, y: number, c: number[]) => img.data.set([c[0], c[1], c[2], 255], (y * W + x) * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const tx = Math.floor(x / T), ty = Math.floor(y / T), lx = x % T, ly = y % T;
    const k = kindAt(tx, ty);
    if (k === "grass") { put(x, y, grassAt(x, y)); continue; }
    const jitter = noise(x, y, 3, seed + 3) * 1.4;
    const d = edgeDistance(kindAt, tx, ty, lx, ly, T, 4);
    if (k === "path") {
      if (d < 0.6 + jitter) put(x, y, grassAt(x, y));
      else if (d < 1.6 + jitter) put(x, y, C.pathEdge);
      else put(x, y, hash(x, y, seed + 11) < 0.05 ? C.path[1] : C.path[0]);
    } else {
      if (d < 0.5 + jitter * 0.5) put(x, y, grassAt(x, y));
      else if (d < 1.8 + jitter * 0.5) put(x, y, C.rim);
      else put(x, y, noise(x * 0.5, y * 2, 3, seed + 5) > 0.72 ? C.water[1] : C.water[0]);
    }
  }
  // details on top: grass tufts and tiny blooms (only on grass well away from other kinds), water sparkles
  const ctxPut = (x: number, y: number, c: number[]) => { if (x >= 0 && y >= 0 && x < W && y < H) put(x, y, c); };
  for (let y = 1; y < H - 2; y++) for (let x = 1; x < W - 1; x++) {
    const tx = Math.floor(x / T), ty = Math.floor(y / T), k = kindAt(tx, ty);
    const r = hash(x, y, seed + 21);
    if (k === "grass" && edgeDistance((a, b) => (kindAt(a, b) === "grass" ? "grass" : "path"), tx, ty, x % T, y % T, T, 4) >= 3) {
      if (r < 0.012) { ctxPut(x, y, C.tuft); ctxPut(x, y + 1, C.tuft); ctxPut(x + 1, y + 1, C.tuft); }
      else if (r > 0.9975) ctxPut(x, y, C.bloom[Math.floor(hash(x, y, seed + 22) * 3)]);
    } else if (k === "water" && r < 0.006 && edgeDistance(kindAt, tx, ty, x % T, y % T, T, 4) >= 3) {
      ctxPut(x, y, C.sparkle); ctxPut(x + 1, y, C.sparkle);
    }
  }
  ctx.putImageData(img, 0, 0);
}
