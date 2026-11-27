/**
 * DEV-ONLY art sample page (/?scene=artsample): one screen with a town corner, the layered
 * avatar with part switches, a battle mock-up and a house corner, so art direction can be
 * judged before mass production. Labels are fixed Chinese on purpose (internal tool, not
 * player-facing, so it is exempt from the i18n rule).
 */
import Phaser from "phaser";
import { paintGround, type GroundKind } from "../art/ground";
import { RAMPS, type AvatarConfig, type ColorChannel } from "@lingo/shared";
import { UI } from "../art/palette";
import { AvatarRenderer, AvatarSprite } from "../avatar/render";
import { PLACEHOLDER_PARTS } from "../avatar/placeholderParts";
import { drawFrame, text } from "../ui";

const DEFAULT: AvatarConfig = { hair: "bob", eyes: "round", top: "tunic", bottom: "trousers", shoes: "boots", accessory: "none", colors: { skin: 1, hair: 1, top: 0, bottom: 0, shoes: 0, accessory: 0 } };

export class ArtSampleScene extends Phaser.Scene {
  private cfg: AvatarConfig = structuredClone(DEFAULT);
  private sprites: AvatarSprite[] = [];
  private labels: Record<string, Phaser.GameObjects.Text> = {};
  private avatarRenderer!: AvatarRenderer;
  private battleAvatar!: AvatarSprite;

  constructor() { super("ArtSample"); }

  create(): void {
    this.avatarRenderer = new AvatarRenderer(this);
    const W = this.scale.width, H = this.scale.height;
    this.cameras.main.setBackgroundColor(UI.bg);
    const pw = (W - 24) / 2, ph = (H - 24) / 2;
    const panels = [[8, 8], [16 + pw, 8], [8, 16 + ph], [16 + pw, 16 + ph]] as const;
    const titles = ["小鎮一角（16px 格・柔和）", "分層角色（點按鈕換部件）", "對戰（粗框）", "小屋一角（16px 格・柔和）"];
    panels.forEach(([x, y], i) => {
      const g = this.add.graphics();
      drawFrame(g, x + 4, y + 4, pw - 8, ph - 8, UI.panel);
      text(this, x + 12, y + 8, titles[i], 13, { color: UI.accentText, bold: true });
    });
    const mask = (x: number, y: number) => this.make.graphics({}, false).fillRect(x + 6, y + 26, pw - 12, ph - 34).createGeometryMask();
    this.town(panels[0][0], panels[0][1], pw, ph, mask(panels[0][0], panels[0][1]));
    this.avatarPanel(panels[1][0], panels[1][1], pw, ph);
    this.battle(panels[2][0], panels[2][1], pw, ph, mask(panels[2][0], panels[2][1]));
    this.house(panels[3][0], panels[3][1], pw, ph, mask(panels[3][0], panels[3][1]));
  }

  private addSprite(x: number, y: number, scale: number, mode: "soft" | "battle", action = "idle"): AvatarSprite {
    const s = new AvatarSprite(this, this.avatarRenderer, this.cfg, x, y, scale, mode);
    if (action !== "idle") s.play(action);
    this.sprites.push(s);
    return s;
  }

  private refresh(): void {
    for (const s of this.sprites) s.setConfig(structuredClone(this.cfg));
    const c = this.cfg;
    const set = (k: string, v: string) => this.labels[k]?.setText(v);
    set("hair", c.hair); set("eyes", c.eyes); set("top", c.top); set("bottom", c.bottom); set("shoes", c.shoes); set("accessory", c.accessory);
    for (const ch of Object.keys(RAMPS) as ColorChannel[]) set(`c_${ch}`, `${c.colors[ch] + 1}/${RAMPS[ch].length}`);
  }

  // ---- panels ---------------------------------------------------------------------
  private town(x: number, y: number, w: number, h: number, mask: Phaser.Display.Masks.GeometryMask): void {
    const T = 16, Z = 3, ox = x + 6, oy = y + 26;
    const cols = Math.ceil((w - 12) / (T * Z)), rows = Math.ceil((h - 34) / (T * Z));
    const map = (cx: number, cy: number) => (cy === 2 ? "tile_path" : cy === 0 && cx >= 1 && cx <= 3 ? "tile_cottage" : cy === 0 && cx === 2 ? "tile_door" : cx === cols - 1 && cy < 2 ? "tile_tree" : (cx * 7 + cy * 3) % 11 === 0 ? "tile_flowers" : "tile_grass");
    // procedural ground: a path along row 2 that bends down, plus a small pond
    const ground = (cx: number, cy: number): GroundKind => (cy === 2 || (cx === 5 && cy > 2) ? "path" : (cx === 1 || cx === 2) && cy >= 4 && cy <= 5 ? "water" : "grass");
    const key = `artsample_ground_${cols}x${rows}`;
    if (!this.textures.exists(key)) {
      const canvas = document.createElement("canvas");
      canvas.width = cols * T; canvas.height = rows * T;
      paintGround(canvas.getContext("2d")!, cols, rows, ground, T);
      this.textures.addCanvas(key, canvas);
    }
    this.add.image(ox, oy, key).setOrigin(0).setScale(Z).setMask(mask);
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
      const k = map(cx, cy);
      if (k === "tile_grass" || k === "tile_path" || (k === "tile_flowers" && ground(cx, cy) !== "grass")) continue;
      this.add.image(ox + cx * T * Z, oy + cy * T * Z, k).setOrigin(0).setScale(Z).setMask(mask);
    }
    const walker = this.addSprite(ox + 40, oy + 3 * T * Z - 2, Z, "soft", "walkSide");
    walker.image.setMask(mask);
    let dir = 1;
    this.time.addEvent({ delay: 30, loop: true, callback: () => {
      walker.image.x += dir * 1.2;
      if (walker.image.x > ox + w - 60) { dir = -1; }
      if (walker.image.x < ox + 30) { dir = 1; }
      walker.image.setFlipX(dir < 0);
    } });
    this.addSprite(ox + 4.5 * T * Z, oy + 2 * T * Z - 2, Z, "soft", "idleDown").image.setMask(mask);
  }

  private avatarPanel(x: number, y: number, w: number, h: number): void {
    const S = 4;
    const ax = x + 70, ay = y + h - 20;
    this.addSprite(ax, ay, S, "soft", "idle");
    const walk = this.addSprite(ax + 110, ay, S, "soft", "walkDown");
    const views = ["walkDown", "walkSide", "walkUp"];
    let vi = 0;
    this.time.addEvent({ delay: 2000, loop: true, callback: () => { vi = (vi + 1) % views.length; walk.play(views[vi]); } });
    text(this, ax, y + 30, "待機", 11, { origin: [0.5, 0], color: UI.textDim });
    text(this, ax + 110, y + 30, "走路（下／側／上）", 11, { origin: [0.5, 0], color: UI.textDim });

    const bx = x + 240, by = y + 30;
    const rows: [string, string, () => void][] = [];
    const cyc = <K extends keyof typeof PLACEHOLDER_PARTS>(k: K) => () => {
      const list = PLACEHOLDER_PARTS[k] as readonly string[];
      const cur = (this.cfg as unknown as Record<string, string>)[k === "eyes" ? "eyes" : k];
      (this.cfg as unknown as Record<string, string>)[k] = list[(list.indexOf(cur) + 1) % list.length];
      this.refresh();
    };
    const col = (ch: ColorChannel) => () => { this.cfg.colors[ch] = (this.cfg.colors[ch] + 1) % RAMPS[ch].length; this.refresh(); };
    rows.push(["髮型", "hair", cyc("hair")], ["髮色", "c_hair", col("hair")], ["膚色", "c_skin", col("skin")], ["眼睛", "eyes", cyc("eyes")],
      ["上衣", "top", cyc("top")], ["上衣色", "c_top", col("top")], ["下身", "bottom", cyc("bottom")], ["下身色", "c_bottom", col("bottom")],
      ["鞋子", "shoes", cyc("shoes")], ["鞋色", "c_shoes", col("shoes")], ["配件", "accessory", cyc("accessory")], ["配件色", "c_accessory", col("accessory")]);
    rows.forEach(([label, key, fn], i) => {
      const cx = bx + (i % 2) * 110, cy = by + Math.floor(i / 2) * 30;
      const g = this.add.graphics();
      drawFrame(g, cx, cy, 100, 24, UI.panelLight);
      text(this, cx + 6, cy + 4, label, 11, { color: UI.text });
      this.labels[key] = text(this, cx + 96, cy + 5, "", 10, { origin: [1, 0], color: UI.accentText });
      this.add.zone(cx, cy, 100, 24).setOrigin(0).setInteractive({ useHandCursor: true }).on("pointerup", fn);
    });
    const ry = by + 6 * 30;
    const g = this.add.graphics();
    drawFrame(g, bx, ry, 100, 24, UI.panelLight);
    text(this, bx + 50, ry + 4, "隨機組合", 12, { origin: [0.5, 0], color: UI.accentText, bold: true });
    const g2 = this.add.graphics();
    drawFrame(g2, bx + 110, ry, 100, 24, UI.panelLight);
    text(this, bx + 160, ry + 4, "只看基底", 12, { origin: [0.5, 0], color: UI.accentText, bold: true });
    this.add.zone(bx + 110, ry, 100, 24).setOrigin(0).setInteractive({ useHandCursor: true }).on("pointerup", () => {
      this.cfg = { ...this.cfg, hair: "none", top: "none", bottom: "none", shoes: "none", accessory: "none" };
      this.refresh();
    });
    this.add.zone(bx, ry, 100, 24).setOrigin(0).setInteractive({ useHandCursor: true }).on("pointerup", () => {
      const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
      this.cfg = {
        hair: pick(PLACEHOLDER_PARTS.hair), eyes: pick(PLACEHOLDER_PARTS.eyes), top: pick(PLACEHOLDER_PARTS.top), bottom: pick(PLACEHOLDER_PARTS.bottom),
        shoes: pick(PLACEHOLDER_PARTS.shoes), accessory: pick(PLACEHOLDER_PARTS.accessory),
        colors: Object.fromEntries((Object.keys(RAMPS) as ColorChannel[]).map((c) => [c, Math.floor(Math.random() * RAMPS[c].length)])) as AvatarConfig["colors"],
      };
      this.refresh();
    });
    this.refresh();
  }

  private battle(x: number, y: number, w: number, h: number, mask: Phaser.Display.Masks.GeometryMask): void {
    const ox = x + 6, oy = y + 26, fw = w - 12, fh = h - 34;
    if (this.textures.exists("bg_battle_moor")) {
      const bg = this.add.image(ox + fw / 2, oy + fh * 0.62, "bg_battle_moor").setOrigin(0.5, 1).setMask(mask);
      bg.setScale(Math.max(fw / bg.width, (fh * 0.62) / bg.height));
    }
    const g = this.add.graphics().setMask(mask);
    g.fillStyle(UI.bg, 0.92).fillRect(ox, oy + fh * 0.62, fw, fh * 0.38);
    if (this.textures.exists("grimoire")) this.add.image(ox + fw * 0.78, oy + fh * 0.34, "grimoire").setScale(1.5).setMask(mask);
    this.battleAvatar = this.addSprite(ox + 50, oy + fh - 6, 3, "battle", "idle");
    const reactions: [string, string][] = [["答對", "correct"], ["答錯", "wrong"], ["超時", "timeout"], ["不知道", "idk"], ["受擊", "hit"], ["用卡", "card"], ["勝利", "win"], ["落敗", "lose"]];
    reactions.forEach(([label, action], i) => {
      const cx = ox + 110 + (i % 4) * 82, cy = oy + fh * 0.66 + Math.floor(i / 4) * 30;
      const gg = this.add.graphics();
      drawFrame(gg, cx, cy, 74, 22, UI.panelLight);
      text(this, cx + 37, cy + 4, label, 11, { origin: [0.5, 0], color: UI.text });
      this.add.zone(cx, cy, 74, 22).setOrigin(0).setInteractive({ useHandCursor: true }).on("pointerup", () => this.battleAvatar.play(action));
    });
  }

  private house(x: number, y: number, w: number, h: number, mask: Phaser.Display.Masks.GeometryMask): void {
    const T = 16, Z = 3, ox = x + 6, oy = y + 26;
    const cols = Math.ceil((w - 12) / (T * Z)), rows = Math.ceil((h - 34) / (T * Z));
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
      this.add.image(ox + cx * T * Z, oy + cy * T * Z, cy === 0 ? "tile_wall" : "tile_floor").setOrigin(0).setScale(Z).setMask(mask);
    }
    const put = (key: string, gx: number, gy: number) => { if (this.textures.exists(key)) this.add.image(ox + gx * T * Z, oy + gy * T * Z, key).setOrigin(0).setScale(Z).setMask(mask); };
    put("furn_straw_bed", 0, 1); put("furn_bookshelf", 3, 0.5); put("furn_plank_table", 5, 2); put("furn_stool", 4, 2); put("furn_potted_fern", 8, 1); put("furn_woven_rug", 3, 3);
    this.addSprite(ox + 6 * T * Z, oy + 4 * T * Z, Z, "soft", "idleDown").image.setMask(mask);
  }
}
