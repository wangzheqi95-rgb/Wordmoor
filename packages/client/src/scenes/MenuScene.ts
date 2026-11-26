import Phaser from "phaser";
import { dueCount, learningLangKey, type ProfileResponse } from "@lingo/shared";
import { t } from "../i18n";
import { fetchProfile } from "../net/api";
import { reviewList, state } from "../state";
import { button, panel, text } from "../ui";

export class MenuScene extends Phaser.Scene {
  constructor() { super("Menu"); }

  create(): void {
    const W = this.scale.width, H = this.scale.height;
    const lang = state.learning!;
    this.drawBackdrop();
    text(this, W / 2, 46, t("app.title"), 40, { origin: 0.5, color: "#f5b453", bold: true });
    text(this, W / 2, 88, t("app.tagline"), 18, { origin: 0.5, color: "#a99bb5" });

    panel(this, 20, H - 64, W - 40, 44);
    text(this, 34, H - 42, `${t("menu.learning", { lang: t(learningLangKey(lang)) })} · ${t("menu.band", { band: state.bands[lang] ?? "A1" })}`, 16, { origin: [0, 0.5] });
    const status = text(this, W - 34, H - 42, t("menu.offline"), 16, { origin: [1, 0.5], color: "#a99bb5" });

    const items: [string, () => void][] = [
      [t("menu.playAi"), () => this.scene.start("Battle", { mode: "ai" })],
      [t("menu.playOnline"), () => this.scene.start("Battle", { mode: "online" })],
      [`${t("menu.review")}${dueCount(reviewList(lang), Date.now()) ? ` (${dueCount(reviewList(lang), Date.now())})` : ""}`, () => this.scene.start("Review")],
      [t("menu.room"), () => this.scene.start("House")],
      [t("menu.shop"), () => this.scene.start("Shop")],
      [t("menu.language"), () => this.scene.start("Language")],
    ];
    const bw = Math.min(420, W - 60);
    const startY = H > W ? 220 : 150;
    items.forEach(([label, fn], i) => button(this, W / 2, startY + i * 66, bw, 50, label, fn, 20));

    void fetchProfile().then((p: ProfileResponse | null) => {
      if (!p || !this.scene.isActive()) return;
      const rating = p.ratings[lang] ?? 1000;
      status.setText(`${p.name} · ${t("menu.rating", { rating })} · ${t("menu.coins", { coins: p.coins })}`).setColor("#f5b453");
    });
  }

  private drawBackdrop(): void {
    const W = this.scale.width, H = this.scale.height;
    const g = this.add.graphics();
    g.fillStyle(0x1f3354, 1).fillRect(0, 0, W, H);
    g.fillStyle(0x2f5d8a, 1).fillRect(0, H * 0.55, W, H * 0.45);
    g.fillStyle(0x2c4a2e, 1).fillRect(0, H * 0.7, W, H * 0.3);
    // distant village rooftops (original simple shapes)
    for (let x = 10; x < W; x += 90) {
      const h = 30 + ((x * 7) % 25);
      g.fillStyle(0x3b2d4a, 1).fillRect(x, H * 0.7 - h, 60, h);
      g.fillStyle(0x5c2b29, 1).fillTriangle(x - 6, H * 0.7 - h, x + 66, H * 0.7 - h, x + 30, H * 0.7 - h - 26);
      g.fillStyle(0xf5b453, 1).fillRect(x + 24, H * 0.7 - h + 10, 8, 8);
    }
  }
}
