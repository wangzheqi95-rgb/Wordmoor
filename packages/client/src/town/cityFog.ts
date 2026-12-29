/**
 * Fog over the parts of the main city that are not open yet (小黑 12/29: the flat blue sheet with circles and a straight
 * edge looked broken). A closed district is covered by an opaque bank of drifting fog, and the open picture next to it
 * thickens into that fog over FEATHER px with a wobbly edge, so the ground fades away instead of stopping on a line.
 * Drawn at a quarter of the picture's resolution (the fog's own chunky pixels match the pixel art).
 */
export const FEATHER = 150;
/** Fog pixels are 2 picture px, like the map art (supervision 12/29: 4-px blocks did not match). */
const Q = 2;
/** Cloud shade, a step darker than a cloud's lit top (supervision: not flat white); night comes from the live light. */
const LIGHT = [214, 220, 222], SHADE = [176, 186, 194];

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/** Smooth 2-D value noise (0..1) on a grid of `step` px, seeded. */
function noise2(w: number, h: number, step: number, seed: number): (x: number, y: number) => number {
  const gw = Math.ceil(w / step) + 2, gh = Math.ceil(h / step) + 2, r = rng(seed), g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = x / step, fy = y / step, ix = Math.floor(fx), iy = Math.floor(fy), u = s(fx - ix), v = s(fy - iy);
    const a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
}

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x * 374761393 + y * 668265263 + seed * 2246822519, 1274126177);
  h ^= h >>> 13;
  return ((Math.imul(h, 1103515245) >>> 0) % 1000) / 1000;
}

function cloud(w: number, h: number, seed: number): (x: number, y: number) => number {
  const n1 = noise2(w, h, 60, seed), n2 = noise2(w, h, 24, seed + 7), n3 = noise2(w, h, 10, seed + 13);
  return (x, y) => n1(x, y) * 0.6 + n2(x, y) * 0.28 + n3(x, y) * 0.12;
}

function paint(w: number, h: number, seed: number, alpha: (x: number, y: number) => number): HTMLCanvasElement {
  const cw = Math.ceil(w / Q), ch = Math.ceil(h / Q), c = document.createElement("canvas");
  c.width = cw; c.height = ch;
  const g = c.getContext("2d")!, im = g.createImageData(cw, ch), cl = cloud(w, h, seed);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const px = x * Q, py = y * Q, k = cl(px, py), i = (y * cw + x) * 4;
    // a few tones (pixel-art palette), picked per pixel with a little dither so no band edges line up
    const t = Math.max(0, Math.min(1, Math.round(k * 5 + (hash(x, y, seed) - 0.5) * 0.9) / 5));
    for (let j = 0; j < 3; j++) im.data[i + j] = Math.round(SHADE[j] + (LIGHT[j] - SHADE[j]) * t);
    // per-pixel alpha, dithered against a 2-px grain: the front of the fog has no straight steps
    const a = Math.max(0, Math.min(1, alpha(px, py) + (hash(x + 7, y + 3, seed) - 0.5) * 0.22));
    im.data[i + 3] = a > 0.04 ? Math.round(255 * a) : 0;
  }
  g.putImageData(im, 0, 0);
  return c;
}

/** An opaque bank of fog the size of a closed district (draw it scaled by `FOG_SCALE`). */
export function fogBank(w: number, h: number, seed: number): HTMLCanvasElement { return paint(w, h, seed, () => 1); }

/**
 * The fade inside an open picture toward a closed side: `len` along the edge, FEATHER deep. `side` is where the fog
 * is (the closed neighbour): its alpha is 1 at that edge and 0 FEATHER px in, with a wobbly front and 4 steps.
 */
export function fogFeather(len: number, side: "n" | "s" | "e" | "w", seed: number): HTMLCanvasElement {
  const vertical = side === "e" || side === "w";
  const w = vertical ? FEATHER : len, h = vertical ? len : FEATHER;
  const wob = noise2(len, 1, 70, seed + 99), wob2 = noise2(len, 1, 22, seed + 3), cl2 = cloud(w, h, seed + 41);
  return paint(w, h, seed, (x, y) => {
    const along = vertical ? y : x;
    const d = side === "n" ? y : side === "s" ? h - y : side === "w" ? x : w - x; // distance from the closed edge
    const reach = FEATHER * (0.62 + 0.28 * wob(along, 0) + 0.1 * wob2(along, 0));
    // the front wobbles in two directions too (puffs), not only along the edge
    const puff = (cl2(x, y) - 0.5) * 0.5;
    const k = Math.max(0, Math.min(1, 1 - d / reach + puff));
    return k * k * (3 - 2 * k);
  });
}

export const FOG_SCALE = Q;
