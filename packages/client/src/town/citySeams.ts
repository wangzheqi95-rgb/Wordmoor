/**
 * Blends the ground where two main-city pictures meet (art supervision 2026-12-26: two separate pictures joined on a
 * straight line always show the line). On each side of the join, within about 96 px (48 until 12/29; the tone change still showed), the neighbour's edge is mirrored
 * across the line and cross-faded in: half and half right on the line, fading to nothing, with a wobbly (noisy) reach
 * so no straight band shows. Drawing only - walking is not affected.
 * Returns one canvas per side: `a` covers picture A's side (to draw just above A's ground), `b` picture B's side.
 */
const REACH = 96;

/** Smooth 1-D value noise in 0..1 along the join (seeded, so every device draws the same). */
function noise1(n: number, seed: number): (t: number) => number {
  const pts: number[] = [];
  let s = seed >>> 0;
  for (let i = 0; i <= Math.ceil(n / 24) + 1; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; pts.push(s / 4294967296); }
  return (t) => { const x = t / 24, i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return pts[i] * (1 - u) + pts[i + 1] * u; };
}

function pixels(img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number): ImageData {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, x, y, w, h, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
}

/**
 * A is left of B (`vertical` join) or above B. `len` is the join's length (px), A's join edge is its right / bottom
 * edge, B's is its left / top edge.
 */
export function seamBlend(a: CanvasImageSource & { width: number; height: number }, b: CanvasImageSource & { width: number; height: number }, vertical: boolean, len: number, seed: number): { a: HTMLCanvasElement; b: HTMLCanvasElement } {
  const R = REACH;
  // strips next to the join: A's last R px, B's first R px
  const sa = vertical ? pixels(a, a.width - R, 0, R, len) : pixels(a, 0, a.height - R, len, R);
  const sb = vertical ? pixels(b, 0, 0, R, len) : pixels(b, 0, 0, len, R);
  const reach = noise1(len, seed);
  // per-pixel dither (hash), so the fade has a grainy, pixel-art edge instead of a smooth band
  const jitter = (x: number, y: number) => { let h = Math.imul(x * 374761393 + y * 668265263 + seed, 1274126177); h ^= h >>> 13; return ((Math.imul(h, 1103515245) >>> 0) % 1000) / 1000; };
  const out = (other: ImageData, onA: boolean): HTMLCanvasElement => {
    const w = vertical ? R : len, h = vertical ? len : R;
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d")!;
    const im = g.createImageData(w, h);
    for (let t = 0; t < len; t++) {
      const L = R * (0.55 + 0.45 * reach(t)); // how far the blend reaches here
      for (let d = 0; d < R; d++) {
        // d = distance from the join on this side; the mirrored pixel on the other side is at the same distance
        const k = Math.max(0, 1 - (d + 0.5) / L);
        const dither = (jitter(t, d) - 0.5) * 0.3;
        const wgt = Math.max(0, Math.min(0.5, 0.5 * k * k * (3 - 2 * k) + (k > 0 ? dither * k : 0)));
        // this side's pixel at distance d, and the other side's at distance d
        const sx = vertical ? (onA ? R - 1 - d : d) : t, sy = vertical ? t : (onA ? R - 1 - d : d);
        const ox = vertical ? (onA ? d : R - 1 - d) : t, oy = vertical ? t : (onA ? d : R - 1 - d);
        const i = (sy * w + sx) * 4, j = (oy * w + ox) * 4;
        // drawn over this side's own ground: carry the other side's colour at the blend weight
        im.data[i] = other.data[j]; im.data[i + 1] = other.data[j + 1]; im.data[i + 2] = other.data[j + 2];
        im.data[i + 3] = Math.round(255 * wgt);
      }
    }
    g.putImageData(im, 0, 0);
    return c;
  };
  return { a: out(sb, true), b: out(sa, false) };
}
