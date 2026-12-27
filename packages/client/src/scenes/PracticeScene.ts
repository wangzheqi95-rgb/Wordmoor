/**
 * Practice before a stage (小黑 2026-12-24: "先有每關的練習，再去打 boss，練習可以給他們單字表").
 * A stage asks its 3 name words and more (淡霧: the chapter's 12 words; deeper fog: a pool of ~20); here the player sees every one of them
 * first: the whole word list (pages of 8, with sound, never forced through), then an untimed choose-the-meaning
 * drill of the stage's ★ name words (a miss comes back), then the fight. More drill rounds
 * on the other words are optional.
 * The first time a stage is played (at a tier) the practice must be finished; after that it can be skipped
 * (coordinator's pick 12/24, PRACTICE_REQUIRED_FIRST_TIME).
 * Also opened as a plain word list (listOnly) from a stage card.
 */
import Phaser from "phaser";
import { createRng, FOG_TIER_TINT, shuffle, type I18nKey, type WordEntry } from "@lingo/shared";
import { chapterWords, findStage, starsFor, tierStageWords } from "../adventure";
import { t } from "../i18n";
import { sound } from "../sound";
import { speakAlways } from "../speech";
import { recordLearned, save, state } from "../state";
import { button, isPortrait, panel, text } from "../ui";
import { UI } from "../art/palette";
import { MAPS } from "./AdventureScene";
import { gradeOne } from "../srsClient";

/** Words per page of the word list, and per drill round. */
export const PRACTICE_GROUP = 8;
/**
 * The required drill (play review 12/24: as long as the fight, not homework): the stage's ★ name words plus words the
 * player has not answered right anywhere yet, at most this many. The rest are in "practise more", never in the way.
 */
export const PRACTICE_REQUIRED_WORDS = 8;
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

/**
 * The words a stage asks: its name words first, then the rest it may ask. Tier 0 (淡霧): the stage's new words, then
 * the rest of the chapter's 12 words (a stage may ask any of them). Deeper fog: the tier table's name and pool words.
 */
export function stagePracticeWords(stageId: string): { own: WordEntry[]; pool: WordEntry[] } | null {
  const f = findStage(stageId);
  if (!f) return null;
  if (f.tier >= 1) return tierStageWords(f.chapter, f.index, f.tier, state.learning!);
  const words = chapterWords(f.chapter, state.learning!);
  const mine = (f.stage.ownWords ?? f.stage.newWords).map((k) => words[k]).filter((e): e is WordEntry => !!e);
  const ids = new Set(mine.map((e) => e.id));
  return { own: mine, pool: words.filter((e): e is WordEntry => !!e && !ids.has(e.id)) };
}

export class PracticeScene extends Phaser.Scene {
  constructor() { super("Practice"); }

  private stageId = "";
  private listOnly = false;
  private words: WordEntry[] = [];
  private own = new Set<string>();
  /** Word list page. */
  private page = 0;
  /** Words already drilled this visit; misses per word (shown at the end). */
  private drilled = new Set<string>();
  private misses = new Map<string, number>();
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
    this.page = 0;
    this.drilled = new Set();
    this.misses = new Map();
  }

  create(): void {
    if (!this.words.length) { this.fight(); return; }
    this.input.keyboard?.on("keydown", (e: KeyboardEvent) => {
      if (this.phase === "drill" && /^[1-4]$/.test(e.key)) this.answer(Number(e.key) - 1);
    });
    this.showList();
  }

  private get pages(): number { return Math.ceil(this.words.length / PRACTICE_GROUP); }
  private fs(n: number): number { return isPortrait(this) ? Math.round(n * 1.4) : n; }
  private meaning(e: WordEntry): string { return e.translations[state.native] ?? ""; }

  /** The next drill round: ★ words and words not learned yet first (required round), then anything not drilled. */
  private nextRound(): WordEntry[] {
    // the required round is the stage's ★ words only, so every single stage asks the same few (direction review
    // 2026-12-27: 8 / 7 / 3 / 3 questions felt random); words not learned yet lead the optional rounds
    const learned = new Set(state.learned?.[state.learning!] ?? []);
    const left = this.words.filter((e) => !this.drilled.has(e.id));
    const own = left.filter((e) => this.own.has(e.id));
    if (!this.drilled.size && own.length) return own.slice(0, PRACTICE_REQUIRED_WORDS);
    const fresh = left.filter((e) => !learned.has(e.id));
    return [...fresh, ...left.filter((e) => learned.has(e.id))].slice(0, PRACTICE_GROUP);
  }

  /** The chapter map, dimmed, behind everything, with the stage's monster in a corner: "getting ready for it". */
  private reset(): Phaser.GameObjects.Container {
    this.layer?.destroy();
    this.layer = this.add.container(0, 0);
    const W = this.scale.width, H = this.scale.height;
    const f = findStage(this.stageId);
    const key = f ? MAPS[f.chapter.id]?.key : undefined;
    if (key && this.textures.exists(key)) {
      const img = this.add.image(W / 2, H / 2, key);
      img.setScale(Math.max(W / img.width, H / img.height));
      this.layer.add(img);
    }
    this.layer.add(this.add.rectangle(0, 0, W, H, 0x1a1423, 0.78).setOrigin(0));
    const cm = f ? `cm_${f.stage.monster}` : "";
    if (cm && this.textures.exists(cm)) {
      const m = this.add.image(W - 70, isPortrait(this) ? 70 : 60, cm, 0);
      m.setScale(Math.min(1, 90 / Math.max(m.width, m.height))).setTint(FOG_TIER_TINT[f?.tier ?? 0] ?? 0xffffff);
      this.layer.add(m);
    }
    return this.layer;
  }

  private header(c: Phaser.GameObjects.Container, sub: string): void {
    const W = this.scale.width;
    const f = findStage(this.stageId);
    const name = f ? `${f.chapter.stages[f.index].id} · ${t(`adv.tier${f.tier}` as I18nKey)} · ${t(`monster.${f.stage.monster}` as I18nKey)}` : "";
    c.add(text(this, 20, 30, `${t("practice.title")} — ${name}`, this.fs(18), { origin: [0, 0.5], color: "#f5b453", bold: true, wrap: W - 150 }));
    if (sub) c.add(text(this, 20, isPortrait(this) ? 66 : 58, sub, this.fs(13), { origin: [0, 0.5], color: UI.textDim, wrap: W - 150 }));
  }

  /** The word list, a page of 8 at a time (◀ ▶): lemma (reading), meaning, sound; ★ name words in gold. */
  private showList(): void {
    this.phase = "list";
    const c = this.reset();
    const W = this.scale.width, H = this.scale.height, portrait = isPortrait(this);
    this.header(c, t("practice.listInfo", { own: this.own.size, rest: this.words.length - this.own.size, page: this.page + 1, pages: this.pages }));
    const list = this.words.slice(this.page * PRACTICE_GROUP, (this.page + 1) * PRACTICE_GROUP);
    const top = portrait ? 120 : 84, rowH = portrait ? 76 : 46;
    const bottom = top + 16 + rowH * PRACTICE_GROUP;
    c.add(panel(this, 16, top, W - 32, bottom - top));
    list.forEach((e, k) => {
      const y = top + 8 + rowH * (k + 0.5);
      const mine = this.own.has(e.id);
      const head = `${mine ? "★ " : ""}${e.lemma}${e.reading && e.reading !== e.lemma ? ` (${e.reading})` : ""}`;
      if (portrait) {
        c.add(text(this, 34, y - 14, head, 21, { origin: [0, 0.5], color: mine ? "#f5b453" : "#fff3d6", bold: true }));
        c.add(text(this, 34, y + 16, this.meaning(e), 20, { origin: [0, 0.5], color: "#a6dcef", wrap: W - 150 }));
      } else {
        c.add(text(this, 34, y, head, 17, { origin: [0, 0.5], color: mine ? "#f5b453" : "#fff3d6", bold: true }));
        c.add(text(this, W * 0.46, y, this.meaning(e), 17, { origin: [0, 0.5], color: "#a6dcef", wrap: W * 0.4 }));
      }
      c.add(button(this, W - 60, y, portrait ? 68 : 52, Math.min(rowH - 8, portrait ? 60 : 36), "🔊", () => speakAlways(e.lemma, state.learning!), 16).container);
    });
    // page arrows beside the panel's bottom edge, the actions below it
    const bh = portrait ? 60 : 44, ay = bottom + (portrait ? 44 : 30);
    if (this.pages > 1) {
      const pw = portrait ? 90 : 70;
      c.add(button(this, W / 2 - pw - 40, ay, pw, bh, "◀", () => { this.page = (this.page + this.pages - 1) % this.pages; this.showList(); }, this.fs(16)).container);
      c.add(text(this, W / 2, ay, `${this.page + 1}/${this.pages}`, this.fs(15), { origin: 0.5, color: UI.textDim }));
      c.add(button(this, W / 2 + pw + 40, ay, pw, bh, "▶", () => { this.page = (this.page + 1) % this.pages; this.showList(); }, this.fs(16)).container);
    }
    const by = Math.min(H - bh / 2 - 10, ay + bh + (portrait ? 20 : 12)), bw = Math.min(portrait ? 250 : 220, (W - 40) / 2 - 8);
    if (this.listOnly) { c.add(button(this, W / 2, by, bw, bh, t("common.back"), () => this.back(), this.fs(16)).container); return; }
    c.add(button(this, W / 2 - bw / 2 - 8, by, bw, bh, t("practice.start"), () => this.drill(this.nextRound()), this.fs(16)).container);
    if (practiceSkippable(this.stageId)) c.add(button(this, W / 2 + bw / 2 + 8, by, bw, bh, t("practice.skip"), () => this.fight(), this.fs(15)).container);
    else c.add(button(this, W / 2 + bw / 2 + 8, by, bw, bh, t("common.back"), () => this.back(), this.fs(15)).container);
  }

  /** Untimed drill on a round: the word, four meanings; a miss shows the answer and comes back at the end. */
  private drill(round: WordEntry[]): void {
    if (!round.length) { this.roundDone(); return; }
    this.phase = "drill";
    const queue = shuffle(this.rng, round);
    const total = queue.length;
    let right = 0;
    const next = (): void => {
      const e = queue.shift();
      if (!e) { for (const w of round) this.drilled.add(w.id); this.roundDone(); return; }
      const c = this.reset();
      const W = this.scale.width, H = this.scale.height, portrait = isPortrait(this);
      this.header(c, t("practice.left", { n: queue.length + 1 }));
      // progress bar
      const pw = W - 180, py = portrait ? 92 : 76;
      c.add(this.add.rectangle(20, py, pw, 14, 0x0e0a12).setOrigin(0, 0.5).setStrokeStyle(2, 0xc89a5a));
      c.add(this.add.rectangle(22, py, Math.max(4, (pw - 4) * right / total), 10, 0xf5b453).setOrigin(0, 0.5));
      const wy = H * (portrait ? 0.24 : 0.27);
      c.add(text(this, W / 2, wy, e.lemma, portrait ? 56 : 44, { origin: 0.5, color: "#fff3d6", bold: true }));
      if (e.reading && e.reading !== e.lemma) c.add(text(this, W / 2, wy + (portrait ? 48 : 38), e.reading, this.fs(16), { origin: 0.5, color: UI.textDim }));
      c.add(button(this, W / 2 + (portrait ? 190 : 230), wy, portrait ? 64 : 52, portrait ? 56 : 40, "🔊", () => speakAlways(e.lemma, state.learning!), 16).container);
      c.add(text(this, W / 2, H * (portrait ? 0.34 : 0.4), t("practice.prompt"), this.fs(15), { origin: 0.5, color: "#e8dcc0", bold: true }));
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
        // every learned word gets a review card (spec 12/26): the first answer here counts for today
        if (!this.misses.has(e.id) || ok) gradeOne(state.learning!, e.id, ok && !this.misses.has(e.id) ? "good" : "again");
        if (!ok) { btns[k].setTint("bad"); queue.push(e); this.misses.set(e.id, (this.misses.get(e.id) ?? 0) + 1); }
        else { right++; recordLearned(state.learning!, [e.id]); }
        sound.play(ok ? "correct" : "wrong");
        this.time.delayedCall(ok ? 450 : 1300, next);
      };
    };
    next();
  }

  /** After a round: ready to fight (the required round counts as the practice); words missed most; more practice. */
  private roundDone(): void {
    this.phase = "done";
    markPracticed(this.stageId);
    save();
    const c = this.reset();
    const W = this.scale.width, H = this.scale.height, portrait = isPortrait(this);
    this.header(c, "");
    c.add(text(this, W / 2, H * 0.3, t("practice.done", { n: this.drilled.size }), this.fs(22), { origin: 0.5, color: "#f5b453", bold: true, wrap: W - 60, align: "center" }));
    const worst = [...this.misses.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([id]) => this.words.find((e) => e.id === id)).filter((e): e is WordEntry => !!e);
    if (worst.length) {
      c.add(text(this, W / 2, H * 0.3 + (portrait ? 60 : 44), t("practice.missed"), this.fs(14), { origin: 0.5, color: UI.textDim }));
      worst.forEach((e, k) => c.add(text(this, W / 2, H * 0.3 + (portrait ? 96 : 72) + k * (portrait ? 34 : 26), `${e.lemma} — ${this.meaning(e)}`, this.fs(16), { origin: 0.5, color: "#fff3d6" })));
    }
    const more = this.words.length - this.drilled.size;
    const bw = Math.min(portrait ? 250 : 200, (W - 40) / 3 - 8), bh = portrait ? 60 : 48, by = H * (portrait ? 0.68 : 0.72);
    const n = more > 0 ? 3 : 2, x0 = W / 2 - ((n - 1) * (bw + 12)) / 2;
    const fightB = button(this, portrait ? W / 2 : x0, portrait ? by : by, portrait ? W - 80 : bw, bh, t("practice.fight"), () => this.fight(), this.fs(17));
    c.add(fightB.container);
    const ry = portrait ? by + bh + 14 : by;
    if (more > 0) c.add(button(this, portrait ? W / 2 - (W - 80) / 4 - 6 : x0 + bw + 12, ry, portrait ? (W - 80) / 2 - 6 : bw, bh, t("practice.more", { n: Math.min(more, PRACTICE_GROUP) }), () => this.drill(this.nextRound()), this.fs(15)).container);
    c.add(button(this, portrait ? (more > 0 ? W / 2 + (W - 80) / 4 + 6 : W / 2) : x0 + (n - 1) * (bw + 12), ry, portrait ? (more > 0 ? (W - 80) / 2 - 6 : W - 80) : bw, bh, t("practice.list"), () => this.showList(), this.fs(15)).container);
    this.input.keyboard?.once("keydown-ENTER", () => { if (this.phase === "done") this.fight(); });
  }

  fight(): void { this.scene.start("Battle", { mode: "stage", stageId: this.stageId }); }

  private back(): void {
    const f = findStage(this.stageId);
    this.scene.start("Adventure", { chapterId: f?.chapter.id, tier: f?.tier ?? 0 });
  }
}
