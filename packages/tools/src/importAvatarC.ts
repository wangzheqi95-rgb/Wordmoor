/**
 * C-style characters (2026-11-28): five "accumulating chain" sheets from the image generator, each the
 * previous one plus one part, 7x4 loose grid on grey, full figures with their own faces:
 *   c-chain-0-base, -1-tunic (+ yellow top), -2-trousers (+ cyan bottom), -3-boots (+ blue shoes), -4-hair-bob (+ green hair)
 *   npx tsx packages/tools/src/importAvatarC.ts [--report] [--sheet <png>]      (npm run art:avatar-c)
 * Figures are found as connected shapes (the generator does not keep strictly to the grid) and named in
 * reading order. Every chain image is cut with the BASE figure's box and feet/centre anchor, so parts line up.
 * Parts are recognised by hue (each part has its own key colour family) and mapped onto the game's
 * colour channels in light/mid/dark steps, so they recolour like the other parts. Output: 64x64 frames.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { COLOR_KEYS, OUTLINE_KEY, RAMPS } from "@lingo/shared";
import { readPng, writePng } from "./png.js";
import { createImage, crop, type Image } from "./sprite.js";
import { anchoredDownsample, removeGreyBackground } from "./importAvatar.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = `${ROOT}art-source/avatar/`;
const OUT = `${ROOT}packages/client/public/assets/avatarC/`;
export const C_FRAME = 64;

/** Poses in reading order (as drawn; checked by eye on 2026-11-28). */
export const C_POSES = [
  "frontStand", "frontWalkA", "frontWalkB", "backStand", "backWalkA", "backWalkB", "sideStand",
  "sideWalkA", "sideWalkB", "sideWalkC", "sit", "sitDoze", "stretch", "wave",
  "cheer", "happyJump", "sad", "scratch", "hit", "spin", "bow",
  "think", "point", "sitChair", "lieSleep", "surprised",
] as const;
export type CPose = (typeof C_POSES)[number];

export const CHAIN = [
  { file: "c-chain-0-base.png", layer: "body", id: "base", channel: "skin" },
  { file: "c-chain-1-tunic.png", layer: "top", id: "tunic", channel: "top" },
  { file: "c-chain-2-trousers.png", layer: "bottom", id: "trousers", channel: "bottom" },
  { file: "c-chain-3-boots.png", layer: "shoes", id: "boots", channel: "shoes" },
  { file: "c-chain-4-hair-bob.png", layer: "hair", id: "bob", channel: "hair" },
] as const;

type Family = "skin" | "top" | "bottom" | "shoes" | "hair" | "dark" | "light" | "other";
const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export function family(r: number, g: number, b: number): { fam: Family; light: number } {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), v = mx / 255, s = mx === 0 ? 0 : (mx - mn) / mx;
  let h = 0;
  if (mx !== mn) {
    if (mx === r) h = (60 * ((g - b) / (mx - mn)) + 360) % 360;
    else if (mx === g) h = 60 * ((b - r) / (mx - mn)) + 120;
    else h = 60 * ((r - g) / (mx - mn)) + 240;
  }
  const light = (mx + mn) / 510;
  if (v < 0.3) return { fam: "dark", light };
  if (s < 0.22) return { fam: v > 0.8 ? "light" : "dark", light };
  if (h >= 280 || h < 15) return { fam: "skin", light };
  if (h >= 40 && h < 75) return { fam: "top", light };
  if (h >= 80 && h < 165) return { fam: "hair", light };
  if (h >= 165 && h < 205) return { fam: "bottom", light };
  if (h >= 205 && h < 275) return { fam: "shoes", light };
  return { fam: "other", light };
}

/** Light / mid / dark step from lightness (the generator's own 3-4 shades per colour). */
const step = (light: number, n: number) => (n === 2 ? (light > 0.45 ? 0 : 1) : light > 0.55 ? 0 : light > 0.38 ? 1 : 2);

interface Figure { x0: number; y0: number; x1: number; y1: number; cx: number; cy: number; n: number; id: number }

/** Connected non-background shapes (4-neighbour), large ones only, in reading order (by row band, then x). */
export function findFigures(noBg: Image, rows = 4, minPixels = 1500, labels?: Int32Array): Figure[] {
  const W = noBg.width, H = noBg.height, seen = new Uint8Array(W * H), figs: Figure[] = [];
  let nextId = 1;
  const solid = (i: number) => noBg.data[i * 4 + 3] >= 128;
  for (let start = 0; start < W * H; start++) {
    if (seen[start] || !solid(start)) continue;
    const stack = [start]; seen[start] = 1;
    const id = nextId++;
    let n = 0, sx = 0, sy = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
    while (stack.length) {
      const i = stack.pop()!, x = i % W, y = (i / W) | 0;
      if (labels) labels[i] = id;
      n++; sx += x; sy += y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < W * H && !seen[j] && solid(j) && Math.abs((j % W) - x) <= 1) { seen[j] = 1; stack.push(j); }
    }
    if (n >= minPixels) figs.push({ x0, y0, x1, y1, cx: sx / n, cy: sy / n, n, id });
  }
  const band = H / rows;
  return figs.sort((a, b) => Math.floor(a.cy / band) - Math.floor(b.cy / band) || a.cx - b.cx);
}

/** Cut one part (or the base body) from a chain image, aligned with the base figure's anchor. */
function cutFrame(img: Image, box: Figure, scale: number, feet: number, cx: number, keep: (f: Family) => boolean, channel: keyof typeof COLOR_KEYS | "body"): Image {
  const pad = Math.round((box.y1 - box.y0) * 0.25);
  const x0 = Math.max(0, box.x0 - pad), y0 = Math.max(0, box.y0 - pad);
  const c = crop(img, x0, y0, Math.min(img.width - x0, box.x1 - box.x0 + 2 * pad), Math.min(img.height - y0, box.y1 - box.y0 + 2 * pad));
  const small = anchoredDownsample(c, scale, cx - x0, feet - y0 + 0.001, C_FRAME - 3, 1, C_FRAME, C_FRAME);
  const out = createImage(C_FRAME, C_FRAME), ol = hex(OUTLINE_KEY);
  const famAt = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= C_FRAME || y >= C_FRAME) return null;
    const i = (y * C_FRAME + x) * 4;
    return small.data[i + 3] < 128 ? null : family(small.data[i], small.data[i + 1], small.data[i + 2]);
  };
  for (let y = 0; y < C_FRAME; y++) for (let x = 0; x < C_FRAME; x++) {
    const f = famAt(x, y);
    if (!f) continue;
    const o = (y * C_FRAME + x) * 4;
    if (channel === "body") {
      // the bald base: skin in its 3 key steps; outline, eye whites and other face colours kept
      if (f.fam === "skin") out.data.set([...hex(COLOR_KEYS.skin[step(f.light, 3)]), 255], o);
      else if (f.fam === "dark") out.data.set([...ol, 255], o);
      else if (f.fam === "light") out.data.set([242, 236, 247, 255], o);
      else out.data.set([small.data[o], small.data[o + 1], small.data[o + 2], 255], o);
      continue;
    }
    if (keep(f.fam)) { const keys = COLOR_KEYS[channel] as readonly string[]; out.data.set([...hex(keys[step(f.light, keys.length)]!), 255], o); continue; }
    // the part's own outline: dark pixels touching it
    if (f.fam === "dark" && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const g = famAt(x + dx, y + dy); return !!g && keep(g.fam); })) out.data.set([...ol, 255], o);
  }
  return out;
}

export function run(opts: { report?: boolean; sheet?: string } = {}): string[] {
  const lines: string[] = [];
  const imgs = CHAIN.map((c) => removeGreyBackground(readPng(SRC + c.file)));
  const labels = imgs.map((im) => new Int32Array(im.width * im.height));
  const figsPer = imgs.map((im, k) => findFigures(im, 4, 1500, labels[k]));
  /** The image with only one figure's own shape left (drops bits of neighbouring figures and stray marks). */
  const only = (k: number, f: Figure): Image => {
    const im = imgs[k], o: Image = { ...im, data: im.data.slice() };
    for (let i = 0; i < labels[k].length; i++) if (labels[k][i] !== f.id) o.data[i * 4 + 3] = 0;
    return o;
  };
  const nearest = (k: number, b: Figure) => figsPer[k].reduce((best, f) => (Math.hypot(f.cx - b.cx, f.cy - b.cy) < Math.hypot(best.cx - b.cx, best.cy - b.cy) ? f : best), figsPer[k][0]);
  const base = figsPer[0];
  lines.push(`figures found: ${figsPer.map((f, i) => `${CHAIN[i].id} ${f.length}`).join(", ")} (expected ${C_POSES.length})`);
  if (base.length !== C_POSES.length) throw new Error(`base sheet: found ${base.length} figures, expected ${C_POSES.length}`);
  // one scale for every frame: a standing figure is 58 px tall
  const standH = base[0].y1 - base[0].y0 + 1;
  const scale = standH / 58;
  lines.push(`scale ${scale.toFixed(2)} source px per frame px (standing figure ${standH}px -> 58px)`);
  // drift report: each chain figure vs the base figure (nearest centre)
  for (let k = 1; k < CHAIN.length; k++) {
    const bad: string[] = [];
    base.forEach((b, i) => {
      const m = figsPer[k].reduce((best, f) => (Math.hypot(f.cx - b.cx, f.cy - b.cy) < Math.hypot(best.cx - b.cx, best.cy - b.cy) ? f : best), figsPer[k][0]);
      const dx = Math.round(m.x0 - b.x0), dy = Math.round(m.y1 - b.y1), dxr = Math.round(m.x1 - b.x1);
      if (Math.abs(dy) > 6 || (Math.abs(dx) > 8 && Math.abs(dxr) > 8)) bad.push(`${C_POSES[i]} (Δx ${dx}/${dxr}, Δfeet ${dy})`);
    });
    lines.push(`${CHAIN[k].id}: ${bad.length ? `drift > ~2 frame px in ${bad.join("; ")}` : "all figures line up with the base"}`);
  }
  if (opts.report) return lines;
  mkdirSync(OUT, { recursive: true });
  const manifestPath = `${ROOT}packages/client/public/assets/manifest.json`;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  const parts: { layer: string; id: string; file: string }[] = [];
  CHAIN.forEach((c, k) => {
    const strip = createImage(C_FRAME * C_POSES.length, C_FRAME);
    base.forEach((b, i) => {
      const keep = (f: Family) => f === c.channel;
      const fr = cutFrame(only(k, nearest(k, b)), b, scale, b.y1 + 1, (b.x0 + b.x1 + 1) / 2, keep, c.layer === "body" ? "body" : (c.channel as keyof typeof COLOR_KEYS));
      for (let y = 0; y < C_FRAME; y++) strip.data.set(fr.data.subarray(y * C_FRAME * 4, (y + 1) * C_FRAME * 4), (y * strip.width + i * C_FRAME) * 4);
    });
    const file = `avatarC/${c.layer}/${c.id}.png`;
    mkdirSync(`${OUT}${c.layer}`, { recursive: true });
    writePng(`${ROOT}packages/client/public/assets/${file}`, strip);
    parts.push({ layer: c.layer, id: c.id, file });
    lines.push(`${c.file} -> ${file}`);
  });
  manifest.avatarC = { frame: C_FRAME, poses: C_POSES, parts };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  if (opts.sheet) writePng(opts.sheet, contactSheet(parts.map((p) => readPng(`${ROOT}packages/client/public/assets/${p.file}`))));
  return lines;
}

/** Composite + recolour preview: 4 colour sets x all poses, 3x, with pose names omitted (grid order). */
function contactSheet(layers: Image[]): Image {
  const order = [0, 2, 3, 1, 4]; // body, bottom, shoes, top, hair
  const sets: Record<string, number>[] = [
    { skin: 1, hair: 1, top: 0, bottom: 1, shoes: 0 }, { skin: 3, hair: 2, top: 2, bottom: 0, shoes: 1 },
    { skin: 0, hair: 4, top: 4, bottom: 3, shoes: 3 }, { skin: 4, hair: 0, top: 6, bottom: 4, shoes: 2 },
  ];
  const K = 2, n = C_POSES.length, out = createImage(n * C_FRAME * K, sets.length * C_FRAME * K);
  for (let i = 0; i < out.data.length; i += 4) out.data.set([232, 228, 214, 255], i);
  sets.forEach((set, row) => {
    const map = new Map<string, number[]>();
    for (const ch of Object.keys(COLOR_KEYS) as (keyof typeof COLOR_KEYS)[]) COLOR_KEYS[ch].forEach((k, i) => { const ramps = RAMPS[ch] as string[][]; const r = ramps[(set[ch] ?? 0) % ramps.length]; map.set(k.toLowerCase(), hex(r[Math.min(i, r.length - 1)])); });
    for (let p = 0; p < n; p++) for (let y = 0; y < C_FRAME; y++) for (let x = 0; x < C_FRAME; x++) {
      let px: number[] | null = null;
      for (const li of order) {
        const L = layers[li], i = (y * L.width + p * C_FRAME + x) * 4;
        if (L.data[i + 3] >= 128) px = [L.data[i], L.data[i + 1], L.data[i + 2]];
      }
      if (!px) continue;
      const key = "#" + px.map((v) => v.toString(16).padStart(2, "0")).join("");
      const c = map.get(key) ?? (key === OUTLINE_KEY.toLowerCase() ? [91, 74, 99] : px);
      for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) out.data.set([...c, 255], (((row * C_FRAME + y) * K + a) * out.width + (p * C_FRAME + x) * K + b) * 4);
    }
  });
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!existsSync(SRC + CHAIN[0].file)) { console.log("no C chain sheets yet"); process.exit(0); }
  const si = process.argv.indexOf("--sheet");
  for (const l of run({ report: process.argv.includes("--report"), sheet: si > 0 ? process.argv[si + 1] : undefined })) console.log(l);
}
