import Phaser from "phaser";
import { music } from "../music";
import { dueCount, learningLangKey, type ProfileResponse } from "@lingo/shared";
import { t } from "../i18n";
import { fetchProfile } from "../net/api";
import { reviewList, save, state } from "../state";
import { button, panel, text } from "../ui";

export class MenuScene extends Phaser.Scene {
  constructor() { super("Menu"); }

  create(): void {
    music.play("menu");
    const W = this.scale.width, H = this.scale.height;
    const lang = state.learning!;
    this.drawBackdrop();
    text(this, W / 2, 46, t("app.title"), 40, { origin: 0.5, color: "#f5b453", bold: true });
    text(this, W / 2, 88, t("app.tagline"), 18, { origin: 0.5, color: "#a99bb5" });

    panel(this, 20, H - 64, W - 40, 44);
    text(this, 34, H - 42, `${t("menu.learning", { lang: t(learningLangKey(lang)) })} · ${t("menu.band", { band: state.bands[lang] ?? "A1" })}`, 16, { origin: [0, 0.5] });
    const status = text(this, W - 34, H - 42, t("menu.offline"), 16, { origin: [1, 0.5], color: "#a99bb5" });

    const due = dueCount(reviewList(lang), Date.now());
    const primary: [string, () => void][] = [
      [t("menu.playAi"), () => this.scene.start("Battle", { mode: "ai" })],
      [t("menu.playOnline"), () => this.scene.start("Battle", { mode: "online" })],
    ];
    const secondary: [string, () => void][] = [
      [t("menu.town"), () => this.scene.start("Town")],
      [`${t("menu.review")}${due ? ` (${due})` : ""}`, () => this.scene.start("Review")],
      [t("menu.room"), () => this.scene.start("House")],
      [t("menu.avatar"), () => this.scene.start("Avatar", { fromMenu: true })],
      [t("menu.shop"), () => this.scene.start("Shop")],
      [t("menu.leaderboard"), () => this.scene.start("Leaderboard")],
      [t("menu.settings"), () => this.scene.start("Settings")],
    ];
    const portrait = H > W;
    const top = portrait ? 180 : 140;
    const bw = portrait ? W - 60 : 420;
    primary.forEach(([label, fn], i) => {
      const x = portrait ? W / 2 : W / 2 + (i === 0 ? -(bw / 2 + 8) : bw / 2 + 8);
      const y = portrait ? top + i * 70 : top;
      button(this, x, y, bw, 56, label, fn, 20);
    });
    const cols = portrait ? 2 : 3;
    const sw = portrait ? (W - 76) / 2 : 270;
    const sTop = portrait ? top + 170 : top + 90;
    secondary.forEach(([label, fn], i) => {
      const c = i % cols, r = Math.floor(i / cols);
      button(this, W / 2 + (c - (cols - 1) / 2) * (sw + 16), sTop + r * 62, sw, 48, label, fn, 18);
    });

    void fetchProfile().then((p: ProfileResponse | null) => {
      if (!p || !this.scene.isActive()) return;
      // The server's band is authoritative (e.g. a placement retake within 7 days is not accepted).
      const serverBand = p.bands[lang];
      if (serverBand && serverBand !== state.bands[lang]) {
        state.bands[lang] = serverBand;
        save();
        this.scene.restart();
        return;
      }
      const rating = p.ratings[lang] ?? 1000;
      status.setText(`${p.name} · ${t("menu.level", { level: p.level })} · ${t("menu.rating", { rating })} · ${t("menu.coins", { coins: p.coins })}`).setColor("#f5b453");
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
