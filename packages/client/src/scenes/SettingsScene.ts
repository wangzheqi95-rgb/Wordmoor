import Phaser from "phaser";
import { t } from "../i18n";
import { saveServerSettings } from "../net/api";
import { music } from "../music";
import { sound } from "../sound";
import { save, state } from "../state";
import { button, panel, text } from "../ui";

export class SettingsScene extends Phaser.Scene {
  constructor() { super("Settings"); }

  create(): void {
    this.draw();
  }

  private draw(): void {
    this.children.removeAll(true);
    const W = this.scale.width, H = this.scale.height;
    const s = state.settings;
    text(this, W / 2, 34, t("settings.title"), 30, { origin: 0.5, color: "#f5b453", bold: true });
    const pw = Math.min(560, W - 40), px = (W - pw) / 2;
    panel(this, px, 70, pw, 456);
    const onOff = (v: boolean) => (v ? t("settings.on") : t("settings.off"));
    const row = (y: number, label: string, value: string, onClick: () => void) => {
      text(this, px + 16, y, label, 17, { origin: [0, 0.5], wrap: pw - 160 });
      button(this, px + pw - 70, y, 110, 36, value, onClick, 16);
    };
    row(100, t("settings.sound"), onOff(s.sound), () => { s.sound = !s.sound; save(); sound.play("click"); this.draw(); });
    row(144, t("settings.volume"), `${Math.round(s.volume * 100)}%`, () => {
      s.volume = s.volume >= 1 ? 0.2 : Math.round((s.volume + 0.2) * 10) / 10;
      save(); sound.play("coin"); this.draw();
    });
    row(188, t("settings.music"), s.music ? `${Math.round(s.musicVolume * 100)}%` : t("settings.off"), () => {
      // off -> 20% -> 40% ... -> 100% -> off
      if (!s.music) { s.music = true; s.musicVolume = 0.2; }
      else if (s.musicVolume >= 1) s.music = false;
      else s.musicVolume = Math.round((s.musicVolume + 0.2) * 10) / 10;
      save(); music.refresh(); this.draw();
    });
    row(232, t("settings.reading"), onOff(s.showReading), () => { s.showReading = !s.showReading; save(); this.draw(); });
    row(276, t("settings.listening"), onOff(s.listening), () => { s.listening = !s.listening; save(); this.draw(); });
    row(320, t("settings.chat"), onOff(s.chatFreeText), () => {
      s.chatFreeText = !s.chatFreeText; save();
      void saveServerSettings({ chatFreeText: s.chatFreeText });
      this.draw();
    });
    row(364, t("settings.reduceMotion"), onOff(s.reduceMotion), () => { s.reduceMotion = !s.reduceMotion; save(); this.draw(); });
    row(408, t("settings.timeScale"), s.timeScale === 1 ? t("settings.timeStandard") : `×${s.timeScale}`, () => {
      s.timeScale = s.timeScale === 1 ? 1.5 : s.timeScale === 1.5 ? 2 : 1; save(); this.draw();
    });
    button(this, W / 2, 452, pw - 40, 36, t("settings.language"), () => this.scene.start("Language"), 17);
    button(this, W / 2, 496, pw - 40, 36, t("settings.placement"), () => {
      delete state.bands[state.learning!]; save(); this.scene.start("Placement");
    }, 17);
    text(this, W / 2, 548, state.account ? t("settings.account", { name: state.account.name }) : t("settings.noAccount"), 14, { origin: 0.5, color: "#a99bb5" });
    button(this, W / 2, H - 40, 200, 44, t("common.back"), () => this.scene.start("Menu"), 18);
  }
}
