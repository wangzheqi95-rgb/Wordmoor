/**
 * Main-city districts (小黑 2026-12-23 "借分區做法，用自家美術"; art supervision closed 2026-12-26):
 *   npx tsx packages/tools/src/cityDistricts.ts
 * Reads art-source/city/<district id>/ as the art thread delivers it:
 *   full.png      the whole district (1376x768) - used as the ground as it is
 *   walkable.png  white = feet may go
 *   objects.json  foreground pieces: bbox [x,y,w,h], foot [x,y] (drawn sorted with the characters by foot y),
 *                 collide [x,y,w,h] (blocked for feet), entrance (door, not used yet)
 *   fg/<id>.png   each piece, the size of its bbox
 * Writes:
 *   packages/client/public/assets/city/<id>/ground.webp, fg/<piece>.webp, walkfine.json (4-px feet mask)
 *   packages/client/src/town/cityArt.ts  which districts have art and their pieces
 *   packages/shared/src/cityGrids.ts     the server's 28.7-px cells for each district (plaza cell coordinates)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readPng } from "./png.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = `${ROOT}art-source/city/`;
const OUT = `${ROOT}packages/client/public/assets/city/`;
const W = 1376, H = 768, FINE = 4, CELL = 1376 / 48;
/** Grid position of each district (same as CITY_DISTRICTS in shared/src/city.ts). */
const AT: Record<string, [number, number]> = { ch1: [0, 1], market: [1, 0], ch2: [0, 0], ch3: [2, 1], ch4: [1, 2], ch5: [2, 2], arena: [2, 0], homes: [0, 2] };

interface Obj { id: string; foot: [number, number]; bbox: [number, number, number, number]; file: string; collide: [number, number, number, number] | null; entrance: [number, number] | null }

function webp(src: string, dst: string): void {
  try { execFileSync("cwebp", ["-quiet", "-lossless", "-z", "9", "-mt", src, "-o", dst]); return; } catch { /* no cwebp: try Pillow */ }
  execFileSync("python3", ["-I", "-c", "import sys; from PIL import Image; Image.open(sys.argv[1]).save(sys.argv[2], 'WEBP', lossless=True, method=6)", src, dst]);
}

const grids: string[] = [];
const art: string[] = [];
for (const id of readdirSync(SRC).sort()) {
  if (!AT[id] || !existsSync(`${SRC}${id}/full.png`)) continue;
  const objs = (JSON.parse(readFileSync(`${SRC}${id}/objects.json`, "utf8")) as { objects: Obj[] }).objects;
  const m = readPng(`${SRC}${id}/walkable.png`);
  if (m.width !== W || m.height !== H) throw new Error(`${id}: walkable.png is ${m.width}x${m.height}`);
  const ok = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) ok[i] = m.data[i * 4] > 128 ? 1 : 0;
  // collision boxes are blocked even where the mask is white
  for (const o of objs) if (o.collide) {
    const [x0, y0, w, h] = o.collide;
    for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) ok[y * W + x] = 0;
  }
  const share = (x0: number, y0: number, x1: number, y1: number) => {
    let n = 0, t = 0;
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.ceil(y1)); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.ceil(x1)); x++) { t++; n += ok[y * W + x]; }
    return t ? n / t : 0;
  };
  // fine mask for the client's feet
  const FC = W / FINE, FR = H / FINE, rows: string[] = [];
  for (let y = 0; y < FR; y++) { let r = ""; for (let x = 0; x < FC; x++) r += share(x * FINE, y * FINE, (x + 1) * FINE, (y + 1) * FINE) >= 0.75 ? "1" : "0"; rows.push(r); }
  // coarse cells for the server, in plaza cell coordinates (the plaza's top-left is 0, 0)
  const ox = (AT[id][0] - 1) * W, oy = (AT[id][1] - 1) * H;
  const cx0 = Math.floor(ox / CELL), cy0 = Math.floor(oy / CELL), cx1 = Math.ceil((ox + W) / CELL), cy1 = Math.ceil((oy + H) / CELL);
  const coarse: string[] = [];
  for (let cy = cy0; cy < cy1; cy++) {
    let r = "";
    for (let cx = cx0; cx < cx1; cx++) r += share(cx * CELL - ox, cy * CELL - oy, (cx + 1) * CELL - ox, (cy + 1) * CELL - oy) >= 0.5 ? "1" : "0";
    coarse.push(r);
  }
  const dir = `${OUT}${id}/`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(`${dir}fg`, { recursive: true });
  webp(`${SRC}${id}/full.png`, `${dir}ground.webp`);
  writeFileSync(`${dir}walkfine.json`, JSON.stringify({ cell: FINE, cols: FC, rows: FR, cells: rows }) + "\n");
  const pieces = objs.map((o) => {
    const name = o.file.replace(/^.*-fg-/, "").replace(/\.png$/, "");
    webp(`${SRC}${id}/fg/${name}.png`, `${dir}fg/${name}.webp`);
    return `    { id: ${JSON.stringify(name)}, x: ${o.bbox[0]}, y: ${o.bbox[1]}, foot: ${o.foot[1]} },`;
  });
  art.push(`  ${id}: [\n${pieces.join("\n")}\n  ],`);
  grids.push(`  ${id}: { x0: ${cx0}, y0: ${cy0}, rows: [\n${coarse.map((r) => `    "${r}",`).join("\n")}\n  ] },`);
  console.log(`${id}: ${objs.length} pieces, ${Math.round((rows.join("").split("1").length - 1) / (FC * FR) * 100)}% walkable`);
}

// pieces that sit across a join between two pictures (bushes, crowns) so the cut through houses and trees does not
// show (art 12/26): art-source/city/seams/seam-props.json, world coordinates
const seamProps: string[] = [];
if (existsSync(`${SRC}seams/seam-props.json`)) {
  const file = JSON.parse(readFileSync(`${SRC}seams/seam-props.json`, "utf8")) as { objects: { id: string; file: string; world_bbox: [number, number, number, number]; foot: [number, number] }[] };
  const dir = `${OUT}seams/`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const p of file.objects) {
    webp(`${SRC}seams/${p.file}`, `${dir}${p.id}.webp`);
    seamProps.push(`  { id: ${JSON.stringify(p.id)}, x: ${p.world_bbox[0]}, y: ${p.world_bbox[1]}, foot: ${p.foot[1]} },`);
  }
}

writeFileSync(`${ROOT}packages/client/src/town/cityArt.ts`, `// generated by packages/tools/src/cityDistricts.ts - do not edit
/** Districts of the main city with their art in (assets/city/<id>/): foreground pieces, top-left x / y and foot line y (district px). */
export const CITY_ART: Record<string, readonly { id: string; x: number; y: number; foot: number }[]> = {
${art.join("\n")}
};

/** Pieces across the joins between pictures (assets/city/seams/<id>.webp): top-left x / y and foot line y, world px. */
export const CITY_SEAM_PROPS: readonly { id: string; x: number; y: number; foot: number }[] = [
${seamProps.join("\n")}
];
`);
writeFileSync(`${ROOT}packages/shared/src/cityGrids.ts`, `// generated by packages/tools/src/cityDistricts.ts - do not edit
/** Walkable 28.7-px cells of each district with art, in plaza cell coordinates (x0 / y0 = the top-left cell). */
export const DISTRICT_GRID_DATA: Record<string, { x0: number; y0: number; rows: readonly string[] }> = {
${grids.join("\n")}
};
`);
