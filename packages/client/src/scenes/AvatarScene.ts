/**
 * "Make your look" (first run, and later from the menu): a big preview of the layered character
 * and simple ‹ › pickers for hair, colours, eyes, clothes and shoes. The character cheers when
 * something changes. Done saves the look and moves on to the next first-run step.
 */
import Phaser from "phaser";
import { RAMPS, type AvatarConfig, type ColorChannel, type I18nKey } from "@lingo/shared";
import { addShadow } from "../art/lighting";
import { loadBackdrop, sceneEntry } from "../art/backdrop";
import { UI } from "../art/palette";
import { defaultAvatar, randomAvatar } from "../avatar/defaults";
import { PLACEHOLDER_PARTS } from "../avatar/placeholderParts";
import { AvatarRenderer, AvatarSprite } from "../avatar/render";
import { nextStep, goHome } from "../flow";
import { t } from "../i18n";
import { save, state } from "../state";
import { button, isPortrait, panel, text } from "../ui";

type Row = { label: I18nKey; get: () => [number, number]; step: (d: number) => void };

export class AvatarScene extends Phaser.Scene {
  private cfg!: AvatarConfig;
  private sprite!: AvatarSprite;
  private values: Phaser.GameObjects.Text[] = [];
  private rows: Row[] = [];
  private fromMenu = false;

  constructor() { super("Avatar"); }

  init(data: { fromMenu?: boolean }): void { this.fromMenu = !!data?.fromMenu; }

  preload(): void {
    const e = sceneEntry(this, "house-hut");
    if (e && AvatarRenderer.useA(this)) loadBackdrop(this, e);
  }

  create(): void {
    const W = this.scale.width, H = this.scale.height, portrait = isPortrait(this);
    this.cfg = structuredClone(state.avatar ?? defaultAvatar());
    this.values = [];
    const useA = AvatarRenderer.useA(this);
    // style A has no pickers yet: the character stands in the middle
    const px = portrait || useA ? W / 2 : W * 0.28, py = portrait ? 330 : useA ? H - 150 : H - 110;
    const S = portrait ? 6 : 7;
    if (useA && this.textures.exists("scene_house-hut")) {
      // C look (2026-11-28): the player's cozy room behind the mirror-like preview; a dim veil keeps the pickers readable
      const z = Math.max(W / 1200, H / 896);
      this.add.image(W / 2, H / 2, "scene_house-hut").setScale(z);
      const veil = this.add.graphics();
      veil.fillStyle(0x2b1d33, 0.5).fillRect(0, 0, W, H);
      veil.fillStyle(0xfff3d6, 0.18).fillEllipse(px, py - 70, 260, 300); // soft light on the character
      veil.fillStyle(0x6b4a3a, 0.9).fillEllipse(px, py, 200, 40); // a round rug
      veil.fillStyle(0xc9845a, 0.9).fillEllipse(px, py, 176, 30);
      const head = text(this, W / 2, 36, t("avatar.title"), 30, { origin: 0.5, color: "#fff6dc", bold: true });
      head.setStroke("#5c3220", 7);
    } else {
      text(this, W / 2, 36, t("avatar.title"), 28, { origin: 0.5, color: "#f5b453", bold: true });
      // preview on a little patch of grass
      const g = this.add.graphics();
      // the town's muted grass (art standard), not a bright green
      g.fillStyle(0xaaa783, 1).fillEllipse(px, py, 220, 54);
      g.fillStyle(0x8a8c5f, 1).fillEllipse(px, py + 6, 200, 40);
    }
    addShadow(this, px, py, 16, S);
    // style A is one finished character for now (outfits open once its layered parts are confirmed)
    // style A at 3x: the same pixel density as the room behind it (~2.8 screen px per art pixel)
    this.sprite = new AvatarSprite(this, new AvatarRenderer(this, useA ? "a" : 1), this.cfg, px, py, useA ? 3 : S, "soft");
    if (AvatarRenderer.styleA(this)) {
      const sy = portrait ? 74 : 72;
      button(this, px, sy, 210, 32, t("avatar.style", { style: t(useA ? "avatar.styleA" : "avatar.styleClassic") }), () => {
        state.settings.charStyle = useA ? "classic" : "a";
        save();
        this.scene.restart({ fromMenu: this.fromMenu });
      }, 14);
      if (useA) text(this, px, sy + 26, t("avatar.styleANote"), 12, { origin: 0.5, color: UI.textDim, wrap: 260, align: "center" }).setStroke("#2b1d33", 4);
    }
    this.sprite.image.setInteractive({ useHandCursor: true }).on("pointerup", () => this.sprite.play("correct"));

    const parts = <K extends keyof typeof PLACEHOLDER_PARTS>(k: K): Row["get"] => () => {
      const list = PLACEHOLDER_PARTS[k] as readonly string[];
      return [Math.max(0, list.indexOf((this.cfg as unknown as Record<string, string>)[k])), list.length];
    };
    const stepPart = <K extends keyof typeof PLACEHOLDER_PARTS>(k: K) => (d: number) => {
      const list = PLACEHOLDER_PARTS[k] as readonly string[];
      const i = Math.max(0, list.indexOf((this.cfg as unknown as Record<string, string>)[k]));
      (this.cfg as unknown as Record<string, string>)[k] = list[(i + d + list.length) % list.length];
    };
    const color = (c: ColorChannel): Row["get"] => () => [this.cfg.colors[c], RAMPS[c].length];
    const stepColor = (c: ColorChannel) => (d: number) => { this.cfg.colors[c] = (this.cfg.colors[c] + d + RAMPS[c].length) % RAMPS[c].length; };
    this.rows = [
      { label: "avatar.hair", get: parts("hair"), step: stepPart("hair") },
      { label: "avatar.hairColor", get: color("hair"), step: stepColor("hair") },
      { label: "avatar.skin", get: color("skin"), step: stepColor("skin") },
      { label: "avatar.eyes", get: parts("eyes"), step: stepPart("eyes") },
      { label: "avatar.top", get: parts("top"), step: stepPart("top") },
      { label: "avatar.topColor", get: color("top"), step: stepColor("top") },
      { label: "avatar.bottom", get: parts("bottom"), step: stepPart("bottom") },
      { label: "avatar.bottomColor", get: color("bottom"), step: stepColor("bottom") },
      { label: "avatar.shoes", get: parts("shoes"), step: stepPart("shoes") },
    ];
    // style A is one finished character: its pickers would change nothing on screen and look broken, so hide them
    // until the layered parts exist (play review 2026-12-04)
    if (useA) this.rows = [];

    // pickers: two columns in landscape, one compact column block in portrait
    const cols = portrait ? 2 : 1;
    const rowH = portrait ? 46 : 40, colW = portrait ? (W - 40) / 2 : 360;
    const x0 = portrait ? 20 : Math.max(W * 0.56 - colW / 2, px + 150), y0 = portrait ? 400 : 76;
    this.rows.forEach((row, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const x = x0 + c * colW, y = y0 + r * rowH;
      panel(this, x + 4, y, colW - 8, rowH - 6);
      text(this, x + 16, y + (rowH - 6) / 2, t(row.label), portrait ? 14 : 15, { origin: [0, 0.5] });
      const gap = portrait ? 44 : 38, vx = x + colW - gap - 26;
      const arrow = (label: string, ax: number, d: number) => button(this, ax, y + (rowH - 6) / 2, 30, rowH - 14, label, () => { row.step(d); this.changed(); }, 16);
      arrow("‹", vx - gap, -1);
      arrow("›", vx + gap, 1);
      this.values.push(text(this, vx, y + (rowH - 6) / 2, "", 14, { origin: 0.5, color: "#f5b453" }));
    });

    const by = H - 34, bw = Math.min(190, (W - 48) / 3);
    if (useA) {
      // one fixed look: just carry on (random / default would do nothing)
      button(this, W / 2, by, bw, 46, t("avatar.done"), () => this.done(), 17);
    } else {
      button(this, W / 2 - bw - 12, by, bw, 46, t("avatar.random"), () => { this.cfg = randomAvatar(); this.changed(); }, 17);
      // v3.6: in a hurry? keep the default look now, change it later from "My look"
      if (!this.fromMenu) button(this, W / 2, by, bw, 46, t("avatar.useDefault"), () => { this.cfg = defaultAvatar(); this.done(); }, 15);
      button(this, W / 2 + bw + 12, by, bw, 46, t("avatar.done"), () => this.done(), 17);
    }
    this.refresh();
  }

  private changed(): void {
    this.refresh();
    this.sprite.setConfig(structuredClone(this.cfg));
    this.sprite.play("correct");
  }

  private refresh(): void {
    this.rows.forEach((row, i) => { const [v, n] = row.get(); this.values[i]?.setText(`${v + 1}/${n}`); });
  }

  /** Exposed for tests. */
  done(): void {
    state.avatar = structuredClone(this.cfg);
    save();
    if (this.fromMenu) goHome(this);
    else nextStep(this);
  }
}
