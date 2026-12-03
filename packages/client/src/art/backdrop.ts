/**
 * Whole-picture scene backdrops (art direction C): the occlusion layer that lets characters walk
 * behind roofs, tree crowns and walls. Shared by the live town / house scenes and the backdrop editor.
 */
import Phaser from "phaser";

export interface SceneEntry {
  name: string; file: string; fg?: string; walk: string; occ?: string; quad?: string; sway?: string; objects?: string;
  /** Object layers (tools/townLayers.ts): the picture with the moving things taken out, every object cut out, where
   * each goes; and the fine (4-px) walk mask. */
  base?: string; atlas?: string; layers?: string; walkfine?: string;
  width: number; height: number; cols: number; rows: number;
  cell?: number; ox?: number; oy?: number; cw?: number; ch?: number;
}
export interface CellGrid { cols: number; rows: number; cells: string[] }

/** The manifest entry for a backdrop (null when that scene has not been imported). */
export function sceneEntry(scene: Phaser.Scene, name: string): SceneEntry | null {
  const m = scene.cache.json.get("asset-manifest") as { scenes?: SceneEntry[] } | undefined;
  // the art direction D version of a scene ("town-d", "house-hut-d", 2026-11-29) replaces it when imported
  return m?.scenes?.find((s) => s.name === `${name}-d`) ?? m?.scenes?.find((s) => s.name === name) ?? null;
}

/** Queue the backdrop image and its grids (no-op for what is already loaded). */
export function loadBackdrop(scene: Phaser.Scene, e: SceneEntry): void {
  // with object layers the backdrop is the picture with the moving things taken out (they are drawn on top)
  if (!scene.textures.exists(`scene_${e.name}`)) scene.load.image(`scene_${e.name}`, `assets/${e.base ?? e.file}`);
  if (e.atlas && !scene.textures.exists(`scene_${e.name}_atlas`)) scene.load.image(`scene_${e.name}_atlas`, `assets/${e.atlas}`);
  if (e.layers && !scene.cache.json.exists(`scene_${e.name}_layers`)) scene.load.json(`scene_${e.name}_layers`, `assets/${e.layers}`);
  if (e.walkfine && !scene.cache.json.exists(`scene_${e.name}_walkfine`)) scene.load.json(`scene_${e.name}_walkfine`, `assets/${e.walkfine}`);
  if (e.fg && !scene.textures.exists(`scene_${e.name}_fg`)) scene.load.image(`scene_${e.name}_fg`, `assets/${e.fg}`);
  if (e.occ && !scene.cache.json.exists(`scene_${e.name}_occ`)) scene.load.json(`scene_${e.name}_occ`, `assets/${e.occ}`);
  if (e.objects && !scene.cache.json.exists(`scene_${e.name}_objects`)) scene.load.json(`scene_${e.name}_objects`, `assets/${e.objects}`);
  if (e.sway && !scene.textures.exists(`scene_${e.name}_sway`)) scene.load.image(`scene_${e.name}_sway`, `assets/${e.sway}`);
}

/**
 * Occluders: the occlusion cells (half-size cells, `size` image pixels) are cut out of the backdrop in vertical runs,
 * one per column, each drawn at depth = the bottom edge of ITS run, so a character whose feet are above (behind) that
 * edge is covered and one in front is not. (Until 2026-11-29 a whole connected patch shared the depth of its lowest
 * cell, so a roof joined to a bush further down covered people standing in front of the house - 小黑's play-test.)
 * Neighbouring columns with the same run top and bottom are merged into one image. Returns the images (the caller may
 * hide them from a UI camera).
 */
export function buildOcclusion(scene: Phaser.Scene, textureKey: string, occ: boolean[][], gx: number, gy: number, size: number): Phaser.GameObjects.Image[] {
  const out: Phaser.GameObjects.Image[] = [];
  const rows = occ.length, cols = occ[0]?.length ?? 0;
  const src = scene.textures.get(textureKey).getSourceImage() as HTMLImageElement;
  // vertical runs per column: [top, bottom) in cells
  const runs: { x0: number; x1: number; top: number; bottom: number }[] = [];
  let open = new Map<string, { x0: number; x1: number; top: number; bottom: number }>();
  for (let x = 0; x < cols; x++) {
    const next = new Map<string, { x0: number; x1: number; top: number; bottom: number }>();
    for (let y = 0; y < rows; y++) {
      if (!occ[y][x]) continue;
      const top = y;
      while (y < rows && occ[y][x]) y++;
      const k = `${top},${y}`, prev = open.get(k);
      if (prev && prev.x1 === x) { prev.x1 = x + 1; next.set(k, prev); } else { const r = { x0: x, x1: x + 1, top, bottom: y }; runs.push(r); next.set(k, r); }
    }
    open = next;
  }
  const stamp = Date.now();
  runs.forEach((r, i) => {
    const px = Math.floor(gx + r.x0 * size), py = Math.floor(gy + r.top * size);
    const pw = Math.ceil(gx + r.x1 * size) - px, ph = Math.ceil(gy + r.bottom * size) - py;
    if (pw <= 0 || ph <= 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = pw; canvas.height = ph;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, px, py, pw, ph, 0, 0, pw, ph);
    const key = `occ_${textureKey}_${i}_${stamp}`;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    scene.textures.addCanvas(key, canvas);
    out.push(scene.add.image(px, py, key).setOrigin(0).setDepth(py + ph));
  });
  return out;
}

/**
 * Pixel-accurate occluders from outlined objects (polygons in picture pixels): only the object's own pixels are cut
 * out - no square of ground comes with it (小黑 2026-11-30: the notice board looked like a pasted square of grass).
 * Each object is split into 2-px columns, each drawn at the depth of its lowest pixel, so a character standing in
 * front of a leg is in front and one behind the panel is covered.
 */
/** Grass (yellow-green to green) and light dirt: floor colours, never part of an object's edge. */
function isGround(r: number, g: number, b: number): boolean {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, v = mx / 255, s = mx ? d / mx : 0;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h >= 45 && h <= 160 && s > 0.2) return true;           // grass
  if (h >= 28 && h < 45 && s > 0.22 && v > 0.6) return true;   // light dirt / path
  return false;
}

export function buildObjectOcclusion(scene: Phaser.Scene, textureKey: string, objects: { name: string; poly: [number, number][] }[]): Phaser.GameObjects.Image[] {
  const out: Phaser.GameObjects.Image[] = [];
  const src = scene.textures.get(textureKey).getSourceImage() as HTMLImageElement;
  const stamp = Date.now();
  objects.forEach((ob, k) => {
    const xs = ob.poly.map((p) => p[0]), ys = ob.poly.map((p) => p[1]);
    const x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys)), w = Math.ceil(Math.max(...xs)) - x0 + 1, h = Math.ceil(Math.max(...ys)) - y0 + 1;
    // the object's pixels: polygon mask over the picture
    const mask = document.createElement("canvas");
    mask.width = w; mask.height = h;
    const mc = mask.getContext("2d")!;
    mc.imageSmoothingEnabled = false;
    mc.beginPath();
    ob.poly.forEach(([x, y], i) => (i ? mc.lineTo(x - x0 + 0.5, y - y0 + 0.5) : mc.moveTo(x - x0 + 0.5, y - y0 + 0.5)));
    mc.closePath(); mc.fill();
    const md = mc.getImageData(0, 0, w, h).data;
    // leave out ground (grass green, light dirt) near the outline: a generous outline must not take a sliver of floor
    const pic = document.createElement("canvas");
    pic.width = w; pic.height = h;
    const pc = pic.getContext("2d")!;
    pc.drawImage(src, x0, y0, w, h, 0, 0, w, h);
    const pd = pc.getImageData(0, 0, w, h).data;
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && md[(y * w + x) * 4 + 3] >= 128;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      let nearEdge = false;
      for (let dy = -3; dy <= 3 && !nearEdge; dy++) for (let dx = -3; dx <= 3; dx++) if (!inside(x + dx, y + dy)) { nearEdge = true; break; }
      if (nearEdge && isGround(pd[(y * w + x) * 4], pd[(y * w + x) * 4 + 1], pd[(y * w + x) * 4 + 2])) md[(y * w + x) * 4 + 3] = 0;
    }
    for (let cx = 0; cx < w; cx += 2) {
      const cw = Math.min(2, w - cx);
      let top = -1, bottom = -1;
      for (let y = 0; y < h; y++) for (let x = cx; x < cx + cw; x++) if (md[(y * w + x) * 4 + 3] >= 128) { if (top < 0) top = y; bottom = y; }
      if (top < 0) continue;
      const ch = bottom - top + 1;
      const c = document.createElement("canvas");
      c.width = cw; c.height = ch;
      const g = c.getContext("2d")!;
      g.imageSmoothingEnabled = false;
      g.drawImage(src, x0 + cx, y0 + top, cw, ch, 0, 0, cw, ch);
      // keep only the object's pixels in this column
      const id = g.getImageData(0, 0, cw, ch);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (md[((top + y) * w + cx + x) * 4 + 3] < 128) id.data[(y * cw + x) * 4 + 3] = 0;
      g.putImageData(id, 0, 0);
      const key = `occo_${textureKey}_${k}_${cx}_${stamp}`;
      scene.textures.addCanvas(key, c);
      out.push(scene.add.image(x0 + cx, y0 + top, key).setOrigin(0).setDepth(y0 + bottom + 1).setData("object", k));
    }
  });
  return out;
}

export const gridToBools = (g: CellGrid | undefined, rows: number, cols: number): boolean[][] =>
  g ? g.cells.map((l) => [...l].map((c) => c === "1")) : Array.from({ length: rows }, () => new Array<boolean>(cols).fill(false));
