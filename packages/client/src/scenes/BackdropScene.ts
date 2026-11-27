/**
 * DEV-ONLY scene backdrop preview and walk-area editor: /?scene=backdrop&name=<scene>
 * (Fixed Chinese labels on purpose: internal tool, exempt from the i18n rule.)
 * One painted image is the whole scene; a walk grid says where characters may stand; an optional
 * foreground layer (tree crowns, roofs) is drawn over the characters. Characters are y-sorted,
 * have small shadows, and the camera follows inside the image.
 * Edit mode: drag to paint walkable cells (left = walkable, right or Shift = blocked, B = brush size),
 * then "存檔" saves through the dev server to art-source/scenes/<name>.walk.json.
 */
import Phaser from "phaser";
import type { AvatarConfig } from "@lingo/shared";
import { addShadow } from "../art/lighting";
import { AvatarRenderer, AvatarSprite } from "../avatar/render";
import { UI } from "../art/palette";
import { drawFrame, text } from "../ui";

interface SceneEntry { name: string; file: string; fg?: string; walk: string; occ?: string; width: number; height: number; cols: number; rows: number; cell?: number; ox?: number; oy?: number; cw?: number; ch?: number }
interface FurnitureC { id: string; file: string; w: number; h: number; item: string | null }
interface WalkGrid { cols: number; rows: number; cells: string[] }

const CFG: AvatarConfig = { hair: "bob", eyes: "round", top: "tunic", bottom: "trousers", shoes: "boots", accessory: "none", colors: { skin: 1, hair: 1, top: 0, bottom: 0, shoes: 0, accessory: 0 } };

export class BackdropScene extends Phaser.Scene {
  private entry!: SceneEntry;
  private walk: boolean[][] = [];
  private cw = 32; private ch = 32;
  /** Grid offset inside the image (square cells, grid centred when the aspect differs). */
  private gx = 0; private gy = 0;
  private me!: AvatarSprite;
  private meShadow!: Phaser.GameObjects.Image;
  private cell = { x: 0, y: 0 };
  private route: { x: number; y: number }[] = [];
  private stepAt = 0;
  private moving = false;
  /** The two still characters (exposed for screenshots). */
  npcs: AvatarSprite[] = [];
  private lastWalk = "";
  private editing = false;
  /** Which grid the editor paints: walkable area, or occlusion (half-size cells). */
  private layer: "walk" | "occ" = "walk";
  private occ: boolean[][] = [];
  private occPieces: Phaser.GameObjects.Image[] = [];
  private brush = 1;
  private overlay!: Phaser.GameObjects.Graphics;
  private status!: Phaser.GameObjects.Text;
  private ui!: Phaser.Cameras.Scene2D.Camera;
  private uiObjs: Phaser.GameObjects.GameObject[] = [];
  private keys?: Record<string, Phaser.Input.Keyboard.Key>;

  constructor() { super("Backdrop"); }

  preload(): void {
    const manifest = this.cache.json.get("asset-manifest") as { scenes?: SceneEntry[] } | undefined;
    const name = new URLSearchParams(location.search).get("name") ?? "demo";
    const e = manifest?.scenes?.find((s) => s.name === name);
    if (!e) return;
    this.entry = e;
    this.load.image(`scene_${e.name}`, `assets/${e.file}`);
    if (e.fg) this.load.image(`scene_${e.name}_fg`, `assets/${e.fg}`);
    this.load.json(`scene_${e.name}_walk`, `assets/${e.walk}?t=${Date.now()}`);
    if (e.occ) this.load.json(`scene_${e.name}_occ`, `assets/${e.occ}?t=${Date.now()}`);
    const furniture = (this.cache.json.get("asset-manifest") as { furnitureC?: FurnitureC[] }).furnitureC ?? [];
    if (e.name.startsWith("house")) for (const f of furniture) this.load.image(`cfurn_${f.id}`, `assets/${f.file}`);
  }

  create(): void {
    const W = this.scale.width, H = this.scale.height;
    if (!this.entry) { text(this, W / 2, H / 2, "找不到場景：請先放 art-source/scenes/<名稱>.png 並執行 npm run art:scenes", 14, { origin: 0.5 }); return; }
    const e = this.entry;
    const grid = this.cache.json.get(`scene_${e.name}_walk`) as WalkGrid;
    this.walk = grid.cells.map((l) => [...l].map((c) => c === "1"));
    this.cw = this.ch = e.cell ?? Math.min(e.width / e.cols, e.height / e.rows);
    if (e.cw && e.ch) { this.cw = e.cw; this.ch = e.ch; } // grid laid on a room's floor (cells may be non-square)
    this.gx = e.ox ?? 0; this.gy = e.oy ?? 0;
    const occGrid = e.occ ? (this.cache.json.get(`scene_${e.name}_occ`) as WalkGrid | undefined) : undefined;
    this.occ = occGrid ? occGrid.cells.map((l) => [...l].map((c) => c === "1")) : Array.from({ length: e.rows * 2 }, () => new Array<boolean>(e.cols * 2).fill(false));
    // Display: the town at 4/3 so a character 1/16 of the image tall is drawn at exactly 1:1 screen
    // pixels; interiors fit the screen height. ?zoom= overrides. Downscaled backdrops use smooth filtering.
    const qp = new URLSearchParams(location.search);
    const zoom = Number(qp.get("zoom")) || (e.name === "town" ? 4 / 3 : e.name.startsWith("house") ? Math.min(1, H / e.height) : 1);
    if (zoom < 1) this.textures.get(`scene_${e.name}`).setFilter(Phaser.Textures.FilterMode.LINEAR);

    // world: base image, characters (depth = feet y), foreground on top of everything in the world
    this.add.image(0, 0, `scene_${e.name}`).setOrigin(0).setDepth(-1);
    if (e.fg) this.add.image(0, 0, `scene_${e.name}_fg`).setOrigin(0).setDepth(1e6);
    // C-style characters when imported (64x64 frames, figure ~58 px tall); ?avatar=old for the 48x64 set
    const style = qp.get("avatar") ?? (AvatarRenderer.styleA(this) ? "a" : this.registry.get("avatarC") ? "c" : "old");
    const renderer = new AvatarRenderer(this, style === "a" ? "a" : style === "c" ? "c" : 2);
    // the 48x64 character at 1 screen pixel per art pixel (pass &h=<image pixels> to try other sizes)
    // interiors are close-ups: there a character is about 1/6 of the image height
    const charH = Number(qp.get("h")) || (e.name.startsWith("house") ? e.height / 6 : 0);
    // style A: whole-number screen scale (x3 by default, ?px=2|3|4) so the art stays sharp
    const scale = style === "a" ? (Number(qp.get("px")) || 3) / zoom : charH ? charH / 64 : 1 / zoom;
    const start = this.firstWalkable();
    this.cell = start;
    const p = this.cellCentre(start.x, start.y);
    this.me = new AvatarSprite(this, renderer, CFG, p.x, p.y, scale, "soft");
    this.me.image.setDepth(p.y);
    this.meShadow = addShadow(this, p.x, p.y, 16, scale * 2, this.shadowColor()).setDepth(p.y - 0.5);
    // two still characters to check depth sorting against each other and the foreground
    for (const [dx, dy] of [[3, 0], [-2, 2]]) {
      const c = this.nearestWalkable(start.x + dx, start.y + dy);
      if (!c) continue;
      const q = this.cellCentre(c.x, c.y);
      const npc = new AvatarSprite(this, renderer, { ...CFG, colors: { ...CFG.colors, top: 3 + dx, hair: 4 } }, q.x, q.y, scale, "soft");
      npc.play("idleDown"); npc.image.setDepth(q.y);
      this.npcs.push(npc);
      addShadow(this, q.x, q.y, 16, scale * 2, this.shadowColor()).setDepth(q.y - 0.5);
    }
    this.overlay = this.add.graphics().setDepth(2e6).setVisible(false);

    const cam = this.cameras.main;
    cam.setZoom(zoom);
    if (e.width * zoom <= W && e.height * zoom <= H) cam.centerOn(e.width / 2, e.height / 2); // whole scene fits: keep it centred
    else { cam.setBounds(0, 0, e.width, e.height); cam.startFollow(this.me.image, true, 0.15, 0.15); }

    // screen-space UI on its own camera
    this.ui = this.cameras.add(0, 0, W, H);
    const bar = this.add.graphics();
    drawFrame(bar, 8, 8, W - 16, 40, UI.panel);
    this.uiObjs.push(bar);
    this.status = text(this, 18, 28, "", 12, { origin: [0, 0.5], color: UI.text });
    this.uiObjs.push(this.status);
    const btn = (label: string, x: number, fn: () => void) => {
      const g = this.add.graphics(); drawFrame(g, x, 14, 92, 28, UI.panelLight);
      const t = text(this, x + 46, 28, label, 12, { origin: 0.5, color: UI.accentText, bold: true });
      const z = this.add.zone(x, 14, 92, 28).setOrigin(0).setInteractive({ useHandCursor: true }).on("pointerup", (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); fn(); });
      this.uiObjs.push(g, t, z);
    };
    const toggle = (layer: "walk" | "occ") => {
      this.editing = !(this.editing && this.layer === layer);
      this.layer = layer;
      this.overlay.setVisible(this.editing); this.drawOverlay(); this.refreshStatus();
    };
    btn("編輯可走範圍", W - 510, () => toggle("walk"));
    btn("編輯遮擋區", W - 410, () => toggle("occ"));
    btn("全部可走", W - 310, () => { this.fill(true); });
    btn("全部不可走", W - 210, () => { this.fill(false); });
    btn("存檔", W - 110, () => void this.save());
    for (const o of this.uiObjs) cam.ignore(o);
    this.ui.ignore(this.children.list.filter((o) => !this.uiObjs.includes(o)));
    this.buildOcclusion();
    if (e.name.startsWith("house")) this.furnishSample();

    // input: click to walk (or paint in edit mode), arrows/WASD to step, B = brush size
    this.input.mouse?.disableContextMenu();
    const paint = (ptr: Phaser.Input.Pointer) => {
      if (!this.editing || !ptr.isDown || ptr.y < 50) return;
      const wp = cam.getWorldPoint(ptr.x, ptr.y);
      const occ = this.layer === "occ", sx = occ ? this.cw / 2 : this.cw, sy = occ ? this.ch / 2 : this.ch;
      const cx = Math.floor((wp.x - this.gx) / sx), cy = Math.floor((wp.y - this.gy) / sy);
      const val = !(ptr.rightButtonDown() || this.keys?.SHIFT?.isDown);
      const r = Math.floor(this.brush / 2);
      const grid = occ ? this.occ : this.walk;
      for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (grid[y]?.[x] !== undefined) grid[y][x] = val;
      this.drawOverlay();
      if (occ) this.buildOcclusion();
    };
    this.input.on("pointerdown", (ptr: Phaser.Input.Pointer) => {
      if (ptr.y < 50) return;
      if (this.editing) { paint(ptr); return; }
      const wp = cam.getWorldPoint(ptr.x, ptr.y);
      this.route = this.findPath(this.cell, { x: Math.floor((wp.x - this.gx) / this.cw), y: Math.floor((wp.y - this.gy) / this.ch) });
    });
    this.input.on("pointermove", paint);
    if (this.input.keyboard) {
      this.keys = this.input.keyboard.addKeys("UP,DOWN,LEFT,RIGHT,W,A,S,D,SHIFT") as Record<string, Phaser.Input.Keyboard.Key>;
      this.input.keyboard.on("keydown-B", () => { this.brush = this.brush === 1 ? 3 : this.brush === 3 ? 5 : 1; this.refreshStatus(); });
    }
    this.refreshStatus();
  }

  update(time: number): void {
    if (!this.me) return;
    this.meShadow.setPosition(Math.round(this.me.image.x + 2), Math.round(this.me.image.y + 2));
    if (time < this.stepAt) return;
    let next = this.route.shift();
    if (!next && this.keys && !this.editing) {
      const k = this.keys;
      const dx = (k.RIGHT.isDown || k.D.isDown ? 1 : 0) - (k.LEFT.isDown || k.A.isDown ? 1 : 0);
      const dy = (k.DOWN.isDown || k.S.isDown ? 1 : 0) - (k.UP.isDown || k.W.isDown ? 1 : 0);
      if (dx || dy) { const n = { x: this.cell.x + (dx || 0), y: this.cell.y + (dx ? 0 : dy) }; if (this.isWalk(n.x, n.y)) next = n; }
    }
    if (!next) { if (this.moving) { this.moving = false; this.me.play("idleDown"); } return; }
    const dir = next.x > this.cell.x ? "right" : next.x < this.cell.x ? "left" : next.y < this.cell.y ? "up" : "down";
    const walkAnim = dir === "up" ? "walkUp" : dir === "down" ? "walkDown" : "walkSide";
    if (!this.moving || this.lastWalk !== walkAnim) this.me.play(walkAnim);
    this.moving = true; this.lastWalk = walkAnim;
    this.me.image.setFlipX(dir === "left");
    this.cell = next;
    const p = this.cellCentre(next.x, next.y);
    this.tweens.add({ targets: this.me.image, x: p.x, y: p.y, duration: 140 });
    this.me.image.setDepth(p.y); this.meShadow.setDepth(p.y - 0.5);
    this.stepAt = time + 150;
  }

  // ---- grid helpers -------------------------------------------------------------------------
  private inGrid(x: number, y: number) { return x >= 0 && y >= 0 && x < this.entry.cols && y < this.entry.rows; }
  private isWalk(x: number, y: number) { return this.inGrid(x, y) && this.walk[y][x]; }
  private cellCentre(x: number, y: number) { return { x: this.gx + (x + 0.5) * this.cw, y: this.gy + (y + 0.85) * this.ch }; }
  private firstWalkable(): { x: number; y: number } {
    const cx = Math.floor(this.entry.cols / 2), cy = Math.floor(this.entry.rows / 2);
    return this.nearestWalkable(cx, cy) ?? { x: cx, y: cy };
  }
  private nearestWalkable(x0: number, y0: number): { x: number; y: number } | null {
    for (let r = 0; r < Math.max(this.entry.cols, this.entry.rows); r++) for (let y = y0 - r; y <= y0 + r; y++) for (let x = x0 - r; x <= x0 + r; x++) if (this.isWalk(x, y)) return { x, y };
    return null;
  }
  private findPath(from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number }[] {
    if (!this.isWalk(to.x, to.y)) return [];
    const cols = this.entry.cols, key = (x: number, y: number) => y * cols + x;
    const prev = new Map<number, number>([[key(from.x, from.y), -1]]);
    const q = [key(from.x, from.y)];
    while (q.length) {
      const k = q.shift()!, x = k % cols, y = (k / cols) | 0;
      if (x === to.x && y === to.y) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, nk = key(nx, ny);
        if (!prev.has(nk) && this.isWalk(nx, ny)) { prev.set(nk, k); q.push(nk); }
      }
    }
    const end = key(to.x, to.y);
    if (!prev.has(end)) return [];
    const path: { x: number; y: number }[] = [];
    for (let k = end; k !== key(from.x, from.y); k = prev.get(k)!) path.unshift({ x: k % cols, y: (k / cols) | 0 });
    return path;
  }
  private fill(v: boolean) {
    if (this.layer === "occ") { this.occ = this.occ.map((r) => r.map(() => v)); this.buildOcclusion(); }
    else this.walk = this.walk.map((r) => r.map(() => v));
    this.drawOverlay();
  }

  /** Brown shadows on wooden floors, green ones outdoors. */
  private shadowColor(): string | undefined { return this.entry.name.startsWith("house") ? "#8a5530" : undefined; }

  /** A sample furniture layout on the room grid (bottom-centred on each footprint, y-sorted with characters). */
  private furnishSample(): void {
    const put = (id: string, col: number, row: number, w: number, h: number, flat = false) => {
      const key = `cfurn_${id}`;
      if (!this.textures.exists(key)) return;
      const x = this.gx + (col + w / 2) * this.cw, bottom = this.gy + (row + h) * this.ch;
      const img = this.add.image(Math.round(x), Math.round(bottom), key).setOrigin(0.5, 1).setDepth(flat ? 0 : bottom);
      if (!flat) this.ui?.ignore(addShadow(this, x, bottom, img.width * 0.8, 1, "#8a5530", 0.35).setDepth(bottom - 1));
      this.ui?.ignore(img);
    };
    put("rug_round", 3, 3, 2, 2, true);
    put("bed_small", 0, 1, 2, 2);
    put("bookshelf", 2, 0, 2, 1);
    put("wardrobe", 6, 0, 2, 1);
    put("table_round", 3, 3, 2, 1);
    put("chair", 5, 3, 1, 1);
    put("plant", 7, 2, 1, 1);
    put("floor_lamp", 0, 4, 1, 1);
    put("chest", 6, 5, 2, 1);
  }

  /**
   * Occluders: each connected patch of occlusion cells is cut out of the backdrop and drawn at depth =
   * its bottom edge, so a character whose feet are above (behind) that edge is covered, one in front is not.
   */
  private buildOcclusion(): void {
    for (const p of this.occPieces) p.destroy();
    this.occPieces = [];
    const e = this.entry, rows = this.occ.length, cols = this.occ[0]?.length ?? 0, size = this.cw / 2;
    const src = this.textures.get(`scene_${e.name}`).getSourceImage() as HTMLImageElement;
    const seen = rows ? this.occ.map((r) => r.map(() => false)) : [];
    for (let y0 = 0; y0 < rows; y0++) for (let x0 = 0; x0 < cols; x0++) {
      if (!this.occ[y0][x0] || seen[y0][x0]) continue;
      const cells: [number, number][] = [];
      const stack: [number, number][] = [[x0, y0]];
      seen[y0][x0] = true;
      while (stack.length) {
        const [x, y] = stack.pop()!;
        cells.push([x, y]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && this.occ[ny][nx] && !seen[ny][nx]) { seen[ny][nx] = true; stack.push([nx, ny]); }
        }
      }
      const minX = Math.min(...cells.map((c) => c[0])), maxX = Math.max(...cells.map((c) => c[0]));
      const minY = Math.min(...cells.map((c) => c[1])), maxY = Math.max(...cells.map((c) => c[1]));
      const px = Math.floor(this.gx + minX * size), py = Math.floor(this.gy + minY * size);
      const pw = Math.ceil((maxX - minX + 1) * size) + 1, ph = Math.ceil((maxY - minY + 1) * size) + 1;
      const key = `occ_${e.name}_${this.occPieces.length}_${Date.now()}`;
      const canvas = document.createElement("canvas");
      canvas.width = pw; canvas.height = ph;
      const ctx = canvas.getContext("2d")!;
      ctx.beginPath();
      for (const [x, y] of cells) ctx.rect(Math.floor(this.gx + x * size) - px, Math.floor(this.gy + y * size) - py, Math.ceil(size) + 1, Math.ceil(size) + 1);
      ctx.clip();
      ctx.drawImage(src, px, py, pw, ph, 0, 0, pw, ph);
      if (this.textures.exists(key)) this.textures.remove(key);
      this.textures.addCanvas(key, canvas);
      const img = this.add.image(px, py, key).setOrigin(0).setDepth(py + ph);
      this.ui?.ignore(img);
      this.occPieces.push(img);
    }
  }

  private drawOverlay(): void {
    const g = this.overlay.clear();
    if (!this.editing) return;
    if (this.layer === "occ") {
      const size = this.cw / 2;
      for (let y = 0; y < this.occ.length; y++) for (let x = 0; x < this.occ[y].length; x++) {
        if (this.occ[y][x]) g.fillStyle(0x4a6cff, 0.45).fillRect(this.gx + x * size, this.gy + y * size, size, size);
      }
      return;
    }
    for (let y = 0; y < this.entry.rows; y++) for (let x = 0; x < this.entry.cols; x++) {
      g.fillStyle(this.walk[y][x] ? 0x5fd35f : 0xe0484f, this.walk[y][x] ? 0.22 : 0.38).fillRect(this.gx + x * this.cw, this.gy + y * this.ch, this.cw, this.ch);
    }
    g.lineStyle(1, 0xffffff, 0.15);
    const x1 = this.gx + this.entry.cols * this.cw, y1 = this.gy + this.entry.rows * this.ch;
    for (let x = 0; x <= this.entry.cols; x++) g.lineBetween(this.gx + x * this.cw, this.gy, this.gx + x * this.cw, y1);
    for (let y = 0; y <= this.entry.rows; y++) g.lineBetween(this.gx, this.gy + y * this.ch, x1, this.gy + y * this.ch);
  }

  private refreshStatus(extra = ""): void {
    const e = this.entry;
    const what = this.layer === "occ" ? "遮擋區（藍）：左鍵塗、右鍵或 Shift 擦" : "可走範圍：左鍵塗可走、右鍵或 Shift 塗不可走";
    this.status.setText(`${e.name}  ${e.width}×${e.height}  格 ${e.cols}×${e.rows}  ${this.editing ? `編輯${what}、B 筆刷 ${this.brush}` : "點地面走路／方向鍵"}  ${extra}`);
  }

  private async save(): Promise<void> {
    const pack = (g: boolean[][]) => JSON.stringify({ cols: g[0]?.length ?? 0, rows: g.length, cells: g.map((r) => r.map((v) => (v ? "1" : "0")).join("")) });
    const post = (kind: "walk" | "occ", body: string) => fetch(`/__dev/scene-walk?name=${encodeURIComponent(this.entry.name)}&kind=${kind}`, { method: "POST", headers: { "content-type": "application/json" }, body });
    try {
      const [a, b] = await Promise.all([post("walk", pack(this.walk)), post("occ", pack(this.occ))]);
      this.refreshStatus(a.ok && b.ok ? "已存檔 ✓（可走範圍＋遮擋區）" : `存檔失敗（${a.status}/${b.status}）`);
    } catch { this.refreshStatus("存檔失敗（開發伺服器？）"); }
  }
}
