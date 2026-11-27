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
  /** ?res=16 (default, the game's grid) or ?res=32 (everything at double logical resolution, for comparison). */
  private R: 1 | 2 = 1;

  constructor() { super("ArtSample"); }

  create(): void {
    this.R = new URLSearchParams(location.search).get("res") === "32" ? 2 : 1;
    this.avatarRenderer = new AvatarRenderer(this, this.R);
    const W = this.scale.width, H = this.scale.height;
    this.cameras.main.setBackgroundColor(UI.bg);
    const pw = (W - 24) / 2, ph = (H - 24) / 2;
    const panels = [[8, 8], [16 + pw, 8], [8, 16 + ph], [16 + pw, 16 + ph]] as const;
    const grid = this.R === 1 ? "16px 格・角色 24×32" : "32px 格・角色 48×64";
    const titles = [`小鎮一角（${grid}）`, "分層角色（點按鈕換部件）", "對戰（粗框）", `小屋一角（${grid}）`];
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
  /** World zoom for town/house panels: both show a tile as 32 screen px (16px grid x2, 32px grid x1), so the same area is visible. */
  private get Z(): number { return this.R === 1 ? 2 : 1; }

  /** Place an object by its bottom centre at tile (tx, ty); 2x art when ?res=32. */
  private obj(key: string, ox: number, oy: number, tx: number, ty: number, mask: Phaser.Display.Masks.GeometryMask): void {
    const k = this.R === 2 ? key.replace(/^(obj|furn)_/, "$12x_") : key;
    if (!this.textures.exists(k)) return;
    const t = 16 * this.R * this.Z;
    this.add.image(Math.round(ox + tx * t), Math.round(oy + ty * t), k).setOrigin(0.5, 1).setScale(this.Z).setDepth(ty).setMask(mask);
  }

  private town(x: number, y: number, w: number, h: number, mask: Phaser.Display.Masks.GeometryMask): void {
    const T = 16 * this.R, Z = this.Z, ox = x + 6, oy = y + 26;
    const cols = Math.ceil((w - 12) / (T * Z)), rows = Math.ceil((h - 34) / (T * Z));
    // procedural ground: a road along row 3 with a branch down column 6, and a small pond
    const ground = (cx: number, cy: number): GroundKind => (cy === 3 || (cx === 6 && cy > 3) ? "path" : (cx === 0 || cx === 1) && cy >= 5 && cy <= 6 ? "water" : "grass");
    const key = `artsample_ground_${cols}x${rows}_${T}`;
    if (!this.textures.exists(key)) {
      const canvas = document.createElement("canvas");
      canvas.width = cols * T; canvas.height = rows * T;
      paintGround(canvas.getContext("2d")!, cols, rows, ground, T);
      this.textures.addCanvas(key, canvas);
    }
    this.add.image(ox, oy, key).setOrigin(0).setScale(Z).setMask(mask);
    const o = (k: string, tx: number, ty: number) => this.obj(k, ox, oy, tx, ty, mask);
    o("obj_cottage", 2.4, 3); o("obj_tree", 5.3, 2.9); o("obj_bush", 7.2, 2.9); o("obj_lamp", 8.4, 3);
    o("obj_tree", 0.4, 1.4); o("obj_board", 3.6, 5.2); o("obj_bench", 4.8, 4.9); o("obj_well", 8.2, 5.4); o("obj_fountain", 10.6, 6.6); o("obj_tree", 11.8, 2.8);
    o("obj_tree", 13.6, 2.2); o("obj_bush", 15.2, 2.9); o("obj_lamp", 12.6, 5); o("obj_bench", 15, 6.4); o("obj_tree", 17.5, 3); o("obj_bush", 1.6, 9);
    const t = T * Z;
    const walker = this.addSprite(ox + 40, oy + 3.9 * t, Z, "soft", "walkSide");
    walker.image.setMask(mask).setDepth(3.9);
    let dir = 1;
    this.time.addEvent({ delay: 30, loop: true, callback: () => {
      walker.image.x += dir * 1.2;
      if (walker.image.x > ox + w - 60) { dir = -1; }
      if (walker.image.x < ox + 30) { dir = 1; }
      walker.image.setFlipX(dir < 0);
    } });
    this.addSprite(ox + 6.5 * t, oy + 5.2 * t, Z, "soft", "idleDown").image.setMask(mask).setDepth(5.2);
  }

  private avatarPanel(x: number, y: number, w: number, h: number): void {
    const S = 4 / this.R;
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
    this.battleAvatar = this.addSprite(ox + 50, oy + fh - 6, 4 / this.R, "battle", "idle");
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
    const Z = this.Z, t = 16 * this.R * Z, ox = x + 6, oy = y + 26;
    const cols = Math.ceil((w - 12) / t), rows = Math.ceil((h - 34) / t);
    // floor and wall are still the 16px placeholders (scaled up in the 32px view)
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
      this.add.image(ox + cx * t, oy + cy * t, cy === 0 ? "tile_wall" : "tile_floor").setOrigin(0).setScale(Z * this.R).setMask(mask);
    }
    const o = (k: string, tx: number, ty: number) => this.obj(k, ox, oy, tx, ty, mask);
    o("furn_woven_rug", 4.2, 4.3);
    o("furn_straw_bed", 1.2, 2.9); o("furn_bookshelf", 3.2, 1.6); o("furn_desk", 5.2, 2.0); o("furn_mirror", 6.8, 1.7); o("furn_potted_fern", 8.0, 1.8);
    o("furn_plank_table", 7.0, 4.4); o("furn_stool", 8.4, 4.5);
    this.addSprite(ox + 3 * t, oy + 4.6 * t, Z, "soft", "idleDown").image.setMask(mask).setDepth(4.6);
  }

}
