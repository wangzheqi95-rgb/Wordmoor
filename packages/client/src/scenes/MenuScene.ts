import Phaser from "phaser";
import { music } from "../music";
import { DAILY_GOALS, dueCount, learningLangKey, type DailyGoalsState, type ProfileResponse } from "@lingo/shared";
import { UI } from "../art/palette";
import { t } from "../i18n";
import { fetchProfile, goalsApi, isChildOffline } from "../net/api";
import { sound } from "../sound";
import { reviewList, save, state } from "../state";
import { button, panel, text, type Button } from "../ui";

export class MenuScene extends Phaser.Scene {
  private goals: DailyGoalsState | null = null;
  private goalsBtn: Button | null = null;
  private overlay: Phaser.GameObjects.Container | null = null;

  constructor() { super("Menu"); }

  create(): void {
    music.play("menu");
    const W = this.scale.width, H = this.scale.height;
    const lang = state.learning!;
    this.drawBackdrop();
    text(this, W / 2, 46, t("app.title"), 40, { origin: 0.5, color: "#f5b453", bold: true });
    text(this, W / 2, 88, t("app.tagline"), 18, { origin: 0.5, color: "#a99bb5" });

    // portrait is too narrow for both on one line: learning language above, account status below
    const narrow = H > W;
    panel(this, 20, narrow ? H - 92 : H - 64, W - 40, narrow ? 72 : 44);
    text(this, 34, narrow ? H - 70 : H - 42, `${t("menu.learning", { lang: t(learningLangKey(lang)) })} · ${t("menu.band", { band: state.bands[lang] ?? "A1" })}`, 16, { origin: [0, 0.5] });
    const status = text(this, narrow ? 34 : W - 34, H - 42, t("menu.offline"), 16, { origin: [narrow ? 0 : 1, 0.5], color: "#a99bb5" });

    const due = dueCount(reviewList(lang), Date.now());
    const primary: [string, () => void][] = [
      [t("menu.playAi"), () => this.scene.start("Battle", { mode: "ai" })],
      [t("menu.playOnline"), () => this.scene.start("Battle", { mode: "online" })],
    ];
    this.goals = null;
    this.overlay = null;
    const secondary: [string, () => void][] = [
      [t("goals.button", { done: "–", total: 3 }), () => this.openGoals()],
      // chapter boss (three phases); the chapter map (M10) will lead here later
      [t("menu.boss"), () => this.scene.start("Battle", { mode: "boss" })],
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
    // under-13s play offline until a parent agrees (design doc §16.1): server features are off
    const child = isChildOffline();
    const needsServer = new Set([t("menu.playOnline"), t("menu.town"), t("menu.shop"), t("menu.leaderboard"), t("menu.room")]);
    primary.forEach(([label, fn], i) => {
      const x = portrait ? W / 2 : W / 2 + (i === 0 ? -(bw / 2 + 8) : bw / 2 + 8);
      const y = portrait ? top + i * 70 : top;
      const b = button(this, x, y, bw, 56, label, fn, 20);
      if (child && needsServer.has(label)) b.setEnabled(false);
    });
    if (child) text(this, W / 2, H > W ? H - 112 : H - 82, t("menu.childOffline"), 15, { origin: 0.5, color: "#f29bb8" });
    const cols = portrait ? 2 : 3;
    const sw = portrait ? (W - 76) / 2 : 270;
    const sTop = portrait ? top + 170 : top + 90;
    secondary.forEach(([label, fn], i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const b = button(this, W / 2 + (c - (cols - 1) / 2) * (sw + 16), sTop + r * 62, sw, 48, label, fn, 18);
      if (i === 0) this.goalsBtn = b;
      if (child && (i === 0 || needsServer.has(label))) b.setEnabled(false);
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
      if (p.goals) { this.goals = p.goals; this.refreshGoalsButton(); }
      const rating = p.ratings[lang] ?? 1000;
      status.setText(`${p.name} · ${t("menu.level", { level: p.level })} · ${t("menu.rating", { rating })} · ${t("menu.coins", { coins: p.coins })}`).setColor("#f5b453");
    });
  }

  private refreshGoalsButton(): void {
    const g = this.goals;
    if (!g || !this.goalsBtn) return;
    const done = g.goals.filter((x) => x.progress >= x.target).length;
    const ready = g.goals.some((x) => x.progress >= x.target && !x.claimed);
    this.goalsBtn.setLabel(`${ready ? "★ " : ""}${t("goals.button", { done, total: g.goals.length })}`);
  }

  /** Today's goals (design doc §6.5): progress, claim buttons, streak. */
  private openGoals(): void {
    this.overlay?.destroy();
    const W = this.scale.width, H = this.scale.height;
    const pw = Math.min(520, W - 40), ph = 368, px = (W - pw) / 2, py = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [];
    const shade = this.add.rectangle(0, 0, W, H, 0x000000, 0.55).setOrigin(0).setInteractive();
    items.push(shade, panel(this, px, py, pw, ph));
    items.push(text(this, W / 2, py + 26, t("goals.title"), 22, { origin: 0.5, color: "#f5b453", bold: true }));
    const g = this.goals;
    if (!g) {
      items.push(text(this, W / 2, py + ph / 2, t("goals.offline"), 16, { origin: 0.5, color: UI.textDim, wrap: pw - 40, align: "center" }));
    } else {
      items.push(text(this, W / 2, py + 54, t("goals.streak", { n: g.streak }), 14, { origin: 0.5, color: "#f29bb8" }));
      g.goals.forEach((goal, i) => {
        const y = py + 100 + i * 64;
        const done = goal.progress >= goal.target;
        items.push(text(this, px + 20, y - 10, t(`goals.kind.${goal.kind}` as never, { n: goal.target }), 17, { origin: [0, 0.5], wrap: pw - 190 }));
        const bar = this.add.graphics();
        bar.fillStyle(0x2a2233, 1).fillRect(px + 20, y + 10, pw - 230, 8);
        bar.fillStyle(done ? 0x8cb33f : 0xf5b453, 1).fillRect(px + 20, y + 10, (pw - 230) * Math.min(1, goal.progress / goal.target), 8);
        items.push(bar, text(this, px + pw - 170, y + 14, `${goal.progress}/${goal.target}`, 13, { origin: [1, 0.5], color: UI.textDim }));
        const label = goal.claimed ? t("goals.claimed") : t("goals.claim", { coins: DAILY_GOALS.coins });
        const b = button(this, px + pw - 80, y, 130, 40, label, () => void this.claim(i), 15);
        b.setEnabled(done && !goal.claimed);
        items.push(b.container);
      });
      items.push(text(this, W / 2, py + ph - 78, t("goals.note"), 12, { origin: 0.5, color: UI.textDim, wrap: pw - 40, align: "center" }));
    }
    items.push(button(this, W / 2, py + ph - 30, 160, 40, t("common.back"), () => { this.overlay?.destroy(); this.overlay = null; }, 16).container);
    this.overlay = this.add.container(0, 0, items).setDepth(100);
  }

  private async claim(index: number): Promise<void> {
    const r = await goalsApi.claim(index);
    if (r.goals) this.goals = r.goals;
    if (!r.error) sound.play("coin");
    this.refreshGoalsButton();
    if (this.scene.isActive()) this.openGoals();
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
