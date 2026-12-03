/**
 * Light and shadow over the painted town (小黑 2026-12-02: "現在的地圖感覺也只有像素，沒有光影"; art direction:
 * keep the painting, the game draws a lighting layer that agrees with its painted light from the upper left).
 *  - cast shadows: every cut object (layers) and the two houses throws its silhouette onto the ground along the sun
 *    vector of the time of day (long at dawn / dusk, short by day, none at night); the big tree's shadow is dappled;
 *  - contact shadows: a dark band where objects and walls meet the ground;
 *  - lamp light pool on the ground at dusk / night.
 * Pixel rules: picture resolution, snapped to the 2-px art grid, two steps only (solid core + checker-dithered edge),
 * never smooth gradients; shadows never stack (the darker wins); never over a house.
 */
import Phaser from "phaser";
import type { LayersFile } from "./townLayers";

type Phase = "dawn" | "day" | "dusk" | "night";
type Pt = [number, number];

/** Shadow vector per px of height, colour, opacity per phase (art direction 2026-12-02). */
const SUN: Record<Phase, { v: Pt; color: number; alpha: number }> = {
  // the sun goes round (小黑 2026-12-02: the change over the day must be obvious): morning light from the right
  // (shadows to the left), noon from above (short shadows at the feet), evening from the left (shadows to the right)
  // (review 2026-12-02: the cold blue dawn shade read as a blue filter over the board; warm purple-brown, ~1/3 lighter)
  dawn: { v: [-1.15, 0.3], color: 0x4a3644, alpha: 0.27 },
  day: { v: [0.08, 0.32], color: 0x3a2e4a, alpha: 0.38 },
  dusk: { v: [1.2, 0.35], color: 0x4a2a3a, alpha: 0.38 },
  night: { v: [0.25, 0.15], color: 0x1a2040, alpha: 0.12 },
};
const MAX_LEN = 190;

/**
 * Houses (not cut into layers): outline, wall-foot line (contact shadow), the columns that cast (the side wall away
 * from the light; the painted fronts are lit), height, and the lowest y the shadow may reach (a fence line).
 */
const HOUSES: Record<string, { poly: Pt[]; foot: [Pt, Pt]; cast: [number, number]; h: number; maxY: number }[]> = {
  "town-d": [
    { poly: [[0, 30], [80, 26], [245, 108], [312, 205], [312, 374], [0, 384]], foot: [[10, 372], [306, 372]], cast: [282, 312], h: 230, maxY: 400 },
    { poly: [[355, 0], [700, 0], [706, 105], [696, 228], [392, 228], [372, 110]], foot: [[395, 222], [692, 222]], cast: [640, 706], h: 200, maxY: 290 },
  ],
};
const HOUSE_LEN = 120;
/** Window panes (x, y, w, h): lit warm from dusk (art direction P1). */
const WINDOWS: Record<string, [number, number, number, number][]> = {
  "town-d": [[214, 170, 18, 30], [78, 292, 20, 32], [168, 306, 18, 28], [576, 62, 28, 30], [436, 120, 28, 32]],
};
/** Lamp bases (ground light pool at night). */
const LAMPS: Record<string, Pt[]> = { "town-d": [[905, 334]] };
/** Layers that cast no shadow (flat ground cover) or whose base is the given line instead of their lowest pixels. */
const NO_SHADOW = /grass|flower bed|undergrowth|reeds|bush|behind the left house/;

function blendSun(w: Record<Phase, number>): { v: Pt; color: number; alpha: number } {
  const tot = Math.max(1e-6, w.dawn + w.day + w.dusk + w.night);
  let vx = 0, vy = 0, a = 0, r = 0, g = 0, b = 0;
  for (const p of ["dawn", "day", "dusk", "night"] as Phase[]) {
    const k = w[p] / tot, s = SUN[p];
    vx += s.v[0] * k; vy += s.v[1] * k; a += s.alpha * k;
    r += ((s.color >> 16) & 255) * k; g += ((s.color >> 8) & 255) * k; b += (s.color & 255) * k;
  }
  return { v: [vx, vy], alpha: a, color: (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b) };
}

function polyMask(poly: Pt[], W: number, H: number): Uint8Array {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.beginPath(); poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
  const d = g.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  return m;
}

/**
 * Build the shadow layer for these time-of-day weights. Returns a canvas (picture size) with the shadows, contact
 * shadows and lamp pool already coloured; draw it just above the ground.
 */
export function buildShade(name: string, file: LayersFile, atlas: HTMLImageElement | HTMLCanvasElement, W: number, H: number, w: Record<Phase, number>): HTMLCanvasElement {
  const sun = blendSun(w), [vx, vy] = sun.v;
  const night = w.night / Math.max(1e-6, w.dawn + w.day + w.dusk + w.night);
  // 0 = nothing, 1 = dithered edge, 2 = solid core (cast); contact shadow has its own two steps
  const cast = new Uint8Array(W * H), contact = new Uint8Array(W * H), thin = new Uint8Array(W * H), crownM = new Uint8Array(W * H);
  let target = cast;
  const put = (x: number, y: number) => {
    // snap to the 2-px art grid
    const gx = (Math.round(x) >> 1) << 1, gy = (Math.round(y) >> 1) << 1;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const xx = gx + dx, yy = gy + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) target[yy * W + xx] = 2; }
  };
  /** Posts, the lamp, the board, fences, the bench: shadows thinner than 6 px are drawn solid and at least 4 px wide. */
  const THIN = /lamp|board|fence|bench/;
  const len = (h: number) => Math.min(h, MAX_LEN / Math.max(0.05, Math.hypot(vx, vy)));
  const src = document.createElement("canvas");
  const sc = src.getContext("2d")!;
  for (const e of file.layers) {
    if (NO_SHADOW.test(e.name)) continue;
    src.width = e.w; src.height = e.h;
    sc.clearRect(0, 0, e.w, e.h);
    sc.drawImage(atlas, e.fx, e.fy, e.w, e.h, 0, 0, e.w, e.h);
    const d = sc.getImageData(0, 0, e.w, e.h).data;
    const on = (x: number, y: number) => d[(y * e.w + x) * 4 + 3] > 0;
    const crown = e.kind === "sway" && (e.base ?? 0) > 0;
    target = THIN.test(e.name) ? thin : cast;
    // (a crown's shadow is thrown below as a flattened shape, not pixel by pixel from its trunk foot)
    if (!crown) for (let x = 0; x < e.w; x++) {
      let bottom = -1;
      for (let y = e.h - 1; y >= 0; y--) if (on(x, y)) { bottom = y; break; }
      if (bottom < 0) continue;
      const baseY = e.y + bottom;
      for (let k = 0; k < 6; k++) { const i = (baseY + 1 + k) * W + e.x + x; if (baseY + 1 + k < H) contact[i] = Math.max(contact[i], k < 4 ? 2 : 1); }
      for (let y = 0; y <= bottom; y++) {
        if (!on(x, y)) continue;
        const h = len(baseY - (e.y + y));
        if (h <= 0) continue;
        const gx = e.x + x + vx * h, gy = baseY + vy * h;
        put(gx, gy);
        // fill the gap to the next pixel up (shadows longer than 1 px per px of height)
        const steps = Math.ceil(Math.hypot(vx, vy));
        for (let s = 1; s < steps; s++) put(gx + (vx * s) / steps, gy + (vy * s) / steps);
      }
    }
    if (crown) {
      // the crown is high in the air: its shadow is the crown's own shape, flattened onto the ground and thrown along
      // the sun (小黑 2026-12-02: "樹下陰影並沒有變化" - it has to move with the time of day)
      // (fix 2026-12-02 evening, 小黑 "四張還是沒有變化": the old projection landed almost entirely under the crown
      // itself, so nothing visible moved.) The flattened crown is now placed out on the open ground: side = -1 at
      // dawn (thrown left onto the path by the lamp), 0 at noon (a small pool round the trunk), +1 at dusk (thrown
      // right / down over the flower bed). Noon is the smallest, dawn / dusk the longest.
      target = cast;
      const base = e.base as number;
      const side = Math.max(-1, Math.min(1, vx / 1.15));
      const as = Math.abs(side);
      const ox = side * 170, oy = 4 + as * 40;
      const sq = 0.2 + 0.22 * as; // vertical squash of the crown
      const sx = 0.62 + 0.38 * as; // horizontal size: noon pool is narrower
      const cx0 = e.x + e.w * 0.42; // trunk side of the crown
      const top = base - 62;
      const shadowAt = new Uint8Array(W * H);
      for (let y = 0; y < e.h; y += 2) for (let x = 0; x < e.w; x += 2) {
        if (!on(x, y)) continue;
        // wavy, leafy edge (a straight line across the path looked like a box)
        const wob = Math.sin((e.x + x) * 0.13) * 4 + Math.sin((e.x + x) * 0.051 + 1) * 6 + Math.sin((e.x + x) * 0.31) * 2;
        // the crown is cut at the picture's right edge: wobble x too so that cut never shows as a straight line
        const wobX = Math.sin(y * 0.11) * 7 + Math.sin(y * 0.047 + 2) * 10;
        const gx = cx0 + (e.x + x - cx0) * sx + ox + side * y * 0.25 + wobX * Math.min(1, (x / e.w) * 1.6);
        const gy = top + y * sq + oy + wob * 0.7;
        put(gx, gy);
        const X = (Math.round(gx) >> 1) << 1, Y = (Math.round(gy) >> 1) << 1;
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const xx = X + dx, yy = Y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) { shadowAt[yy * W + xx] = 1; crownM[yy * W + xx] = 1; } }
      }
      // light spots inside the shadow (they move with it); keep the bench clear
      let seed = 1234567;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let gy0 = 200; gy0 < 560; gy0 += 40) for (let gx0 = e.x - 240; gx0 < e.x + e.w + 240; gx0 += 40) {
        const cx = gx0 + rnd() * 34 + ox, cy = gy0 + rnd() * 34 + oy * 0.5, r = 3 + rnd() * 2;
        if (cx > 1010 && cx < 1125 && cy > 245 && cy < 360) continue;
        for (let yy = -r; yy <= r; yy += 2) for (let xx = -r * 1.5; xx <= r * 1.5; xx += 2) {
          if ((xx / 1.5) ** 2 + yy ** 2 > r * r) continue;
          const px = ((Math.round(cx + xx) >> 1) << 1), py = ((Math.round(cy + yy) >> 1) << 1);
          for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const X = px + dx, Y = py + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) cast[Y * W + X] = 0; }
        }
      }
      void shadowAt;
    }
  }
  // houses: their outline thrown onto the ground from the wall foot; contact band along the wall foot
  const houseMask = new Uint8Array(W * H);
  for (const hs of HOUSES[name] ?? []) {
    const m = polyMask(hs.poly, W, H);
    const [[fx0, fy], [fx1]] = hs.foot;
    const top = Math.min(...hs.poly.map((p) => p[1]));
    for (let i = 0; i < W * H; i++) {
      if (!m[i]) continue;
      houseMask[i] = 1;
      const x = i % W, y = (i / W) | 0;
      // the wall away from the light casts: the right side wall when the light is from the left, else the left side
      const [c0, c1] = vx >= 0 ? hs.cast : [Math.min(...hs.poly.map((p) => p[0])), Math.min(...hs.poly.map((p) => p[0])) + (hs.cast[1] - hs.cast[0])];
      if (x < c0 || x > c1 || x % 2 || y % 2) continue;
      const k = Math.min(1, HOUSE_LEN / Math.max(1, Math.hypot(vx, vy * 0.3) * hs.h));
      const h = Math.max(0, fy - y) * (hs.h / Math.max(1, fy - top)) * k;
      if (h <= 0) continue;
      for (let s2 = 0; s2 <= h; s2 += 2) {
        const gx = x + vx * s2, gy = fy + vy * 0.3 * s2;
        if (gy > hs.maxY) break;
        // taper: the far 4 px dithered
        const X = (Math.round(gx) >> 1) << 1, Y = (Math.round(gy) >> 1) << 1;
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const xx = X + dx, yy = Y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) cast[yy * W + xx] = Math.max(cast[yy * W + xx], h - s2 < 4 ? 1 : 2); }
      }
    }
    for (let x = fx0; x <= fx1; x++) for (let k = 1; k <= 6; k++) { const i = (fy + k) * W + x; contact[i] = Math.max(contact[i], k <= 4 ? 2 : 1); }
  }
  // close small gaps (thin posts and rails project into separate dots): grow by 2 px, then shrink back
  {
    const grow = (m: Uint8Array, on: boolean) => {
      const o = m.slice();
      for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
        const i = y * W + x;
        const n = [m[i - 2], m[i + 2], m[i - 2 * W], m[i + 2 * W]];
        if (on && !m[i] && n.some(Boolean)) o[i] = 2;
        if (!on && m[i] && n.some((v) => !v)) o[i] = 0;
      }
      return o;
    };
    const closed = grow(grow(cast, true), false);
    cast.set(closed);
  }
  // thin shadows: grow by 2 px each way (>= 4 px wide), drawn solid
  {
    const g2 = thin.slice();
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { const i = y * W + x; if (!thin[i] && (thin[i - 2] || thin[i + 2] || thin[i - 2 * W] || thin[i + 2 * W])) g2[i] = 2; }
    thin.set(g2);
  }
  // soft edge: core pixels next to empty become the dithered step
  const edge = cast.slice();
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (cast[i] === 2 && (!cast[i - 2] || !cast[i + 2] || !cast[i - 2 * W] || !cast[i + 2 * W])) edge[i] = 1;
  }
  // draw
  const out = document.createElement("canvas"); out.width = W; out.height = H;
  const g = out.getContext("2d")!, img = g.createImageData(W, H), od = img.data;
  const sr = (sun.color >> 16) & 255, sg = (sun.color >> 8) & 255, sb = sun.color & 255;
  const castA = Math.min(0.42, sun.alpha) * (1 - night * 0.6);
  // painted-shade ground round the bench under the big tree (town-d only); an ellipse, picture px
  const sunPatch = (x: number, y: number) => name === "town-d" && ((x - 1110) / 200) ** 2 + ((y - 335) / 80) ** 2 <= 1;
  for (let i = 0; i < W * H; i++) {
    if (houseMask[i]) continue;
    const x = i % W, y = (i / W) | 0, checker = ((x >> 1) + (y >> 1)) % 2 === 0;
    let a = 0;
    if (edge[i] === 2 || thin[i]) a = castA; else if (edge[i] === 1 && checker) a = castA * 0.5;
    // tree shade is the one shadow people look for: a step stronger than the small props
    if (crownM[i] && a > 0) a = Math.min(0.55, a * 1.3);
    // the painted ground round the bench is already a little shaded in the picture; where the moving tree shade is
    // NOT, warm sunlight lifts it, so the shade visibly swaps sides over the day
    if (a === 0 && !contact[i] && !cast[i] && sunPatch(x, y)) {
      const lift = 0.16 * (1 - night);
      if (lift > 0.02) { od[i * 4] = 0xff; od[i * 4 + 1] = 0xe6; od[i * 4 + 2] = 0xb0; od[i * 4 + 3] = Math.round(lift * 255); continue; }
    }
    const c = contact[i] === 2 ? 0.45 : contact[i] === 1 ? 0.2 : 0;
    if (c > a) { od[i * 4] = 0x2b; od[i * 4 + 1] = 0x22; od[i * 4 + 2] = 0x30; od[i * 4 + 3] = Math.round(c * 255); continue; }
    if (a > 0) { od[i * 4] = sr; od[i * 4 + 1] = sg; od[i * 4 + 2] = sb; od[i * 4 + 3] = Math.round(a * 255); }
  }
  g.putImageData(img, 0, 0);
  // remember where the shade is (for characters walking into it); only real shadow, not the warm sun lift
  const m = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (od[i * 4 + 3] > 0 && !(od[i * 4] === 0xff && od[i * 4 + 1] === 0xe6)) m[i] = od[i * 4 + 3];
  shadeMask = { w: W, h: H, m };
  return out;
}

let shadeMask: { w: number; h: number; m: Uint8Array } | null = null;
/** Shade opacity (0..255) under picture point (x, y) in the last built shade layer; samples a few px round the feet. */
export function shadeAt(x: number, y: number): number {
  if (!shadeMask) return 0;
  const { w, h, m } = shadeMask;
  let best = 0;
  for (const [dx, dy] of [[0, 0], [-4, 0], [4, 0], [0, -3]] as Pt[]) {
    const X = Math.round(x + dx), Y = Math.round(y + dy);
    if (X >= 0 && Y >= 0 && X < w && Y < h) best = Math.max(best, m[Y * w + X]);
  }
  return best;
}

/**
 * Lamp light pools on the ground (dusk / night): three hard rings (120x60, 90x44, 60x30) with a checker at each seam.
 * A separate picture so it can be drawn after the night colour grade (else it disappears). Null in daytime.
 */
export function buildLampPool(name: string, W: number, H: number, w: Record<Phase, number>): HTMLCanvasElement | null {
  const tot = Math.max(1e-6, w.dawn + w.day + w.dusk + w.night);
  const glow = Math.min(1, w.night / tot + (w.dusk * 0.6) / tot);
  if (glow < 0.05) return null;
  const out = document.createElement("canvas"); out.width = W; out.height = H;
  const g = out.getContext("2d")!;
  // windows: flat warm panes with a 2-ring halo
  for (const [x, y, ww, hh] of WINDOWS[name] ?? []) {
    g.fillStyle = `rgba(255,207,122,${0.12 * glow})`; g.fillRect(x - 8, y - 8, ww + 16, hh + 16);
    g.fillStyle = `rgba(255,207,122,${0.18 * glow})`; g.fillRect(x - 4, y - 4, ww + 8, hh + 8);
    g.fillStyle = `rgba(255,214,140,${0.55 * glow})`; g.fillRect(x, y, ww, hh);
  }
  for (const [lx, ly] of LAMPS[name] ?? []) {
    ([[60, 30, 0.2], [45, 22, 0.4], [30, 15, 0.6]] as [number, number, number][]).forEach(([rx, ry, a], k) => {
      g.fillStyle = `rgba(255,207,122,${a * glow})`;
      for (let yy = -ry; yy <= ry; yy += 2) for (let xx = -rx; xx <= rx; xx += 2) {
        const q = (xx / rx) ** 2 + (yy / ry) ** 2;
        if (q > 1 || (k > 0 && q > 0.82 && ((xx + yy) >> 1) & 1)) continue;
        g.fillRect(((lx + xx) >> 1) << 1, ((ly + yy) >> 1) << 1, 2, 2);
      }
    });
  }
  return out;
}

/**
 * Light shafts by day (art direction P2): a few long diagonal bands of warm light falling along the sun's direction,
 * hard-edged with a 1-step dithered border, in the open top-left and through gaps of the big tree. Null at night.
 */
export function buildShafts(name: string, W: number, H: number, w: Record<Phase, number>): HTMLCanvasElement | null {
  const tot = Math.max(1e-6, w.dawn + w.day + w.dusk + w.night);
  const sunUp = 1 - w.night / tot;
  if (sunUp < 0.3 || name !== "town-d") return null;
  const [vx] = blendSun(w).v;
  // light travels down the screen and away from the sun side: the same horizontal lean as the shadows
  const dx = Math.max(-0.9, Math.min(0.9, vx * 0.7));
  const out = document.createElement("canvas"); out.width = W; out.height = H;
  const g = out.getContext("2d")!;
  const warm = w.dusk / tot > 0.4 ? "255,190,120" : "255,241,200";
  const bands: [number, number, number, number][] = [[60, 0, 34, 360], [150, 0, 22, 300], [230, 0, 28, 260], [980, 40, 18, 230], [1120, 60, 26, 240], [1250, 30, 16, 200]];
  for (const [x0, y0, bw, len] of bands) {
    for (let t = 0; t < len; t += 2) {
      const cx = x0 + dx * t, y = y0 + t;
      for (let k = 0; k < bw; k += 2) {
        const edge = k < 2 || k >= bw - 2, a = (edge ? 0.04 : 0.08) * sunUp * (1 - t / len * 0.5);
        if (edge && ((t + k) >> 1) & 1) continue;
        g.fillStyle = `rgba(${warm},${a})`;
        g.fillRect((Math.round(cx + k) >> 1) << 1, (y >> 1) << 1, 2, 2);
      }
    }
  }
  return out;
}

/** Sun shadow vector for these weights (character shadows). */
export function sunVector(w: Record<Phase, number>): Pt { return blendSun(w).v; }

/** Put the shade layer into the scene (texture `key`, depth just above the ground) and return the image. */
export function addShade(scene: Phaser.Scene, name: string, file: LayersFile, atlasKey: string, W: number, H: number, w: Record<Phase, number>, key = `shade_${name}`): Phaser.GameObjects.Image {
  const canvas = buildShade(name, file, scene.textures.get(atlasKey).getSourceImage() as HTMLImageElement, W, H, w);
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, canvas);
  return scene.add.image(0, 0, key).setOrigin(0).setDepth(-0.4);
}
