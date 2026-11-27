/**
 * Adventure chapter map (design doc §5.2.2, M10): 6 stages and the chapter boss along a path. A stage shows its
 * monster and new words; before a stage with new words, new-word cards introduce them (untimed: word, reading,
 * meaning, example, sound). Stars and unlocks are kept on this device for now.
 * The map art is a placeholder (the town backdrop, dimmed) until the C-style chapter map arrives.
 */
import Phaser from "phaser";
import { BOSSES, bossUnlocked, CHAPTERS, stageUnlocked, type ChapterSpec, type I18nKey, type WordEntry } from "@lingo/shared";
import { chapterWords, mergeStars, starsFor } from "../adventure";
import { fetchProfile } from "../net/api";
import { loadBackdrop, sceneEntry } from "../art/backdrop";
import { UI } from "../art/palette";
import { t } from "../i18n";
import { music } from "../music";
import { sound } from "../sound";
import { speakAlways } from "../speech";
import { state } from "../state";
import { button, fitSprite, isPortrait, panel, text } from "../ui";

export class AdventureScene extends Phaser.Scene {
  private chapter: ChapterSpec = CHAPTERS[0];
  private overlay: Phaser.GameObjects.Container | null = null;

  constructor() { super("Adventure"); }

  preload(): void {
    const map = sceneEntry(this, "chapter1-map") ?? sceneEntry(this, "town");
    if (map) loadBackdrop(this, map);
  }

  create(): void {
    music.play("town");
    this.overlay = null;
    const W = this.scale.width, H = this.scale.height, portrait = isPortrait(this);
    const lang = state.learning!;
    const stars = starsFor(lang);
    // stars earned on another device come from the server
    void fetchProfile().then((p) => { if (p && this.scene.isActive() && mergeStars(lang, p.adventure?.[lang])) this.scene.restart(); });
    // placeholder map: the real C chapter map ("chapter1-map") is used as soon as it is imported
    const mapKey = this.textures.exists("scene_chapter1-map") ? "scene_chapter1-map" : this.textures.exists("scene_town") ? "scene_town" : null;
    if (mapKey) {
      const img = this.add.image(W / 2, H / 2, mapKey);
      img.setScale(Math.max(W / img.width, H / img.height));
      if (mapKey === "scene_town") this.add.rectangle(0, 0, W, H, 0x1a1423, 0.45).setOrigin(0);
    } else this.add.rectangle(0, 0, W, H, 0x2f5d3a).setOrigin(0);
    const bar = this.add.graphics();
    bar.fillStyle(UI.bg, 0.85).fillRect(0, 0, W, 56);
    text(this, 16, 28, t(this.chapter.titleKey as I18nKey), 20, { origin: [0, 0.5], color: "#f5b453", bold: true });
    button(this, W - 66, 28, 112, 36, t("common.back"), () => this.scene.start("Menu"), 15);

    // the path: a snake across the screen (landscape) or down it (portrait)
    const n = this.chapter.stages.length + 1;
    const pts = Array.from({ length: n }, (_, i) => {
      const f = i / (n - 1);
      return portrait
        ? { x: W * (i % 2 === 0 ? 0.3 : 0.7), y: 110 + f * (H - 200) }
        : { x: W * (0.09 + f * 0.82), y: H * (i % 2 === 0 ? 0.42 : 0.7) };
    });
    const path = this.add.graphics();
    path.lineStyle(10, 0xe8d3a3, 0.9);
    path.beginPath(); path.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) path.lineTo(p.x, p.y);
    path.strokePath();
    this.chapter.stages.forEach((st, i) => {
      const open = stageUnlocked(this.chapter, i, stars);
      this.node(pts[i].x, pts[i].y, st.id, stars[st.id] ?? 0, open, false, () => this.openStage(i));
    });
    const bossOpen = bossUnlocked(this.chapter, stars);
    const last = pts[n - 1];
    this.node(last.x, last.y, t("adv.boss"), stars[`${this.chapter.id}-boss`] ? 3 : 0, bossOpen, true, () => this.openBoss());
  }

  private node(x: number, y: number, label: string, stars: number, open: boolean, boss: boolean, onTap: () => void): void {
    const r = boss ? 34 : 26;
    const g = this.add.graphics();
    g.fillStyle(0x1a1423, 1).fillCircle(x, y + 3, r + 3);
    g.fillStyle(open ? (boss ? 0xe0703a : 0xf5b453) : 0x6b5f78, 1).fillCircle(x, y, r);
    g.lineStyle(3, 0xfff6dc, open ? 1 : 0.4).strokeCircle(x, y, r);
    text(this, x, y, open ? label : "🔒", boss ? 15 : 14, { origin: 0.5, color: "#1a1423", bold: true });
    if (!boss || stars) text(this, x, y + r + 12, `${"★".repeat(stars)}${"☆".repeat(3 - stars)}`, 15, { origin: 0.5, color: "#f5b453" }).setStroke("#1a1423", 3);
    const z = this.add.zone(x, y, r * 2 + 10, r * 2 + 10).setInteractive({ useHandCursor: open });
    z.on("pointerup", () => { if (open) { sound.play("click"); onTap(); } else this.flash(t("adv.locked")); });
  }

  private flash(msg: string): void {
    const tx = text(this, this.scale.width / 2, this.scale.height - 30, msg, 15, { origin: 0.5, color: "#f29bb8" }).setStroke("#1a1423", 4);
    this.time.delayedCall(1600, () => tx.destroy());
  }

  private closeOverlay(): void { this.overlay?.destroy(); this.overlay = null; }

  /** Stage card: monster, its HP, the new words, stars; start (with new-word cards first). */
  private openStage(i: number): void {
    this.closeOverlay();
    const W = this.scale.width, H = this.scale.height;
    const st = this.chapter.stages[i];
    const words = chapterWords(this.chapter, state.learning!);
    const fresh = st.newWords.map((k) => words[k]).filter((e): e is WordEntry => !!e);
    const pw = Math.min(520, W - 30), ph = 320, x0 = (W - pw) / 2, y0 = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(0, 0, W, H, 0x000000, 0.5).setOrigin(0).setInteractive(), panel(this, x0, y0, pw, ph)];
    items.push(text(this, W / 2, y0 + 24, `${st.id} · ${t(`monster.${st.monster}` as I18nKey)}`, 20, { origin: 0.5, color: "#f5b453", bold: true }));
    if (this.textures.exists(st.monster)) items.push(fitSprite(this.add.image(x0 + 80, y0 + 120, st.monster), 110));
    items.push(text(this, x0 + 150, y0 + 60, `HP ${st.hp}`, 15, { color: UI.textDim }));
    items.push(text(this, x0 + 150, y0 + 86, fresh.length ? t("adv.newWords") : t("adv.mixed"), 15, { color: "#a6dcef", bold: true }));
    fresh.forEach((e, k) => items.push(text(this, x0 + 150, y0 + 112 + k * 26, `${e.lemma}${e.reading && e.reading !== e.lemma ? ` (${e.reading})` : ""} — ${e.translations[state.native] ?? ""}`, 15, { wrap: pw - 170 })));
    const best = starsFor(state.learning!)[st.id] ?? 0;
    items.push(text(this, W / 2, y0 + ph - 82, `${t("adv.best")} ${"★".repeat(best)}${"☆".repeat(3 - best)}`, 15, { origin: 0.5, color: "#f5b453" }));
    const go = () => this.startStage(i);
    items.push(button(this, W / 2 - 100, y0 + ph - 36, 180, 44, t("adv.start"), go, 17).container);
    items.push(button(this, W / 2 + 100, y0 + ph - 36, 180, 44, t("common.back"), () => this.closeOverlay(), 16).container);
    this.overlay = this.add.container(0, 0, items).setDepth(100);
  }

  /** Start a stage: new-word cards first when it has new words, then the fight (also used by tests). */
  startStage(i: number): void {
    const st = this.chapter.stages[i];
    const words = chapterWords(this.chapter, state.learning!);
    const fresh = st.newWords.map((k) => words[k]).filter((e): e is WordEntry => !!e);
    if (fresh.length) this.openCards(fresh, 0, st.id);
    else this.scene.start("Battle", { mode: "stage", stageId: st.id });
  }

  /** Next card, or the fight after the last one (also used by tests). */
  cardIndex = 0;
  nextCard: () => void = () => {};

  /** New-word cards (design doc §5.5): one word at a time, untimed, with sound; then the fight. */
  private openCards(words: WordEntry[], k: number, stageId: string): void {
    this.closeOverlay();
    const W = this.scale.width, H = this.scale.height;
    const e = words[k];
    const pw = Math.min(460, W - 30), ph = 330, x0 = (W - pw) / 2, y0 = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive(), panel(this, x0, y0, pw, ph, 0xfff6dc)];
    items.push(text(this, W / 2, y0 + 22, `${t("adv.card")} ${k + 1}/${words.length}`, 14, { origin: 0.5, color: "#5c3220", bold: true }));
    items.push(text(this, W / 2, y0 + 90, e.lemma, 44, { origin: 0.5, color: "#1a1423", bold: true }));
    if (e.reading && e.reading !== e.lemma) items.push(text(this, W / 2, y0 + 136, e.reading, 18, { origin: 0.5, color: "#5c3220" }));
    items.push(text(this, W / 2, y0 + 172, e.translations[state.native] ?? "", 24, { origin: 0.5, color: "#3e2838", bold: true }));
    if (e.example) items.push(text(this, W / 2, y0 + 214, e.example, 15, { origin: 0.5, color: "#5c3220", wrap: pw - 40, align: "center" }));
    items.push(button(this, x0 + pw - 50, y0 + 90, 64, 40, "🔊", () => speakAlways(e.lemma, state.learning!), 18).container);
    const last = k === words.length - 1;
    this.cardIndex = k;
    this.nextCard = () => { if (last) this.scene.start("Battle", { mode: "stage", stageId }); else this.openCards(words, k + 1, stageId); };
    items.push(button(this, W / 2, y0 + ph - 34, 220, 44, last ? t("adv.fight") : t("adv.nextCard"), () => {
      if (last) this.scene.start("Battle", { mode: "stage", stageId });
      else this.openCards(words, k + 1, stageId);
    }, 17).container);
    this.overlay = this.add.container(0, 0, items).setDepth(100);
    speakAlways(e.lemma, state.learning!);
  }

  private openBoss(): void {
    this.closeOverlay();
    const W = this.scale.width, H = this.scale.height;
    const boss = BOSSES[this.chapter.boss];
    const pw = Math.min(480, W - 30), ph = 240, x0 = (W - pw) / 2, y0 = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(0, 0, W, H, 0x000000, 0.5).setOrigin(0).setInteractive(), panel(this, x0, y0, pw, ph)];
    items.push(text(this, W / 2, y0 + 26, t(boss.nameKey as I18nKey), 22, { origin: 0.5, color: "#e0703a", bold: true }));
    items.push(text(this, W / 2, y0 + 86, t("adv.bossInfo", { hp: boss.hp, rounds: boss.rounds }), 15, { origin: 0.5, wrap: pw - 40, align: "center" }));
    items.push(button(this, W / 2 - 100, y0 + ph - 36, 180, 44, t("adv.start"), () => this.scene.start("Battle", { mode: "boss", chapterId: this.chapter.id }), 17).container);
    items.push(button(this, W / 2 + 100, y0 + ph - 36, 180, 44, t("common.back"), () => this.closeOverlay(), 16).container);
    this.overlay = this.add.container(0, 0, items).setDepth(100);
  }
}
