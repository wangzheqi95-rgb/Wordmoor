import Phaser from "phaser";
import { music } from "../music";
import { DAILY_GOALS, FRIEND_GIFT, dueCount, learningLangKey, type DailyGoalsState, type ProfileResponse } from "@lingo/shared";
import { UI } from "../art/palette";
import { t } from "../i18n";
import { ensureAccount, fetchProfile, flushOfflineBattles, friendsApi, goalsApi, isChildOffline } from "../net/api";
import { sound } from "../sound";
import { clearSaveNotice, learnedCount, reviewList, save, saveRecovered, state } from "../state";
import { tz } from "../srsClient";
import { button, panel, text, type Button } from "../ui";

export class MenuScene extends Phaser.Scene {
  private goals: DailyGoalsState | null = null;
  private goalsBtn: Button | null = null;
  private overlay: Phaser.GameObjects.Container | null = null;

  constructor() { super("Menu"); }

  /** Opened from a town spot: show that panel straight away ("goals" | "friends"). */
  private openOnLoad: string | null = null;
  init(data: { open?: string }): void { this.openOnLoad = data?.open ?? null; }

  create(): void {
    music.play("menu");
    const W = this.scale.width, H = this.scale.height;
    const lang = state.learning!;
    this.drawBackdrop();
    text(this, W / 2, 46, t("app.title"), 40, { origin: 0.5, color: "#f5b453", bold: true });
    text(this, W / 2, 88, t("app.tagline"), 18, { origin: 0.5, color: "#a99bb5" });
    // back to the town lobby (小黑 2026-11-30: the menu had no way back); under-13s and town-off players live here
    if (state.settings.townLobby && state.ageGroup !== "child") button(this, 78, 30, 136, 40, `← ${t("hud.toTown")}`, () => this.scene.start("Town"), 15);

    // portrait is too narrow for both on one line: learning language above, account status below
    const narrow = H > W;
    panel(this, 20, narrow ? H - 92 : H - 64, W - 40, narrow ? 72 : 44);
    text(this, 34, narrow ? H - 70 : H - 42, `${t("menu.learning", { lang: t(learningLangKey(lang)) })} · ${t("menu.band", { band: state.bands[lang] ?? "A1" })} · ${t("menu.learned", { n: learnedCount(lang) })}`, 16, { origin: [0, 0.5] });
    const status = text(this, narrow ? 34 : W - 34, H - 42, t("menu.offline"), 16, { origin: [narrow ? 0 : 1, 0.5], color: "#a99bb5" });

    const due = dueCount(reviewList(lang), Date.now(), tz());
    const primary: [string, () => void][] = [
      [t("menu.playAi"), () => this.scene.start("Battle", { mode: "ai" })],
      [t("menu.playOnline"), () => this.scene.start("Battle", { mode: "online" })],
    ];
    this.goals = null;
    this.overlay = null;
    const secondary: [string, () => void][] = [
      [t("goals.button", { done: "–", total: 3 }), () => this.openGoals()],
      // adventure: chapter map with stages and the chapter boss (M10)
      [t("menu.adventure"), () => this.scene.start("Adventure")],
      [t("menu.town"), () => this.scene.start("Town")],
      // today's review: straight into a review battle when words are due, else the review list
      [due ? t("menu.todayReview", { n: due }) : t("menu.review"), () => (due ? this.scene.start("Battle", { mode: "ai", focusReview: true }) : this.scene.start("Review"))],
      [t("menu.room"), () => this.scene.start("House")],
      [t("menu.avatar"), () => this.scene.start("Avatar", { fromMenu: true })],
      [t("menu.shop"), () => this.scene.start("Shop")],
      [t("menu.leaderboard"), () => this.scene.start("Leaderboard")],
      [t("friends.button"), () => void this.openFriends()],
      [t("menu.settings"), () => this.scene.start("Settings")],
    ];
    // with the town lobby, the HUD already has goals, adventure, house, look, shop and ranking: the menu keeps only what
    // the HUD lacks (direction review round 4); under-13s and town-off players still use the full menu as their hub
    if (state.settings.townLobby && state.ageGroup !== "child") {
      const onHud = new Set([t("menu.adventure"), t("menu.town"), t("menu.room"), t("menu.avatar"), t("menu.shop"), t("menu.leaderboard")]);
      for (let i = secondary.length - 1; i >= 1; i--) if (onHud.has(secondary[i][0])) secondary.splice(i, 1);
    }
    const portrait = H > W;
    const top = portrait ? 180 : 140;
    const bw = portrait ? W - 60 : 420;
    // under-13s play offline until a parent agrees (design doc §16.1): server features are off
    const child = isChildOffline();
    const needsServer = new Set([t("menu.playOnline"), t("menu.town"), t("menu.shop"), t("menu.leaderboard"), t("menu.room"), t("friends.button")]);
    primary.forEach(([label, fn], i) => {
      const x = portrait ? W / 2 : W / 2 + (i === 0 ? -(bw / 2 + 8) : bw / 2 + 8);
      const y = portrait ? top + i * 80 : top;
      const b = button(this, x, y, bw, portrait ? 64 : 56, label, fn, portrait ? 24 : 20);
      if (child && needsServer.has(label)) b.setEnabled(false);
    });
    if (child) text(this, W / 2, H > W ? H - 112 : H - 82, t("menu.childOffline"), 15, { origin: 0.5, color: "#f29bb8" });
    // the saved progress on this device could not be read: say what happened once (the unreadable copy is kept)
    if (saveRecovered) {
      text(this, W / 2, top - 34, t(saveRecovered === "backup" ? "save.recoveredBackup" : "save.recoveredReset"), 14, { origin: 0.5, color: "#f29bb8", wrap: W - 40, align: "center" });
      clearSaveNotice();
    }
    const cols = portrait ? 2 : 3;
    const sw = portrait ? (W - 76) / 2 : 270;
    const sTop = portrait ? top + 190 : top + 90;
    const rowH = portrait ? 80 : 62;
    // a wooden board behind all the buttons
    const rows = Math.ceil(secondary.length / cols), boardTop = top - (portrait ? 46 : 26);
    panel(this, 30, boardTop, W - 60, sTop + (rows - 1) * rowH + (portrait ? 54 : 42) - boardTop).setAlpha(0.92).setDepth(-1);
    secondary.forEach(([label, fn], i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const b = button(this, W / 2 + (c - (cols - 1) / 2) * (sw + 16), sTop + r * rowH, sw, portrait ? 64 : 48, label, fn, portrait ? 22 : 18);
      if (i === 0) this.goalsBtn = b;
      if (child && (i === 0 || needsServer.has(label))) b.setEnabled(false);
    });

    // a new player gets a guest account as soon as the menu opens (not only on the first online feature), so goals,
    // coins and the friends' board work from the start; under-13s stay offline (ensureAccount refuses), offline is fine
    const online = state.account || child ? Promise.resolve() : ensureAccount(state.native).then(() => undefined, () => undefined);
    void online.then(() => flushOfflineBattles()); // offline adventure battles queued for the friends' weekly board
    if (this.openOnLoad === "friends") void this.openFriends();
    void online.then(() => fetchProfile()).then((p: ProfileResponse | null) => {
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
      if (this.openOnLoad === "goals") this.openGoals();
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

  /** Friends' weekly board (correct answers this week) with a daily gift button (design doc §16). */
  private async openFriends(): Promise<void> {
    this.overlay?.destroy();
    await flushOfflineBattles();
    const W = this.scale.width, H = this.scale.height;
    const pw = Math.min(560, W - 32), ph = Math.min(460, H - 40), px = (W - pw) / 2, py = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [];
    items.push(this.add.rectangle(0, 0, W, H, 0x000000, 0.55).setOrigin(0).setInteractive(), panel(this, px, py, pw, ph));
    items.push(text(this, W / 2, py + 26, t("friends.title"), 22, { origin: 0.5, color: "#f5b453", bold: true }));
    const close = () => { this.overlay?.destroy(); this.overlay = null; };
    items.push(button(this, W / 2, py + ph - 30, 160, 40, t("common.back"), close, 16).container);
    this.overlay = this.add.container(0, 0, items).setDepth(100);
    const r = await friendsApi.weekly();
    if (!this.scene.isActive() || !this.overlay) return;
    const add = (o: Phaser.GameObjects.GameObject) => { this.overlay!.add(o); return o; };
    if (!r) { add(text(this, W / 2, py + ph / 2, t("goals.offline"), 16, { origin: 0.5, color: UI.textDim, wrap: pw - 40, align: "center" })); return; }
    add(text(this, W / 2, py + 54, t("friends.sub", { coins: FRIEND_GIFT.coins }), 13, { origin: 0.5, color: UI.textDim, wrap: pw - 40, align: "center" }));
    if (r.rows.length <= 1) add(text(this, W / 2, py + 150, t("friends.none"), 15, { origin: 0.5, color: UI.textDim, wrap: pw - 60, align: "center" }));
    const rowH = 40, maxRows = Math.floor((ph - 170) / rowH);
    r.rows.slice(0, maxRows).forEach((row, i) => {
      const y = py + 96 + i * rowH;
      const color = row.me ? "#f5b453" : UI.text;
      add(text(this, px + 22, y, `${i + 1}.`, 15, { origin: [0, 0.5], color: UI.textDim }));
      add(text(this, px + 56, y, row.me ? t("friends.me", { name: row.name }) : row.name, 16, { origin: [0, 0.5], color }));
      add(text(this, px + pw - 150, y, t("friends.score", { n: row.correct, b: row.battles }), 14, { origin: [1, 0.5], color }));
      if (!row.me) {
        const b = button(this, px + pw - 70, y, 110, 32, row.giftedToday ? "🎁 ✓" : t("friends.gift"), () => void this.sendGift(row.id), 14);
        b.setEnabled(row.canGift);
        add(b.container);
      }
    });
    const note = r.giftBlocked === "new-account" ? t("friends.newAccount", { days: FRIEND_GIFT.minAccountDays, games: FRIEND_GIFT.minGames })
      : r.giftsLeft > 0 ? t("friends.giftsLeft", { n: r.giftsLeft }) : t("friends.giftDone");
    add(text(this, W / 2, py + ph - 66, note, 12, { origin: 0.5, color: "#f29bb8", wrap: pw - 40, align: "center" }));
  }

  private async sendGift(to: string): Promise<void> {
    const r = await friendsApi.gift(to);
    if (!r.error) sound.play("coin");
    if (this.scene.isActive()) void this.openFriends();
  }

  private async claim(index: number): Promise<void> {
    const r = await goalsApi.claim(index);
    if (r.goals) this.goals = r.goals;
    if (!r.error) sound.play("coin");
    this.refreshGoalsButton();
    if (this.scene.isActive()) this.openGoals();
  }

  /**
   * The town behind a warm dark veil (direction review 12/04: the old blue placeholder village did not match the
   * wooden HUD), and a wooden board behind the buttons. Without the town picture: dark wood.
   */
  private drawBackdrop(): void {
    const W = this.scale.width, H = this.scale.height;
    const town = ["scene_town-d", "scene_town"].find((k) => this.textures.exists(k));
    if (town) {
      const img = this.add.image(W / 2, H / 2, town);
      img.setScale(Math.max(W / img.width, H / img.height)).setDepth(-3);
      this.add.rectangle(0, 0, W, H, 0x1a120c, 0.62).setOrigin(0).setDepth(-3);
    } else {
      const g = this.add.graphics().setDepth(-3);
      g.fillStyle(0x2b1d14, 1).fillRect(0, 0, W, H);
      g.fillStyle(0x24180f, 1);
      for (let y = 0; y < H; y += 36) g.fillRect(0, y, W, 3);
    }
  }

}
