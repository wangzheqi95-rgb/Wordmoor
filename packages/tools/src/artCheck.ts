/**
 * Art check ("破圖" scan, 小黑 2026-11-30): every sprite the game shows (characters, monsters, furniture, objects).
 *   npx tsx packages/tools/src/artCheck.ts [--fix]
 * Per image (per frame for strips):
 *  - fringe: opaque pixels at the edge of the shape with a magenta or chroma-green cast (left-over key colour)
 *  - semi: half-transparent pixels (pixel art should be fully on or off; they show as dirty specks when scaled)
 *  - cut: shape touching the image / frame border (art cut off when it was cropped)
 *  - strips: feet line and height per frame (frames of one animation should share the feet line; height jumps show
 *    as the character popping up and down)
 * --fix (game copies in packages/client/public/assets only; art-source stays as it is): fringe pixels removed,
 *   half-transparent pixels snapped to on/off.
 * Writes docs/破圖檢查報告-data.json (the report text is docs/破圖檢查報告.md).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readPng, writePng } from "./png.js";
import type { Image } from "./sprite.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const ASSETS = `${ROOT}packages/client/public/assets/`;

interface Item { file: string; group: string; frameW?: number; frameH?: number; frames?: number }
interface Result { file: string; group: string; size: string; fringe: number; semi: number; cut: string[]; feet?: number[]; heights?: number[]; feetSpread?: number; heightSpread?: number; fixed?: boolean }

// near-pure key magenta only (pink art such as the Season Keeper's cape must not count)
const isMag = (r: number, g: number, b: number) => r > 190 && b > 170 && g < 90 && Math.abs(r - b) < 70;
const isKeyGreen = (r: number, g: number, b: number) => g > 180 && r < 90 && b < 90;

function items(): Item[] {
  const m = JSON.parse(readFileSync(`${ASSETS}manifest.json`, "utf8")) as Record<string, unknown>;
  const out: Item[] = [];
  for (const e of (m.monstersC as { file: string; frameWidth: number; frameHeight: number }[] | undefined) ?? []) out.push({ file: e.file, group: "monster", frameW: e.frameWidth, frameH: e.frameHeight });
  for (const e of (m.furnitureC as { file: string }[] | undefined) ?? []) out.push({ file: e.file, group: "furniture" });
  const a = m.avatarA as { file: string; frame: number } | undefined;
  if (a) out.push({ file: a.file, group: "hero A (town / battle)", frameW: a.frame, frameH: a.frame });
  const d = m.avatarD as { file: string; frameW: number; frameH: number; battle?: { file: string; frameW: number; frameH: number } } | undefined;
  if (d) { out.push({ file: d.file, group: "hero D (walk)", frameW: d.frameW, frameH: d.frameH }); if (d.battle) out.push({ file: d.battle.file, group: "hero D (battle)", frameW: d.battle.frameW, frameH: d.battle.frameH }); }
  for (const e of (m.entries as { key: string; kind: string; file: string; provided: boolean; frameWidth?: number; frameHeight?: number }[]) ?? []) {
    if (!e.provided || !/\.png$/.test(e.file) || e.kind === "background" || e.kind === "tile") continue;
    out.push({ file: e.file, group: e.kind, frameW: e.frameWidth, frameH: e.frameHeight });
  }
  return out;
}

function check(it: Item, fix: boolean): Result {
  const img = readPng(`${ASSETS}${it.file}`), W = img.width, H = img.height, d = img.data;
  let fringe = 0, semi = 0;
  const fringeIdx: number[] = [], semiIdx: number[] = [];
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3] >= 128;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, a = d[i + 3];
    if (a > 0 && a < 255) { semi++; semiIdx.push(i); }
    if (a < 128) continue;
    const edge = !opaque(x - 1, y) || !opaque(x + 1, y) || !opaque(x, y - 1) || !opaque(x, y + 1);
    if (edge && (isMag(d[i], d[i + 1], d[i + 2]) || isKeyGreen(d[i], d[i + 1], d[i + 2]))) { fringe++; fringeIdx.push(i); }
  }
  const fw = it.frameW && it.frameW <= W ? it.frameW : W, fh = it.frameH && it.frameH <= H ? it.frameH : H;
  const nx = Math.max(1, Math.floor(W / fw)), ny = Math.max(1, Math.floor(H / fh));
  const cut: string[] = [], feet: number[] = [], heights: number[] = [];
  for (let fy = 0; fy < ny; fy++) for (let fx = 0; fx < nx; fx++) {
    let top = fh, bottom = -1, l = false, r = false, t = false, b = false, any = false;
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      if (!opaque(fx * fw + x, fy * fh + y)) continue;
      any = true; top = Math.min(top, y); bottom = Math.max(bottom, y);
      if (x === 0) l = true; if (x === fw - 1) r = true; if (y === 0) t = true;
      if (y === fh - 1) b = true;
    }
    if (!any) continue;
    const sides = [l && "左", r && "右", t && "上"].filter(Boolean) as string[];
    // single pictures are trimmed to the shape (touching the edge is normal); in a strip, touching the frame edge
    // means the pose was cut when the frames were made
    if (sides.length && nx * ny > 1) cut.push(`第 ${fy * nx + fx + 1} 格：${sides.join("、")}`);
    void b; // touching the bottom is normal: feet stand on the frame's bottom line
    feet.push(bottom); heights.push(bottom - top + 1);
  }
  const res: Result = { file: it.file, group: it.group, size: `${W}x${H}${nx * ny > 1 ? `（${nx * ny} 格 ${fw}x${fh}）` : ""}`, fringe, semi, cut };
  if (feet.length > 1) { res.feet = feet; res.heights = heights; res.feetSpread = Math.max(...feet) - Math.min(...feet); res.heightSpread = Math.max(...heights) - Math.min(...heights); }
  if (fix && (fringe || semi)) {
    for (const i of fringeIdx) d[i + 3] = 0;
    for (const i of semiIdx) d[i + 3] = d[i + 3] >= 128 ? 255 : 0;
    writePng(`${ASSETS}${it.file}`, img as Image);
    res.fixed = true;
  }
  return res;
}

export function run(fix = false): Result[] {
  const res = items().map((it) => check(it, fix));
  writeFileSync(`${ROOT}docs/破圖檢查報告-data.json`, JSON.stringify(res, null, 1) + "\n");
  return res;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const fix = process.argv.includes("--fix");
  const r = run(fix);
  const bad = r.filter((x) => x.fringe || x.semi || x.cut.length || (x.feetSpread ?? 0) > 1);
  console.log(`${r.length} images, ${bad.length} with findings${fix ? " (fixed fringe / semi-transparency)" : ""}`);
  for (const x of bad) console.log(`${x.group}\t${x.file}\tfringe ${x.fringe}\tsemi ${x.semi}\tcut ${x.cut.length}\tfeet±${x.feetSpread ?? 0}\theight±${x.heightSpread ?? 0}`);
}
