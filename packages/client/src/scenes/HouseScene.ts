import Phaser from "phaser";
import { music } from "../music";
import { EMOTES, HOUSE_VISITS, itemById, PRESET_PHRASES, tierOf, newHouse, sellBackPrice, type GuestNote, type HouseState, type HouseVisits, type I18nKey, type NoteSend, type OwnedItem } from "@lingo/shared";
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

  constructor() { super("House"); }

  init(data: { userId?: string; name?: string }): void {
    this.visiting = data?.userId && data.userId !== state.account?.userId ? data.userId : null;
    this.ownerName = data?.name ?? "";
    this.edit = false;
    this.selected = null;
    this.toast = "";
    this.house = newHouse();
    this.notes = []; this.friend = false; this.visits = "everyone"; this.closed = false; this.picker = null;
  }

  /** C-style room backdrops (house-<tier>) and the C furniture art that stands in for shop items. */
  preload(): void {
    const m = this.cache.json.get("asset-manifest") as { scenes?: { name: string }[]; furnitureC?: { id: string; file: string }[] } | undefined;
    for (const sc of m?.scenes ?? []) if (sc.name.startsWith("house-")) { const e = sceneEntry(this, sc.name); if (e) loadBackdrop(this, e); }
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
    const W = this.scale.width, H = this.scale.height;
    const portrait = isPortrait(this);
    const tier = tierOf(this.house);
    const title = this.visiting ? `${this.ownerName} · ${t(`room.house.${tier.id}` as I18nKey)}` : `${t("room.title")} · ${t(`room.house.${tier.id}` as I18nKey)}`;
    text(this, W / 2, 28, title, 24, { origin: 0.5, color: "#f5b453", bold: true });
    text(this, W / 2, 56, this.online ? t("house.likes", { n: this.likes }) : t("room.offline"), 14, { origin: 0.5, color: this.online ? "#f29bb8" : "#a99bb5" });

    const areaW = portrait ? W - 32 : W * 0.66, areaH = portrait ? H * 0.5 : H - 170;
    const e = sceneEntry(this, `house-${tier.id}`);
    let ox: number, oy = 80, gw: number, gh: number;
    /** Scale of C art (backdrop pixels -> screen), when the C room is used. */
    let cz = 0;
    if (e?.cw && e.ch && e.ox !== undefined && e.oy !== undefined && this.textures.exists(`scene_${e.name}`) && e.cols === tier.grid.w && e.rows === tier.grid.h + 1) {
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
      if (sun) this.add.image(ox, oy, sun).setOrigin(0).setDepth(1);
    }
    const G = this.grid;
    if (this.edit) for (let x = 0; x < tier.grid.w; x++) for (let y = 0; y < tier.grid.h; y++) {
      const z = this.add.zone(G.x + x * G.cw, G.y + y * G.ch, G.cw, G.ch).setOrigin(0).setInteractive().on("pointerup", () => void this.tapCell(x, y));
      if (cz) this.add.rectangle(z.x, z.y, G.cw, G.ch).setOrigin(0).setStrokeStyle(1, 0xffffff, 0.25);
    }
    // draw back-to-front (by footprint bottom) instead of using depth, so UI added later stays on top
    const bottomOf = (i: OwnedItem) => i.at!.y + (itemById(i.itemId)?.size.h ?? 1);
    for (const it of this.house.items.filter((i) => i.at).sort((a, b) => bottomOf(a) - bottomOf(b))) {
      // anchored at the bottom centre of its footprint: 3/4-view art taller than the footprint rises above it
      const size = itemById(it.itemId)?.size ?? { w: 1, h: 1 };
      const x = G.x + (it.at!.x + size.w / 2) * G.cw, bottom = G.y + (it.at!.y + size.h) * G.ch;
      const cKey = cz ? this.cFurniture(it.itemId) : null;
      if (cKey) this.add.existing(addShadow(this, x, bottom, this.textures.get(cKey).getSourceImage().width * cz * 0.8, 1, "#8a5530", 0.35));
      // C art is drawn at the backdrop's own scale; older 16px-grid art is scaled to the cell width
      const img = this.add.image(x, bottom, cKey ?? `furn_${it.itemId}`).setOrigin(0.5, 1).setScale(cKey ? cz : G.cw / TILE);
      if (this.edit) {
        img.setInteractive({ useHandCursor: true }).on("pointerup", () => { this.selected = it; this.toast = ""; this.draw(); });
        if (this.selected?.uid === it.uid) img.setTint(0xf5b453);
      }
    }
    if (!this.visiting && !this.edit) {
      const hx = G.x + (tier.grid.w / 2) * G.cw, hy = G.y + (tier.grid.h - 1.2) * G.ch;
      if (AvatarRenderer.useA(this)) {
        new AvatarSprite(this, new AvatarRenderer(this, "a"), state.avatar ?? defaultAvatar(), hx, hy, 2, "soft").play("idleDown");
      } else this.add.image(hx, hy, "hero_town").setOrigin(0.5, 1).setScale(Math.max(1, G.cw / TILE / 2));
    }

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
      if (this.edit) { this.edit = false; this.selected = null; this.draw(); } else this.scene.start(this.visiting ? "Town" : "Menu");
    }, 18);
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
