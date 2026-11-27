import Phaser from "phaser";
import { nextStep } from "../flow";
import {
  buildQuestion, cefrIndex, createRng, pickPrompt, placementAnswer, placementDone, placementLevel, placementResult,
  PLACEMENT_QUESTIONS, startPlacement, toPlayerQuestion, CEFR_LEVELS, type Cefr, type PlacementState, type Question,
} from "@lingo/shared";
import { BANK } from "../bank";
import { t } from "../i18n";
import { sendPlacement } from "../net/api";
import { save, state } from "../state";
import { button, isPortrait, text, type Button } from "../ui";

/** ~10 adaptive questions that set the starting CEFR band for the learning language. */
export class PlacementScene extends Phaser.Scene {
  private ps!: PlacementState;
  private rng = createRng(Date.now() >>> 0);
  private used = new Set<string>();
  private q: Question | null = null;
  private locked = false;

  constructor() { super("Placement"); }

  create(): void {
    const lang = state.learning!;
    const levels = BANK.filter((e) => e.lang === lang).map((e) => e.cefr);
    const max = levels.reduce<Cefr>((m, l) => (cefrIndex(l) > cefrIndex(m) ? l : m), "A1");
    this.ps = startPlacement(max);
    this.used.clear();
    this.intro();
  }

  private intro(): void {
    this.children.removeAll(true);
    const W = this.scale.width, H = this.scale.height;
    text(this, W / 2, H * 0.22, t("placement.title"), 32, { origin: 0.5, color: "#f5b453", bold: true });
    text(this, W / 2, H * 0.36, t("placement.intro", { n: PLACEMENT_QUESTIONS }), 20, { origin: 0.5, wrap: W - 80, align: "center" });
    button(this, W / 2, H * 0.55, 260, 54, t("placement.start"), () => this.next(), 22);
    button(this, W / 2, H * 0.55 + 74, 260, 44, t("placement.skip"), () => this.finish("A1"), 16);
  }

  private next(): void {
    if (placementDone(this.ps)) return this.finish(placementResult(this.ps));
    const lang = state.learning!;
    const level = placementLevel(this.ps);
    const prompt = pickPrompt(BANK, lang, [state.native], this.rng, { levels: [level], exclude: this.used });
    this.used.add(prompt.id);
    this.q = buildQuestion(BANK, prompt, [state.native], this.rng);
    this.locked = false;
    this.drawQuestion();
  }

  private drawQuestion(): void {
    this.children.removeAll(true);
    const W = this.scale.width, H = this.scale.height;
    const pq = toPlayerQuestion(this.q!, new Map(BANK.map((e) => [e.id, e])), state.native);
    text(this, W / 2, 30, t("placement.progress", { n: this.ps.asked.length + 1, total: PLACEMENT_QUESTIONS }), 18, { origin: 0.5, color: "#a99bb5" });
    text(this, W / 2, H * 0.2, pq.lemma, 44, { origin: 0.5, bold: true });
    if (pq.reading) text(this, W / 2, H * 0.2 + 40, pq.reading, 18, { origin: 0.5, color: "#a99bb5" });
    const portrait = isPortrait(this);
    const bw = portrait ? W - 60 : 400, bh = 56;
    const buttons: Button[] = [];
    pq.options.forEach((o, i) => {
      const x = portrait ? W / 2 : W / 2 + (i % 2 === 0 ? -(bw / 2 + 10) : bw / 2 + 10);
      const y = portrait ? H * 0.4 + i * (bh + 16) : H * 0.48 + Math.floor(i / 2) * (bh + 18);
      buttons.push(button(this, x, y, bw, bh, o, () => this.choose(i, buttons), 20));
    });
  }

  private choose(i: number, buttons: Button[]): void {
    if (this.locked || !this.q) return;
    this.locked = true;
    const correct = i === this.q.correctIndex;
    buttons[this.q.correctIndex].setTint("good");
    if (!correct) buttons[i].setTint("bad");
    this.ps = placementAnswer(this.ps, correct);
    this.time.delayedCall(700, () => this.next());
  }

  private finish(band: Cefr): void {
    const lang = state.learning!;
    state.bands[lang] = CEFR_LEVELS.includes(band) ? band : "A1";
    save();
    void sendPlacement(lang, state.bands[lang]!);
    this.children.removeAll(true);
    const W = this.scale.width, H = this.scale.height;
    text(this, W / 2, H * 0.4, t("placement.result", { level: band }), 28, { origin: 0.5, color: "#c9e07a", bold: true });
    this.time.delayedCall(1400, () => nextStep(this));
  }
}
