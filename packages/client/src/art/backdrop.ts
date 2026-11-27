/**
 * Whole-picture scene backdrops (art direction C): the occlusion layer that lets characters walk
 * behind roofs, tree crowns and walls. Shared by the live town / house scenes and the backdrop editor.
 */
import Phaser from "phaser";

export interface SceneEntry {
  name: string; file: string; fg?: string; walk: string; occ?: string;
  width: number; height: number; cols: number; rows: number;
  cell?: number; ox?: number; oy?: number; cw?: number; ch?: number;
}
export interface CellGrid { cols: number; rows: number; cells: string[] }

/** The manifest entry for a backdrop (null when that scene has not been imported). */
export function sceneEntry(scene: Phaser.Scene, name: string): SceneEntry | null {
  const m = scene.cache.json.get("asset-manifest") as { scenes?: SceneEntry[] } | undefined;
  return m?.scenes?.find((s) => s.name === name) ?? null;
}

/** Queue the backdrop image and its grids (no-op for what is already loaded). */
export function loadBackdrop(scene: Phaser.Scene, e: SceneEntry): void {
  if (!scene.textures.exists(`scene_${e.name}`)) scene.load.image(`scene_${e.name}`, `assets/${e.file}`);
  if (e.fg && !scene.textures.exists(`scene_${e.name}_fg`)) scene.load.image(`scene_${e.name}_fg`, `assets/${e.fg}`);
  if (e.occ && !scene.cache.json.exists(`scene_${e.name}_occ`)) scene.load.json(`scene_${e.name}_occ`, `assets/${e.occ}`);
}

/**
 * Occluders: each connected patch of occlusion cells (half-size cells, `size` image pixels) is cut out of the
 * backdrop and drawn at depth = its bottom edge, so a character whose feet are above (behind) that edge is
 * covered and one in front is not. Returns the images (the caller may hide them from a UI camera).
 */
export function buildOcclusion(scene: Phaser.Scene, textureKey: string, occ: boolean[][], gx: number, gy: number, size: number): Phaser.GameObjects.Image[] {
  const out: Phaser.GameObjects.Image[] = [];
  const rows = occ.length, cols = occ[0]?.length ?? 0;
  const src = scene.textures.get(textureKey).getSourceImage() as HTMLImageElement;
  const seen = occ.map((r) => r.map(() => false));
  for (let y0 = 0; y0 < rows; y0++) for (let x0 = 0; x0 < cols; x0++) {
    if (!occ[y0][x0] || seen[y0][x0]) continue;
    const cells: [number, number][] = [];
    const stack: [number, number][] = [[x0, y0]];
    seen[y0][x0] = true;
    while (stack.length) {
      const [x, y] = stack.pop()!;
      cells.push([x, y]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && occ[ny][nx] && !seen[ny][nx]) { seen[ny][nx] = true; stack.push([nx, ny]); }
      }
    }
    const minX = Math.min(...cells.map((c) => c[0])), maxX = Math.max(...cells.map((c) => c[0]));
    const minY = Math.min(...cells.map((c) => c[1])), maxY = Math.max(...cells.map((c) => c[1]));
    const px = Math.floor(gx + minX * size), py = Math.floor(gy + minY * size);
    const pw = Math.ceil((maxX - minX + 1) * size) + 1, ph = Math.ceil((maxY - minY + 1) * size) + 1;
    const canvas = document.createElement("canvas");
    canvas.width = pw; canvas.height = ph;
    const ctx = canvas.getContext("2d")!;
    ctx.beginPath();
    for (const [x, y] of cells) ctx.rect(Math.floor(gx + x * size) - px, Math.floor(gy + y * size) - py, Math.ceil(size) + 1, Math.ceil(size) + 1);
    ctx.clip();
    ctx.drawImage(src, px, py, pw, ph, 0, 0, pw, ph);
    const key = `occ_${textureKey}_${out.length}_${Date.now()}`;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    scene.textures.addCanvas(key, canvas);
    out.push(scene.add.image(px, py, key).setOrigin(0).setDepth(py + ph));
  }
  return out;
}

export const gridToBools = (g: CellGrid | undefined, rows: number, cols: number): boolean[][] =>
  g ? g.cells.map((l) => [...l].map((c) => c === "1")) : Array.from({ length: rows }, () => new Array<boolean>(cols).fill(false));
