import Phaser from "phaser";
import { music } from "../music";
import { itemById, tierOf, newHouse, sellBackPrice, type HouseState, type I18nKey, type OwnedItem } from "@lingo/shared";
import { paintRoom } from "../art/interior";
import { sunOverlay } from "../art/lighting";
import { t } from "../i18n";
import { ensureAccount, fetchHouse, fetchProfile, likeHouse, shopApi } from "../net/api";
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
  private grid = { x: 0, y: 0, zoom: 2 };

  constructor() { super("House"); }

  init(data: { userId?: string; name?: string }): void {
    this.visiting = data?.userId && data.userId !== state.account?.userId ? data.userId : null;
    this.ownerName = data?.name ?? "";
    this.edit = false;
    this.selected = null;
    this.toast = "";
    this.house = newHouse();
  }

  create(): void {
    music.play("house");
    this.draw();
    void this.fetchData();
  }

  private async fetchData(): Promise<void> {
    if (this.visiting) {
      const v = await fetchHouse(this.visiting);
      if (v) { this.house = v.house; this.ownerName = v.name; this.likes = v.likes; this.online = true; }
    } else {
      try { await ensureAccount(state.native); } catch { /* offline */ }
      const p = await fetchProfile();
      if (p) {
        this.house = p.house; this.online = true;
        const v = await fetchHouse(p.userId);
        this.likes = v?.likes ?? 0;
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

    // Fit the interior (+1 wall row) into the available area with an integer zoom.
    const areaW = portrait ? W - 32 : W * 0.66, areaH = portrait ? H * 0.5 : H - 170;
    const zoom = Math.max(1, Math.floor(Math.min(areaW / (tier.grid.w * TILE), areaH / ((tier.grid.h + 1) * TILE))));
    const gw = tier.grid.w * TILE * zoom, gh = (tier.grid.h + 1) * TILE * zoom;
    const ox = portrait ? (W - gw) / 2 : 24 + (areaW - gw) / 2, oy = 80;
    this.grid = { x: ox, y: oy + TILE * zoom, zoom };
    // procedural room (panelled wall, plank floor, window light); one texture per house size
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
    if (this.edit) for (let x = 0; x < tier.grid.w; x++) for (let y = 0; y < tier.grid.h; y++) {
      this.add.zone(ox + x * TILE * zoom, oy + (y + 1) * TILE * zoom, TILE * zoom, TILE * zoom).setOrigin(0).setInteractive().on("pointerup", () => void this.tapCell(x, y));
    }
    // draw back-to-front (by footprint bottom) instead of using depth, so UI added later stays on top
    const bottomOf = (i: OwnedItem) => i.at!.y + (itemById(i.itemId)?.size.h ?? 1);
    for (const it of this.house.items.filter((i) => i.at).sort((a, b) => bottomOf(a) - bottomOf(b))) {
      // anchored at the bottom centre of its footprint: 3/4-view art taller than the footprint rises above it
      const size = itemById(it.itemId)?.size ?? { w: 1, h: 1 };
      const bottom = this.grid.y + (it.at!.y + size.h) * TILE * zoom;
      const img = this.add.image(this.grid.x + (it.at!.x + size.w / 2) * TILE * zoom, bottom, `furn_${it.itemId}`).setOrigin(0.5, 1).setScale(zoom);
      if (this.edit) {
        img.setInteractive({ useHandCursor: true }).on("pointerup", () => { this.selected = it; this.toast = ""; this.draw(); });
        if (this.selected?.uid === it.uid) img.setTint(0xf5b453);
      }
    }
    if (!this.visiting && !this.edit) {
      this.add.image(ox + gw / 2, oy + gh - TILE * zoom * 2, "hero_town").setOrigin(0.5, 1).setScale(Math.max(1, zoom / 2));
    }

    // Side / bottom panel
    const px = portrait ? 24 : 24 + areaW + 16, py = portrait ? oy + gh + 16 : 80;
    const pw = portrait ? W - 48 : W - px - 24, ph = portrait ? H - py - 80 : H - py - 80;
    panel(this, px, py, pw, ph);
    if (this.edit) this.drawEditPanel(px, py, pw, ph);
    else if (this.visiting) {
      if (this.online) button(this, px + pw / 2, py + 40, pw - 40, 42, t("town.like"), () => void this.like(), 18);
    } else {
      text(this, px + 12, py + 12, t("room.soon"), 14, { wrap: pw - 24, color: "#a99bb5" });
      if (this.online) {
        button(this, px + pw / 2, py + 90, pw - 40, 42, t("house.edit"), () => { this.edit = true; this.draw(); }, 18);
        button(this, px + pw / 2, py + 142, pw - 40, 42, t("menu.shop"), () => this.scene.start("Shop"), 18);
      }
    }
    if (this.toast) text(this, W / 2, H - 76, this.toast, 15, { origin: 0.5, color: "#e0703a" });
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
