/**
 * Where feet can go in town, at 4 picture pixels (小黑 2026-11-30: "沒辦法很靠近物件邊緣" - the 28.7-px cells kept
 * you a whole cell away from a post or a wall). Made by packages/tools/src/townLayers.ts (assets/scenes/<name>.walkfine.json);
 * the server keeps the coarse cells (a coarse cell is walkable when enough of it is walkable here).
 * Movement is continuous: the feet are a small box that must stay on walkable cells; it slides along edges.
 */
export interface FineGrid { cell: number; cols: number; rows: number; cells: string[] }

/** Feet box around the feet point (picture px): half width, how far up, how far down. */
const FOOT_HW = 5, FOOT_UP = 3, FOOT_DOWN = 1;

export class WalkMask {
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  private bits: Uint8Array;

  constructor(cell: number, cols: number, rows: number, bits: Uint8Array) { this.cell = cell; this.cols = cols; this.rows = rows; this.bits = bits; }

  static fromFine(g: FineGrid): WalkMask {
    const bits = new Uint8Array(g.cols * g.rows);
    g.cells.forEach((row, y) => { for (let x = 0; x < g.cols; x++) bits[y * g.cols + x] = row.charCodeAt(x) === 49 ? 1 : 0; });
    return new WalkMask(g.cell, g.cols, g.rows, bits);
  }

  /** From the coarse cells (no fine mask shipped): each coarse cell becomes a block of fine cells. */
  static fromCoarse(grid: readonly string[], coarse: number, fine = 4): WalkMask {
    const rows0 = grid.length, cols0 = grid[0]?.length ?? 0;
    const cols = Math.ceil((cols0 * coarse) / fine), rows = Math.ceil((rows0 * coarse) / fine);
    const bits = new Uint8Array(cols * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const cx = Math.floor(((x + 0.5) * fine) / coarse), cy = Math.floor(((y + 0.5) * fine) / coarse);
      bits[y * cols + x] = grid[cy]?.[cx] === "1" ? 1 : 0;
    }
    return new WalkMask(fine, cols, rows, bits);
  }

  /** Fine cell walkable. */
  cellOk(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.cols && y < this.rows && this.bits[y * this.cols + x] === 1; }
  /** A picture point is on walkable ground. */
  pointOk(px: number, py: number): boolean { return this.cellOk(Math.floor(px / this.cell), Math.floor(py / this.cell)); }
  /** Feet at (px, py) fit: the whole feet box is on walkable ground. */
  feetOk(px: number, py: number): boolean {
    const c = this.cell;
    const x0 = Math.floor((px - FOOT_HW) / c), x1 = Math.floor((px + FOOT_HW) / c);
    const y0 = Math.floor((py - FOOT_UP) / c), y1 = Math.floor((py + FOOT_DOWN) / c);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!this.cellOk(x, y)) return false;
    return true;
  }

  /** Nearest feet position that fits (searching outward from the point), or null. */
  nearest(px: number, py: number, maxR = 60): { x: number; y: number } | null {
    if (this.feetOk(px, py)) return { x: px, y: py };
    const c = this.cell, cx = Math.floor(px / c), cy = Math.floor(py / c);
    for (let r = 1; r <= maxR; r++) {
      let best: { x: number; y: number; d: number } | null = null;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = (cx + dx + 0.5) * c, y = (cy + dy + 0.5) * c;
        if (!this.feetOk(x, y)) continue;
        const d = (x - px) ** 2 + (y - py) ** 2;
        if (!best || d < best.d) best = { x, y, d };
      }
      if (best) return { x: best.x, y: best.y };
    }
    return null;
  }

  /** Straight line between two feet positions stays on walkable ground (sampled every 2 px). */
  lineOk(ax: number, ay: number, bx: number, by: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2);
    for (let i = 1; i <= n; i++) { const t = i / n; if (!this.feetOk(ax + (bx - ax) * t, ay + (by - ay) * t)) return false; }
    return true;
  }

  /**
   * Path for feet from a to b (picture px): A* over fine cells (8 directions, no cutting corners), then straightened
   * (a waypoint is dropped when the walk to the one after it is clear). [] when b cannot be reached. Excludes a.
   */
  path(a: { x: number; y: number }, b: { x: number; y: number }, maxNodes = 40000): { x: number; y: number }[] {
    const goal = this.nearest(b.x, b.y, 8);
    if (!goal) return [];
    if (this.lineOk(a.x, a.y, goal.x, goal.y)) return [goal];
    const c = this.cell, C = this.cols;
    const fits = (x: number, y: number) => this.feetOk((x + 0.5) * c, (y + 0.5) * c);
    const s = { x: Math.floor(a.x / c), y: Math.floor(a.y / c) }, g = { x: Math.floor(goal.x / c), y: Math.floor(goal.y / c) };
    const key = (x: number, y: number) => y * C + x;
    const gScore = new Map<number, number>(), prev = new Map<number, number>();
    // binary heap of [f, key]
    const heap: [number, number][] = [];
    const push = (f: number, k: number) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const h = (x: number, y: number) => { const dx = Math.abs(x - g.x), dy = Math.abs(y - g.y); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    const sk = key(s.x, s.y);
    gScore.set(sk, 0); push(h(s.x, s.y), sk);
    let found = false, seen = 0;
    while (heap.length && seen++ < maxNodes) {
      const [, k] = pop();
      const x = k % C, y = (k / C) | 0;
      if (x === g.x && y === g.y) { found = true; break; }
      const gk = gScore.get(k)!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!fits(nx, ny)) continue;
        if (dx && dy && (!fits(x + dx, y) || !fits(x, y + dy))) continue;
        const nk = key(nx, ny), ng = gk + (dx && dy ? 1.414 : 1);
        if (ng < (gScore.get(nk) ?? Infinity)) { gScore.set(nk, ng); prev.set(nk, k); push(ng + h(nx, ny), nk); }
      }
    }
    if (!found) return [];
    const cells: { x: number; y: number }[] = [];
    for (let k = key(g.x, g.y); k !== sk; k = prev.get(k)!) cells.unshift({ x: ((k % C) + 0.5) * c, y: (((k / C) | 0) + 0.5) * c });
    cells[cells.length - 1] = goal;
    // straighten
    const out: { x: number; y: number }[] = [];
    let from = a, i = 0;
    while (i < cells.length) {
      let j = cells.length - 1;
      while (j > i && !this.lineOk(from.x, from.y, cells[j].x, cells[j].y)) j--;
      out.push(cells[j]); from = cells[j]; i = j + 1;
    }
    return out;
  }
}
