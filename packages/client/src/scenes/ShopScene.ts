import Phaser from "phaser";
import { goHome } from "../flow";
import { levelForXp, type FurnitureItem, type I18nKey, type ProfileResponse } from "@lingo/shared";
import { t } from "../i18n";
import { ensureAccount, fetchProfile, fetchShop, shopApi, type ShopResponse } from "../net/api";
import { sound } from "../sound";
import { state } from "../state";
import { button, isPortrait, panel, text } from "../ui";

const RARITY_COLOR: Record<string, string> = { common: "#a99bb5", rare: "#4f9bd1", limited: "#f5b453" };

export class ShopScene extends Phaser.Scene {
  private shop: ShopResponse | null = null;
  private profile: ProfileResponse | null = null;
  private toast = "";

  constructor() { super("Shop"); }

  create(): void {
    this.toast = "";
    this.drawLoading();
    void this.fetchData();
  }

  private async fetchData(): Promise<void> {
    try { await ensureAccount(state.native); } catch { /* offline */ }
    [this.shop, this.profile] = await Promise.all([fetchShop(), fetchProfile()]);
    if (this.scene.isActive()) this.draw();
  }

  private drawLoading(): void {
    const W = this.scale.width, H = this.scale.height;
    text(this, W / 2, H / 2, t("battle.connecting"), 20, { origin: 0.5 });
  }

  private draw(): void {
    this.children.removeAll(true);
    const W = this.scale.width, H = this.scale.height;
    text(this, W / 2, 30, t("shop.title"), 30, { origin: 0.5, color: "#f5b453", bold: true });
    if (!this.shop || !this.profile) {
      text(this, W / 2, H / 2, t("shop.offline"), 20, { origin: 0.5, wrap: W - 80, align: "center" });
      button(this, W / 2, H - 36, 200, 44, t("common.back"), () => goHome(this), 18);
      return;
    }
    const p = this.profile;
    const level = levelForXp(p.xp);
    text(this, W / 2, 62, `${t("menu.coins", { coins: p.coins })} · ${t("menu.level", { level })}`, 16, { origin: 0.5, color: "#f5b453" });

    const portrait = isPortrait(this);
    const listX = 24, listW = portrait ? W - 48 : W * 0.6 - 36;
    const rowH = 30;
    const permanent = this.shop.items.filter((i) => i.permanent);
    const specials = this.shop.items.filter((i) => !i.permanent);
    let y = 86;
    panel(this, listX, y, listW, (permanent.length + specials.length + 2) * rowH + 8);
    y += 8;
    const header = (k: I18nKey) => { text(this, listX + 12, y + 6, t(k), 15, { bold: true, color: "#a6dcef" }); y += rowH; };
    const row = (it: FurnitureItem) => {
      const owned = p.house.items.filter((o) => o.itemId === it.id).length;
      const name = text(this, listX + 12, y + 6, t(`furn.${it.id}` as I18nKey), 15);
      text(this, listX + 20 + name.width, y + 9, `${t(`rarity.${it.rarity}` as I18nKey)}${owned ? ` · ${t("shop.owned", { n: owned })}` : ""}`, 11, { color: RARITY_COLOR[it.rarity] });
      text(this, listX + listW - 120, y + 6, `${it.price}`, 15, { origin: [1, 0], color: "#f5b453" });
      const reason = level < it.minLevel ? t("shop.needLevel", { level: it.minLevel }) : null;
      const b = button(this, listX + listW - 56, y + rowH / 2, 96, rowH - 6, reason ?? t("shop.buy"), () => void this.buy(it), reason ? 11 : 14);
      b.setEnabled(level >= it.minLevel && p.coins >= it.price);
      y += rowH;
    };
    header("shop.catalogue");
    permanent.forEach(row);
    header("shop.today");
    specials.forEach(row);

    const hx = portrait ? 24 : W * 0.6, hy = portrait ? y + 20 : 86, hw = portrait ? W - 48 : W * 0.4 - 24;
    panel(this, hx, hy, hw, this.shop.houses.length * 48 + 44);
    text(this, hx + 12, hy + 10, t("shop.houses"), 16, { bold: true, color: "#a6dcef" });
    const currentIdx = this.shop.houses.findIndex((h) => h.id === p.house.tier);
    this.shop.houses.forEach((h, i) => {
      const yy = hy + 40 + i * 48;
      text(this, hx + 12, yy, t(`room.house.${h.id}` as I18nKey), 16, { bold: i === currentIdx });
      text(this, hx + 12, yy + 20, `${t("room.price", { price: h.price, level: h.minLevel })} · ${h.grid.w}×${h.grid.h}`, 11, { color: "#a99bb5" });
      if (i === currentIdx) {
        text(this, hx + hw - 14, yy + 8, t("shop.current"), 14, { origin: [1, 0], color: "#c9e07a" });
      } else if (i > currentIdx) {
        const b = button(this, hx + hw - 58, yy + 16, 96, 34, t("shop.upgrade"), () => void this.upgrade(h.id), 14);
        b.setEnabled(level >= h.minLevel && p.coins >= h.price);
      }
    });
    if (this.toast) text(this, portrait ? W / 2 : hx + hw / 2, portrait ? H - 70 : hy + this.shop.houses.length * 48 + 64, this.toast, 15, { origin: [0.5, 0], color: "#c9e07a", wrap: portrait ? W - 40 : hw });
    this.backButton();
  }

  private backButton(): void {
    const W = this.scale.width, H = this.scale.height;
    button(this, W / 2, H - 30, 200, 40, t("common.back"), () => goHome(this), 18);
  }

  private async buy(it: FurnitureItem): Promise<void> {
    const r = await shopApi.buy(it.id);
    if (r.error) { this.toast = r.error === "not-enough-coins" ? t("shop.noCoins") : t("error.generic"); sound.play("error"); }
    else { this.toast = t("shop.bought", { name: t(`furn.${it.id}` as I18nKey) }); sound.play("coin"); }
    this.profile = await fetchProfile();
    if (this.scene.isActive()) this.draw();
  }

  private async upgrade(tier: string): Promise<void> {
    const r = await shopApi.upgrade(tier);
    if (r.error) { this.toast = t("error.generic"); sound.play("error"); }
    else { this.toast = t("shop.upgraded", { name: t(`room.house.${tier}` as I18nKey) }); sound.play("fanfare"); }
    this.profile = await fetchProfile();
    if (this.scene.isActive()) this.draw();
  }
}
