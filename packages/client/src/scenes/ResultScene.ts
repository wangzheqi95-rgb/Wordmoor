import Phaser from "phaser";
import { goHome, homeLabelKey } from "../flow";
import { music } from "../music";
import { baseId, bossStarId, fogTierOf, stageStars, type AnswerRecord, type BattleEndMsg, type PlayerCard } from "@lingo/shared";
import { t } from "../i18n";
import { sound } from "../sound";
import { speak } from "../speech";
import { adventureApi, flushOfflineBattles, goalsApi, isChildOffline, queueOfflineBattle } from "../net/api";
import { chapterById, findStage, fogTitle, recordStars, starsFor } from "../adventure";
import { save, state } from "../state";
import { gradeBattle, syncReview } from "../srsClient";
import { button, isPortrait, panel, text } from "../ui";

export class ResultScene extends Phaser.Scene {
  constructor() { super("Result"); }

  create(data: { end: BattleEndMsg; mode: "ai" | "online" | "friendly" | "boss" | "stage"; opponent: PlayerCard | null; stageId?: string | null; chapterId?: string | null; field?: string; monster?: string }): void {
    const { end, mode } = data;
    const adventure = !!(data.stageId || data.chapterId);
    music.play(end.result === "loss" ? "defeat" : "victory");
    const W = this.scale.width, H = this.scale.height;
    const lang = state.learning!;
    // phones show the 540-wide game at ~x0.72: text at least ~14 css px (direction review 2026-12-27)
    const fz = (n: number) => (isPortrait(this) ? Math.max(20, Math.round(n * 1.25)) : n);
    const gap = (n: number) => (isPortrait(this) ? Math.round(n * 1.35) : n);
    // the battle's own field, darkened, behind everything (art review 2026-12-27: a bare purple page read as a debug
    // screen); the monster stands on it, awake after a win (strip frame 3), as it was after a loss
    if (data.field && this.textures.exists(data.field)) {
      const bg = this.add.image(W / 2, H / 2, data.field);
      bg.setScale(Math.max(W / bg.width, H / bg.height)).setDepth(-10);
      this.add.rectangle(0, 0, W, H, 0x1a1423, 0.6).setOrigin(0).setDepth(-9);
    }
    const mon = data.monster && this.textures.exists(data.monster) ? data.monster : null;
    const portraitLayout = isPortrait(this);

    // spaced repetition (srs.ts, spec 12/26): every answer is graded; older servers send only right / missed words
    const answers: AnswerRecord[] = end.answers ?? [
      ...end.correctIds.map((id) => ({ entryId: id, outcome: "correct" as const, elapsedMs: 2000, limitMs: 7000, eliminated: false })),
      ...end.missed.map((m) => ({ entryId: m.entryId, outcome: "wrong" as const, elapsedMs: 2000, limitMs: 7000, eliminated: false })),
    ];
    const reviewed = gradeBattle(lang, answers, mode === "online" || mode === "friendly"); // real people: misses are logged only
    // daily goal "review N words": due words answered correctly in offline practice
    if (end.practice && state.account && reviewed > 0) void goalsApi.reportReview(reviewed);
    void syncReview(lang);

    const title = end.result === "win" ? t("result.win") : end.result === "loss" ? t("result.loss") : t("result.draw");
    const color = end.result === "win" ? "#f5b453" : end.result === "loss" ? "#f08a5c" : "#a6dcef";
    text(this, W / 2, 44, title, fz(40), { origin: 0.5, color, bold: true });
    let y = 92;
    let bossFirstWin = false;
    if (end.reason === "forfeit" && end.result === "win") { text(this, W / 2, y, t("result.forfeit"), fz(18), { origin: 0.5 }); y += gap(30); }
    // offline adventure battles count on the friends' weekly board (sent now if online, else next time)
    if (adventure && end.stats) { queueOfflineBattle(end.stats.correct, end.stats.rounds); void flushOfflineBattles(); }
    if (data.stageId && end.stats) {
      // adventure stars: win / 80%+ right / no timeouts (kept per stage, best result)
      // adventure rules: stars come from the battle (share of right answers); older summaries use the stage rule
      const stars = end.stats.stars ?? stageStars(end.result === "win", end.stats);
      recordStars(lang, data.stageId, stars);
      text(this, W / 2, y, `${"★".repeat(stars)}${"☆".repeat(3 - stars)}`, fz(30), { origin: 0.5, color: "#f5b453" }); y += gap(34);
      text(this, W / 2, y, t("adv.starRules"), fz(13), { origin: 0.5, color: "#a99bb5" }); y += gap(24);
      if (stars > 0) { this.reportClear(data.stageId, stars, y, end.stats.fast ?? 0); y += gap(26); } // a row for "first clear / quick answers +coins"
    } else if (data.chapterId && end.result === "win") {
      const bossStars = Math.max(1, end.stats?.stars ?? 3);
      const bossId = bossStarId(data.chapterId, fogTierOf(data.chapterId));
      const firstWin = !(starsFor(lang)[bossId] > 0);
      bossFirstWin = firstWin;
      recordStars(lang, bossId, bossStars);
      text(this, W / 2, y, t("adv.bossCleared"), fz(18), { origin: 0.5, color: "#f5b453" }); y += gap(30);
      const ch = chapterById(data.chapterId);
      if (ch && firstWin) { text(this, W / 2, y, t("adv.titleEarned", { title: fogTitle(ch, fogTierOf(data.chapterId)) }), fz(16), { origin: 0.5, color: "#e8b04a", bold: true }); y += gap(26); }
      this.reportClear(bossId, bossStars, y, end.stats?.fast ?? 0); y += gap(26);
    } else if (end.practice) {
      text(this, W / 2, y, t("result.practice"), fz(16), { origin: 0.5, color: "#a99bb5" }); y += gap(30);
    } else {
      if (end.coins) {
        text(this, W / 2, y, t("result.coins", { n: end.coins.earned }) + (end.coins.capped ? `  (${t("result.capped")})` : ""), fz(20), { origin: 0.5, color: "#f5b453" });
        y += gap(30);
      }
      if (end.rating) { text(this, W / 2, y, t("result.rating", end.rating), fz(18), { origin: 0.5 }); y += gap(30); }
      if (end.xp) { text(this, W / 2, y, t("result.xp", { n: end.xp }), fz(16), { origin: 0.5, color: "#c9e07a" }); y += gap(28); }
    }

    // this match's numbers: accuracy, average and fastest correct answer
    if (end.stats) {
      const st = end.stats, sec = (ms: number | null) => (ms === null ? "–" : (ms / 1000).toFixed(1));
      const line = st.correct > 0 && st.fastestLemma
        ? t("result.stats", { c: st.correct, n: st.rounds, avg: sec(st.avgCorrectMs), fast: sec(st.fastestMs), word: st.fastestLemma })
        : t("result.statsNone", { n: st.rounds });
      text(this, W / 2, y, line, fz(16), { origin: 0.5, color: "#e8dcc4", wrap: W - 60, align: "center" });
      y += gap(28);
    }

    // nothing missed: a short box under the numbers instead of a big empty one (direction review 2026-12-27)
    // the monster: wide screens on the left of the word box, phones between the numbers and the box
    let px = 30, pw = W - 60;
    let listTop = y + 10;
    if (mon) {
      const win = end.result === "win", frame = win && this.textures.get(mon).frameTotal > 4 ? 3 : 0;
      const img = this.add.image(0, 0, mon, frame).setOrigin(0.5, 1);
      if (portraitLayout) { img.setPosition(W / 2, y + 10 + img.displayHeight); listTop = y + 24 + img.displayHeight; }
      else { img.setPosition(170, H - 84); px = 330; pw = W - 360; }
      this.add.ellipse(img.x, img.y - 4, img.displayWidth * 0.8, 22, 0x000000, 0.3).setDepth(-1);
      if (win) {
        // a few twinkles round the woken monster
        for (let k = 0; k < 7; k++) {
          const sx = img.x + (Math.random() - 0.5) * img.displayWidth * 1.1, sy = img.y - Math.random() * img.displayHeight;
          const st = text(this, sx, sy, "✦", 14 + Math.floor(Math.random() * 10), { origin: 0.5, color: "#ffe9a8" }).setAlpha(0);
          this.tweens.add({ targets: st, alpha: 1, yoyo: true, duration: 600, delay: k * 220, repeat: -1, repeatDelay: 900 });
        }
      }
    }
    const listH = end.missed.length === 0 ? Math.min(110, H - listTop - 100) : H - listTop - 100;
    panel(this, px, listTop, pw, listH);
    text(this, px + 16, listTop + 10, t("result.missed"), fz(18), { bold: true });
    if (end.missed.length === 0) {
      text(this, px + pw / 2, listTop + listH / 2, t("result.noMissed"), fz(18), { origin: 0.5, color: "#c9e07a" });
    } else {
      const head = isPortrait(this) ? 76 : 44, row = gap(28);
      const rows = Math.max(1, Math.floor((listH - head - 6) / row));
      end.missed.slice(0, rows).forEach((m, i) => {
        const yy = listTop + head + i * row;
        const word = text(this, px + 16, yy, `🔊 ${m.lemma}${m.reading ? ` (${m.reading})` : ""}`, fz(18));
        word.setInteractive({ useHandCursor: true }).on("pointerup", () => speak(m.lemma, lang));
        text(this, px + pw - 16, yy, m.meaning, fz(18), { origin: [1, 0], color: "#a6dcef" });
      });
      // phones: the hint goes under the heading (side by side they overlap at this size)
      if (isPortrait(this)) text(this, px + 16, listTop + 40, `${t("result.addedReview")} · ${t("result.tapToHear")}`, fz(14), { color: "#a99bb5" });
      else text(this, px + pw - 16, listTop + 12, `${t("result.addedReview")} · ${t("result.tapToHear")}`, fz(14), { origin: [1, 0], color: "#a99bb5" });
    }
    const by = H - 50;
    if (mode === "friendly") button(this, W / 2 - 130, by, 230, 50, t("menu.town"), () => this.scene.start("Town"), 20);
    else button(this, W / 2 - 130, by, 230, 50, t("result.again"), () => this.scene.start("Battle", { mode, stageId: data.stageId ?? undefined, chapterId: data.chapterId ?? undefined }), 20);
    const again = () => mode === "friendly" ? this.scene.start("Town") : this.scene.start("Battle", { mode, stageId: data.stageId ?? undefined, chapterId: data.chapterId ?? undefined });
    // a tier's boss beaten for the first time: the map plays the chapter ending (fog lifts, 老墨水 talks)
    const outro = bossFirstWin ? fogTierOf(data.chapterId ?? "") : undefined;
    const onward = () => adventure ? this.scene.start("Adventure", { chapterId: data.chapterId ? baseId(data.chapterId) : data.stageId ? findStage(data.stageId)?.chapter.id : undefined, tier: fogTierOf(data.stageId ?? data.chapterId ?? ""), outro }) : goHome(this);
    if (adventure) button(this, W / 2 + 130, by, 230, 50, t("adv.map"), onward, 20);
    else button(this, W / 2 + 130, by, 230, 50, t(homeLabelKey()), onward, 20);
    // keyboard: Enter = map / menu, R = play again (the whole battle loop works without a mouse)
    this.input.keyboard?.on("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") onward();
      else if (e.key.toLowerCase() === "r") again();
    });
  }

  /** Tell the server about an adventure clear; the first clear of a stage or boss pays coins once, quick answers every time (daily cap). */
  private reportClear(id: string, stars: number, y: number, fast: number): void {
    if (!state.account || isChildOffline()) return;
    void adventureApi.clear(id, state.learning!, stars, fast).then((r) => {
      if (!this.scene.isActive() || (!r.earned && !r.fastCoins)) return;
      sound.play("coin");
      const item = r.item ? `  ·  ${t("adv.gotItem", { item: t(`furn.${r.item}` as never) })}` : "";
      const parts = [r.earned ? t("adv.firstClear", { n: r.earned }) + item : "", r.fastCoins ? t("adv.fastCoins", { k: fast, n: r.fastCoins }) : ""].filter(Boolean);
      text(this, this.scale.width / 2, y, parts.join("  ·  "), isPortrait(this) ? 20 : 16, { origin: 0.5, color: "#f5b453", bold: true }).setStroke("#1a1423", 4);
    });
  }
}
