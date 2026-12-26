import Phaser from "phaser";
import { goHome } from "../flow";
import { dueCount } from "@lingo/shared";
import { BANK } from "../bank";
import { t } from "../i18n";
import { reviewList, state, learnedCount } from "../state";
import { tz } from "../srsClient";
import { button, panel, text } from "../ui";

export class ReviewScene extends Phaser.Scene {
  constructor() { super("Review"); }

  create(): void {
    const W = this.scale.width, H = this.scale.height;
    const lang = state.learning!;
    const now = Date.now();
    const byId = new Map(BANK.map((e) => [e.id, e]));
    const items = reviewList(lang).slice().sort((a, b) => a.dueAt - b.dueAt);
    text(this, W / 2, 36, t("review.title"), 32, { origin: 0.5, color: "#f5b453", bold: true });
    text(this, W / 2, 72, `${t("review.due", { n: dueCount(items, now, tz(now)) })} · ${t("menu.learned", { n: learnedCount(lang) })}`, 16, { origin: 0.5, color: "#a99bb5" });
    panel(this, 30, 100, W - 60, H - 190);
    if (items.length === 0) {
      text(this, W / 2, H / 2, t("review.empty"), 18, { origin: 0.5, wrap: W - 120, align: "center" });
    }
    const rows = Math.floor((H - 220) / 30);
    items.slice(0, rows).forEach((it, i) => {
      const e = byId.get(it.entryId);
      if (!e) return;
      const y = 114 + i * 30;
      text(this, 46, y, `${e.lemma}${e.reading ? ` (${e.reading})` : ""}`, 18);
      text(this, W / 2 + 40, y, e.translations[state.native] ?? "", 18, { color: "#a6dcef" });
      const due = it.dueAt <= now ? t("review.now") : new Date(it.dueAt).toLocaleDateString();
      text(this, W - 46, y, `${t("review.next")}: ${due}`, 14, { origin: [1, 0], color: it.dueAt <= now ? "#f5b453" : "#a99bb5" });
    });
    // practice battle on the review words, tile spelling (review words first), back
    const bw = Math.min(220, (W - 60) / 3 - 10);
    const practice = button(this, W / 2 - (bw + 12), H - 45, bw, 48, t("review.practice"), () => this.scene.start("Battle", { mode: "ai", focusReview: true }), 16);
    practice.setEnabled(items.length > 0);
    button(this, W / 2, H - 45, bw, 48, t("review.spell"), () => this.scene.start("Spell"), 16);
    button(this, W / 2 + (bw + 12), H - 45, bw, 48, t("common.back"), () => goHome(this), 18);
  }
}
