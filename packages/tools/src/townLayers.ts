/**
 * Town layers (小黑 2026-11-30: "每個物件切出來"; walking on the tree, not getting close to things, sway looked like an
 * overlay): cuts every object of the town picture into its own layer and works out where feet can go.
 *   npx tsx packages/tools/src/townLayers.ts [town-d]
 * Reads art-source/scenes/<name>.png (left as it is), <name>.walk.json (the hand-painted walk area, 28.7-px cells) and
 * <name>.objects.json:
 *   objects: still things that cover a character standing behind them (fences, stall, board, lamp, bench, trunk).
 *            Their pixels inside the polygon, minus floor colours near the outline ("ground": "all" = everywhere).
 *   sway:    things that move on their own layer (tree crowns, reeds, bushes). cut "all" = every pixel in the polygon
 *            (minus `hold` objects), "outlined" = pixels inside dark outlines. The picture under them is filled in
 *            from the surrounding ground, so a moving leaf never uncovers a copy of itself.
 *   walk:    block = where feet cannot go (trunks, posts, walls, bushes); add = extra walkable ground.
 * Writes to packages/client/public/assets/scenes/:
 *   <name>.base.webp    the picture with the moving layers taken out (ground filled in)
 *   <name>.layers.webp  every layer, packed (transparent outside the object)
 *   <name>.layers.json  where each layer goes, its depth (front/back line) and how it sways
 *   <name>.walkfine.json  4-px walk mask (feet), used by the client for movement
 * and packages/shared/src/townGrid.ts (the server's 28.7-px cells: walkable when enough of the fine mask is).
 * Debug pictures go to docs/screenshots/layers-*.png.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readPng, writePng } from "./png.js";
import type { Image } from "./sprite.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = `${ROOT}art-source/scenes/`;
const OUT = `${ROOT}packages/client/public/assets/scenes/`;
/** Fine walk cell (picture px). */
export const FINE = 4;

type Pt = [number, number];
interface StaticObj { name: string; poly: Pt[]; cut?: "notfloor"; wood?: boolean; ground?: "edge" | "all"; base?: number }
interface SwayObj { name: string; poly: Pt[]; cut: "all" | "outlined" | "blades" | "texture"; hold?: string[]; nostone?: boolean; solid?: boolean; texture?: number; base: number; amp: number; span: number; phase: number }
interface ObjectsFile { objects: StaticObj[]; sway?: SwayObj[]; walk?: { block?: Pt[][]; add?: Pt[][] } }
export interface LayerEntry { name: string; kind: "static" | "sway"; x: number; y: number; w: number; h: number; fx: number; fy: number; base?: number; amp?: number; span?: number; phase?: number }

function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx / 255];
}
/** Floor colours: grass, light dirt (same test as the client's object cut). */
function isGround(r: number, g: number, b: number): boolean {
  const [h, s, v] = hsv(r, g, b);
  if (h >= 45 && h <= 160 && s > 0.2) return true;
  if (h >= 28 && h < 45 && s > 0.22 && v > 0.6) return true;
  return false;
}
/** Path stones: light and greyish. */
function isStone(r: number, g: number, b: number): boolean { const [, s, v] = hsv(r, g, b); return s < 0.26 && v > 0.55; }
/** The pond (soft mint teal). */
function isWater(r: number, g: number, b: number): boolean { const [h, s, v] = hsv(r, g, b); return h >= 130 && h <= 200 && s > 0.12 && s < 0.6 && v > 0.5; }
const isDark = (r: number, g: number, b: number) => Math.max(r, g, b) < 72;

/** Polygon -> pixel mask (even-odd, pixel centres). */
function polyMask(poly: Pt[], W: number, H: number): Uint8Array {
  const m = new Uint8Array(W * H);
  const ys = poly.map((p) => p[1]);
  const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)));
  for (let y = y0; y <= y1; y++) {
    const cy = y + 0.5, xs: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
      if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) xs.push(ax + ((cy - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(W - 1, Math.floor(xs[k + 1] - 0.5)); x++) m[y * W + x] = 1;
    }
  }
  return m;
}

/**
 * Pixels inside dark outlines: outline pixels (gaps of one pixel closed) are walls; flood the polygon from its edge
 * through the rest; whatever the flood cannot reach is inside an outline (a reed, a bush, a fence post).
 */
function outlinedCut(pm: Uint8Array, W: number, H: number, rgb: (i: number) => [number, number, number]): Uint8Array {
  const wall = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (pm[i] && isDark(...rgb(i))) wall[i] = 1;
  const closed = wall.slice();
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (!wall[i] && pm[i] && ((wall[i - 1] && wall[i + 1]) || (wall[i - W] && wall[i + W]) || (wall[i - 1 - W] && wall[i + 1 + W]) || (wall[i + 1 - W] && wall[i - 1 + W]))) closed[i] = 1;
  }
  const seen = new Uint8Array(W * H), q: number[] = [];
  for (let i = 0; i < W * H; i++) {
    if (!pm[i] || closed[i]) continue;
    const x = i % W, y = (i / W) | 0;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || !pm[i - 1] || !pm[i + 1] || !pm[i - W] || !pm[i + W]) { seen[i] = 1; q.push(i); }
  }
  while (q.length) {
    const i = q.pop()!;
    for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < W * H && pm[j] && !closed[j] && !seen[j]) { seen[j] = 1; q.push(j); }
  }
  const m = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (pm[i] && (closed[i] || !seen[i])) m[i] = 1;
  return m;
}

/** Remove connected pieces smaller than `min` pixels (a lone dark stone edge is not a reed). */
function dropSmall(m: Uint8Array, W: number, H: number, min: number): void {
  const lab = new Int32Array(W * H).fill(-1), sizes: number[] = [];
  for (let i = 0; i < W * H; i++) {
    if (!m[i] || lab[i] >= 0) continue;
    const id = sizes.length, st = [i];
    lab[i] = id; let n = 0;
    while (st.length) { const k = st.pop()!; n++; for (const j of [k - 1, k + 1, k - W, k + W]) if (j >= 0 && j < W * H && m[j] && lab[j] < 0) { lab[j] = id; st.push(j); } }
    sizes.push(n);
  }
  for (let i = 0; i < W * H; i++) if (m[i] && sizes[lab[i]] < min) m[i] = 0;
}

function bbox(m: Uint8Array, W: number, H: number): { x: number; y: number; w: number; h: number } | null {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

export function build(name = "town-d"): string {
  const img = readPng(`${SRC}${name}.png`), W = img.width, H = img.height, px = img.data;
  const rgb = (i: number): [number, number, number] => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
  const file = JSON.parse(readFileSync(`${SRC}${name}.objects.json`, "utf8")) as ObjectsFile;
  const polys = new Map<string, Uint8Array>();
  for (const o of [...file.objects, ...(file.sway ?? [])]) polys.set(o.name, polyMask(o.poly, W, H));

  // ---- layers ---------------------------------------------------------------------------------------------------
  const layers: { e: Omit<LayerEntry, "fx" | "fy">; mask: Uint8Array }[] = [];
  const swayCut = new Uint8Array(W * H);
  for (const o of file.objects) {
    const pm = polys.get(o.name)!;
    let m: Uint8Array;
    if (o.cut === "notfloor") {
      // fences, a trunk: every pixel that is not floor (grass, dirt, path stone); small floor-coloured holes inside
      // the wood (a highlight) are kept
      m = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) if (pm[i] && (isDark(...rgb(i)) || !(isGround(...rgb(i)) || isStone(...rgb(i))))) m[i] = 1;
      const hole = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) if (pm[i] && !m[i]) hole[i] = 1;
      const big = hole.slice();
      dropSmall(big, W, H, 12);
      for (let i = 0; i < W * H; i++) if (hole[i] && !big[i]) m[i] = 1;
      // dark pixels belong to the object only next to its wood (a grass blade's outline is not the fence's)
      if (o.wood) {
        const wood = (i: number) => { const [h, sat, v] = hsv(...rgb(i)); return h >= 5 && h <= 40 && sat > 0.3 && v > 0.25 && v < 0.85; };
        const keep = m.slice();
        for (let i = 0; i < W * H; i++) {
          if (!m[i] || !isDark(...rgb(i))) continue;
          let ok = false;
          const x = i % W;
          for (let dy = -2; dy <= 2 && !ok; dy++) for (let dx = -2; dx <= 2; dx++) { const j = i + dy * W + dx; if (j >= 0 && j < W * H && Math.abs((j % W) - x) <= 2 && wood(j)) { ok = true; break; } }
          if (!ok) keep[i] = 0;
        }
        m.set(keep);
      }
    } else {
      m = new Uint8Array(W * H);
      const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && pm[y * W + x] === 1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!pm[i]) continue;
        let near = o.ground === "all";
        for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3; dx++) if (!inside(x + dx, y + dy)) { near = true; break; }
        if (near && isGround(...rgb(i))) continue;
        m[i] = 1;
      }
    }
    // drop lone specks (a blade of grass between fence posts)
    for (let pass = 0; pass < 2; pass++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (m[i] && m[i - 1] + m[i + 1] + m[i - W] + m[i + W] <= 1) m[i] = 0;
    }
    dropSmall(m, W, H, 30);
    const b = bbox(m, W, H);
    if (b) layers.push({ e: { name: o.name, kind: "static", ...b, ...(o.base ? { base: o.base } : {}) }, mask: m });
  }
  for (const o of file.sway ?? []) {
    const pm = polys.get(o.name)!, m = new Uint8Array(W * H);
    // hold = other objects stay out: a still object by its cut shape (a fence's rails, not the grass between them),
    // anything else by its polygon
    const holdMasks = (o.hold ?? []).map((n) => layers.find((l) => l.e.name === n && l.e.kind === "static")?.mask ?? polys.get(n)).filter(Boolean) as Uint8Array[];
    const held = (i: number) => holdMasks.some((m) => m[i]);
    if (o.cut === "all") {
      for (let i = 0; i < W * H; i++) if (pm[i] && !held(i) && !(o.nostone && isStone(...rgb(i)))) m[i] = 1;
      if (o.nostone) dropSmall(m, W, H, 40);
    } else if (o.cut === "texture") {
      // tall grass and leafy clumps: busy texture (strokes, light and dark), not the flat lawn around them; a held
      // fence (grown by 2 px, outline included) stays put
      const near = new Uint8Array(W * H);
      for (const hm of holdMasks) for (let i = 0; i < W * H; i++) if (hm[i]) { const x = i % W; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const j = i + dy * W + dx; if (j >= 0 && j < W * H && Math.abs((j % W) - x) <= 2) near[j] = 1; } }
      const lum = (i: number) => { const [r, g, b] = rgb(i); return (r + g + b) / 3; };
      // the pond and its edge stay put
      const water = (i: number) => { const x = i % W; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const j = i + dy * W + dx; if (j >= 0 && j < W * H && Math.abs((j % W) - x) <= 3 && isWater(...rgb(j))) return true; } return false; };
      const R = 3, T = o.texture ?? 14;
      for (let y = R; y < H - R; y++) for (let x = R; x < W - R; x++) {
        const i = y * W + x;
        if (!pm[i] || near[i] || water(i)) continue;
        let sum = 0, sq = 0, n = 0;
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const v = lum(i + dy * W + dx); sum += v; sq += v * v; n++; }
        const sd = Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2));
        if (sd > T) m[i] = 1;
      }
      // fill small gaps inside a clump, then drop specks
      for (let pass = 0; pass < 2; pass++) {
        const prev = m.slice();
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!prev[i] && pm[i] && !near[i] && !water(i) && prev[i - 1] + prev[i + 1] + prev[i - W] + prev[i + W] >= 3) m[i] = 1; }
      }
      dropSmall(m, W, H, 60);
    } else if (o.cut === "blades") {
      // grass blades only (小黑 2026-12-01: the lawn and the fence moved with the grass): thin dark outline strokes
      // (not dark blobs of shade) and the narrow fill between two strokes; the lawn and anything held (a fence, grown
      // by 2 px so its outline stays too) stay in the picture
      const near = new Uint8Array(W * H);
      for (const hm of holdMasks) for (let i = 0; i < W * H; i++) if (hm[i]) { const x = i % W; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const j = i + dy * W + dx; if (j >= 0 && j < W * H && Math.abs((j % W) - x) <= 2) near[j] = 1; } }
      const dk = (i: number) => Math.max(...rgb(i)) < 80;
      const line = new Uint8Array(W * H);
      for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
        const i = y * W + x;
        if (!pm[i] || near[i] || !dk(i)) continue;
        let n = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dk(i + dy * W + dx)) n++;
        if (n <= 13) line[i] = 1;
      }
      for (let y = 0; y < H; y++) for (let x = 3; x < W - 3; x++) {
        const i = y * W + x;
        if (!pm[i] || near[i]) continue;
        if (line[i]) { m[i] = 1; continue; }
        let l = false, r = false;
        for (let k = 1; k <= 3; k++) { if (line[i - k]) l = true; if (line[i + k]) r = true; }
        if (l && r) m[i] = 1;
      }
      dropSmall(m, W, H, 15);
    } else {
      const c = outlinedCut(pm, W, H, rgb);
      for (let i = 0; i < W * H; i++) if (c[i] && !held(i)) m[i] = 1;
      dropSmall(m, W, H, 40);
    }
    for (let i = 0; i < W * H; i++) if (m[i]) swayCut[i] = 1;
    const b = bbox(m, W, H);
    if (b) layers.push({ e: { name: o.name, kind: "sway", ...b, base: o.base, amp: o.amp, span: o.span, phase: o.phase }, mask: m });
  }

  // ---- base picture: the moving layers taken out, filled from the nearest picture pixel around them ------------
  const base: Image = { width: W, height: H, data: Uint8Array.from(px) };
  {
    const src = new Int32Array(W * H).fill(-1), q: number[] = [];
    for (let i = 0; i < W * H; i++) if (!swayCut[i]) { src[i] = i; }
    // seeds: picture pixels next to a cut pixel
    const queued = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) if (swayCut[i]) for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < W * H && !swayCut[j] && !queued[j]) { queued[j] = 1; q.push(j); }
    let head = 0;
    while (head < q.length) {
      const i = q[head++];
      const x = i % W;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && src[j] < 0) { src[j] = src[i]; q.push(j); }
    }
    for (let i = 0; i < W * H; i++) if (swayCut[i] && src[i] >= 0) for (let c = 0; c < 4; c++) base.data[i * 4 + c] = px[src[i] * 4 + c];
  }

  // ---- pack layers (shelves) ------------------------------------------------------------------------------------
  const order = layers.map((_, i) => i).sort((a, b) => layers[b].e.h - layers[a].e.h);
  const AW = 2048, pos: { fx: number; fy: number }[] = [];
  let sx = 0, sy = 0, shelf = 0;
  for (const k of order) {
    const { w, h } = layers[k].e;
    if (sx + w > AW) { sx = 0; sy += shelf + 1; shelf = 0; }
    pos[k] = { fx: sx, fy: sy };
    sx += w + 1; shelf = Math.max(shelf, h);
  }
  const AH = sy + shelf;
  const atlas: Image = { width: AW, height: AH, data: new Uint8Array(AW * AH * 4) };
  layers.forEach((L, k) => {
    const { x, y, w, h } = L.e, { fx, fy } = pos[k];
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const i = (y + yy) * W + x + xx;
      if (!L.mask[i]) continue;
      const o = ((fy + yy) * AW + fx + xx) * 4;
      atlas.data[o] = px[i * 4]; atlas.data[o + 1] = px[i * 4 + 1]; atlas.data[o + 2] = px[i * 4 + 2]; atlas.data[o + 3] = 255;
    }
  });
  const entries: LayerEntry[] = layers.map((L, k) => ({ ...L.e, ...pos[k] }));

  // ---- walk mask -------------------------------------------------------------------------------------------------
  const walk = JSON.parse(readFileSync(`${SRC}${name}.walk.json`, "utf8")) as { cols: number; rows: number; cells: string[] };
  const CELL = W / walk.cols;
  const coarse = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < walk.cols && cy < walk.rows && walk.cells[cy][cx] === "1";
  const block = new Uint8Array(W * H), add = new Uint8Array(W * H);
  for (const p of file.walk?.block ?? []) { const m = polyMask(p, W, H); for (let i = 0; i < W * H; i++) if (m[i]) block[i] = 1; }
  for (const p of file.walk?.add ?? []) { const m = polyMask(p, W, H); for (let i = 0; i < W * H; i++) if (m[i]) add[i] = 1; }
  // solid moving layers (tree crowns, bushes): never walkable, with a 2-px margin (小黑 2026-12-01: "我還是走在樹上")
  for (const L of layers) {
    if (L.e.kind !== "sway" || !(file.sway ?? []).find((o) => o.name === L.e.name)?.solid) continue;
    for (let y = L.e.y; y < L.e.y + L.e.h; y++) for (let x = L.e.x; x < L.e.x + L.e.w; x++) {
      if (!L.mask[y * W + x]) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) block[yy * W + xx] = 1; }
    }
  }
  // the pond: water colour, closed by 2 px so the dark ripple lines and lily pads inside count as water too
  const water = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (isWater(...rgb(i))) water[i] = 1;
  for (let pass = 0; pass < 3; pass++) {
    const prev = water.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (prev[i]) continue;
      const n = prev[i - 1] + prev[i + 1] + prev[i - W] + prev[i + W];
      if (n >= 2 && !isGround(...rgb(i)) || n >= 3) water[i] = 1;
    }
  }
  const pw = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    let ok = false;
    if (coarse(cx, cy)) ok = true;
    else {
      // the ring of cells around the painted walk area: walkable where the picture shows floor
      let ring = false;
      for (let dy = -1; dy <= 1 && !ring; dy++) for (let dx = -1; dx <= 1; dx++) if (coarse(cx + dx, cy + dy)) { ring = true; break; }
      const c = rgb(i);
      ok = ring && !isWater(...c) && !isDark(...c) && (isGround(...c) || isStone(...c));
    }
    if (add[i]) ok = true;
    if (block[i]) ok = false;
    // water is never ground, inside the painted walk area too (小黑 2026-12-01: "我不應該能走在水池上")
    if (water[i]) ok = false;
    pw[i] = ok ? 1 : 0;
  }
  const FC = Math.ceil(W / FINE), FR = Math.ceil(H / FINE);
  let fine: Uint8Array = new Uint8Array(FC * FR);
  for (let fy = 0; fy < FR; fy++) for (let fx = 0; fx < FC; fx++) {
    let n = 0, t = 0;
    for (let y = fy * FINE; y < Math.min(H, fy * FINE + FINE); y++) for (let x = fx * FINE; x < Math.min(W, fx * FINE + FINE); x++) { t++; n += pw[y * W + x]; }
    // inside the painted walk area a cell is walkable unless blocked; in the ring it needs mostly floor
    const cx = Math.floor((fx * FINE + FINE / 2) / CELL), cy = Math.floor((fy * FINE + FINE / 2) / CELL);
    fine[fy * FC + fx] = n >= t * (coarse(cx, cy) ? 0.5 : 0.75) ? 1 : 0;
  }
  // smooth: close small holes, then open (no 1-cell spikes), keep only what connects to the plaza
  const morph = (g: Uint8Array, grow: boolean) => {
    const o = g.slice();
    for (let y = 0; y < FR; y++) for (let x = 0; x < FC; x++) {
      let any = false, all = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, v = nx >= 0 && ny >= 0 && nx < FC && ny < FR ? g[ny * FC + nx] : 0;
        if (v) any = true; else all = false;
      }
      if (grow && any && !g[y * FC + x]) {
        // only fill a hole, never grow into blocked ground
        const cxp = x * FINE + FINE / 2, cyp = y * FINE + FINE / 2;
        if (!block[Math.floor(cyp) * W + Math.floor(cxp)]) o[y * FC + x] = 1;
      }
      if (!grow && !all && g[y * FC + x]) o[y * FC + x] = 0;
    }
    return o;
  };
  // close = grow then shrink; open = shrink then grow
  const holes = morph(morph(fine, true), false);
  for (let i = 0; i < fine.length; i++) if (holes[i] && !fine[i]) {
    // a filled hole stays only if it was surrounded (closing), which `holes` is
    fine[i] = 1;
  }
  { const opened = morph(morph(fine, false), true); for (let i = 0; i < fine.length; i++) fine[i] = opened[i] && fine[i] ? 1 : 0; }
  {
    const spawn = { x: Math.floor((25.5 * CELL) / FINE), y: Math.floor((15.85 * CELL) / FINE) };
    const keep = new Uint8Array(FC * FR), st = [spawn.y * FC + spawn.x];
    if (!fine[st[0]]) throw new Error("plaza spawn is not walkable");
    keep[st[0]] = 1;
    while (st.length) {
      const k = st.pop()!, x = k % FC;
      for (const j of [x > 0 ? k - 1 : -1, x < FC - 1 ? k + 1 : -1, k - FC, k + FC]) if (j >= 0 && j < FC * FR && fine[j] && !keep[j]) { keep[j] = 1; st.push(j); }
    }
    fine = keep;
  }
  // feet fit with their centre in fine cell (fx, fy): the client's feet box (10 x 4 px) on walkable cells
  const fOk = (x: number, y: number) => x >= 0 && y >= 0 && x < FC && y < FR && fine[y * FC + x] === 1;
  const feetFit = (fx: number, fy: number) => fOk(fx - 1, fy) && fOk(fx, fy) && fOk(fx + 1, fy) && fOk(fx - 1, fy - 1) && fOk(fx, fy - 1) && fOk(fx + 1, fy - 1);
  // server cells: walkable when feet fit at 3 or more places in it
  const cells: string[] = [];
  for (let cy = 0; cy < walk.rows; cy++) {
    let row = "";
    for (let cx = 0; cx < walk.cols; cx++) {
      let n = 0;
      for (let fy = Math.floor((cy * CELL) / FINE); fy < Math.ceil(((cy + 1) * CELL) / FINE); fy++) for (let fx = Math.floor((cx * CELL) / FINE); fx < Math.ceil(((cx + 1) * CELL) / FINE); fx++) {
        const ccx = (fx + 0.5) * FINE, ccy = (fy + 0.5) * FINE;
        if (ccx >= cx * CELL && ccx < (cx + 1) * CELL && ccy >= cy * CELL && ccy < (cy + 1) * CELL && feetFit(fx, fy)) n++;
      }
      row += n >= 3 ? "1" : "0";
    }
    cells.push(row);
  }

  // ---- write ---------------------------------------------------------------------------------------------------------
  mkdirSync(OUT, { recursive: true });
  // lossless webp (about half the size of png) like the other scene pictures (needs cwebp: brew install webp)
  for (const [file, im] of [[`${name}.base`, base], [`${name}.layers`, atlas]] as const) {
    writePng(`${OUT}${file}.png`, im);
    execFileSync("cwebp", ["-quiet", "-lossless", "-z", "9", "-mt", `${OUT}${file}.png`, "-o", `${OUT}${file}.webp`]);
    rmSync(`${OUT}${file}.png`);
  }
  writeFileSync(`${OUT}${name}.layers.json`, JSON.stringify({ base: `scenes/${name}.base.webp`, atlas: `scenes/${name}.layers.webp`, layers: entries }) + "\n");
  const rows: string[] = [];
  for (let y = 0; y < FR; y++) { let r = ""; for (let x = 0; x < FC; x++) r += fine[y * FC + x] ? "1" : "0"; rows.push(r); }
  writeFileSync(`${OUT}${name}.walkfine.json`, JSON.stringify({ cell: FINE, cols: FC, rows: FR, cells: rows }) + "\n");
  // the server's cells: chapter 1's lobby (town-d) is TOWN_GRID; another chapter's lobby gets its own file
  // (packages/shared/src/lobbyGrids/<name>.ts, wired into LOBBIES in lobby.ts) so it never overwrites the town's
  if (name !== "town-d") {
    mkdirSync(`${ROOT}packages/shared/src/lobbyGrids`, { recursive: true });
    const id = name.replace(/[^a-zA-Z0-9]+(.)/g, (_, c: string) => c.toUpperCase());
    writeFileSync(`${ROOT}packages/shared/src/lobbyGrids/${name}.ts`, `// Generated by packages/tools/src/townLayers.ts from art-source/scenes/${name}.walk.json + ${name}.objects.json. Do not edit by hand.
/** Walkable 28.7-px cells of the ${name} lobby ("1" = walkable). */
export const GRID_${id.toUpperCase()}: readonly string[] = [
${cells.map((r) => `  "${r}",`).join("\n")}
];
`);
  } else writeFileSync(`${ROOT}packages/shared/src/townGrid.ts`, `// Generated by packages/tools/src/townLayers.ts from art-source/scenes/${name}.walk.json + ${name}.objects.json
// (the fine walk mask, summed up per 28.7-px cell). Do not edit by hand.
/** Walkable cells of the town backdrop ("1" = walkable), one string per row. */
export const TOWN_GRID: readonly string[] = [
${cells.map((r) => `  "${r}",`).join("\n")}
];
`);

  // ---- debug pictures ------------------------------------------------------------------------------------------------
  const dbg: Image = { width: W, height: H, data: Uint8Array.from(px) };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, f = fine[Math.floor(y / FINE) * FC + Math.floor(x / FINE)];
    if (f) { dbg.data[i] = (dbg.data[i] * 0.55) | 0; dbg.data[i + 1] = (dbg.data[i + 1] * 0.55 + 60) | 0; dbg.data[i + 2] = (dbg.data[i + 2] * 0.55 + 110) | 0; }
  }
  for (const L of layers) {
    const col = L.e.kind === "sway" ? [255, 220, 0] : [255, 40, 200];
    for (let y = L.e.y; y < L.e.y + L.e.h; y++) for (let x = L.e.x; x < L.e.x + L.e.w; x++) {
      const i = y * W + x;
      if (!L.mask[i]) continue;
      const edge = !L.mask[i - 1] || !L.mask[i + 1] || !L.mask[i - W] || !L.mask[i + W];
      if (edge) { dbg.data[i * 4] = col[0]; dbg.data[i * 4 + 1] = col[1]; dbg.data[i * 4 + 2] = col[2]; }
    }
  }
  mkdirSync(`${ROOT}docs/screenshots`, { recursive: true });
  writePng(`${ROOT}docs/screenshots/layers-walk-and-outlines.png`, dbg);
  writePng(`${ROOT}docs/screenshots/layers-base.png`, base);
  const walkable = cells.join("").split("1").length - 1;
  return `${name}: ${layers.length} layers (${layers.filter((l) => l.e.kind === "sway").length} moving), atlas ${AW}x${AH}, fine walk ${FC}x${FR}, ${walkable} server cells walkable`;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(build(process.argv[2] ?? "town-d"));
