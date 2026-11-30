/**
 * Today's goals panel (design doc §6.5), shared by the town lobby HUD and the menu page: progress bars, claim buttons,
 * streak, a back button (and a tap on the dark backdrop closes it too). Returns the panel's container; the caller
 * puts it on its UI camera.
 */
import Phaser from "phaser";
import { DAILY_GOALS, type ProfileResponse } from "@lingo/shared";
import { UI } from "../art/palette";
import { t } from "../i18n";
import { goalsApi } from "../net/api";
import { sound } from "../sound";
import { button, panel, text } from "../ui";

export type Goals = NonNullable<ProfileResponse["goals"]>;

export function goalsPanel(scene: Phaser.Scene, goals: Goals | null, onChange: (g: Goals) => void, onClose: () => void): Phaser.GameObjects.Container {
  const W = scene.scale.width, H = scene.scale.height;
  const pw = Math.min(520, W - 40), ph = 368, px = (W - pw) / 2, py = (H - ph) / 2;
  const items: Phaser.GameObjects.GameObject[] = [];
  const shade = scene.add.rectangle(0, 0, W, H, 0x000000, 0.55).setOrigin(0).setInteractive();
  shade.on("pointerup", (p: Phaser.Input.Pointer) => { if (p.x < px || p.x > px + pw || p.y < py || p.y > py + ph) onClose(); });
  items.push(shade, panel(scene, px, py, pw, ph));
  items.push(text(scene, W / 2, py + 26, t("goals.title"), 22, { origin: 0.5, color: "#f5b453", bold: true }));
  if (!goals) {
    items.push(text(scene, W / 2, py + ph / 2, t("goals.offline"), 16, { origin: 0.5, color: UI.textDim, wrap: pw - 40, align: "center" }));
  } else {
    items.push(text(scene, W / 2, py + 54, t("goals.streak", { n: goals.streak }), 14, { origin: 0.5, color: "#f29bb8" }));
    goals.goals.forEach((goal, i) => {
      const y = py + 100 + i * 64;
      const done = goal.progress >= goal.target;
      items.push(text(scene, px + 20, y - 10, t(`goals.kind.${goal.kind}` as never, { n: goal.target }), 17, { origin: [0, 0.5], wrap: pw - 190 }));
      const bar = scene.add.graphics();
      bar.fillStyle(0x2a2233, 1).fillRect(px + 20, y + 10, pw - 230, 8);
      bar.fillStyle(done ? 0x8cb33f : 0xf5b453, 1).fillRect(px + 20, y + 10, (pw - 230) * Math.min(1, goal.progress / goal.target), 8);
      items.push(bar, text(scene, px + pw - 170, y + 14, `${goal.progress}/${goal.target}`, 13, { origin: [1, 0.5], color: UI.textDim }));
      const label = goal.claimed ? t("goals.claimed") : t("goals.claim", { coins: DAILY_GOALS.coins });
      const b = button(scene, px + pw - 80, y, 130, 40, label, () => {
        void goalsApi.claim(i).then((r) => { if (!r.error) sound.play("coin"); if (r.goals) onChange(r.goals); });
      }, 15);
      b.setEnabled(done && !goal.claimed);
      items.push(b.container);
    });
    items.push(text(scene, W / 2, py + ph - 78, t("goals.note"), 12, { origin: 0.5, color: UI.textDim, wrap: pw - 40, align: "center" }));
  }
  items.push(button(scene, W / 2, py + ph - 30, 160, 40, t("common.back"), onClose, 16).container);
  return scene.add.container(0, 0, items).setDepth(100);
}
