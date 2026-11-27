/**
 * Tile spelling practice (design doc §4.7): build the word from shuffled letter / kana tiles. Untimed and
 * offline (never ranked). Words on the review list come first, then words at the player's level. Results
 * feed the spaced-repetition list and the daily "review" goal. Mandarin uses pinyin-tone questions instead
 * (later), so it has no tile puzzles.
 */
import Phaser from "phaser";
import { buildSpellPuzzle, checkSpell, createRng, recordCorrect, recordMiss, shuffle, spellTiles, type SpellPuzzle, type WordEntry } from "@lingo/shared";
import { UI } from "../art/palette";
import { BANK } from "../bank";
import { t } from "../i18n";
import { goalsApi, isChildOffline } from "../net/api";
import { sound } from "../sound";
import { speakAlways } from "../speech";
import { music } from "../music";
import { motionOK, reviewList, save, state } from "../state";
import { button, isPortrait, panel, text, type Button } from "../ui";

export const SPELL_ROUNDS = 8;
/** Wrong full attempts before the answer is shown. */
const ATTEMPTS = 2;

export class SpellScene extends Phaser.Scene {
  private words: WordEntry[] = [];
  private index = 0;
  private puzzle: SpellPuzzle | null = null;
  private picked: number[] = [];
  private attempts = 0;
  private solved = 0;
  /** Review-list words spelled correctly (reported to the daily goal). */
  private reviewedRight = 0;
  private locked = false;
  private tileButtons: Button[] = [];
  private slots: Phaser.GameObjects.Text[] = [];
  private status!: Phaser.GameObjects.Text;
  private dynamic: Phaser.GameObjects.GameObject[] = [];

  constructor() { super("Spell"); }

  create(): void {
    music.play("menu");
    this.index = 0; this.solved = 0; this.reviewedRight = 0;
    const lang = state.learning!;
    const rng = createRng((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
    const spellable = (e: WordEntry) => !!spellTiles(e) && (spellTiles(e)!.length >= 3 && spellTiles(e)!.length <= 10);
    const byId = new Map(BANK.map((e) => [e.id, e]));
    // review words first (due ones first), then random words at the player's level
    const review = reviewList(lang).slice().sort((a, b) => a.dueAt - b.dueAt).map((r) => byId.get(r.entryId)).filter((e): e is WordEntry => !!e && spellable(e));
    const band = state.bands[lang] ?? "A1";
    const pool = shuffle(rng, BANK.filter((e) => e.lang === lang && e.cefr === band && spellable(e) && !review.includes(e)));
    this.words = [...review.filter((_, i) => i < SPELL_ROUNDS), ...pool].slice(0, SPELL_ROUNDS);
    const W = this.scale.width;
    text(this, W / 2, 30, t("spell.title"), 26, { origin: 0.5, color: "#f5b453", bold: true });
    this.status = text(this, W / 2, 60, "", 14, { origin: 0.5, color: UI.textDim });
    button(this, W - 70, 30, 110, 34, t("common.back"), () => this.scene.start("Review"), 15);
    if (this.words.length === 0) {
      text(this, W / 2, this.scale.height / 2, t(lang === "zh" ? "spell.noZh" : "spell.none"), 18, { origin: 0.5, wrap: W - 80, align: "center" });
      return;
    }
    this.input.keyboard?.on("keydown", (ev: KeyboardEvent) => this.onKey(ev));
    this.next();
  }

  private clearDynamic(): void {
    for (const o of this.dynamic) o.destroy();
    this.dynamic = []; this.tileButtons = []; this.slots = [];
  }

  private next(): void {
    this.clearDynamic();
    if (this.index >= this.words.length) { this.finish(); return; }
    const e = this.words[this.index];
    const band = state.bands[state.learning!] ?? "A1";
    // decoy tiles from A2 up (design doc §4.7)
    this.puzzle = buildSpellPuzzle(e, createRng((Date.now() + this.index) >>> 0), band === "A1" ? 0 : 2);
    if (!this.puzzle) { this.index++; this.next(); return; }
    this.picked = []; this.attempts = 0; this.locked = false;
    this.status.setText(t("spell.progress", { n: this.index + 1, total: this.words.length, ok: this.solved }));
    this.draw(e);
    speakAlways(e.lemma, state.learning!);
  }

  private draw(e: WordEntry): void {
    const W = this.scale.width, H = this.scale.height, portrait = isPortrait(this);
    const p = this.puzzle!;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { this.dynamic.push(o); return o; };
    // prompt: the meaning, the word to listen to, and for Japanese the written form (spell its kana)
    add(panel(this, 30, 80, W - 60, portrait ? 150 : 120));
    add(text(this, W / 2, 112, e.translations[state.native] ?? "", 28, { origin: 0.5, bold: true, wrap: W - 140, align: "center" }));
    const written = e.lang === "ja" && e.lemma !== (e.reading ?? e.lemma) ? e.lemma : "";
    add(text(this, W / 2, 150, written ? t("spell.readingOf", { word: written }) : t("spell.hint"), 15, { origin: 0.5, color: UI.textDim }));
    add(button(this, W - 90, 110, 90, 36, "🔊", () => speakAlways(e.lemma, state.learning!), 18).container);
    // answer slots
    const n = p.answer.length;
    const sw = Math.min(56, (W - 60) / n - 6), sy = portrait ? 290 : 240;
    for (let i = 0; i < n; i++) {
      const x = W / 2 + (i - (n - 1) / 2) * (sw + 6);
      const g = add(this.add.graphics());
      g.fillStyle(0x1a1423, 1).fillRect(x - sw / 2, sy - 28, sw, 56);
      g.lineStyle(2, 0xa99bb5, 1).strokeRect(x - sw / 2, sy - 28, sw, 56);
      this.slots.push(add(text(this, x, sy, "", 30, { origin: 0.5, bold: true })));
    }
    // tiles (two rows on narrow screens)
    const perRow = portrait ? Math.ceil(p.tiles.length / 2) : p.tiles.length;
    const tw = Math.min(64, (W - 40) / perRow - 8), ty = portrait ? 420 : 340;
    p.tiles.forEach((tile, i) => {
      const r = Math.floor(i / perRow), c = i % perRow, inRow = Math.min(perRow, p.tiles.length - r * perRow);
      const x = W / 2 + (c - (inRow - 1) / 2) * (tw + 8);
      const b = button(this, x, ty + r * (tw + 14), tw, tw, tile, () => this.pick(i), 26);
      this.tileButtons.push(b); add(b.container);
    });
    const rows = Math.ceil(p.tiles.length / perRow);
    const by = portrait ? ty + rows * (tw + 14) + 40 : H - 70; // portrait: right under the tiles
    add(button(this, W / 2 - 120, by, 200, 44, t("spell.undo"), () => this.undo(), 16).container);
    add(button(this, W / 2 + 120, by, 200, 44, t("spell.clear"), () => this.clearPicks(), 16).container);
  }

  private pick(i: number): void {
    if (this.locked || !this.puzzle || this.picked.includes(i) || this.picked.length >= this.puzzle.answer.length) return;
    this.picked.push(i);
    this.tileButtons[i].setEnabled(false);
    sound.play("click");
    this.refreshSlots();
    if (this.picked.length === this.puzzle.answer.length) this.check();
  }

  private undo(): void {
    if (this.locked) return;
    const i = this.picked.pop();
    if (i !== undefined) this.tileButtons[i].setEnabled(true);
    this.refreshSlots();
  }

  private clearPicks(): void {
    if (this.locked) return;
    for (const i of this.picked) this.tileButtons[i].setEnabled(true);
    this.picked = [];
    this.refreshSlots();
  }

  private refreshSlots(): void {
    this.slots.forEach((s, k) => s.setText(this.picked[k] !== undefined ? this.puzzle!.tiles[this.picked[k]] : "").setColor(UI.text));
  }

  /** Letters typed on a keyboard pick a matching free tile; Backspace undoes. */
  private onKey(ev: KeyboardEvent): void {
    if (!this.puzzle || this.locked) return;
    if (ev.key === "Backspace") { this.undo(); return; }
    const k = ev.key.toLowerCase();
    const i = this.puzzle.tiles.findIndex((tile, j) => tile === k && !this.picked.includes(j));
    if (i >= 0) this.pick(i);
  }

  private check(): void {
    const p = this.puzzle!, e = this.words[this.index], lang = state.learning!;
    const ok = checkSpell(p, this.picked);
    const isReview = reviewList(lang).some((r) => r.entryId === e.id);
    if (ok) {
      this.locked = true;
      this.solved++;
      if (isReview) this.reviewedRight++;
      this.slots.forEach((s) => s.setColor("#8cb33f"));
      sound.play("correct");
      speakAlways(e.lemma, lang);
      state.review[lang] = recordCorrect(reviewList(lang), e.id, Date.now());
      save();
      this.time.delayedCall(1100, () => { this.index++; this.next(); });
      return;
    }
    this.attempts++;
    sound.play("wrong");
    this.slots.forEach((s) => s.setColor("#f08a5c"));
    if (motionOK()) this.cameras.main.shake(120, 0.004);
    if (this.attempts < ATTEMPTS) { this.time.delayedCall(600, () => this.clearPicks()); return; }
    // show the answer, keep the word for review
    this.locked = true;
    this.slots.forEach((s, k) => s.setText(p.answer[k]).setColor("#f5b453"));
    state.review[lang] = recordMiss(reviewList(lang), e.id, Date.now());
    save();
    speakAlways(e.lemma, lang);
    const W = this.scale.width;
    this.dynamic.push(button(this, W / 2, isPortrait(this) ? 360 : 300, 180, 40, t("spell.next"), () => { this.index++; this.next(); }, 16).container);
  }

  private finish(): void {
    const W = this.scale.width, H = this.scale.height;
    this.status.setText("");
    this.dynamic.push(text(this, W / 2, H / 2 - 40, t("spell.done", { ok: this.solved, total: this.words.length }), 26, { origin: 0.5, color: "#f5b453", bold: true }));
    this.dynamic.push(button(this, W / 2 - 120, H / 2 + 40, 200, 48, t("spell.again"), () => this.scene.restart(), 18).container);
    this.dynamic.push(button(this, W / 2 + 120, H / 2 + 40, 200, 48, t("common.back"), () => this.scene.start("Review"), 18).container);
    // daily goal "review N words": review-list words spelled right (offline, reported when signed in)
    if (this.reviewedRight > 0 && state.account && !isChildOffline()) void goalsApi.reportReview(this.reviewedRight);
  }
}
