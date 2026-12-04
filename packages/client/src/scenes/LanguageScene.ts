import Phaser from "phaser";
import { nextStep } from "../flow";
import {
  isSameLanguage, LEARNING_LANGS, learningLangKey, NATIVE_AUTONYMS, NATIVE_LANGS, type LearningLang, type NativeLang,
} from "@lingo/shared";
import { t } from "../i18n";
import { save, state } from "../state";
import { ensureBank } from "../bank";
import { button, isPortrait, text, type Button } from "../ui";

/** Choose native/UI language first (so the rest is readable), then the learning language. */
export class LanguageScene extends Phaser.Scene {
  constructor() { super("Language"); }

  create(): void {
    this.cameras.main.setBackgroundColor("#1a1423");
    this.draw();
  }

  private draw(): void {
    this.children.removeAll(true);
    const W = this.scale.width;
    const portrait = isPortrait(this);
    text(this, W / 2, 34, t("app.title"), 36, { origin: 0.5, color: "#f5b453", bold: true });

    // Native language row
    text(this, W / 2, 90, t("lang.nativeTitle"), 22, { origin: 0.5 });
    const nCols = portrait ? 2 : 5;
    const nW = portrait ? 230 : 170;
    NATIVE_LANGS.forEach((n, i) => {
      const col = i % nCols, row = Math.floor(i / nCols);
      const x = W / 2 + (col - (nCols - 1) / 2) * (nW + 14);
      const b = button(this, x, 140 + row * 60, nW, 44, NATIVE_AUTONYMS[n], () => this.pickNative(n), 20);
      if (state.native === n) b.setTint("selected");
    });

    // Learning language row
    const top = portrait ? 340 : 250;
    text(this, W / 2, top, t("lang.learnTitle"), 22, { origin: 0.5 });
    const lCols = portrait ? 2 : 4;
    const lW = portrait ? 230 : 200;
    const buttons: Button[] = [];
    LEARNING_LANGS.forEach((l, i) => {
      const col = i % lCols, row = Math.floor(i / lCols);
      const x = W / 2 + (col - (lCols - 1) / 2) * (lW + 14);
      const b = button(this, x, top + 50 + row * 60, lW, 44, t(learningLangKey(l)), () => this.pickLearning(l), 20);
      if (isSameLanguage(l, state.native)) b.setEnabled(false);
      if (state.learning === l) b.setTint("selected");
      buttons.push(b);
    });
    const bottom = portrait ? top + 200 : top + 120;
    text(this, W / 2, bottom, t("lang.sameHint"), 16, { origin: 0.5, color: "#a99bb5", wrap: W - 40, align: "center" });
    const ok = button(this, W / 2, bottom + 70, 240, 52, t("lang.continue"), () => this.done(), 22);
    ok.setEnabled(!!state.learning && !isSameLanguage(state.learning, state.native));
  }

  private pickNative(n: NativeLang): void {
    state.native = n;
    if (state.learning && isSameLanguage(state.learning, n)) state.learning = null;
    save();
    document.title = t("app.title");
    this.draw();
  }

  private pickLearning(l: LearningLang): void {
    state.learning = l;
    save();
    this.draw();
  }

  private busy = false;
  private done(): void {
    if (!state.learning || this.busy) return;
    // the chosen language's words are their own download (bank.ts): wait for them before the placement quiz
    this.busy = true;
    const W = this.scale.width, H = this.scale.height;
    const note = text(this, W / 2, H - 24, t("common.loading"), 15, { origin: 0.5 });
    ensureBank(state.learning).then(() => { this.busy = false; nextStep(this); }, () => {
      this.busy = false;
      note.setText(t("common.loadFailed"));
    });
  }
}
