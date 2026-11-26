import Phaser from "phaser";
import { HOUSE_TIERS } from "@lingo/shared";
import { t } from "../i18n";
import { fetchProfile } from "../net/api";
import { button, panel, text } from "../ui";

/** Placeholder house interior (hut grid) + house tier list. Shop comes later. */
export class RoomScene extends Phaser.Scene {
  constructor() { super("Room"); }

  create(): void {
    const W = this.scale.width, H = this.scale.height;
    text(this, W / 2, 32, t("room.title"), 30, { origin: 0.5, color: "#f5b453", bold: true });
    const coins = text(this, W / 2, 66, t("room.offline"), 16, { origin: 0.5, color: "#a99bb5" });
    void fetchProfile().then((p) => { if (p && this.scene.isActive()) coins.setText(t("room.coins", { coins: p.coins })).setColor("#f5b453"); });

    const hut = HOUSE_TIERS[0];
    const tile = 16, zoom = H > W ? 3 : 3;
    const gw = hut.grid.w * tile * zoom, gh = (hut.grid.h + 1) * tile * zoom;
    const ox = H > W ? (W - gw) / 2 : 40, oy = 100;
    for (let x = 0; x < hut.grid.w; x++) {
      this.add.image(ox + x * tile * zoom, oy, "tile_wall").setOrigin(0).setScale(zoom);
      for (let y = 1; y <= hut.grid.h; y++) this.add.image(ox + x * tile * zoom, oy + y * tile * zoom, "tile_floor").setOrigin(0).setScale(zoom);
    }
    const place = (key: string, gx: number, gy: number) => this.add.image(ox + gx * tile * zoom, oy + (gy + 1) * tile * zoom, key).setOrigin(0).setScale(zoom);
    place("furn_straw_bed", 0, 0);
    place("furn_plank_table", 4, 2);
    place("furn_stool", 3, 2);
    place("furn_potted_fern", 7, 0);
    this.add.image(ox + 5 * tile * zoom, oy + 4 * tile * zoom, "hero_town").setOrigin(0).setScale(zoom / 2 * 1);

    const listX = H > W ? 30 : ox + gw + 30;
    const listY = H > W ? oy + gh + 20 : 100;
    const listW = H > W ? W - 60 : W - listX - 30;
    panel(this, listX, listY, listW, 4 * 44 + 16);
    HOUSE_TIERS.forEach((h, i) => {
      const y = listY + 12 + i * 44;
      text(this, listX + 14, y, t(`room.house.${h.id}` as never), 18, { bold: i === 0 });
      text(this, listX + 14, y + 20, t("room.price", { price: h.price, level: h.minLevel }), 13, { color: "#a99bb5" });
    });
    text(this, W / 2, H - 92, t("room.soon"), 15, { origin: 0.5, color: "#a99bb5", wrap: W - 60, align: "center" });
    button(this, W / 2, H - 45, 220, 48, t("common.back"), () => this.scene.start("Menu"), 20);
  }
}
