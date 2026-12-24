/**
 * Practice before a stage (小黑 2026-12-24: "先有每關的練習，再去打 boss，練習可以給他們單字表").
 * Under deeper fog a stage asks its 3 name words and a pool of ~20 more; here the player sees every one of them
 * first. The words come in groups of 8: the group's word list (with sound), then an untimed choose-the-meaning drill
 * where a miss comes back at the end of the group. After the last group: on to the fight.
 * The first time a stage is played (at a tier) the practice must be finished; after that it can be skipped
 * (coordinator's pick 12/24, PRACTICE_REQUIRED_FIRST_TIME).
 * Also opened as a plain word list (listOnly) from a stage card.
 */
import Phaser from "phaser";
import { createRng, shuffle, type I18nKey, type WordEntry } from "@lingo/shared";
import { findStage, starsFor, tierStageWords } from "../adventure";
import { t } from "../i18n";
import { sound } from "../sound";
import { speakAlways } from "../speech";
import { save, state } from "../state";
import { button, isPortrait, panel, text } from "../ui";
import { UI } from "../art/palette";

/** Words per group (list + drill). */
export const PRACTICE_GROUP = 8;
/** The first time at a stage (and tier) the practice must be finished before the fight. */
export const PRACTICE_REQUIRED_FIRST_TIME = true;

/** Practice has been finished for this stage id (tier included) on this device. */
export function practiced(stageId: string): boolean {
  return !!state.practiced?.[state.learning!]?.includes(stageId);
}

function markPracticed(stageId: string): void {
  const lang = state.learning!;
  state.practiced ??= {};
  const list = (state.practiced[lang] ??= []);
  if (!list.includes(stageId)) { list.push(stageId); save(); }
}

/** May the player go straight to the fight? (finished it before, or already won the stage) */
export function practiceSkippable(stageId: string): boolean {
  return !PRACTICE_REQUIRED_FIRST_TIME || practiced(stageId) || (starsFor(state.learning!)[stageId] ?? 0) > 0;
}

/** The words a stage asks: the name words first, then its pool (deeper fog only; null when there is no table). */
export function stagePracticeWords(stageId: string): { own: WordEntry[]; pool: WordEntry[] } | null {
  const f = findStage(stageId);
  if (!f || f.tier < 1) return null;
  return tierStageWords(f.chapter, f.index, f.tier, state.learning!);
}

export class PracticeScene extends Phaser.Scene {
  constructor() { super("Practice"); }

  private stageId = "";
  private listOnly = false;
  private words: WordEntry[] = [];
  private own = new Set<string>();
  private group = 0;
  private layer: Phaser.GameObjects.Container | null = null;
  private rng = createRng(Date.now() & 0xffffffff);
  /** For tests: the current drill question's correct answer index, and an answer function. */
  answerIndex = -1;
  answer: (i: number) => void = () => {};
  phase: "list" | "drill" | "done" = "list";

  init(data: { stageId: string; listOnly?: boolean }): void {
    this.stageId = data.stageId;
    this.listOnly = !!data.listOnly;
    const w = stagePracticeWords(this.stageId);
    this.words = w ? [...w.own, ...w.pool] : [];
    this.own = new Set((w?.own ?? []).map((e) => e.id));
    this.group = 0;
  }

  create(): void {
    if (!this.words.length) { this.fight(); return; }
    this.input.keyboard?.on("keydown", (e: KeyboardEvent) => {
      if (this.phase === "drill" && /^[1-4]$/.test(e.key)) this.answer(Number(e.key) - 1);
    });
    this.showList();
  }

  private get groups(): number { return Math.ceil(this.words.length / PRACTICE_GROUP); }
  private groupWords(g = this.group): WordEntry[] { return this.words.slice(g * PRACTICE_GROUP, (g + 1) * PRACTICE_GROUP); }
  private fs(n: number): number { return isPortrait(this) ? Math.round(n * 1.4) : n; }
  private meaning(e: WordEntry): string { return e.translations[state.native] ?? ""; }

  private reset(): Phaser.GameObjects.Container {
    this.layer?.destroy();
    this.layer = this.add.container(0, 0);
    const W = this.scale.width, H = this.scale.height;
    this.layer.add(this.add.rectangle(0, 0, W, H, 0x1a1423, 1).setOrigin(0));
    return this.layer;
  }

  private header(c: Phaser.GameObjects.Container, sub: string): void {
    const W = this.scale.width;
    const f = findStage(this.stageId);
    const name = f ? `${f.chapter.stages[f.index].id} · ${t(`adv.tier${f.tier}` as I18nKey)} · ${t(`monster.${f.stage.monster}` as I18nKey)}` : "";
    c.add(text(this, W / 2, 30, `${t("practice.title")} — ${name}`, this.fs(18), { origin: 0.5, color: "#f5b453", bold: true, wrap: W - 40, align: "center" }));
    c.add(text(this, W / 2, isPortrait(this) ? 66 : 58, sub, this.fs(13), { origin: 0.5, color: UI.textDim }));
  }

  /** A group's word list: lemma (reading), meaning, a sound button per row; name words in gold. */
  private showList(): void {
    this.phase = "list";
    const c = this.reset();
    const W = this.scale.width, H = this.scale.height, portrait = isPortrait(this);
    this.header(c, t("practice.group", { n: this.group + 1, total: this.groups }));
    const top = portrait ? 96 : 80, bottom = H - (portrait ? 96 : 70);
    c.add(panel(this, 16, top, W - 32, bottom - top));
    const list = this.groupWords();
    const rowH = Math.min(portrait ? 72 : 44, (bottom - top - 16) / list.length);
    list.forEach((e, k) => {
      const y = top + 8 + rowH * (k + 0.5);
      const mine = this.own.has(e.id);
      const head = `${mine ? "★ " : ""}${e.lemma}${e.reading && e.reading !== e.lemma ? ` (${e.reading})` : ""}`;
      if (portrait) {
        c.add(text(this, 34, y - 13, head, 20, { origin: [0, 0.5], color: mine ? "#f5b453" : "#fff3d6", bold: true }));
        c.add(text(this, 34, y + 15, this.meaning(e), 19, { origin: [0, 0.5], color: "#a6dcef", wrap: W - 150 }));
      } else {
        c.add(text(this, 34, y, head, 17, { origin: [0, 0.5], color: mine ? "#f5b453" : "#fff3d6", bold: true }));
        c.add(text(this, W * 0.46, y, this.meaning(e), 17, { origin: [0, 0.5], color: "#a6dcef", wrap: W * 0.4 }));
      }
      c.add(button(this, W - 60, y, portrait ? 64 : 52, Math.min(rowH - 6, portrait ? 56 : 34), "🔊", () => speakAlways(e.lemma, state.learning!), 16).container);
    });
    const by = H - (portrait ? 50 : 36), bh = portrait ? 60 : 44, bw = Math.min(portrait ? 250 : 220, (W - 40) / 2 - 8);
    if (this.listOnly) {
      // plain word list: page through the groups, then back
      const prev = this.group > 0, next = this.group < this.groups - 1;
      if (prev) c.add(button(this, W / 2 - bw - 12, by, bw * 0.6, bh, "◀", () => { this.group--; this.showList(); }, this.fs(16)).container);
      c.add(button(this, W / 2, by, bw * 0.9, bh, t("common.back"), () => this.back(), this.fs(16)).container);
      if (next) c.add(button(this, W / 2 + bw + 12, by, bw * 0.6, bh, "▶", () => { this.group++; this.showList(); }, this.fs(16)).container);
      return;
    }
    c.add(button(this, W / 2 - bw / 2 - 8, by, bw, bh, t("practice.start"), () => this.drill(), this.fs(16)).container);
    if (practiceSkippable(this.stageId)) c.add(button(this, W / 2 + bw / 2 + 8, by, bw, bh, t("practice.skip"), () => this.fight(), this.fs(15)).container);
    else c.add(button(this, W / 2 + bw / 2 + 8, by, bw, bh, t("common.back"), () => this.back(), this.fs(15)).container);
  }

  /** Untimed drill on the group: the word, four meanings; a miss shows the answer and comes back later. */
  private drill(): void {
    this.phase = "drill";
    const queue = shuffle(this.rng, this.groupWords());
    const total = queue.length;
    let right = 0;
    const next = (): void => {
      const e = queue.shift();
      if (!e) { this.groupDone(); return; }
      const c = this.reset();
      const W = this.scale.width, H = this.scale.height, portrait = isPortrait(this);
      this.header(c, t("practice.left", { n: queue.length + 1 }) + ` · ${right}/${total}`);
      c.add(text(this, W / 2, H * (portrait ? 0.24 : 0.27), e.lemma, portrait ? 56 : 44, { origin: 0.5, color: "#fff3d6", bold: true }));
      if (e.reading && e.reading !== e.lemma) c.add(text(this, W / 2, H * (portrait ? 0.24 : 0.27) + (portrait ? 48 : 38), e.reading, this.fs(16), { origin: 0.5, color: UI.textDim }));
      c.add(button(this, W / 2 + (portrait ? 190 : 230), H * (portrait ? 0.24 : 0.27), portrait ? 64 : 52, portrait ? 56 : 40, "🔊", () => speakAlways(e.lemma, state.learning!), 16).container);
      c.add(text(this, W / 2, H * (portrait ? 0.34 : 0.4), t("practice.prompt"), this.fs(14), { origin: 0.5, color: UI.textDim }));
      speakAlways(e.lemma, state.learning!);
      // three other meanings from this stage's words (different text from the answer)
      const others = shuffle(this.rng, this.words.filter((o) => o.id !== e.id && this.meaning(o) && this.meaning(o) !== this.meaning(e)));
      const seen = new Set<string>([this.meaning(e)]);
      const wrong: string[] = [];
      for (const o of others) { const m = this.meaning(o); if (!seen.has(m)) { seen.add(m); wrong.push(m); } if (wrong.length === 3) break; }
      const opts = shuffle(this.rng, [this.meaning(e), ...wrong]);
      this.answerIndex = opts.indexOf(this.meaning(e));
      const cols = portrait ? 1 : 2, bw = portrait ? W - 60 : (W - 60) / 2 - 8, bh = portrait ? 64 : 54;
      const y0 = H * (portrait ? 0.42 : 0.52);
      let locked = false;
      const btns = opts.map((m, k) => {
        const x = portrait ? W / 2 : W / 2 + (k % 2 === 0 ? -1 : 1) * (bw / 2 + 8);
        const y = y0 + Math.floor(k / cols) * (bh + 12) + bh / 2;
        const b = button(this, x, y, bw, bh, `${k + 1}. ${m}`, () => this.answer(k), this.fs(16));
        c.add(b.container);
        return b;
      });
      this.answer = (k: number) => {
        if (locked || k < 0 || k >= opts.length) return;
        locked = true;
        const ok = k === this.answerIndex;
        btns[this.answerIndex].setTint("good");
        if (!ok) { btns[k].setTint("bad"); queue.push(e); } else right++;
        sound.play(ok ? "correct" : "wrong");
        this.time.delayedCall(ok ? 450 : 1300, next);
      };
    };
    next();
  }

  private groupDone(): void {
    if (this.group < this.groups - 1) { this.group++; this.showList(); return; }
    this.phase = "done";
    markPracticed(this.stageId);
    const c = this.reset();
    const W = this.scale.width, H = this.scale.height, portrait = isPortrait(this);
    this.header(c, "");
    c.add(text(this, W / 2, H * 0.4, t("practice.done", { n: this.words.length }), this.fs(22), { origin: 0.5, color: "#f5b453", bold: true, wrap: W - 60, align: "center" }));
    const bw = Math.min(portrait ? 250 : 220, (W - 40) / 2 - 8), bh = portrait ? 60 : 48, by = H * 0.6;
    c.add(button(this, W / 2 - bw / 2 - 8, by, bw, bh, t("practice.fight"), () => this.fight(), this.fs(17)).container);
    c.add(button(this, W / 2 + bw / 2 + 8, by, bw, bh, t("practice.again"), () => { this.group = 0; this.showList(); }, this.fs(15)).container);
    this.input.keyboard?.once("keydown-ENTER", () => this.fight());
  }

  fight(): void { this.scene.start("Battle", { mode: "stage", stageId: this.stageId }); }

  private back(): void {
    const f = findStage(this.stageId);
    this.scene.start("Adventure", { chapterId: f?.chapter.id, tier: f?.tier ?? 0 });
  }
}
