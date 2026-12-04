import Phaser from "phaser";
import {
  AVATAR_ACTIONS, AVATAR_H, AVATAR_HIP_Y, AVATAR_LAYERS, AVATAR_W, FULL_FIGURE_LEG_POSES, COLOR_KEYS, OUTLINE_KEY, RAMPS, SOFT_OUTLINE, sheetCells,
  type AvatarConfig, type AvatarLayer, type ColorChannel, type FramePose,
} from "@lingo/shared";
import { state } from "../state";
import { drawAccessory, drawBody, drawBottom, drawFace, drawHair, drawShoes, drawTop, headBox, type Px } from "./placeholderParts";

export type OutlineMode = "soft" | "battle";

/** Texture key of an imported part sheet (see tools importAvatar + manifest "avatarParts"). */
export const partKey = (layer: AvatarLayer, id: string) => `av_${layer}_${id}`;

const hexToRgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function partFor(cfg: AvatarConfig, layer: AvatarLayer): string {
  switch (layer) {
    case "hairBack": case "hairFront": return cfg.hair;
    case "face": return cfg.eyes;
    case "body": return "base";
    default: return cfg[layer];
  }
}

/** Which cell of an imported sheet a layer uses for this frame (null = layer not drawn). */
function cellIndex(layer: AvatarLayer, pose: FramePose, part: "upper" | "legs" = "upper"): number {
  const cells = sheetCells(layer);
  if (layer === "body") return cells.indexOf(part === "upper" ? pose.upper : pose.legs);
  if (layer === "top") return cells.indexOf(pose.upper);
  if (layer === "bottom" || layer === "shoes") return cells.indexOf(pose.legs);
  if (layer === "face") return pose.view === "front" ? cells.indexOf(pose.expr) : pose.view === "side" ? cells.indexOf(pose.expr === "happy" || pose.expr === "excited" ? "sideHappy" : "sideCalm") : -1;
  return cells.indexOf(`${pose.view}${pose.head.tilt ? "Tilt" : ""}`);
}

export class AvatarRenderer {
  /**
   * res 1 = 24x32 layered parts; 2 = the 48x64 comparison set; "c" = the C-style characters (64x64 full-figure
   * frames with their own faces, 26 poses; art direction C, 2026-11-28).
   */
  constructor(private scene: Phaser.Scene, readonly res: 1 | 2 | "c" | "a" | "d" = 1) {}

  /** Art direction D hero loaded (walking sheet; town and house use it, 2026-11-29). */
  static styleD(scene: Phaser.Scene): boolean { return scene.textures.exists("avd_hero"); }
  /**
   * Walk the town / house as the D hero? Off by default since 2026-11-30: 小黑 found the previous (style A, simpler)
   * walk better than the D sheet's walk; the D walk stays available in Settings ("hero walk").
   */
  static walkD(scene: Phaser.Scene): boolean { return AvatarRenderer.styleD(scene) && state.settings.heroWalk === "d"; }
  /** D sheet frame size (art px). */
  static dFrame(scene: Phaser.Scene): { w: number; h: number } {
    const d = scene.registry.get("avatarD") as { frameW: number; frameH: number } | undefined;
    return { w: d?.frameW ?? 62, h: d?.frameH ?? 93 };
  }

  /** The chosen style-A character, when its art is loaded (whole character, fixed colours for now). */
  static styleA(scene: Phaser.Scene): boolean { return scene.textures.exists("ava_full"); }

  /** Style A is loaded and the player has not switched back to the classic character (Settings -> look page). */
  static useA(scene: Phaser.Scene): boolean { return AvatarRenderer.styleA(scene) && state.settings.charStyle !== "classic"; }

  /** Texture key for one composed, recoloured frame (cached). */
  frame(cfg: AvatarConfig, action: string, index: number, mode: OutlineMode): string {
    if (this.res === 2) return this.frameHi(cfg, action, index, mode);
    if (this.res === "c") return this.frameC(cfg, action, index, mode);
    if (this.res === "a") return this.frameA(action, index, mode);
    if (this.res === "d") return this.frameD(action, index);
    const key = `avf_${JSON.stringify(cfg)}_${action}_${index}_${mode}`;
    if (this.scene.textures.exists(key)) return key;
    const pose = AVATAR_ACTIONS[action].frames[index];
    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_W; canvas.height = AVATAR_H;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    const px: Px = (x, y, w, h, color) => {
      if (color === "transparent") { ctx.clearRect(x, y, w, h); return; }
      ctx.fillStyle = color; ctx.fillRect(x, y, w, h);
    };
    // With imported body art, head-anchored layers follow the head measured in that art cell.
    const heads = this.scene.registry.get(`av_heads_body_base`) as { x: number; y: number }[] | undefined;
    let headPose = pose;
    if (heads && this.scene.textures.exists(partKey("body", "base"))) {
      const full = FULL_FIGURE_LEG_POSES.includes(pose.legs);
      const h = heads[cellIndex("body", pose, full ? "legs" : "upper")];
      const lift = full ? Math.min(0, pose.dy) : pose.dy;
      if (h) headPose = { ...pose, dy: 0, head: { dx: h.x - (pose.view === "side" ? 7 : 6) - (pose.head.tilt ? 1 : 0), dy: h.y + lift - 6, tilt: pose.head.tilt } };
    }
    for (const layer of AVATAR_LAYERS) {
      const headLayer = layer === "hairBack" || layer === "hairFront" || layer === "face" || layer === "accessory";
      this.drawLayer(ctx, px, layer, partFor(cfg, layer), headLayer ? headPose : pose, cfg);
    }
    this.recolor(ctx, cfg, mode);
    this.scene.textures.addCanvas(key, canvas);
    return key;
  }

  /** Style A: one finished character sheet (no layers yet); poses chosen like the C set. */
  private frameA(action: string, index: number, mode: OutlineMode): string {
    const poses = (A_ACTION_POSES[action] ?? C_ACTION_POSES[action] ?? ["frontStand"]);
    const n = AVATAR_ACTIONS[action]?.frames.length ?? 1;
    return this.poseA(poses[Math.min(poses.length - 1, Math.floor((index * poses.length) / n))], mode);
  }

  /**
   * D hero: the sheet has stand + 4 walk frames per view (front / back / side facing right). Actions without D art
   * yet show the matching stand frame. Changing clothes is off for D until layered parts exist (design doc 23).
   */
  private frameD(action: string, index: number): string {
    const poses = D_ACTION_POSES[action] ?? ["frontStand"];
    const n = AVATAR_ACTIONS[action]?.frames.length ?? 1;
    const pose = poses[Math.min(poses.length - 1, Math.floor((index * poses.length) / n))];
    const key = `avfd_${pose}`;
    if (this.scene.textures.exists(key)) return key;
    const d = this.scene.registry.get("avatarD") as { frameW: number; frameH: number; poses: string[] };
    const cell = Math.max(0, d.poses.indexOf(pose));
    const canvas = document.createElement("canvas");
    canvas.width = d.frameW; canvas.height = d.frameH;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.scene.textures.get("avd_hero").getSourceImage() as HTMLImageElement, cell * d.frameW, 0, d.frameW, d.frameH, 0, 0, d.frameW, d.frameH);
    this.scene.textures.addCanvas(key, canvas);
    return key;
  }

  /** Style A: texture key for one named pose of the sheet (e.g. "sideStand", "point", "hit", "cheer"). */
  poseA(pose: string, mode: OutlineMode = "soft"): string {
    const key = `avfa_${pose}_${mode}`;
    if (this.scene.textures.exists(key)) return key;
    const info = this.scene.registry.get("avatarA") as { frame: number; poses: string[] } | undefined;
    const F = info?.frame ?? 44, cell = Math.max(0, info?.poses.indexOf(pose) ?? 0);
    const canvas = document.createElement("canvas");
    canvas.width = F; canvas.height = F;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.scene.textures.get("ava_full").getSourceImage() as HTMLImageElement, cell * F, 0, F, F, 0, 0, F, F);
    if (mode === "battle") {
      this.recolor(ctx, { colors: { skin: 0, hair: 0, top: 0, bottom: 0, shoes: 0, accessory: 0 } } as AvatarConfig, mode);
      // near-black outline -> the art standard's warm dark brown #2F2718 (art review 2026-12-04)
      const img = ctx.getImageData(0, 0, F, F), d = img.data;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] === 255 && d[i] + d[i + 1] + d[i + 2] < 120) d.set([0x2f, 0x27, 0x18], i);
      ctx.putImageData(img, 0, 0);
    }
    this.scene.textures.addCanvas(key, canvas);
    return key;
  }

  private frameC(cfg: AvatarConfig, action: string, index: number, mode: OutlineMode): string {
    const poses = C_ACTION_POSES[action] ?? ["frontStand"];
    const n = AVATAR_ACTIONS[action]?.frames.length ?? 1;
    const pose = poses[Math.min(poses.length - 1, Math.floor((index * poses.length) / n))];
    const key = `avfc_${JSON.stringify(cfg)}_${pose}_${mode}`;
    if (this.scene.textures.exists(key)) return key;
    const info = this.scene.registry.get("avatarC") as { frame: number; poses: string[] } | undefined;
    const F = info?.frame ?? 64, cell = Math.max(0, info?.poses.indexOf(pose) ?? 0);
    const canvas = document.createElement("canvas");
    canvas.width = F; canvas.height = F;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    for (const [layer, id] of [["body", "base"], ["bottom", cfg.bottom], ["shoes", cfg.shoes], ["top", cfg.top], ["hair", cfg.hair]] as const) {
      const k = `avc_${layer}_${id}`;
      if (id === "none" || !this.scene.textures.exists(k)) continue;
      ctx.drawImage(this.scene.textures.get(k).getSourceImage() as HTMLImageElement, cell * F, 0, F, F, 0, 0, F, F);
    }
    this.recolor(ctx, cfg, mode);
    this.scene.textures.addCanvas(key, canvas);
    return key;
  }

  private frameHi(cfg: AvatarConfig, action: string, index: number, mode: OutlineMode): string {
    const key = `avf2_${JSON.stringify(cfg)}_${action}_${index}_${mode}`;
    if (this.scene.textures.exists(key)) return key;
    const R = 2, W = AVATAR_W * R, H = AVATAR_H * R, HIP = AVATAR_HIP_Y * R;
    const pose = AVATAR_ACTIONS[action].frames[index];
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    const parts: [string, string][] = [["body", "base"], ["bottom", cfg.bottom], ["shoes", cfg.shoes], ["top", cfg.top], ["hair", cfg.hair]];
    for (const [layer, id] of parts) {
      const k = `av2_${layer}_${id}`;
      if (id === "none" || !this.scene.textures.exists(k)) continue;
      const tex = this.scene.textures.get(k).getSourceImage() as HTMLImageElement;
      if (FULL_FIGURE_LEG_POSES.includes(pose.legs)) {
        ctx.drawImage(tex, cellIndex("body", pose, "legs") * W, 0, W, H, 0, Math.min(0, pose.dy) * R, W, H);
        continue;
      }
      const part = (cell: number, r0: number, r1: number) => { if (cell >= 0) ctx.drawImage(tex, cell * W, r0, W, r1 - r0, 0, pose.dy * R + r0, W, r1 - r0); };
      part(cellIndex("body", pose, "legs"), HIP, H); part(cellIndex("body", pose, "upper"), 0, HIP);
    }
    this.recolor(ctx, cfg, mode);
    this.scene.textures.addCanvas(key, canvas);
    return key;
  }

  private drawLayer(ctx: CanvasRenderingContext2D, px: Px, layer: AvatarLayer, id: string, pose: FramePose, cfg: AvatarConfig) {
    if (id === "none") return;
    // hair cut from a dressed sheet is all in hairFront; don't add the placeholder back hair
    if (layer === "hairBack" && !this.scene.textures.exists(partKey(layer, id)) && this.scene.textures.exists(partKey("hairFront", id))) return;
    const tex = this.scene.textures.exists(partKey(layer, id)) ? this.scene.textures.get(partKey(layer, id)).getSourceImage() as HTMLImageElement : null;
    if (tex) {
      // Imported art: cells of 24x32 left to right; head layers are moved by the head offset.
      const headLayer = layer === "hairBack" || layer === "hairFront" || layer === "face" || layer === "accessory";
      const blit = (cell: number, rows: [number, number] = [0, AVATAR_H]) => {
        if (cell < 0) return;
        const hb = headBox(pose);
        const ox = headLayer ? hb.x - (pose.view === "side" ? 7 : 6) : 0;
        const oy = headLayer ? hb.y - 6 : (layer === "bottom" || layer === "shoes" ? Math.max(0, pose.dy) : pose.dy);
        const [r0, r1] = rows;
        ctx.drawImage(tex, cell * AVATAR_W, r0, AVATAR_W, r1 - r0, ox, oy + r0, AVATAR_W, r1 - r0);
      };
      // Body sheet cells are full figures: legs come from the leg-pose cell (below the hip line),
      // head/torso/arms from the upper-pose cell (above it).
      // Clothing cut from dressed full-figure sheets has the same 26 cells as the body and is composed the same way.
      const fullFigure = layer === "body" || (!headLayer && tex.width === sheetCells("body").length * AVATAR_W);
      if (fullFigure && FULL_FIGURE_LEG_POSES.includes(pose.legs)) {
        // whole-figure pose (sit, jump): the leg cell already contains the full figure; only lift for jumps
        ctx.drawImage(tex, cellIndex("body", pose, "legs") * AVATAR_W, 0, AVATAR_W, AVATAR_H, 0, Math.min(0, pose.dy), AVATAR_W, AVATAR_H);
      } else if (fullFigure) {
        const y0 = pose.dy;
        const part = (cell: number, r0: number, r1: number) => { if (cell >= 0) ctx.drawImage(tex, cell * AVATAR_W, r0, AVATAR_W, r1 - r0, 0, y0 + r0, AVATAR_W, r1 - r0); };
        part(cellIndex("body", pose, "legs"), AVATAR_HIP_Y, AVATAR_H); part(cellIndex("body", pose, "upper"), 0, AVATAR_HIP_Y);
      } else blit(cellIndex(layer, pose));
      return;
    }
    switch (layer) {
      case "hairBack": return drawHair(px, pose, id, "back");
      case "body": return drawBody(px, pose);
      case "bottom": return drawBottom(px, pose, id);
      case "shoes": return drawShoes(px, pose, id);
      case "top": return drawTop(px, pose, id);
      case "face": return drawFace(px, pose, id);
      case "hairFront": return drawHair(px, pose, id, "front");
      case "accessory": return drawAccessory(px, pose, id);
    }
    void cfg;
  }

  /** Swap key colours for the chosen ramps; soft or bold outline. */
  private recolor(ctx: CanvasRenderingContext2D, cfg: AvatarConfig, mode: OutlineMode) {
    const AW = ctx.canvas.width, AH = ctx.canvas.height;
    const img = ctx.getImageData(0, 0, AW, AH);
    const d = img.data;
    const map = new Map<string, number[]>();
    for (const ch of Object.keys(COLOR_KEYS) as ColorChannel[]) {
      const ramp = RAMPS[ch][cfg.colors[ch] % RAMPS[ch].length];
      COLOR_KEYS[ch].forEach((k, i) => map.set(k, hexToRgb(ramp[Math.min(i, ramp.length - 1)])));
    }
    const outline = hexToRgb(OUTLINE_KEY), soft = hexToRgb(SOFT_OUTLINE);
    const hex = (i: number) => "#" + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("");
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) { d[i + 3] = 0; continue; }
      d[i + 3] = 255;
      const m = map.get(hex(i));
      if (m) d.set(m, i);
      else if (mode === "soft" && d[i] === outline[0] && d[i + 1] === outline[1] && d[i + 2] === outline[2]) d.set(soft, i);
    }
    if (mode === "battle") {
      // bold style: add an outer 1px stroke around the whole figure
      const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < AW && y < AH && d[(y * AW + x) * 4 + 3] === 255;
      const add: number[] = [];
      for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
        if (solid(x, y)) continue;
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) add.push((y * AW + x) * 4);
      }
      for (const i of add) d.set([...outline, 255], i);
    }
    ctx.putImageData(img, 0, 0);
  }
}

/** An image that plays avatar actions by swapping composed frame textures. */
export class AvatarSprite {
  readonly image: Phaser.GameObjects.Image;
  action = "idle";
  private frameIdx = 0;
  private timer: Phaser.Time.TimerEvent | null = null;
  private after: string | null = null;

  constructor(private scene: Phaser.Scene, private renderer: AvatarRenderer, public cfg: AvatarConfig, x: number, y: number, scale: number, public mode: OutlineMode) {
    this.image = scene.add.image(x, y, renderer.frame(cfg, "idle", 0, mode)).setOrigin(0.5, 1).setScale(scale);
    this.play("idle");
  }

  /** Play an action; non-looping actions return to `then` (default idle). */
  play(action: string, then = "idle"): void {
    this.action = action;
    this.frameIdx = 0;
    this.after = AVATAR_ACTIONS[action].loop ? null : then;
    this.timer?.remove();
    this.show();
    const a = AVATAR_ACTIONS[action];
    this.timer = this.scene.time.addEvent({
      delay: 1000 / a.fps, loop: true,
      callback: () => {
        this.frameIdx++;
        if (this.frameIdx >= a.frames.length) {
          if (a.loop) this.frameIdx = 0;
          else { this.timer?.remove(); this.scene.time.delayedCall(400, () => { if (this.after && this.action === action) this.play(this.after); }); return; }
        }
        this.show();
      },
    });
  }

  /** Show one frame of an action and stop the timer: the caller drives the frames (town walking follows the steps). */
  showFrame(action: string, index: number): void {
    if (this.action === action && this.frameIdx === index && !this.timer) return;
    this.timer?.remove(); this.timer = null;
    this.action = action;
    this.frameIdx = index % AVATAR_ACTIONS[action].frames.length;
    this.show();
  }

  setConfig(cfg: AvatarConfig): void {
    this.cfg = cfg;
    this.show();
  }

  private show(): void {
    const pose = AVATAR_ACTIONS[this.action].frames[this.frameIdx];
    this.image.setTexture(this.renderer.frame(this.cfg, this.action, this.frameIdx, this.mode));
    this.image.setFlipX(!!pose.flip);
  }

  destroy(): void {
    this.timer?.remove();
    this.image.destroy();
  }
}

/** Which C-style poses each action uses (spread over that action's frame count). */
export const C_ACTION_POSES: Record<string, string[]> = {
  idle: ["frontStand"],
  idleDown: ["frontStand"],
  idleUp: ["backStand"],
  idleSide: ["sideStand"],
  correct: ["cheer", "happyJump", "happyJump", "cheer", "cheer", "frontStand"],
  wrong: ["sad"],
  timeout: ["scratch"],
  idk: ["think"],
  hit: ["hit", "hit", "frontStand"],
  win: ["cheer", "spin", "spin", "happyJump", "spin", "cheer", "happyJump", "wave"],
  lose: ["sad", "sad", "sit", "sitDoze"],
  card: ["point"],
  walkDown: ["frontWalkA", "frontStand", "frontWalkB", "frontStand"],
  walkSide: ["sideWalkA", "sideWalkB", "sideWalkC", "sideWalkB"],
  walkUp: ["backWalkA", "backStand", "backWalkB", "backStand"],
  stretch: ["stretch", "stretch", "wave", "frontStand"],
  doze: ["sitDoze"],
};

/** D hero sheet poses per action (walks have 4 frames: the town drives them by step; others stand). */
export const D_ACTION_POSES: Record<string, string[]> = {
  idle: ["frontStand"], idleDown: ["frontStand"], idleUp: ["backStand"], idleSide: ["sideStand"],
  walkDown: ["frontWalk1", "frontWalk2", "frontWalk3", "frontWalk4"],
  walkUp: ["backWalk1", "backWalk2", "backWalk3", "backWalk4"],
  walkSide: ["sideWalk1", "sideWalk2", "sideWalk3", "sideWalk4"],
};

/** Style A differences from the C pose names (no spin pose: a second cheer instead). */
export const A_ACTION_POSES: Record<string, string[]> = {
  win: ["cheer", "cheer2", "happyJump", "cheer2", "happyJump", "cheer", "wave", "wave"],
  idk: ["think", "think2"],
};
