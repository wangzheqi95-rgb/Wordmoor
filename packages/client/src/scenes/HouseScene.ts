import Phaser from "phaser";
import { music } from "../music";
import { EMOTES, HOUSE_VISITS, itemById, PRESET_PHRASES, tierOf, newHouse, sellBackPrice, type GuestNote, type HouseState, type HouseVisits, type I18nKey, type NoteSend, type OwnedItem } from "@lingo/shared";
import { goHome } from "../flow";
import { addTimeGlows, timeLight } from "../art/timeLight";
import { loadBackdrop, sceneEntry } from "../art/backdrop";
import { paintRoom } from "../art/interior";
import { addShadow, sunOverlay } from "../art/lighting";
import { defaultAvatar } from "../avatar/defaults";
import { AvatarRenderer, AvatarSprite } from "../avatar/render";
import { t } from "../i18n";
import { ensureAccount, fetchProfile, likeHouse, noteApi, saveServerSettings, shopApi, visitHouse } from "../net/api";
import { EMOTE_GLYPHS } from "../net/townClient";
import { sound } from "../sound";
import { state } from "../state";
import { button, isPortrait, panel, text } from "../ui";

const TILE = 16;
/** Furniture you can walk over (flat on the floor). */
const WALK_OVER = /rug|mat|carpet/;
/** Above every floor depth (depthAt), below the UI. */
const FG_DEPTH = 2.5;
type Cell = { x: number; y: number };
type Pt = { x: number; y: number };
interface IsoQuad { top: [number, number]; right: [number, number]; near: [number, number]; left: [number, number]; door: number[]; heroH: number }

/** Your house (arrange furniture) or someone else's (visit, read-only). */
export class HouseScene extends Phaser.Scene {
  private house: HouseState = newHouse();
  private ownerName = "";
  private likes = 0;
  private visiting: string | null = null;
  private online = false;
  private edit = false;
  private selected: OwnedItem | null = null;
  private toast = "";
  /** Message board notes, whether we are the owner's friend, the owner's visit setting, closed to us. */
  private notes: GuestNote[] = [];
  private friend = false;
  private visits: HouseVisits = "everyone";
  private closed = false;
  private picker: Phaser.GameObjects.Container | null = null;
  /** Floor origin on screen and one cell's size (cells are non-square on a C backdrop). */
  private grid = { x: 0, y: 0, cw: 32, ch: 32 };
  /**
   * Isometric D room (2026-11-29): the floor is a 4-sided shape on the picture; cell (u, v) maps by bilinear
   * interpolation of its corners (top = u0 v0, right = u max, left = v max, near = both). null = square grid.
   */
  private iso: { top: Pt; right: Pt; left: Pt; near: Pt; door: number[]; heroH: number } | null = null;
  /** Walking around (feedback item 4, 2026-11-28): the hero's cell (row grid.h = the door step), path, keys. */
  private heroAt: Cell | null = null;
  private heroImg: Phaser.GameObjects.Image | null = null;
  private heroAv: AvatarSprite | null = null;
  private walkPath: Cell[] = [];
  private stepAt = 0;
  private leaving = false;
  private keys: Record<string, Phaser.Input.Keyboard.Key> = {};
  /** A quick key tap between steps (released before the next step was allowed) still moves once. */
  private queuedDir: Cell | null = null;
  private light: ReturnType<typeof timeLight> | null = null;
  /** Which way the hero faces at rest (keeps the last walking direction) and which foot leads the next step. */
  private heroFacing: "idleDown" | "idleUp" | "idleSide" = "idleDown";
  private heroFoot: 0 | 1 = 0;

  constructor() { super("House"); }

  init(data: { userId?: string; name?: string }): void {
    this.visiting = data?.userId && data.userId !== state.account?.userId ? data.userId : null;
    this.ownerName = data?.name ?? "";
    this.edit = false;
    this.selected = null;
    this.toast = "";
    this.house = newHouse();
    this.notes = []; this.friend = false; this.visits = "everyone"; this.closed = false; this.picker = null;
    this.heroAt = null; this.heroImg = null; this.heroAv = null; this.walkPath = []; this.leaving = false; this.queuedDir = null;
  }

  /** C-style room backdrops (house-<tier>) and the C furniture art that stands in for shop items. */
  preload(): void {
    const m = this.cache.json.get("asset-manifest") as { scenes?: { name: string }[]; furnitureC?: { id: string; file: string }[] } | undefined;
    for (const sc of m?.scenes ?? []) if (sc.name.startsWith("house-")) {
      const e = sceneEntry(this, sc.name);
      if (e) loadBackdrop(this, e);
      const qf = (e as { quad?: string } | null)?.quad;
      if (e && qf && !this.cache.json.exists(`scene_${e.name}_quad`)) this.load.json(`scene_${e.name}_quad`, `assets/${qf}`);
    }
    for (const f of m?.furnitureC ?? []) if (!this.textures.exists(`cfurn_${f.id}`)) this.load.image(`cfurn_${f.id}`, `assets/${f.file}`);
  }

  /** C furniture texture for a shop item, if one was drawn (manifest furnitureC[].item). */
  private cFurniture(itemId: string): string | null {
    const m = this.cache.json.get("asset-manifest") as { furnitureC?: { id: string; item: string | null }[] } | undefined;
    const f = m?.furnitureC?.find((x) => x.item === itemId);
    return f && this.textures.exists(`cfurn_${f.id}`) ? `cfurn_${f.id}` : null;
  }

  create(): void {
    music.play("house");
    this.light = timeLight(this, "interior", null);
    if (this.input.keyboard) {
      this.keys = this.input.keyboard.addKeys("UP,DOWN,LEFT,RIGHT,W,A,S,D", false) as Record<string, Phaser.Input.Keyboard.Key>;
      const dirs: Record<string, Cell> = { ArrowUp: { x: 0, y: -1 }, w: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 }, s: { x: 0, y: 1 }, ArrowLeft: { x: -1, y: 0 }, a: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, d: { x: 1, y: 0 } };
      this.input.keyboard.on("keydown", (e: KeyboardEvent) => { if (e.repeat) return; const d = dirs[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (d) this.queuedDir = d; });
    }
    this.draw();
    void this.fetchData();
  }

  private async fetchData(): Promise<void> {
    if (this.visiting) {
      try { await ensureAccount(state.native); } catch { /* offline */ }
      const v = await visitHouse(this.visiting);
      if (v === "private") { this.closed = true; this.online = true; }
      else if (v) { this.house = v.house; this.ownerName = v.name; this.likes = v.likes; this.online = true; this.notes = v.notes ?? []; this.friend = !!v.friend; }
    } else {
      try { await ensureAccount(state.native); } catch { /* offline */ }
      const p = await fetchProfile();
      if (p) {
        this.house = p.house; this.online = true;
        const v = await visitHouse(p.userId);
        if (v && v !== "private") { this.likes = v.likes; this.notes = v.notes ?? []; this.visits = v.visits ?? "everyone"; }
      }
    }
    if (this.scene.isActive()) this.draw();
  }

  private draw(): void {
    this.children.removeAll(true);
    this.light?.clear();
    const W = this.scale.width, H = this.scale.height;
    const portrait = isPortrait(this);
    const tier = tierOf(this.house);
    const title = this.visiting ? `${this.ownerName} · ${t(`room.house.${tier.id}` as I18nKey)}` : `${t("room.title")} · ${t(`room.house.${tier.id}` as I18nKey)}`;
    text(this, W / 2, 28, title, 24, { origin: 0.5, color: "#f5b453", bold: true });
    text(this, W / 2, 52, this.online ? t("house.likes", { n: this.likes }) : t("room.offline"), 14, { origin: 0.5, color: this.online ? "#f29bb8" : "#a99bb5" });

    const areaW = portrait ? W - 32 : W * 0.66, areaH = portrait ? H * 0.5 : H - 170;
    const e = sceneEntry(this, `house-${tier.id}`);
    let ox: number, oy = 80, gw: number, gh: number;
    /** Scale of C art (backdrop pixels -> screen), when the C room is used. */
    let cz = 0;
    this.iso = null;
    const quad = e ? (this.cache.json.get(`scene_${e.name}_quad`) as IsoQuad | undefined) : undefined;
    if (e && quad && this.textures.exists(`scene_${e.name}`)) {
      // D room (isometric): crop to the room, scale to fit; floor cells follow the floor's corners
      const cx0 = 0, cx1 = e.width, cy0 = 0, cy1 = e.height;
      cz = Math.min(areaW / (cx1 - cx0), areaH / (cy1 - cy0));
      gw = (cx1 - cx0) * cz; gh = (cy1 - cy0) * cz;
      ox = portrait ? (W - gw) / 2 : 24 + (areaW - gw) / 2;
      const room = this.add.image(ox, oy, `scene_${e.name}`).setOrigin(0).setScale(cz);
      this.light?.add(room);
      // front walls and the door drawn over whoever stands inside (art 12/27); the door step is outside, in front of them
      if (this.textures.exists(`scene_${e.name}_fg`)) { const fg = this.add.image(ox, oy, `scene_${e.name}_fg`).setOrigin(0).setScale(cz).setDepth(FG_DEPTH); this.light?.add(fg); }
      if (this.light) addTimeGlows(this, e.name, this.light.weights(), (x, y, r) => ({ x: ox + x * cz, y: oy + y * cz, r: r * cz }), 1.6);
      const P = (q: [number, number]): Pt => ({ x: ox + q[0] * cz, y: oy + q[1] * cz });
      this.iso = { top: P(quad.top), right: P(quad.right), left: P(quad.left), near: P(quad.near), door: quad.door, heroH: quad.heroH * cz };
      const tl = this.iso.top, tr = this.iso.right;
      this.grid = { x: ox, y: oy, cw: Math.hypot(tr.x - tl.x, tr.y - tl.y) / tier.grid.w, ch: Math.hypot(this.iso.left.x - tl.x, this.iso.left.y - tl.y) / tier.grid.h };
    } else if (e?.cw && e.ch && e.ox !== undefined && e.oy !== undefined && this.textures.exists(`scene_${e.name}`) && e.cols === tier.grid.w && e.rows === tier.grid.h + 1) {
      // C room backdrop: crop to the room (walls + door step), scale to fit; the floor grid is rows 1.. of its grid
      const cx0 = Math.max(0, e.ox - e.cw), cx1 = Math.min(e.width, e.ox + (e.cols + 1) * e.cw);
      const cy0 = Math.max(0, e.oy - 2.6 * e.ch), cy1 = Math.min(e.height, e.oy + (e.rows + 1.5) * e.ch);
      cz = Math.min(areaW / (cx1 - cx0), areaH / (cy1 - cy0));
      gw = (cx1 - cx0) * cz; gh = (cy1 - cy0) * cz;
      ox = portrait ? (W - gw) / 2 : 24 + (areaW - gw) / 2;
      // always nearest-neighbour (pixel art): a smoothed downscale here blurred the room (and, since the filter sticks
      // to the texture, the look page's room too) - 2026-11-28 play-test
      this.add.image(ox - cx0 * cz, oy - cy0 * cz, `scene_${e.name}`).setOrigin(0).setScale(cz).setCrop(cx0, cy0, cx1 - cx0, cy1 - cy0);
      this.grid = { x: ox + (e.ox - cx0) * cz, y: oy + (e.oy + e.ch - cy0) * cz, cw: e.cw * cz, ch: e.ch * cz };
    } else {
      // procedural room (panelled wall, plank floor, window light), integer zoom; one texture per house size
      const zoom = Math.max(1, Math.floor(Math.min(areaW / (tier.grid.w * TILE), areaH / ((tier.grid.h + 1) * TILE))));
      gw = tier.grid.w * TILE * zoom; gh = (tier.grid.h + 1) * TILE * zoom;
      ox = portrait ? (W - gw) / 2 : 24 + (areaW - gw) / 2;
      this.grid = { x: ox, y: oy + TILE * zoom, cw: TILE * zoom, ch: TILE * zoom };
      const roomKey = `room_${tier.grid.w}x${tier.grid.h + 1}`;
      if (!this.textures.exists(roomKey)) {
        const canvas = document.createElement("canvas");
        canvas.width = tier.grid.w * TILE; canvas.height = (tier.grid.h + 1) * TILE;
        paintRoom(canvas.getContext("2d")!, tier.grid.w, tier.grid.h + 1, TILE, 1, Math.max(1, tier.grid.w - 2));
        this.textures.addCanvas(roomKey, canvas);
      }
      this.add.image(ox, oy, roomKey).setOrigin(0).setScale(zoom);
      const sun = sunOverlay(this, gw, gh);
      if (sun) this.add.image(ox, oy, sun).setOrigin(0).setDepth(3);
    }
    const G = this.grid;
    if (this.edit && this.iso) {
      // isometric floor: outline every cell, one tap area that finds the cell under the finger
      const gfx = this.add.graphics().setDepth(1.5).lineStyle(1, 0xffffff, 0.3);
      for (let x = 0; x < tier.grid.w; x++) for (let y = 0; y < tier.grid.h; y++) gfx.strokePoints(this.cellPoly(x, y), true);
      this.floorZone((c) => { if (c.y < tier.grid.h) void this.tapCell(c.x, c.y); });
    } else if (this.edit) for (let x = 0; x < tier.grid.w; x++) for (let y = 0; y < tier.grid.h; y++) {
      const z = this.add.zone(G.x + x * G.cw, G.y + y * G.ch, G.cw, G.ch).setOrigin(0).setInteractive().on("pointerup", () => void this.tapCell(x, y));
      if (cz) this.add.rectangle(z.x, z.y, G.cw, G.ch).setOrigin(0).setStrokeStyle(1, 0xffffff, 0.25);
    }
    // draw back-to-front (by footprint bottom) instead of using depth, so UI added later stays on top
    const bottomOf = (i: OwnedItem) => i.at!.y + (itemById(i.itemId)?.size.h ?? 1);
    for (const it of this.house.items.filter((i) => i.at).sort((a, b) => bottomOf(a) - bottomOf(b))) {
      // anchored at the bottom centre of its footprint: 3/4-view art taller than the footprint rises above it
      const size = itemById(it.itemId)?.size ?? { w: 1, h: 1 };
      // square grid: bottom centre of the footprint; isometric: the footprint's centre, a little toward the front
      const anchor = this.iso ? this.pt(it.at!.x + size.w / 2 + 0.25, it.at!.y + size.h / 2 + 0.25) : { x: G.x + (it.at!.x + size.w / 2) * G.cw, y: G.y + (it.at!.y + size.h) * G.ch };
      const x = anchor.x, bottom = anchor.y;
      const cKey = cz ? this.cFurniture(it.itemId) : null;
      if (cKey) this.add.existing(addShadow(this, x, bottom, this.textures.get(cKey).getSourceImage().width * cz * 0.8, 1, "#8a5530", 0.35)).setDepth(this.depthAt(bottom) - 0.00001);
      // C art is drawn at the backdrop's own scale; older 16px-grid art is scaled to the cell width
      const img = this.add.image(x, bottom, cKey ?? `furn_${it.itemId}`).setOrigin(0.5, 1).setScale(cKey ? cz : G.cw / TILE)
        .setDepth(WALK_OVER.test(it.itemId) ? 2 : this.depthAt(bottom));
      this.light?.add(img);
      if (this.edit) {
        img.setInteractive({ useHandCursor: true }).on("pointerup", () => { this.selected = it; this.toast = ""; this.draw(); });
        if (this.selected?.uid === it.uid) img.setTint(0xf5b453);
      }
    }
    this.heroImg = null; this.heroAv = null;
    if (this.canWalk()) this.drawWalk(cz > 0);

    // Side / bottom panel
    const px = portrait ? 24 : 24 + areaW + 16, py = portrait ? oy + gh + 16 : 80;
    const pw = portrait ? W - 48 : W - px - 24, ph = portrait ? H - py - 80 : H - py - 80;
    panel(this, px, py, pw, ph);
    if (this.edit) this.drawEditPanel(px, py, pw, ph);
    else if (this.visiting) {
      if (this.closed) text(this, px + pw / 2, py + 40, t("house.closed"), 15, { origin: 0.5, wrap: pw - 30, align: "center", color: "#a99bb5" });
      else if (this.online) {
        button(this, px + pw / 2, py + 30, pw - 40, 40, t("town.like"), () => void this.like(), 17);
        this.drawBoard(px, py + 62, pw, ph - 62 - 56, false);
        button(this, px + pw / 2, py + ph - 30, pw - 40, 40, t("house.leaveNote"), () => this.openNotePicker(), 17);
      }
    } else {
      if (this.online) {
        button(this, px + pw / 2, py + 30, pw - 40, 40, t("house.edit"), () => { this.edit = true; this.draw(); }, 17);
        button(this, px + pw / 2, py + 76, pw - 40, 40, t("menu.shop"), () => this.scene.start("Shop"), 17);
        // who may come in (design doc §7.3 / §16.2)
        button(this, px + pw / 2, py + 122, pw - 40, 40, t("house.visits", { who: t(`house.visits.${this.visits}` as I18nKey) }), () => void this.cycleVisits(), 14);
        this.drawBoard(px, py + 150, pw, ph - 150, true);
      } else text(this, px + 12, py + 12, t("room.soon"), 14, { wrap: pw - 24, color: "#a99bb5" });
    }
    if (this.toast) text(this, W / 2, H - 76, this.toast, 15, { origin: 0.5, color: "#f08a5c" });
    button(this, W / 2, H - 36, 200, 44, this.edit ? t("house.done") : t("common.back"), () => {
      if (this.edit) { this.edit = false; this.selected = null; this.draw(); } else if (this.visiting) this.scene.start("Town"); else goHome(this, "home");
    }, 18);
  }

  // ---- walking (feedback item 4) ---------------------------------------------------
  private canWalk(): boolean { return !this.edit && !this.closed; }
  private depthAt(y: number): number { return 2 + y / 100000; }
  /** The hero's depth: behind the front walls inside, in front of them on the door step. */
  private heroDepth(cellY: number, y: number): number { return cellY === tierOf(this.house).grid.h ? FG_DEPTH + 0.1 : this.depthAt(y); }

  /** Door columns: the hut picture's door step is under floor columns 3-4; other rooms use the middle two. */
  private doorCols(): number[] {
    const tier = tierOf(this.house), w = tier.grid.w;
    if (this.iso) return this.iso.door;
    return tier.id === "hut" ? [3, 4] : [Math.floor(w / 2) - 1, Math.floor(w / 2)];
  }

  private blocked(): Set<string> {
    const out = new Set<string>();
    for (const it of this.house.items) {
      if (!it.at || WALK_OVER.test(it.itemId)) continue;
      const size = itemById(it.itemId)?.size ?? { w: 1, h: 1 };
      for (let dx = 0; dx < size.w; dx++) for (let dy = 0; dy < size.h; dy++) out.add(`${it.at.x + dx},${it.at.y + dy}`);
    }
    return out;
  }

  /** Floor cells not under furniture, plus the door step (row grid.h, door columns). */
  walkable(c: Cell, blocked = this.blocked()): boolean {
    const g = tierOf(this.house).grid;
    if (c.y === g.h) return this.doorCols().includes(c.x);
    return c.x >= 0 && c.y >= 0 && c.x < g.w && c.y < g.h && !blocked.has(`${c.x},${c.y}`);
  }

  /** Shortest 4-neighbour path from `from` to `to` (excluding the start); [] if unreachable. */
  private pathTo(from: Cell, to: Cell): Cell[] {
    const blocked = this.blocked();
    if (!this.walkable(to, blocked)) return [];
    const key = (c: Cell) => `${c.x},${c.y}`, prev = new Map<string, Cell | null>([[key(from), null]]);
    const queue: Cell[] = [from];
    while (queue.length) {
      const c = queue.shift()!;
      if (c.x === to.x && c.y === to.y) {
        const out: Cell[] = [];
        for (let p: Cell | null = c; p && key(p) !== key(from); p = prev.get(key(p)) ?? null) out.unshift(p);
        return out;
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = { x: c.x + dx, y: c.y + dy };
        if (!prev.has(key(n)) && this.walkable(n, blocked)) { prev.set(key(n), c); queue.push(n); }
      }
    }
    return [];
  }

  /** Nearest walkable floor cell to `c` (by steps over the grid, ignoring furniture in between). */
  private nearestFree(c: Cell): Cell {
    const g = tierOf(this.house).grid, blocked = this.blocked();
    let best: Cell | null = null, bd = Infinity;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      const d = Math.abs(x - c.x) + Math.abs(y - c.y) * 1.01;
      if (d < bd && !blocked.has(`${x},${y}`)) { bd = d; best = { x, y }; }
    }
    return best ?? c;
  }

  /** Screen point of floor position (u, v) on the isometric floor (cells; v = grid.h is the door step). */
  private pt(u: number, v: number): Pt {
    const q = this.iso!, g = tierOf(this.house).grid, a = u / g.w, b = v / g.h;
    return {
      x: (1 - a) * (1 - b) * q.top.x + a * (1 - b) * q.right.x + (1 - a) * b * q.left.x + a * b * q.near.x,
      y: (1 - a) * (1 - b) * q.top.y + a * (1 - b) * q.right.y + (1 - a) * b * q.left.y + a * b * q.near.y,
    };
  }

  private cellPoly(u: number, v: number): Phaser.Math.Vector2[] {
    return [this.pt(u, v), this.pt(u + 1, v), this.pt(u + 1, v + 1), this.pt(u, v + 1)].map((p) => new Phaser.Math.Vector2(p.x, p.y));
  }

  /** One tap area over the isometric floor (and the door step) that reports the cell under the pointer. */
  private floorZone(on: (c: Cell) => void): void {
    const q = this.iso!, g = tierOf(this.house).grid;
    const xs = [q.top.x, q.right.x, q.left.x, q.near.x], ys = [q.top.y, q.right.y, q.left.y, this.pt(g.w, g.h + 1).y, this.pt(0, g.h + 1).y];
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    this.add.zone(x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0).setOrigin(0).setInteractive().on("pointerup", (p: Phaser.Input.Pointer) => {
      for (let v = 0; v <= g.h; v++) for (let u = 0; u < g.w; u++) {
        if (Phaser.Geom.Polygon.Contains(new Phaser.Geom.Polygon(this.cellPoly(u, v)), p.x, p.y)) { on({ x: u, y: v }); return; }
      }
    });
  }

  /** Screen centre of a floor cell (tests and tools; works for the square and the isometric room). */
  cellCenter(x: number, y: number): Pt {
    if (this.iso) return this.pt(x + 0.5, y + 0.5);
    const G = this.grid;
    return { x: G.x + (x + 0.5) * G.cw, y: G.y + (y + 0.5) * G.ch };
  }

  private heroPos(c: Cell): { x: number; y: number } {
    if (this.iso) return this.pt(c.x + 0.5, c.y + 0.55);
    const G = this.grid;
    return { x: G.x + (c.x + 0.5) * G.cw, y: G.y + (c.y + 0.85) * G.ch };
  }

  private drawWalk(cRoom: boolean): void {
    const G = this.grid, g = tierOf(this.house).grid, door = this.doorCols();
    // enter at the door (just inside); after editing, step off any furniture placed on top of you
    if (!this.heroAt || (this.heroAt.y < g.h && !this.walkable(this.heroAt))) this.heroAt = this.nearestFree(this.heroAt ?? { x: door[0], y: g.h - (this.iso ? 2 : 1) }); // iso hut: two steps in, clear of the door (12/27)
    if (!cRoom) {
      // the drawn room has no door: a door mat under the door columns
      this.add.rectangle(G.x + door[0] * G.cw + 4, G.y + g.h * G.ch, door.length * G.cw - 8, G.ch * 0.6, 0x8a5530).setOrigin(0).setStrokeStyle(2, 0x4a2c1a);
    }
    // tap the floor (or the door step) to walk there
    if (this.iso) this.floorZone((c) => { if (this.picker || this.leaving) return; if (c.y === g.h && !door.includes(c.x)) c.y = g.h - 1; this.walkTo(c); });
    else this.add.zone(G.x, G.y, g.w * G.cw, (g.h + 1) * G.ch).setOrigin(0).setInteractive().on("pointerup", (p: Phaser.Input.Pointer) => {
      if (this.picker || this.leaving) return;
      const c = { x: Math.floor((p.x - G.x) / G.cw), y: Math.min(g.h, Math.floor((p.y - G.y) / G.ch)) };
      if (c.y === g.h && !door.includes(c.x)) c.y = g.h - 1;
      this.walkTo(c);
    });
    const pos = this.heroPos(this.heroAt);
    if (AvatarRenderer.walkD(this)) {
      // D hero: about 1.7 floor cells tall
      const heroH = this.iso ? this.iso.heroH : 1.7 * G.ch;
      this.heroAv = new AvatarSprite(this, new AvatarRenderer(this, "d"), state.avatar ?? defaultAvatar(), pos.x, pos.y, heroH / (AvatarRenderer.dFrame(this).h * 0.8), "soft");
      this.heroAv.play("idleDown");
      this.heroImg = this.heroAv.image;
    } else if (AvatarRenderer.useA(this)) {
      this.heroAv = new AvatarSprite(this, new AvatarRenderer(this, "a"), state.avatar ?? defaultAvatar(), pos.x, pos.y, 2, "soft");
      this.heroAv.play("idleDown");
      this.heroImg = this.heroAv.image;
    } else this.heroImg = this.add.image(pos.x, pos.y, "hero_town").setOrigin(0.5, 1).setScale(Math.max(1, G.cw / TILE / 2));
    this.heroImg.setDepth(this.heroDepth(this.heroAt.y, pos.y));
    this.light?.add(this.heroImg, true);
    // hint between the title and the room (inside the room it covered the bed / wall)
    text(this, this.iso ? (this.iso.left.x + this.iso.right.x) / 2 : G.x + (g.w * G.cw) / 2, 72, t("house.walkHint"), 12, { origin: 0.5, color: "#c9bcd6" }).setDepth(4);
  }

  /** Walk to a cell; furniture -> the reachable cell next to it that is closest. */
  walkTo(c: Cell): void {
    if (!this.heroAt) return;
    let path = this.pathTo(this.heroAt, c);
    if (!path.length && !this.walkable(c)) {
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const p = this.pathTo(this.heroAt, { x: c.x + dx, y: c.y + dy });
        if (p.length && (!path.length || p.length < path.length)) path = p;
      }
    }
    this.walkPath = path;
  }

  update(time: number): void {
    if (!this.canWalk() || !this.heroAt || !this.heroImg?.active || this.picker || this.leaving || time < this.stepAt) return;
    const k = this.keys;
    let dx = 0, dy = 0;
    if (k.LEFT?.isDown || k.A?.isDown) dx = -1; else if (k.RIGHT?.isDown || k.D?.isDown) dx = 1;
    else if (k.UP?.isDown || k.W?.isDown) dy = -1; else if (k.DOWN?.isDown || k.S?.isDown) dy = 1;
    if (!dx && !dy && this.queuedDir) ({ x: dx, y: dy } = this.queuedDir);
    this.queuedDir = null;
    let next: Cell | undefined;
    if (dx || dy) { this.walkPath = []; next = { x: this.heroAt.x + dx, y: this.heroAt.y + dy }; }
    else next = this.walkPath.shift();
    if (!next) return;
    if (!this.walkable(next)) {
      // bumped into furniture / a wall: just turn that way
      if (this.heroAv && (dx || dy)) { this.heroAv.play(dy < 0 ? "walkUp" : dy > 0 ? "walkDown" : "walkSide"); this.heroAv.image.setFlipX(dx < 0); }
      this.walkPath = []; this.stepAt = time + 150;
      return;
    }
    const mdx = next.x - this.heroAt.x, mdy = next.y - this.heroAt.y;
    this.heroAt = next;
    this.stepAt = time + 150;
    const pos = this.heroPos(next), img = this.heroImg, av = this.heroAv;
    if (av) {
      // frames follow the steps like in town: contact frame, then the passing frame half way (feet do not slide)
      const anim = mdy < 0 ? "walkUp" : mdy > 0 ? "walkDown" : "walkSide", flip = mdx < 0;
      this.heroFacing = anim === "walkUp" ? "idleUp" : anim === "walkDown" ? "idleDown" : "idleSide";
      this.heroFoot = this.heroFoot ? 0 : 1;
      const foot = this.heroFoot;
      av.showFrame(anim, foot * 2); av.image.setFlipX(flip);
      this.time.delayedCall(70, () => { if (this.heroAt === next && av.image.active) { av.showFrame(anim, foot * 2 + 1); av.image.setFlipX(flip); } });
    }
    img.setDepth(this.heroDepth(next.y, pos.y));
    const atDoor = next.y === tierOf(this.house).grid.h;
    this.tweens.add({
      targets: img, x: pos.x, y: pos.y, duration: 140,
      onComplete: () => {
        if (atDoor) { this.leave(); return; }
        if (av && this.heroAt === next) this.time.delayedCall(90, () => { if (this.heroAt === next && av.image.active && av.action.startsWith("walk") && !this.walkPath.length) { const flip = av.image.flipX; av.showFrame(this.heroFacing, 0); av.image.setFlipX(this.heroFacing === "idleSide" && flip); } });
      },
    });
  }

  /** Out of the door: back to town, standing in front of the house (or the menu where the town is not the home). */
  private leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    sound.play("click");
    if (this.visiting) this.scene.start("Town"); else goHome(this, "home");
  }

  private drawEditPanel(px: number, py: number, pw: number, ph: number): void {
    const stored = this.house.items.filter((i) => !i.at);
    let y = py + 10;
    if (this.selected) {
      const name = t(`furn.${this.selected.itemId}` as I18nKey);
      text(this, px + 12, y, this.selected.at ? t("house.selected", { name }) : t("house.place", { name }), 14, { wrap: pw - 24, color: "#f5b453" });
      y += 44;
      if (this.selected.at) {
        button(this, px + pw / 2, y, pw - 30, 34, t("house.store"), () => void this.apply(this.selected!.uid, null), 15);
        y += 42;
      }
      const item = itemById(this.selected.itemId);
      if (item) button(this, px + pw / 2, y, pw - 30, 34, t("house.sell", { n: sellBackPrice(item) }), () => void this.sell(this.selected!.uid), 15);
      y += 30;
    }
    text(this, px + 12, y + 8, t("house.storage", { n: stored.length }), 15, { bold: true, color: "#a6dcef" });
    y += 34;
    const maxRows = Math.floor((py + ph - y) / 36);
    stored.slice(0, maxRows).forEach((it) => {
      const b = button(this, px + pw / 2, y + 16, pw - 30, 32, t(`furn.${it.itemId}` as I18nKey), () => { this.selected = it; this.toast = ""; this.draw(); }, 14);
      if (this.selected?.uid === it.uid) b.setTint("selected");
      y += 36;
    });
  }

  /** The message board: newest notes first; the owner can delete them. */
  private drawBoard(px: number, py: number, pw: number, ph: number, owner: boolean): void {
    text(this, px + 14, py + 8, t("house.board", { n: this.notes.length }), 15, { color: "#f5b453", bold: true });
    if (!this.notes.length) { text(this, px + 14, py + 34, t("house.boardEmpty"), 13, { color: "#a99bb5", wrap: pw - 28 }); return; }
    const lineH = 30, max = Math.max(1, Math.floor((ph - 34) / lineH));
    this.notes.slice(0, max).forEach((n, i) => {
      const y = py + 34 + i * lineH;
      const body = n.text ?? (n.emote ? EMOTE_GLYPHS[n.emote] : n.phrase ? t(`chat.preset.${n.phrase}` as I18nKey) : "");
      const line = text(this, px + 14, y, `${n.fromName}：${body}`, 13, { wrap: pw - (owner ? 60 : 28) });
      if (line.height > lineH - 4) line.setText(`${n.fromName}：${body.slice(0, 14)}…`);
      if (owner) button(this, px + pw - 26, y + 8, 30, 24, "×", () => void this.removeNote(n.id), 14);
    });
  }

  private async removeNote(id: string): Promise<void> {
    const r = await noteApi.remove(id);
    if (r.notes) this.notes = r.notes;
    this.draw();
  }

  private async cycleVisits(): Promise<void> {
    this.visits = HOUSE_VISITS[(HOUSE_VISITS.indexOf(this.visits) + 1) % HOUSE_VISITS.length];
    await saveServerSettings({ houseVisits: this.visits });
    this.draw();
  }

  /** Choose a note: a preset phrase or emote, or (friends only) a short text. */
  private openNotePicker(): void {
    this.picker?.destroy();
    const W = this.scale.width, H = this.scale.height;
    const pw = Math.min(520, W - 30), ph = 300, x0 = (W - pw) / 2, y0 = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(0, 0, W, H, 0x000000, 0.55).setOrigin(0).setInteractive(), panel(this, x0, y0, pw, ph)];
    items.push(text(this, W / 2, y0 + 22, t("house.leaveNote"), 18, { origin: 0.5, color: "#f5b453", bold: true }));
    const send = (m: NoteSend) => { this.picker?.destroy(); this.picker = null; void this.sendNote(m); };
    const cw = (pw - 40) / 4;
    PRESET_PHRASES.forEach((p, i) => items.push(button(this, x0 + 20 + cw * (i % 4) + cw / 2, y0 + 64 + Math.floor(i / 4) * 44, cw - 8, 38, t(`chat.preset.${p}` as I18nKey), () => send({ kind: "phrase", phrase: p }), 13).container));
    EMOTES.forEach((e, i) => items.push(button(this, x0 + 20 + cw * (i % 4) + cw / 2, y0 + 160 + Math.floor(i / 4) * 44, cw - 8, 38, EMOTE_GLYPHS[e], () => send({ kind: "emote", emote: e }), 18).container));
    if (this.friend) items.push(button(this, W / 2 - 90, y0 + ph - 28, 160, 36, t("house.writeText"), () => {
      const s = window.prompt(t("house.writeText"), "");
      if (s && s.trim()) send({ kind: "text", text: s.trim().slice(0, 40) });
    }, 14).container);
    items.push(button(this, this.friend ? W / 2 + 90 : W / 2, y0 + ph - 28, 160, 36, t("common.back"), () => { this.picker?.destroy(); this.picker = null; }, 14).container);
    this.picker = this.add.container(0, 0, items).setDepth(200);
  }

  private async sendNote(m: NoteSend): Promise<void> {
    if (!this.visiting) return;
    const r = await noteApi.send(this.visiting, m);
    if (r.note) { this.notes = [r.note, ...this.notes]; this.toast = t("house.noteSent"); sound.play("chat"); }
    else this.toast = t((({ "rate-limited": "house.noteLimit", "friends-only": "house.noteFriends", url: "town.chatUrl", "too-long": "town.chatLong", muted: "town.chatMuted" } as Record<string, string>)[r.error ?? ""] ?? "error.generic") as I18nKey);
    this.draw();
  }

  private async like(): Promise<void> {
    if (!this.visiting) return;
    try { await ensureAccount(state.native); } catch { /* offline */ }
    const r = await likeHouse(this.visiting);
    if (typeof r.likes === "number") this.likes = r.likes;
    this.toast = r.error && r.error !== "already-liked" ? t("error.generic") : t("town.liked");
    if (!r.error) sound.play("coin");
    this.draw();
  }

  private async tapCell(x: number, y: number): Promise<void> {
    if (!this.selected) return;
    await this.apply(this.selected.uid, { x, y });
  }

  private async apply(uid: string, at: { x: number; y: number } | null): Promise<void> {
    const r = await shopApi.place(uid, at);
    if (r.error) { this.toast = t("house.cantPlace"); sound.play("error"); }
    else { this.house = r.house; this.toast = ""; this.selected = at ? null : r.house.items.find((i) => i.uid === uid) ?? null; sound.play("place"); }
    this.draw();
  }

  private async sell(uid: string): Promise<void> {
    const r = await shopApi.sell(uid);
    if (r.error) { this.toast = t("error.generic"); sound.play("error"); }
    else { this.house = r.house; this.selected = null; this.toast = t("shop.sold", { n: r.refund ?? 0 }); sound.play("coin"); }
    this.draw();
  }
}
