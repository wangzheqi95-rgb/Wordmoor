/**
 * The town's objects as their own layers (小黑 2026-11-30: "把每個物件切出來", "擺動…把圖層切割分層播放").
 * Made by packages/tools/src/townLayers.ts: <name>.base.png (the picture with the moving things taken out and the
 * ground under them filled in), <name>.layers.png (every object cut out), <name>.layers.json (where each goes).
 *  - still objects (fences, stall, board, lamp, bench, trunk): split into 2-px columns, each drawn at the depth of its
 *    lowest pixel, so you walk in front of a post and behind a panel;
 *  - moving objects (tree crowns, reeds, the bush): one layer each that sways by itself, rooted at its bottom
 *    (each column's lowest pixel stays put, the top moves most), in whole pixels so the pixel art stays crisp.
 */
import Phaser from "phaser";
import { motionOK } from "../state";

export interface LayerEntry { name: string; kind: "static" | "sway"; x: number; y: number; w: number; h: number; fx: number; fy: number; base?: number; amp?: number; span?: number; phase?: number }
export interface LayersFile { base: string; atlas: string; layers: LayerEntry[] }

/**
 * One moving layer, animated with a few different pictures shown in turn (小黑 2026-12-01: "用不同張圖做動畫"):
 * the layer is split into clumps along its dark outline lines (a leaf cluster of a crown, a tuft of grass, one reed);
 * in each of FRAMES pictures every clump bends its own way (rooted at its bottom, more the higher it sits in the tree),
 * and the pictures are swapped every FRAME_MS like hand-made pixel animation. Whole pixels only.
 */
const FRAMES = 4, FRAME_MS = 160;
export class SwayLayer {
  readonly image: Phaser.GameObjects.Image;
  readonly entry: LayerEntry;
  private alpha: Uint8Array;
  private frame = -1;
  private t0: number;

  constructor(scene: Phaser.Scene, atlas: HTMLImageElement | HTMLCanvasElement, e: LayerEntry, key: string) {
    this.entry = e;
    const W = e.w, H = e.h, N = W * H;
    const amp = e.amp ?? 1, pad = Math.ceil(amp) + 1, FW = W + pad * 2;
    const src = document.createElement("canvas");
    src.width = W; src.height = H;
    const sc = src.getContext("2d")!;
    sc.drawImage(atlas, e.fx, e.fy, W, H, 0, 0, W, H);
    const d = sc.getImageData(0, 0, W, H).data;
    if (SHADE_AWAY.test(e.name)) shadeAway(d, W, H);
    const on = (i: number) => d[i * 4 + 3] > 0;
    this.alpha = new Uint8Array(N);
    for (let i = 0; i < N; i++) this.alpha[i] = on(i) ? 1 : 0;
    const nb4 = (i: number) => { const x = i % W; return [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W].filter((j) => j >= 0 && j < N); };

    // pieces (connected shapes) and the root (lowest pixel) of each piece per column
    const comp = new Int32Array(N).fill(-1);
    let nComp = 0;
    for (let i = 0; i < N; i++) {
      if (comp[i] >= 0 || !on(i)) continue;
      const st = [i]; comp[i] = nComp;
      while (st.length) { const k = st.pop()!; for (const j of nb4(k)) if (comp[j] < 0 && on(j)) { comp[j] = nComp; st.push(j); } }
      nComp++;
    }
    const rootOf = new Map<number, number>();
    for (let y = H - 1; y >= 0; y--) for (let x = 0; x < W; x++) { const c = comp[y * W + x]; if (c >= 0 && !rootOf.has(c * 100000 + x)) rootOf.set(c * 100000 + x, y); }

    // clumps: regions between dark outline pixels; tiny ones and the outlines join their nearest clump; very big ones
    // are cut into 28-px cells so a big leaf mass still moves in parts
    const dark = (i: number) => Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) < 72;
    const lab = new Int32Array(N).fill(-1);
    let nLab = 0;
    const size: number[] = [];
    for (let i = 0; i < N; i++) {
      if (lab[i] >= 0 || !on(i) || dark(i)) continue;
      const st = [i], members = [i]; lab[i] = nLab;
      while (st.length) { const k = st.pop()!; for (const j of nb4(k)) if (lab[j] < 0 && on(j) && !dark(j)) { lab[j] = nLab; st.push(j); members.push(j); } }
      if (members.length < 25) { for (const m of members) lab[m] = -2; continue; }
      if (members.length > 1400) {
        // split by 28-px cells
        const cells = new Map<number, number>();
        for (const m of members) {
          const ck = Math.floor((m % W) / 28) * 1000 + Math.floor(m / W / 28);
          if (!cells.has(ck)) { cells.set(ck, nLab); size.push(0); nLab++; }
          lab[m] = cells.get(ck)!; size[lab[m]]++;
        }
        continue;
      }
      size.push(members.length); nLab++;
    }
    {
      const q: number[] = [];
      for (let i = 0; i < N; i++) if (lab[i] >= 0) q.push(i);
      for (let h = 0; h < q.length; h++) {
        const i = q[h], x = i % W;
        for (const j of [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) {
          if (j < 0 || j >= N || Math.abs((j % W) - x) > 1 || !on(j) || lab[j] >= 0) continue;
          lab[j] = lab[i]; q.push(j);
        }
      }
    }
    if (nLab === 0) for (let i = 0; i < N; i++) if (on(i)) lab[i] = 0;
    nLab = Math.max(nLab, 1);
    // per clump: bottom, height, centre x, how high in its piece (0 at the root .. 1 at span)
    const top = new Int32Array(nLab).fill(H), bot = new Int32Array(nLab).fill(-1), sx = new Float64Array(nLab), cnt = new Int32Array(nLab), sy = new Float64Array(nLab);
    for (let i = 0; i < N; i++) {
      const l = lab[i]; if (l < 0) continue;
      const y = (i / W) | 0;
      if (y < top[l]) top[l] = y; if (y > bot[l]) bot[l] = y;
      sx[l] += i % W; sy[l] += y; cnt[l]++;
    }
    const span = e.span ?? H, ph0 = (e.phase ?? 0) * Math.PI * 2;
    const hi = new Float64Array(nLab), phase = new Float64Array(nLab);
    let seed = Math.floor((e.phase ?? 0) * 9973) + 17;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let l = 0; l < nLab; l++) {
      if (!cnt[l]) continue;
      const cx = Math.round(sx[l] / cnt[l]), cy = sy[l] / cnt[l];
      let root = bot[l];
      for (let y = H - 1; y >= 0; y--) { const i = y * W + cx; if (lab[i] === l) { root = rootOf.get(comp[i] * 100000 + cx) ?? bot[l]; break; } }
      hi[l] = Math.min(1, Math.max(0, (root - cy) / span));
      phase[l] = ph0 + (e.x + cx) * 0.018 + rnd() * 1.6;
    }
    // draw order: higher clumps first, lower ones over them
    const order = Array.from({ length: nLab }, (_, l) => l).filter((l) => cnt[l]).sort((a, b) => bot[a] - bot[b]);
    const byLab: number[][] = Array.from({ length: nLab }, () => []);
    for (let i = 0; i < N; i++) if (lab[i] >= 0) byLab[lab[i]].push(i);

    // frames side by side + a last "still" frame (reduce motion)
    const canvas = document.createElement("canvas");
    canvas.width = FW * (FRAMES + 1); canvas.height = H;
    const g = canvas.getContext("2d")!, out = g.createImageData(canvas.width, H), od = out.data;
    const put = (f: number, x: number, y: number, i: number) => {
      if (x < -pad || x >= W + pad) return;
      const o = (y * canvas.width + f * FW + pad + x) * 4;
      od[o] = d[i * 4]; od[o + 1] = d[i * 4 + 1]; od[o + 2] = d[i * 4 + 2]; od[o + 3] = 255;
    };
    for (let f = 0; f <= FRAMES; f++) {
      // underlay: the pixels well inside the layer, unmoved, so a gap between two clumps shows leaves, not ground
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!on(i)) continue;
        if (f === FRAMES) { put(f, x, y, i); continue; }
        let inner = true;
        for (let k = -2; k <= 2 && inner; k++) { const xx = x + k, yy = y + k; if (xx < 0 || xx >= W || !on(y * W + xx) || yy < 0 || yy >= H || !on(yy * W + x)) inner = false; }
        if (inner) put(f, x, y, i);
      }
      if (f === FRAMES) break;
      for (const l of order) {
        const s = Math.sin((f / FRAMES) * Math.PI * 2 + phase[l]);
        const ch = Math.max(1, bot[l] - top[l]);
        for (const i of byLab[l]) {
          const x = i % W, y = (i / W) | 0;
          // bend inside the clump (its bottom stays) on top of how high the clump sits in the tree / tuft
          const w = Math.min(1, hi[l] * 0.65 + 0.45 * ((bot[l] - y) / ch));
          put(f, x + Math.round(amp * w * s), y, i);
        }
      }
    }
    g.putImageData(out, 0, 0);
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const tex = scene.textures.addCanvas(key, canvas)!;
    for (let f = 0; f <= FRAMES; f++) tex.add(f, 0, f * FW, 0, FW, H);
    this.image = scene.add.image(e.x - pad, e.y, key, FRAMES).setOrigin(0).setDepth(e.base ?? e.y + e.h);
    this.t0 = Math.floor((e.phase ?? 0) * FRAME_MS * FRAMES);
  }

  /** Show the picture for time t (s); the still picture when motion is reduced. */
  update(t: number): void {
    const f = motionOK() ? Math.floor((t * 1000 + this.t0) / FRAME_MS) % FRAMES : FRAMES;
    if (f === this.frame) return;
    this.frame = f;
    this.image.setFrame(f);
  }

  /** The layer has a pixel at this world point (unmoved shape). */
  covers(x: number, y: number): boolean {
    const e = this.entry, lx = Math.floor(x - e.x), ly = Math.floor(y - e.y);
    return lx >= 0 && ly >= 0 && lx < e.w && ly < e.h && this.alpha[ly * e.w + lx] === 1;
  }

  destroy(): void { this.image.destroy(); }
}

/**
 * Lit from the upper left (the painting's light): darken the band along the lower-right edge of an object's
 * silhouette (the silhouette minus itself moved 6 px / 3 px toward the light), in two flat steps.
 */
export const SHADE_AWAY = /crown|stall|bench|trunk/;
function shadeAway(d: Uint8ClampedArray, w: number, h: number): void {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
  const k = new Float32Array(w * h).fill(1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on(x, y)) continue;
    if (!on(x - 6, y - 6)) k[y * w + x] *= 0.88;
    if (!on(x - 3, y - 3)) k[y * w + x] *= 0.9;
  }
  for (let i = 0; i < w * h; i++) if (k[i] < 1) for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.round(d[i * 4 + c] * k[i]);
}

/** A still object's shape and, per column, the depth its pixels are drawn at (to tell when it covers someone). */
export class StaticShape {
  constructor(readonly entry: LayerEntry, private alpha: Uint8Array, private colDepth: Float32Array) {}
  /** The object is drawn in front of feet at `feet` and has a pixel at (x, y). */
  covers(x: number, y: number, feet: number): boolean {
    const e = this.entry, lx = Math.floor(x - e.x), ly = Math.floor(y - e.y);
    return lx >= 0 && ly >= 0 && lx < e.w && ly < e.h && this.alpha[ly * e.w + lx] === 1 && this.colDepth[lx] > feet;
  }
}

/**
 * Build all layers of a scene (layers json + atlas texture loaded). Returns the still pieces (data "object" = which
 * object, for fading) and the moving layers (call update(t) every frame).
 */
export function buildLayers(scene: Phaser.Scene, file: LayersFile, atlasKey: string): { pieces: Phaser.GameObjects.Image[]; sways: SwayLayer[]; shapes: StaticShape[] } {
  const atlas = scene.textures.get(atlasKey).getSourceImage() as HTMLImageElement;
  const pieces: Phaser.GameObjects.Image[] = [], sways: SwayLayer[] = [], shapes: StaticShape[] = [];
  const stamp = Date.now();
  file.layers.forEach((e, k) => {
    if (e.kind === "sway") { sways.push(new SwayLayer(scene, atlas, e, `sway_${atlasKey}_${k}_${stamp}`)); return; }
    const src = document.createElement("canvas");
    src.width = e.w; src.height = e.h;
    const sc = src.getContext("2d")!;
    sc.drawImage(atlas, e.fx, e.fy, e.w, e.h, 0, 0, e.w, e.h);
    const idata = sc.getImageData(0, 0, e.w, e.h), d = idata.data;
    if (SHADE_AWAY.test(e.name)) { shadeAway(d, e.w, e.h); sc.putImageData(idata, 0, 0); }
    const alpha = new Uint8Array(e.w * e.h), colDepth = new Float32Array(e.w);
    for (let i = 0; i < e.w * e.h; i++) alpha[i] = d[i * 4 + 3] > 0 ? 1 : 0;
    shapes.push(new StaticShape(e, alpha, colDepth));
    for (let cx = 0; cx < e.w; cx += 2) {
      const cw = Math.min(2, e.w - cx);
      let top = -1, bottom = -1;
      for (let y = 0; y < e.h; y++) for (let x = cx; x < cx + cw; x++) if (d[(y * e.w + x) * 4 + 3] > 0) { if (top < 0) top = y; bottom = y; }
      if (top < 0) continue;
      const key = `layer_${atlasKey}_${k}_${cx}_${stamp}`;
      const c = document.createElement("canvas");
      c.width = cw; c.height = bottom - top + 1;
      c.getContext("2d")!.drawImage(src, cx, top, cw, c.height, 0, 0, cw, c.height);
      scene.textures.addCanvas(key, c);
      const depth = e.base ?? e.y + bottom + 1;
      for (let x = cx; x < cx + cw; x++) colDepth[x] = depth;
      pieces.push(scene.add.image(e.x + cx, e.y + top, key).setOrigin(0).setDepth(depth).setData("object", k));
    }
  });
  return { pieces, sways, shapes };
}
