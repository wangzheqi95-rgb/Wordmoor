import Phaser from "phaser";
import { goHome } from "../flow";
import { t } from "../i18n";
import { deleteAccount, saveServerSettings } from "../net/api";
import { music } from "../music";
import { sound } from "../sound";
import { save, state, wipeLocalSave } from "../state";
import { button, panel, text } from "../ui";
import { LICENSES } from "../licenses";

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
    const onOff = (v: boolean) => (v ? t("settings.on") : t("settings.off"));
    const rows: [string, string, () => void][] = [
      [t("settings.sound"), onOff(s.sound), () => { s.sound = !s.sound; save(); sound.play("click"); this.draw(); }],
      [t("settings.volume"), `${Math.round(s.volume * 100)}%`, () => {
        s.volume = s.volume >= 1 ? 0.2 : Math.round((s.volume + 0.2) * 10) / 10;
        save(); sound.play("coin"); this.draw();
      }],
      [t("settings.music"), s.music ? `${Math.round(s.musicVolume * 100)}%` : t("settings.off"), () => {
        // off -> 20% -> 40% ... -> 100% -> off
        if (!s.music) { s.music = true; s.musicVolume = 0.2; }
        else if (s.musicVolume >= 1) s.music = false;
        else s.musicVolume = Math.round((s.musicVolume + 0.2) * 10) / 10;
        save(); music.refresh(); this.draw();
      }],
      [t("settings.reading"), onOff(s.showReading), () => { s.showReading = !s.showReading; save(); this.draw(); }],
      [t("settings.listening"), onOff(s.listening), () => { s.listening = !s.listening; save(); this.draw(); }],
      [t("settings.chat"), onOff(s.chatFreeText), () => {
        s.chatFreeText = !s.chatFreeText; save();
        void saveServerSettings({ chatFreeText: s.chatFreeText });
        this.draw();
      }],
      [t("settings.reduceMotion"), onOff(s.reduceMotion), () => { s.reduceMotion = !s.reduceMotion; save(); this.draw(); }],
      [t("settings.timeScale"), s.timeScale === 1 ? t("settings.timeStandard") : `×${s.timeScale}`, () => {
        s.timeScale = s.timeScale === 1 ? 1.5 : s.timeScale === 1.5 ? 2 : 1; save(); this.draw();
      }],
      [t("settings.townLobby"), onOff(s.townLobby), () => { s.townLobby = !s.townLobby; save(); this.draw(); }],
      [t("settings.qte"), onOff(s.qte), () => { s.qte = !s.qte; save(); this.draw(); }],
      [t("settings.heroWalk"), s.heroWalk === "d" ? t("settings.heroWalkD") : t("settings.heroWalkClassic"), () => { s.heroWalk = s.heroWalk === "d" ? "classic" : "d"; save(); this.draw(); }],
      [t("settings.lighting"), s.lighting === "day" ? t("settings.lightDay") : t("settings.lightReal"), () => { s.lighting = s.lighting === "day" ? "real" : "day"; save(); this.draw(); }],
    ];
    // two columns on a wide (landscape) screen, one on a phone; everything fits above the back button
    const cols = W >= 900 ? 2 : 1, rowH = cols === 2 ? 44 : 46, top = 70;
    const colW = Math.min(cols === 2 ? 440 : 560, (W - 40 - (cols - 1) * 16) / cols);
    const x0 = (W - (cols * colW + (cols - 1) * 16)) / 2, rowsPerCol = Math.ceil(rows.length / cols);
    panel(this, x0 - 8, top, cols * colW + (cols - 1) * 16 + 16, rowsPerCol * rowH + 12);
    rows.forEach(([label, value, fn], i) => {
      const c = Math.floor(i / rowsPerCol), r = i % rowsPerCol;
      const x = x0 + c * (colW + 16), y = top + 28 + r * rowH;
      text(this, x + 8, y, label, 16, { origin: [0, 0.5], wrap: colW - 130 });
      button(this, x + colW - 58, y, 108, 34, value, fn, 15);
    });
    const by = top + rowsPerCol * rowH + 40, bw = Math.min(cols === 2 ? 300 : 520, W - 40);
    button(this, cols === 2 ? W / 2 - bw / 2 - 8 : W / 2, by, bw, 36, t("settings.language"), () => this.scene.start("Language"), 16);
    button(this, cols === 2 ? W / 2 + bw / 2 + 8 : W / 2, cols === 2 ? by : by + 46, bw, 36, t("settings.placement"), () => {
      delete state.bands[state.learning!]; save(); this.scene.start("Placement");
    }, 16);
    text(this, W / 2, (cols === 2 ? by : by + 46) + 38, state.account ? t("settings.account", { name: state.account.name }) : t("settings.noAccount"), 14, { origin: 0.5, color: "#a99bb5" });
    button(this, W / 2, H - 40, 200, 44, t("common.back"), () => goHome(this), 18);
    button(this, W - 70, H - 40, 120, 36, t("settings.licenses"), () => this.licenses(), 14);
    if (state.account) this.deleteButton(W, H);
  }

  /** Delete account: the first tap arms it (5 s), the second deletes on the server, then wipes this device and restarts. */
  private deleteButton(W: number, H: number): void {
    let armed = false, busy = false;
    const b = button(this, 80, H - 40, 140, 36, t("settings.deleteAccount"), async () => {
      if (busy) return;
      if (!armed) {
        armed = true; b.setLabel(t("settings.deleteConfirm")); b.setTint("bad");
        this.time.delayedCall(5000, () => { if (armed && !busy) { armed = false; b.setLabel(t("settings.deleteAccount")); b.setTint("normal"); } });
        return;
      }
      busy = true;
      if (await deleteAccount()) { wipeLocalSave(); location.reload(); return; }
      busy = false; armed = false; b.setLabel(t("settings.deleteAccount")); b.setTint("normal");
      text(this, W / 2, H - 80, t("settings.deleteFailed"), 14, { origin: 0.5, color: "#e08a7a" });
    }, 13);
  }

  /** Third-party licence notices (MIT: the notice ships with the game). */
  private licenses(): void {
    this.children.removeAll(true);
    const W = this.scale.width, H = this.scale.height;
    panel(this, 16, 16, W - 32, H - 90);
    const body = LICENSES.map((l) => `${l.name}\n\n${l.text}`).join("\n\n— — —\n\n");
    const tx = text(this, 32, 30, body, 11, { color: "#efe6c8", wrap: W - 64 });
    // long text: drag / wheel to scroll inside the panel
    const mask = this.add.graphics().fillRect(16, 20, W - 32, H - 100).setVisible(false);
    tx.setMask(mask.createGeometryMask());
    const minY = Math.min(30, H - 90 - tx.height);
    this.input.on("wheel", (_p: unknown, _o: unknown, _dx: number, dy: number) => { tx.y = Phaser.Math.Clamp(tx.y - dy, minY, 30); });
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => { if (p.isDown) tx.y = Phaser.Math.Clamp(tx.y + (p.position.y - p.prevPosition.y), minY, 30); });
    button(this, W / 2, H - 40, 200, 44, t("common.back"), () => { this.input.removeAllListeners("wheel"); this.input.removeAllListeners("pointermove"); this.draw(); }, 18);
  }
}
