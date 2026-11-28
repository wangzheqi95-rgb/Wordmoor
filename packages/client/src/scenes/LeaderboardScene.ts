import Phaser from "phaser";
import { goHome } from "../flow";
import { learningLangKey } from "@lingo/shared";
import { t } from "../i18n";
import { fetchLeaderboard, type LeaderboardResponse } from "../net/api";
import { state } from "../state";
import { button, panel, text } from "../ui";

export class LeaderboardScene extends Phaser.Scene {
  private data_: LeaderboardResponse | null = null;
  private loaded = false;
  constructor() { super("Leaderboard"); }

  create(): void {
    this.loaded = false;
    this.draw();
    void fetchLeaderboard(state.learning!).then((d) => { this.data_ = d; this.loaded = true; if (this.scene.isActive()) this.draw(); });
  }

  private draw(): void {
    this.children.removeAll(true);
    const W = this.scale.width, H = this.scale.height;
    text(this, W / 2, 30, t("leaderboard.title", { lang: t(learningLangKey(state.learning!)) }), 26, { origin: 0.5, color: "#f5b453", bold: true });
    panel(this, 30, 90, W - 60, H - 170);
    if (!this.loaded) text(this, W / 2, H / 2, t("battle.connecting"), 18, { origin: 0.5 });
    else if (!this.data_) text(this, W / 2, H / 2, t("leaderboard.offline"), 18, { origin: 0.5, wrap: W - 120, align: "center" });
    else {
      const d = this.data_;
      text(this, W / 2, 62, t("leaderboard.season", { n: d.season, days: d.daysLeft }), 15, { origin: 0.5, color: "#a99bb5" });
      if (d.rows.length === 0) text(this, W / 2, H / 2, t("leaderboard.empty"), 17, { origin: 0.5, wrap: W - 140, align: "center" });
      const rows = Math.floor((H - 190) / 28);
      d.rows.slice(0, rows).forEach((r, i) => {
        const y = 102 + i * 28;
        const me = r.userId === state.account?.userId;
        const color = me ? "#f5b453" : i < 3 ? "#a6dcef" : "#f2ecf7";
        text(this, 50, y, `${i + 1}.`, 17, { color });
        text(this, 100, y, `${r.name}${me ? ` ${t("leaderboard.you")}` : ""}`, 17, { color });
        text(this, W - 50, y, String(r.rating), 17, { origin: [1, 0], color });
      });
    }
    button(this, W / 2, H - 40, 200, 44, t("common.back"), () => goHome(this), 18);
  }
}
