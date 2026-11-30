/**
 * Whole-picture scene backdrops (art direction C): the occlusion layer that lets characters walk
 * behind roofs, tree crowns and walls. Shared by the live town / house scenes and the backdrop editor.
 */
import Phaser from "phaser";

export interface SceneEntry {
  name: string; file: string; fg?: string; walk: string; occ?: string; quad?: string; sway?: string;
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
  if (!scene.textures.exists(`scene_${e.name}`)) scene.load.image(`scene_${e.name}`, `assets/${e.file}`);
  if (e.fg && !scene.textures.exists(`scene_${e.name}_fg`)) scene.load.image(`scene_${e.name}_fg`, `assets/${e.fg}`);
  if (e.occ && !scene.cache.json.exists(`scene_${e.name}_occ`)) scene.load.json(`scene_${e.name}_occ`, `assets/${e.occ}`);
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

export const gridToBools = (g: CellGrid | undefined, rows: number, cols: number): boolean[][] =>
  g ? g.cells.map((l) => [...l].map((c) => c === "1")) : Array.from({ length: rows }, () => new Array<boolean>(cols).fill(false));
