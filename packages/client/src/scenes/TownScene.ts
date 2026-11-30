import Phaser from "phaser";
import { bubbleTexture } from "../art/bubble";
import { addTimeGlows, nightAmount, timeLight } from "../art/timeLight";
import { addParticles, addSway, flicker } from "../art/sceneMotion";
import { music } from "../music";
import {
  CHAT, dueCount, EMOTES, findPath, PRESET_PHRASES, TOWN_GRID, TOWN_H, TOWN_MSG, TOWN_W, validateChatText, isWalkable,
  type ChatBubble, type I18nKey, type InviteResult, type TownInitMsg, type TownPlayer,
} from "@lingo/shared";
import { buildOcclusion, gridToBools, loadBackdrop, sceneEntry, type CellGrid } from "../art/backdrop";
import { addShadow } from "../art/lighting";
import { UI } from "../art/palette";
import { AvatarRenderer, AvatarSprite } from "../avatar/render";
import { defaultAvatar } from "../avatar/defaults";
import { t } from "../i18n";
import { EMOTE_GLYPHS, TownClient } from "../net/townClient";
import { sound } from "../sound";
import { reviewList, motionOK, state } from "../state";
import { button, drawFrame, fitSprite, isPortrait, text, type Button } from "../ui";
import { spotNear, TOWN_SPOTS, type TownSpot } from "../town/spots";

/**
 * The town is the C-style backdrop (1376x768 image, 48x26 square cells of ~28.7 px; walkable cells = TOWN_GRID,
 * shared with the server). World units are backdrop pixels. Characters: style A at 2 screen pixels per art
 * pixel (camera zoom 4/3 -> world scale 1.5), or the classic hero when the player switched back.
 */
const ZOOM = 4 / 3;
const A_SCREEN_PX = 2;
/** D hero height in the town's world px (the hero is ~80% of its frame). */
const D_HERO_WORLD_H = 64;
let CELL = 1376 / 48;


type Facing = "down" | "up" | "side";

/** Where you stood in town (and which way you faced), so coming back from a building / battle / menu puts you there. */
const TOWN_POS_KEY = "wordmoor.townPos.v1";
interface TownPos { x: number; y: number; facing: Facing; flip: boolean }
function loadTownPos(): TownPos | null {
  try { const v = JSON.parse(localStorage.getItem(TOWN_POS_KEY) ?? "null") as TownPos | null; return v && Number.isInteger(v.x) && Number.isInteger(v.y) ? v : null; } catch { return null; }
}
function saveTownPos(p: TownPos): void { try { localStorage.setItem(TOWN_POS_KEY, JSON.stringify(p)); } catch { /* private mode: plaza next time */ } }
/** One step of a walk: from/to in world px, start time and length (ms), which foot leads, how it eases. */
interface Step { fx: number; fy: number; tx: number; ty: number; t0: number; dur: number; foot: 0 | 1; ease: "in" | "linear" | "out"; turn: boolean }

/**
 * Walking feel (小黑 2026-11-29 "走路動畫還是偏僵硬"): the walk frames follow the steps instead of a free-running timer
 * (two frames per step, so the feet never slide), a 1-art-pixel bob on the passing frame, the first step eases in and
 * the last eases out, a quick side glance when turning around, and the character keeps facing where it walked.
 */
const STEP_MS = 150, START_MS = 200, STOP_MS = 190;

interface Avatar {
  p: TownPlayer;
  /** Logical feet position (world px) - the sprite adds the bob on top. */
  pos: { x: number; y: number };
  facing: Facing;
  flip: boolean;
  step: Step | null;
  foot: 0 | 1;
  /** When the last step ended (for "starting from rest" and going idle). */
  restSince: number;
  sprite: Phaser.GameObjects.Image;
  /** Style A character (animated); absent for the classic hero image. */
  av?: AvatarSprite;
  shadow?: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  bubble: Phaser.GameObjects.Container | null;
  lastBubbleId: string | null;
  lastText: string | null;
}

export class TownScene extends Phaser.Scene {
  private net: TownClient | null = null;
  private me: Avatar | null = null;
  private others = new Map<string, Avatar>();
  private worldObjs: Phaser.GameObjects.GameObject[] = [];
  private uiObjs: Phaser.GameObjects.GameObject[] = [];
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  private path: { x: number; y: number }[] = [];
  private stepAt = 0;
  private panel: Phaser.GameObjects.Container | null = null;
  private toastText!: Phaser.GameObjects.Text;
  private friends: TownInitMsg["friends"] = [];
  private requests: TownInitMsg["requests"] = [];
  private blocked = new Set<string>();
  private friendsBtn: Button | null = null;
  private chatInput: HTMLInputElement | null = null;
  private keys: Record<string, Phaser.Input.Keyboard.Key> = {};
  private diagonal = false;
  private glowCam!: Phaser.Cameras.Scene2D.Camera;
  private light: ReturnType<typeof timeLight> | null = null;
  private diagToggle = false;
  /** Camera target: the player's feet without the walking bob (so the view does not shake). */
  private follow: Phaser.GameObjects.Zone | null = null;
  /** The spot the player is standing at (prompt shown), and one they tapped from afar (opened on arrival). */
  private nearSpot: TownSpot | null = null;
  private pendingSpot: TownSpot | null = null;
  private prompt: { box: Phaser.GameObjects.Container; label: Phaser.GameObjects.Text } | null = null;

  /** Entrance to appear at (e.g. "home" when walking out of the house door); plaza otherwise. */
  private enterAt: string | undefined;

  constructor() { super("Town"); }

  init(data?: { at?: string }): void {
    this.enterAt = data?.at;
    // Phaser hands a scene its last start data again when it is started without any: use the entrance once only
    // (else coming back from the shop after leaving the house put you at the house door again)
    this.sys.settings.data = {};
  }

  preload(): void {
    const e = sceneEntry(this, "town");
    if (e) loadBackdrop(this, e);
  }

  create(): void {
    music.play("town");
    this.others.clear();
    this.worldObjs = [];
    this.uiObjs = [];
    this.me = null;
    this.follow = null;
    this.path = [];
    this.panel = null;
    const W = this.scale.width, H = this.scale.height;
    // lamp / window glows: their own camera that follows the world camera but is not colour-graded (a glow graded to
    // night blue turned grey); drawn between the world and the UI
    this.glowCam = this.cameras.add(0, 0, W, H);
    this.uiCam = this.cameras.add(0, 0, W, H);
    const e = sceneEntry(this, "town");
    CELL = e?.cell ?? CELL;
    const mapW = e?.width ?? TOWN_W * CELL, mapH = e?.height ?? TOWN_H * CELL;
    // tall phone screens: zoom in enough that the map fills the screen (no empty band under it)
    this.cameras.main.setZoom(Math.max(ZOOM, H / mapH, W / mapW)).setBounds(0, 0, mapW, mapH).setBackgroundColor(UI.bg);
    this.drawMap();
    // light by the real time of day: the world camera is graded (the UI has its own camera), lamps glow at night
    this.light = timeLight(this, "outdoor", this.cameras.main);
    const te = sceneEntry(this, "town");
    if (te) {
      const glows = addTimeGlows(this, te.name, this.light.weights(), (x, y, r) => ({ x, y, r }), 5500);
      for (const g of glows) this.glow(g);
      flicker(this, glows);
      // scene motion: swaying leaves and reeds, water glints (camera effect), falling leaves, fireflies at night
      addSway(this, this.cameras.main, te.name, te.width, te.height);
      const pts = addParticles(this, te.name, nightAmount(this.light.weights()));
      for (const e of pts.leaves) this.world(e);
      for (const e of pts.fireflies) this.glow(e);
    }
    this.toastText = this.ui(text(this, W / 2, 64, "", 16, { origin: 0.5, color: UI.accentText, wrap: W - 40, align: "center" })).setDepth(60);
    this.drawHud();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
    if (this.input.keyboard) {
      const kb = this.input.keyboard;
      this.keys = kb.addKeys("UP,DOWN,LEFT,RIGHT,W,A,S,D") as Record<string, Phaser.Input.Keyboard.Key>;
      kb.on("keydown-ENTER", () => { if (!this.chatInput) this.openChatInput(); });
      const use = () => { if (this.nearSpot && !this.panel && !this.chatInput) this.openSpot(this.nearSpot); };
      kb.on("keydown-SPACE", use);
      kb.on("keydown-E", use);
    }
    this.input.on("pointerup", (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length || this.panel || !this.me) return;
      const wp = this.cameras.main.getWorldPoint(p.x, p.y);
      this.path = findPath(this.me.p, { x: Math.floor(wp.x / CELL), y: Math.floor(wp.y / CELL) });
    });
    void this.connect();
  }

  /** Objects drawn in world space (zoomed camera) vs. screen space (UI camera). */
  private world<T extends Phaser.GameObjects.GameObject>(o: T): T { this.worldObjs.push(o); this.uiCam.ignore(o); this.glowCam.ignore(o); return o; }
  private ui<T extends Phaser.GameObjects.GameObject>(o: T): T { this.uiObjs.push(o); this.cameras.main.ignore(o); this.glowCam.ignore(o); return o; }
  /** Glows: only the glow camera draws them. */
  private glow<T extends Phaser.GameObjects.GameObject>(o: T): T { this.cameras.main.ignore(o); this.uiCam.ignore(o); this.glows.add(o); return o; }
  private glows = new WeakSet<Phaser.GameObjects.GameObject>();
  private glowSeen = new WeakSet<Phaser.GameObjects.GameObject>();

  /** A floating sign over each place you can use (data: town/spots.ts); tap it to walk there and open it. */
  private drawSpots(): void {
    for (const sp of TOWN_SPOTS) {
      const label = text(this, 0, 0, `${sp.icon} ${t(sp.labelKey)}`, 11, { origin: 0.5, color: "#fff6dc", bold: true }).setStroke("#2b1d33", 4);
      const c = this.add.container(sp.at.x, sp.at.y, [label]).setDepth(5000).setSize(label.width + 10, label.height + 8);
      c.setInteractive({ useHandCursor: true }).on("pointerup", () => this.onSpotTap(sp));
      this.tweens.add({ targets: c, y: sp.at.y - 3, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      this.world(c);
    }
  }

  /** Walk to a place by its id and open it on arrival (sign taps; also used by tests). */
  walkToSpot(id: string): void {
    const sp = TOWN_SPOTS.find((x) => x.id === id);
    if (sp) this.onSpotTap(sp);
  }

  private onSpotTap(sp: TownSpot): void {
    if (!this.me || this.panel) return;
    if (spotNear(this.me.p)?.id === sp.id) { this.openSpot(sp); return; }
    this.pendingSpot = sp;
    this.path = findPath(this.me.p, sp.stand);
  }

  /** What each place does (TOWN_SPOTS action). */
  openSpot(sp: TownSpot): void {
    sound.play("click");
    this.pendingSpot = null;
    switch (sp.action) {
      case "adventure": this.scene.start("Adventure"); break;
      case "duel": this.scene.start("Battle", { mode: "online" }); break;
      case "shop": this.scene.start("Shop"); break;
      case "house": this.scene.start("House"); break;
      case "look": this.scene.start("Avatar", { fromMenu: true }); break;
      case "goals": this.scene.start("Menu", { open: "goals" }); break;
      case "review": {
        const due = dueCount(reviewList(state.learning!), Date.now());
        if (due > 0) this.scene.start("Battle", { mode: "ai", focusReview: true }); else this.scene.start("Review");
        break;
      }
      case "board":
        this.openList(t(sp.labelKey), [
          [t("menu.leaderboard"), () => this.scene.start("Leaderboard")],
          [t("friends.button"), () => this.scene.start("Menu", { open: "friends" })],
        ], 1);
        break;
    }
  }

  /** "Space: <place>" prompt at the bottom while standing at a spot (also a button for touch screens). */
  private updatePrompt(): void {
    const sp = this.me ? spotNear(this.me.p) : null;
    if (sp?.id === this.nearSpot?.id) return;
    this.nearSpot = sp;
    this.prompt?.box.destroy();
    this.prompt = null;
    if (!sp) return;
    const W = this.scale.width, H = this.scale.height;
    const b = button(this, W / 2, H - 84, Math.min(320, W - 40), 40, t("spot.prompt", { place: `${sp.icon} ${t(sp.labelKey)}` }), () => this.openSpot(sp), 16);
    this.ui(b.container);
    b.container.setDepth(60);
    this.prompt = { box: b.container, label: b.label };
  }

  private drawMap(): void {
    this.drawSpots();
    const e = sceneEntry(this, "town"), key = e ? `scene_${e.name}` : "scene_town";
    if (this.textures.exists(key)) {
      this.world(this.add.image(0, 0, key).setOrigin(0).setDepth(-1));
      // roofs, tree crowns and cliff tops cover a character standing behind them
      const occ = this.cache.json.get(`${key}_occ`) as CellGrid | undefined;
      for (const img of buildOcclusion(this, key, gridToBools(occ, TOWN_H * 2, TOWN_W * 2), 0, 0, CELL / 2)) this.world(img);
      return;
    }
    // no backdrop (should not happen in a build): show the walkable grid so the town still works
    const g = this.add.graphics();
    for (let y = 0; y < TOWN_H; y++) for (let x = 0; x < TOWN_W; x++) {
      g.fillStyle(TOWN_GRID[y][x] === "1" ? 0xd9c38a : 0x5f9a4a, 1).fillRect(x * CELL, y * CELL, CELL, CELL);
    }
    this.world(g.setDepth(-1));
  }

  private drawHud(): void {
    const W = this.scale.width, H = this.scale.height;
    const bar = this.add.graphics();
    bar.fillStyle(UI.bg, 0.85).fillRect(0, H - 56, W, 56).fillRect(0, 0, W, isPortrait(this) ? 72 : 40); // portrait: the hint sits under the title
    this.ui(bar);
    this.ui(text(this, 12, 20, t("menu.town"), 18, { origin: [0, 0.5], color: UI.accentText, bold: true }));
    if (!isPortrait(this)) this.ui(text(this, W / 2, 20, t("town.hint"), 13, { origin: 0.5, color: UI.textDim }));
    else this.ui(text(this, W / 2, 54, t("town.hint"), 15, { origin: 0.5, color: UI.textDim, wrap: W - 30, align: "center" }));
    // the town is the lobby; the full menu stays one tap away (top right, 小黑 2026-11-28)
    const menu = button(this, W - 60, 20, 100, 30, `☰ ${t("town.menu")}`, () => this.scene.start("Menu"), 14);
    this.ui(menu.container);
    const items: [string, () => void][] = [
      [t("town.say"), () => this.openChatInput()],
      [t("town.emotes"), () => this.openEmotes()],
      [t("town.phrases"), () => this.openPhrases()],
      [t("town.friends", { n: 0 }), () => this.openFriends()],
    ];
    const bw = Math.min(170, (W - 50) / 4);
    items.forEach(([label, fn], i) => {
      const b = button(this, 10 + bw / 2 + i * (bw + 10), H - 28, bw, 38, label, fn, 15);
      this.ui(b.container);
      if (i === 3) this.friendsBtn = b;
    });
  }

  private async connect(): Promise<void> {
    this.toast(t("battle.connecting"), 0);
    try {
      const net = new TownClient();
      this.net = net;
      const room = await net.join(state.learning!, state.native, this.enterAt, this.enterAt ? undefined : loadTownPos() ?? undefined);
      // left the town while still connecting (e.g. straight to the menu): leave the room now, or a ghost of us
      // stays in town for everyone else
      if (this.net !== net || !this.scene.isActive()) { void room.leave(); return; }
      room.onMessage(TOWN_MSG.init, (m: TownInitMsg) => this.onInit(m));
      room.onMessage(TOWN_MSG.joined, (p: TownPlayer) => this.addAvatar(p));
      room.onMessage(TOWN_MSG.left, (m: { id: string }) => this.removeAvatar(m.id));
      room.onMessage(TOWN_MSG.moved, (m: { id: string; x: number; y: number }) => this.moveAvatar(this.others.get(m.id), m.x, m.y, false, true));
      room.onMessage(TOWN_MSG.moveRejected, (m: { x: number; y: number }) => { this.path = []; if (this.me) this.moveAvatar(this.me, m.x, m.y, true); });
      room.onMessage(TOWN_MSG.bubble, (b: ChatBubble) => this.onBubble(b));
      room.onMessage(TOWN_MSG.chatRejected, (m: { reason: string }) => this.onChatRejected(m.reason));
      room.onMessage(TOWN_MSG.friendUpdate, (m: { id: string; name: string; online?: boolean; friend?: boolean; request?: boolean }) => this.onFriendUpdate(m));
      room.onMessage(TOWN_MSG.invited, (m: { fromId: string; fromName: string }) => this.onInvited(m));
      room.onMessage(TOWN_MSG.inviteResult, (m: InviteResult) => this.onInviteResult(m));
      room.onMessage(TOWN_MSG.matched, (m: { reservation: unknown }) => {
        sound.play("start");
        this.scene.start("Battle", { mode: "friendly", reservation: m.reservation });
      });
      room.onLeave((code) => { if (code !== 1000 && this.scene.isActive()) this.toast(t("town.offline"), 0); });
    } catch (err) {
      console.warn(err);
      // no server (offline play): the menu is the home screen instead
      this.toast(t("town.offline"), 0);
      this.time.delayedCall(1500, () => { if (this.scene.isActive()) this.scene.start("Menu"); });
    }
  }

  private onInit(m: TownInitMsg): void {
    if (!this.scene.isActive()) return;
    this.toast("");
    this.friends = m.friends;
    this.requests = m.requests;
    this.blocked = new Set(m.blocked);
    this.me = this.addAvatar(m.you, true);
    // back where you left: also face the way you were facing (walking out of a door: facing down, toward the street)
    const saved = loadTownPos();
    if (saved && !this.enterAt && saved.x === m.you.x && saved.y === m.you.y) { this.me.facing = saved.facing; this.me.flip = saved.flip; }
    for (const p of m.players) this.addAvatar(p);
    this.follow = this.world(this.add.zone(this.me.pos.x, this.me.pos.y, 1, 1));
    this.cameras.main.startFollow(this.follow, true, 0.2, 0.2);
    this.refreshFriendsButton();
    for (const r of this.requests) this.toast(t("town.friendRequest", { name: r.name }));
  }

  private addAvatar(p: TownPlayer, isMe = false): Avatar {
    this.removeAvatar(p.id);
    let av: AvatarSprite | undefined;
    let sprite: Phaser.GameObjects.Image;
    if (AvatarRenderer.walkD(this)) {
      // D hero (2026-11-29): ~64 world px tall (a door of the new town is ~1.3x that); one look for everyone for now
      av = new AvatarSprite(this, new AvatarRenderer(this, "d"), state.avatar ?? defaultAvatar(), 0, 0, D_HERO_WORLD_H / (AvatarRenderer.dFrame(this).h * 0.8), "soft");
      av.play("idleDown");
      sprite = this.world(av.image);
    } else if (AvatarRenderer.useA(this)) {
      // style A is one finished look for now, so everyone shares it (name tags tell players apart)
      av = new AvatarSprite(this, new AvatarRenderer(this, "a"), state.avatar ?? defaultAvatar(), 0, 0, A_SCREEN_PX / this.cameras.main.zoom, "soft");
      av.play("idleDown");
      sprite = this.world(av.image);
    } else {
      sprite = this.world(this.add.image(0, 0, "hero_town").setOrigin(0.5, 1));
      fitSprite(sprite, CELL * 2);
      if (!isMe) sprite.setTint(0xf29bb8);
    }
    if (!isMe) sprite.setInteractive({ useHandCursor: true }).on("pointerup", () => this.openPlayerMenu(p.id));
    this.light?.add(sprite, true); // soft rim light at night
    const label = this.world(text(this, 0, 0, p.name, 9, { origin: [0.5, 0], color: isMe ? UI.accentText : "#ffffff", bold: true }).setResolution(4).setStroke("#1a1423", 3));
    const shadow = this.world(addShadow(this, 0, 0, 16, 1.6));
    const a: Avatar = { p: { ...p }, pos: { x: 0, y: 0 }, facing: "down", flip: false, step: null, foot: 0, restSince: 0, sprite, av, shadow, label, bubble: null, lastBubbleId: null, lastText: null };
    this.moveAvatar(a, p.x, p.y, true);
    if (!isMe) this.others.set(p.id, a);
    return a;
  }

  private removeAvatar(id: string): void {
    const a = this.others.get(id);
    if (!a) return;
    if (a.av) a.av.destroy(); else a.sprite.destroy();
    a.shadow?.destroy(); a.label.destroy(); a.bubble?.destroy();
    this.others.delete(id);
  }

  /** Feet position of a cell: a little above the cell's bottom edge, so a character stands inside its cell. */
  private cellPos(x: number, y: number): { x: number; y: number } { return { x: (x + 0.5) * CELL, y: (y + 0.85) * CELL }; }

  /**
   * Start a step to cell (x, y) (or jump there when `instant`). `more`: another step follows right away (held key /
   * path), so this one does not ease out.
   */
  private moveAvatar(a: Avatar | undefined | null, x: number, y: number, instant = false, more = false): void {
    if (!a) return;
    const dx = x - a.p.x, dy = y - a.p.y;
    a.p.x = x; a.p.y = y;
    const to = this.cellPos(x, y), now = this.time.now;
    if (instant || Math.abs(dx) + Math.abs(dy) > 1) {
      a.step = null; a.pos = to; a.restSince = now;
      this.placeAvatar(a, now);
      return;
    }
    if (!dx && !dy) return;
    const facing: Facing = dy < 0 ? "up" : dy > 0 ? "down" : "side";
    const turn = (a.facing === "up" && facing === "down") || (a.facing === "down" && facing === "up") || (facing === "side" && a.facing === "side" && a.flip !== dx < 0);
    // keep facing sideways while zig-zagging diagonally (the horizontal part sets it)
    if (!(this.diagonal && a === this.me && facing !== "side")) { a.facing = facing; if (dx) a.flip = dx < 0; }
    const fromRest = !a.step && now - a.restSince > 60;
    const ease: Step["ease"] = fromRest ? "in" : more ? "linear" : "out";
    const dur = fromRest ? START_MS : more ? STEP_MS : STOP_MS;
    const from = a.step ? { x: a.pos.x, y: a.pos.y } : a.pos;
    a.foot = a.foot ? 0 : 1;
    a.step = { fx: from.x, fy: from.y, tx: to.x, ty: to.y, t0: now, dur, foot: a.foot, ease, turn };
  }

  /** Position, frame and bob of a character for this moment. */
  private placeAvatar(a: Avatar, now: number): void {
    const s = a.step;
    let bob = 0;
    const artPx = a.av ? a.av.image.scaleY : 1;
    if (s) {
      const f = Math.min(1, (now - s.t0) / s.dur);
      // ease in / out with end speeds close to the steady walking speed (no jerk between steps)
      const e = s.ease === "in" ? 0.5 * f + 0.5 * f * f : s.ease === "out" ? 1.5 * f - 0.5 * f * f : f;
      a.pos = { x: s.fx + (s.tx - s.fx) * e, y: s.fy + (s.ty - s.fy) * e };
      if (a.av) {
        const walk = a.facing === "up" ? "walkUp" : a.facing === "down" ? "walkDown" : "walkSide";
        // frames: [stepA, pass, stepB, pass] - contact frame in the first half of a step, passing frame (up 1 px) after
        const idx = s.foot * 2 + (f < 0.5 ? 0 : 1);
        if (s.turn && f < 0.3) a.av.showFrame("idleSide", 0);
        else a.av.showFrame(walk, idx);
        if (f >= 0.5) bob = -artPx;
      }
      if (f >= 1) { a.step = null; a.pos = { x: s.tx, y: s.ty }; a.restSince = now; }
    } else if (a.av && now - a.restSince > 90) {
      // at rest: face the way you walked
      const idle = a.facing === "up" ? "idleUp" : a.facing === "down" ? "idleDown" : "idleSide";
      a.av.showFrame(idle, 0);
    }
    if (a.av) a.av.image.setFlipX(a.facing === "side" && a.flip);
    a.sprite.setPosition(Math.round(a.pos.x), Math.round(a.pos.y + bob)).setDepth(a.pos.y);
    if (a === this.me) this.follow?.setPosition(a.pos.x, a.pos.y);
  }

  update(time: number): void {
    const mc = this.cameras.main;
    if (this.glowCam) {
      this.glowCam.setZoom(mc.zoom).setScroll(mc.scrollX, mc.scrollY);
      // the glow camera draws glows only: hide everything else from it (objects added anywhere, any time)
      for (const o of this.children.list) if (!this.glowSeen.has(o)) { this.glowSeen.add(o); if (!this.glows.has(o)) this.glowCam.ignore(o); }
    }
    for (const a of [this.me, ...this.others.values()]) {
      if (!a) continue;
      this.placeAvatar(a, time);
      // name tags and chat bubbles always on top (a roof / bush in front of you must not hide them)
      a.label.setPosition(a.sprite.x, a.sprite.y + 2).setDepth(6000 + a.sprite.depth / 1000);
      a.shadow?.setPosition(Math.round(a.pos.x), Math.round(a.pos.y)).setDepth(a.sprite.depth - 0.5);
      a.bubble?.setPosition(Math.round(a.pos.x + 2), Math.round(a.pos.y - a.sprite.displayHeight * 0.62));
    }
    if (this.me) {
      this.updatePrompt();
      // tapped a place from afar: open it once we get there
      if (this.pendingSpot && this.path.length === 0 && spotNear(this.me.p)?.id === this.pendingSpot.id && !this.panel) this.openSpot(this.pendingSpot);
    }
    if (!this.me || this.panel || this.chatInput || time < this.stepAt) return;
    const k = this.keys;
    const hx = k.LEFT?.isDown || k.A?.isDown ? -1 : k.RIGHT?.isDown || k.D?.isDown ? 1 : 0;
    const vy = k.UP?.isDown || k.W?.isDown ? -1 : k.DOWN?.isDown || k.S?.isDown ? 1 : 0;
    // diagonal (two keys): zig-zag, alternating the axis each step; if one way is blocked, keep going the other
    this.diagonal = !!(hx && vy);
    let dx = 0, dy = 0;
    if (this.diagonal) {
      const tryX = this.diagToggle ? false : true;
      const ax = { x: this.me.p.x + hx, y: this.me.p.y }, ay = { x: this.me.p.x, y: this.me.p.y + vy };
      const okX = isWalkable(ax.x, ax.y), okY = isWalkable(ay.x, ay.y);
      if ((tryX && okX) || !okY) dx = hx; else dy = vy;
      this.diagToggle = !this.diagToggle;
    } else { dx = hx; dy = hx ? 0 : vy; }
    let next: { x: number; y: number } | undefined;
    const keyed = !!(dx || dy);
    if (keyed) { this.path = []; next = { x: this.me.p.x + dx, y: this.me.p.y + dy }; }
    else next = this.path.shift();
    if (!next || !isWalkable(next.x, next.y)) {
      // bumped into something: turn to face it
      if (keyed && this.me.av && !this.me.step) { this.me.facing = dy < 0 ? "up" : dy > 0 ? "down" : "side"; if (dx) this.me.flip = dx < 0; }
      return;
    }
    const more = keyed || this.path.length > 0;
    this.moveAvatar(this.me, next.x, next.y, false, more);
    // the next step may start as this one ends (continuous walking, no stop between cells)
    this.stepAt = time + (this.me.step?.dur ?? STEP_MS) - 8;
    this.net?.move(next.x, next.y);
    saveTownPos({ x: next.x, y: next.y, facing: this.me.facing, flip: this.me.flip }); // also survives a page reload
  }

  // ---- chat ---------------------------------------------------------------------
  private onBubble(b: ChatBubble): void {
    const a = b.fromUserId === this.me?.p.id ? this.me : this.others.get(b.fromUserId);
    if (!a || this.blocked.has(b.fromUserId)) return;
    if (b.text && !state.settings.chatFreeText && a !== this.me) return;
    const content = b.text ?? (b.emote ? EMOTE_GLYPHS[b.emote] : b.phrase ? t(`chat.preset.${b.phrase}` as I18nKey) : "");
    a.bubble?.destroy();
    // pixel speech bubble (art/bubble.ts): same pixel size as the characters, tail pointing down at the speaker
    const bt = bubbleTexture(this, content, !b.text && !!b.emote);
    const img = this.add.image(0, 0, bt.key).setOrigin(bt.tailX / bt.w, 1).setScale(A_SCREEN_PX / this.cameras.main.zoom);
    const c = this.world(this.add.container(a.pos.x, a.pos.y - a.sprite.displayHeight * 0.62, [img]).setDepth(10_000));
    c.setData("text", content); // what the bubble says (the picture is one image)
    if (motionOK()) this.tweens.add({ targets: img, scaleX: { from: img.scaleX * 0.6, to: img.scaleX }, scaleY: { from: img.scaleY * 0.6, to: img.scaleY }, duration: 120, ease: "Back.easeOut" });
    a.bubble = c;
    a.lastBubbleId = b.id;
    a.lastText = b.text ?? null;
    if (a !== this.me) sound.play("chat");
    this.time.delayedCall(CHAT.bubbleMs, () => { if (a.bubble === c) { c.destroy(); a.bubble = null; } });
  }

  private onChatRejected(reason: string): void {
    const key: Record<string, I18nKey> = { muted: "town.chatMuted", "rate-limited": "town.chatRate", url: "town.chatUrl", "too-long": "town.chatLong" };
    sound.play("error");
    this.toast(t(key[reason] ?? "error.generic"));
  }

  private openChatInput(): void {
    if (this.chatInput || !this.me) return;
    this.closePanel();
    const canvas = this.game.canvas.getBoundingClientRect();
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = CHAT.maxChars;
    input.placeholder = t("town.chatPlaceholder");
    Object.assign(input.style, {
      position: "fixed", left: `${canvas.left + 10}px`, width: `${canvas.width - 20}px`, top: `${canvas.top + canvas.height * 0.72}px`,
      font: "16px system-ui, sans-serif", padding: "10px", border: "3px solid #a99bb5", background: "#f2ecf7", color: "#1a1423", zIndex: "10",
    } as CSSStyleDeclaration);
    const close = () => { input.remove(); this.chatInput = null; };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") close();
      if (e.key === "Enter") {
        const v = input.value.trim();
        const err = v ? validateChatText(v) : null;
        if (err) { this.onChatRejected(err); return; }
        if (v) this.net?.chat({ kind: "text", text: v });
        close();
      }
    });
    input.addEventListener("blur", () => setTimeout(close, 150));
    document.body.appendChild(input);
    input.focus();
    this.chatInput = input;
  }

  private openEmotes(): void {
    this.openList(t("town.emotes"), EMOTES.map((e) => [EMOTE_GLYPHS[e], () => { this.net?.chat({ kind: "emote", emote: e }); this.closePanel(); }]), 4);
  }

  private openPhrases(): void {
    this.openList(t("town.phrases"), PRESET_PHRASES.map((p) => [t(`chat.preset.${p}` as I18nKey), () => { this.net?.chat({ kind: "preset", phrase: p }); this.closePanel(); }]), 2);
  }

  // ---- friends & players ------------------------------------------------------
  private refreshFriendsButton(): void {
    this.friendsBtn?.setLabel(`${t("town.friends", { n: this.friends.length })}${this.requests.length ? " •" : ""}`);
  }

  private onFriendUpdate(m: { id: string; name: string; online?: boolean; friend?: boolean; request?: boolean }): void {
    if (m.request) {
      if (!this.requests.some((r) => r.id === m.id)) this.requests.push({ id: m.id, name: m.name });
      this.toast(t("town.friendRequest", { name: m.name }));
    }
    if (m.friend === true && !this.friends.some((f) => f.id === m.id)) {
      this.friends.push({ id: m.id, name: m.name, online: !!m.online });
      this.requests = this.requests.filter((r) => r.id !== m.id);
      this.toast(t("town.friendAdded", { name: m.name }));
      sound.play("coin");
    }
    if (m.friend === false) this.friends = this.friends.filter((f) => f.id !== m.id);
    const f = this.friends.find((x) => x.id === m.id);
    if (f && m.online !== undefined) f.online = m.online;
    this.refreshFriendsButton();
  }

  private openFriends(): void {
    const rows: [string, () => void][] = [];
    for (const r of this.requests) {
      rows.push([`${t("town.accept")}: ${r.name}`, () => { this.net?.friend({ kind: "accept", userId: r.id }); this.closePanel(); }]);
      rows.push([`${t("town.decline")}: ${r.name}`, () => {
        this.net?.friend({ kind: "decline", userId: r.id });
        this.requests = this.requests.filter((x) => x.id !== r.id);
        this.refreshFriendsButton(); this.closePanel();
      }]);
    }
    // online friends first; each opens a small menu (visit / friendly match / remove)
    for (const f of [...this.friends].sort((x, y) => Number(y.online) - Number(x.online) || x.name.localeCompare(y.name))) {
      rows.push([`${f.online ? "● " : "○ "}${f.name}${f.online ? ` · ${t("town.online")}` : ""}`, () => this.openFriendMenu(f)]);
    }
    if (rows.length === 0) { this.toast(t("town.noFriends")); return; }
    this.openList(t("town.friends", { n: this.friends.length }), rows, 1);
  }

  private openFriendMenu(f: { id: string; name: string; online: boolean }): void {
    this.closePanel();
    const rows: [string, () => void][] = [[t("town.visit"), () => this.scene.start("House", { userId: f.id, name: f.name })]];
    // a friendly match needs them online in town (the invite goes through the town room)
    if (f.online) rows.push([t("town.invite"), () => { this.net?.invite(f.id); this.toast(t("town.inviteSent", { name: f.name })); this.closePanel(); }]);
    rows.push([t("town.removeFriend"), () => {
      this.net?.friend({ kind: "remove", userId: f.id });
      this.friends = this.friends.filter((x) => x.id !== f.id);
      this.refreshFriendsButton();
      this.toast(t("town.removed", { name: f.name }));
      this.closePanel();
    }]);
    this.openList(t("town.friendMenu", { name: f.name }), rows, 1);
  }

  private openPlayerMenu(id: string): void {
    const a = this.others.get(id);
    if (!a) return;
    const rows: [string, () => void][] = [
      [t("town.visit"), () => this.scene.start("House", { userId: id, name: a.p.name })],
      [t("town.invite"), () => { this.net?.invite(id); this.toast(t("town.inviteSent", { name: a.p.name })); this.closePanel(); }],
    ];
    if (!this.friends.some((f) => f.id === id)) {
      rows.push([t("town.addFriend"), () => { this.net?.friend({ kind: "request", userId: id }); this.toast(t("town.requestSent")); this.closePanel(); }]);
    }
    if (a.lastBubbleId && a.lastText) {
      const bubbleId = a.lastBubbleId;
      rows.push([t("town.report"), () => { this.net?.moderate({ kind: "report", bubbleId, reason: "abuse" }); this.toast(t("town.reported")); this.closePanel(); }]);
    }
    rows.push([t("town.block"), () => {
      this.net?.moderate({ kind: "block", userId: id });
      this.blocked.add(id);
      a.bubble?.destroy(); a.bubble = null;
      this.toast(t("town.blocked", { name: a.p.name }));
      this.closePanel();
    }]);
    this.openList(a.p.name, rows, 1);
  }

  private onInvited(m: { fromId: string; fromName: string }): void {
    sound.play("start");
    this.openList(t("town.invited", { name: m.fromName }), [
      [t("town.accept"), () => { this.net?.answerInvite(m.fromId, true); this.closePanel(); }],
      [t("town.decline"), () => { this.net?.answerInvite(m.fromId, false); this.closePanel(); }],
    ], 2);
  }

  private onInviteResult(m: InviteResult): void {
    if (m.ok) return;
    const key: Record<string, I18nKey> = {
      offline: "town.inviteOffline", "different-language": "town.inviteDiffLang", declined: "town.inviteDeclined", blocked: "town.inviteBlocked", busy: "town.inviteOffline",
    };
    this.toast(t(key[m.reason ?? ""] ?? "error.generic"));
  }

  // ---- panels ---------------------------------------------------------------------
  private openList(title: string, rows: [string, () => void][], cols: number): void {
    this.closePanel();
    const W = this.scale.width, H = this.scale.height;
    const pw = Math.min(W - 40, cols === 1 ? 380 : 520);
    const rowH = 46;
    const nRows = Math.ceil(rows.length / cols);
    const ph = 60 + nRows * rowH + 50;
    const px = (W - pw) / 2, py = Math.max(50, (H - 56 - ph) / 2);
    const g = this.add.graphics();
    g.fillStyle(UI.bg, 0.5).fillRect(0, 0, W, H);
    drawFrame(g, px, py, pw, ph, UI.panel);
    const blocker = this.add.zone(0, 0, W, H).setOrigin(0).setInteractive();
    const objs: Phaser.GameObjects.GameObject[] = [blocker, g, text(this, W / 2, py + 22, title, 18, { origin: 0.5, color: UI.accentText, bold: true, wrap: pw - 30, align: "center" })];
    const bw = (pw - 30 - (cols - 1) * 10) / cols;
    rows.forEach(([label, fn], i) => {
      const c = i % cols, r = Math.floor(i / cols);
      objs.push(button(this, px + 15 + bw / 2 + c * (bw + 10), py + 64 + r * rowH, bw, 38, label, fn, 16).container);
    });
    objs.push(button(this, W / 2, py + ph - 30, 140, 34, t("town.close"), () => this.closePanel(), 15).container);
    this.panel = this.ui(this.add.container(0, 0, objs).setDepth(100));
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
  }

  private toast(s: string, ms = 3500): void {
    // network callbacks can arrive after the player has left the town (scene shut down, texts destroyed)
    if (!this.scene.isActive() || !this.toastText?.active) return;
    this.toastText.setText(s);
    if (ms > 0) this.time.delayedCall(ms, () => { if (this.toastText.text === s) this.toastText.setText(""); });
  }

  private cleanup(): void {
    if (this.me) saveTownPos({ x: this.me.p.x, y: this.me.p.y, facing: this.me.facing, flip: this.me.flip });
    this.chatInput?.remove();
    this.chatInput = null;
    this.net?.leave();
    this.net = null;
  }
}
