import Phaser from "phaser";
import { bubbleTexture } from "../art/bubble";
import { addTimeGlows, nightAmount, timeLight } from "../art/timeLight";
import { addAmbient, addParticles, addSway, flicker } from "../art/sceneMotion";
import { buildLayers, type LayersFile, type StaticShape, type SwayLayer } from "../art/townLayers";
import { addShade, buildLampPool, buildShafts, shadeAt, sunVector } from "../art/townShade";
import { WalkMask, type FineGrid } from "../town/walkMask";
import { CITY_ART, CITY_SEAM_PROPS } from "../town/cityArt";
import { seamBlend } from "../town/citySeams";
/** Cloud shade beyond the city's open pictures (art thread cloud wall, 12/29). */
const CLOUD_SHADE = 0xb5c9cf;
/**
 * The art thread's cloud walls (art-source/city/cloudwall/, 2-px cells, drawn 1:1 like the district pictures): which
 * picture for which closed side, and the first fully solid row (column for E/W) counted from the open side's far end
 * of the picture: S/E 92 from the top/left, N 175 and W 147 (their solid side is up/left).
 */
const CLOUD_WALL = { s: { n: "S", solid: 92 }, n: { n: "N", solid: 175 }, e: { n: "E", solid: 92 }, w: { n: "W", solid: 147 } } as const;
import { music } from "../music";
import {
  CHAT, CITY, CITY_DISTRICTS, CITY_SEAMS, TOWN_SPAWN, DEFAULT_LOBBY, districtFog, districtOrigin, dueCount, EMOTES, PRESET_PHRASES, TOWN_H, TOWN_MSG, TOWN_W, validateChatText, LOBBIES, lobbyOrDefault, lobbyReady, lobbyUnlocked, lobbyWalkable, type LobbyDef,
  type ChatBubble, type I18nKey, type InviteResult, type TownInitMsg, type TownPlayer, SEAT_REPLACED_CODE,
} from "@lingo/shared";
import { buildObjectOcclusion, buildOcclusion, gridToBools, loadBackdrop, sceneEntry, type CellGrid } from "../art/backdrop";
import { addShadow } from "../art/lighting";
import { UI } from "../art/palette";
import { iconKey, pixelIcon } from "../art/pixelIcons";
import { AvatarRenderer, AvatarSprite } from "../avatar/render";
import { defaultAvatar } from "../avatar/defaults";
import { t } from "../i18n";
import { EMOTE_GLYPHS, TownClient } from "../net/townClient";
import { fetchProfile } from "../net/api";
import { wakeServer } from "../net/wake";
import { sound } from "../sound";
import { reviewList, motionOK, save, state } from "../state";
import { dueNow, syncReview, today } from "../srsClient";

/** 老墨水's review reminder: words due before he says something, and how many lines he takes turns with. */
const REVIEW_NUDGE = { minDue: 5, lines: 5 } as const;
import { button, drawFrame, fitSprite, isPortrait, text, type Button } from "../ui";
import { spotNear, spotsFor, type TownSpot } from "../town/spots";
import { goalsPanel, type Goals } from "../panels/goalsPanel";
import { starsFor } from "../adventure";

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
/** Per chapter lobby (chapter 1 keeps the old key, so nobody loses their place). */
let TOWN_POS_KEY = "wordmoor.townPos.v1";
const townPosKey = (lobby: string) => (lobby === "ch1" ? "wordmoor.townPos.v1" : `wordmoor.townPos.v1.${lobby}`);
interface TownPos { x: number; y: number; px?: number; py?: number; facing: Facing; flip: boolean }
function loadTownPos(): TownPos | null {
  try { const v = JSON.parse(localStorage.getItem(TOWN_POS_KEY) ?? "null") as TownPos | null; return v && Number.isInteger(v.x) && Number.isInteger(v.y) ? v : null; } catch { return null; }
}
function saveTownPos(p: TownPos): void { try { localStorage.setItem(TOWN_POS_KEY, JSON.stringify(p)); } catch { /* private mode: plaza next time */ } }
/**
 * Walking (小黑 2026-11-29 "走路動畫還是偏僵硬", 2026-11-30 "沒辦法很靠近物件邊緣"): smooth movement on the fine walk mask
 * (town/walkMask.ts) at the old pace (one 28.7-px cell per 150 ms), easing in and out; the walk frames follow the
 * distance walked (two frames per step, so the feet never slide), a 1-art-pixel bob on the passing frame, and the
 * character keeps facing where it walked. Others glide to the feet position the server relays.
 */
const STEP_MS = 150;
/** Accel / decel time constant (ms). */
const EASE_MS = 70;
/** How often the cell / feet are reported to the server (ms; the server takes one report per 90 ms). */
const SEND_MS = 100;

interface Avatar {
  p: TownPlayer;
  /** Logical feet position (world px) - the sprite adds the bob on top. */
  pos: { x: number; y: number };
  facing: Facing;
  flip: boolean;
  /** Current speed (px/s) and the direction of the last movement. */
  speed: number;
  dir: { x: number; y: number };
  /** Distance walked (drives the walk frames). */
  dist: number;
  /** Where another player is gliding to (their relayed feet). */
  target: { x: number; y: number } | null;
  /** When it stopped (for going idle). */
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
  /** Waypoints (feet, world px) of a tapped walk. */
  private path: { x: number; y: number }[] = [];
  private walk!: WalkMask;
  private sways: SwayLayer[] = [];
  private shadeImg: Phaser.GameObjects.Image | null = null;
  private poolImg: Phaser.GameObjects.Image | null = null;
  private shaftImg: Phaser.GameObjects.Image | null = null;
  /** Sun shadow vector (per px of height) for character shadows. */
  private sunV: [number, number] = [0.35, 0.22];
  private shapes: StaticShape[] = [];
  /** See-through copy of the player, shown while a big layer (a tree crown) covers them. */
  private ghost: Phaser.GameObjects.Image | null = null;
  private lastSent = { x: -1, y: -1, px: 0, py: 0, at: 0 };
  private panel: Phaser.GameObjects.Container | null = null;
  private toastText!: Phaser.GameObjects.Text;
  private friends: TownInitMsg["friends"] = [];
  private requests: TownInitMsg["requests"] = [];
  private blocked = new Set<string>();
  private friendsBtn: Button | null = null;
  private chatInput: HTMLInputElement | null = null;
  private keys: Record<string, Phaser.Input.Keyboard.Key> = {};
  /** Cut-out objects (board, lamp, bench): faded while the player stands behind one, so you always see yourself. */
  private objectPieces: Phaser.GameObjects.Image[] = [];
  /** Main-city districts' foreground pieces (sorted with the characters by their foot line). */
  private cityPieces: Phaser.GameObjects.Image[] = [];
  /** What the camera may show of the main city: the open pictures and a strip of the fog around them. */
  private cityBounds = { x: 0, y: 0, w: 1376, h: 768 };
  private objectFaded = new Set<number>();
  /** Floating place signs: they fade too while they cover the player. */
  private spotSigns: Phaser.GameObjects.Container[] = [];
  /** Screen rectangles of the HUD panels: map labels that slide under them are hidden (review 2026-12-03). */
  private hudRects: { x: number; y: number; w: number; h: number }[] = [];
  private glowCam!: Phaser.Cameras.Scene2D.Camera;
  private light: ReturnType<typeof timeLight> | null = null;
  /** Camera target: the player's feet without the walking bob (so the view does not shake). */
  private follow: Phaser.GameObjects.Zone | null = null;
  /** The spot the player is standing at (prompt shown), and one they tapped from afar (opened on arrival). */
  private nearSpot: TownSpot | null = null;
  private pendingSpot: TownSpot | null = null;
  /** 老墨水 standing in the plaza (null elsewhere or without his art). */
  private oldInk: Phaser.GameObjects.Sprite | null = null;
  private prompt: { box: Phaser.GameObjects.Container; label: Phaser.GameObjects.Text } | null = null;

  /** Entrance to appear at (e.g. "home" when walking out of the house door); plaza otherwise. */
  private enterAt: string | undefined;

  constructor() { super("Town"); }

  /** The chapter lobby shown (design doc §24). */
  private lobby: LobbyDef = lobbyOrDefault("ch1");
  private spots: readonly TownSpot[] = [];

  init(data?: { at?: string; lobby?: string }): void {
    this.enterAt = data?.at;
    // switching lobby (from the adventure gate): remember it; the house is the same everywhere
    if (data?.lobby && lobbyReady(data.lobby)) { state.lobby = data.lobby; save(); }
    this.lobby = lobbyOrDefault(state.lobby);
    this.spots = spotsFor(this.lobby.id);
    TOWN_POS_KEY = townPosKey(this.lobby.id);
    // Phaser hands a scene its last start data again when it is started without any: use the entrance once only
    // (else coming back from the shop after leaving the house put you at the house door again)
    this.sys.settings.data = {};
  }

  preload(): void {
    const e = sceneEntry(this, this.lobby.scene);
    if (e) loadBackdrop(this, e);
    // 老墨水 in the plaza (art thread 2026-12-04): town-size art (about 0.9x the hero), idle / talking / side, feet at (12, 26) of each 24x27 frame
    if (this.lobby.id === DEFAULT_LOBBY) this.load.spritesheet("npc_oldink", "assets/sprites/npc/oldink-town.png", { frameWidth: 24, frameHeight: 27 });
    // main-city districts with their art in (ground, foreground pieces, feet mask); a few MB, so only for the city
    if (this.lobby.id === DEFAULT_LOBBY) {
      for (const [id, pieces] of Object.entries(CITY_ART)) {
        this.load.image(`city_${id}_ground`, `assets/city/${id}/ground.webp`);
        this.load.json(`city_${id}_walk`, `assets/city/${id}/walkfine.json`);
        for (const p of pieces) this.load.image(`city_${id}_${p.id}`, `assets/city/${id}/fg/${p.id}.webp`);
      }
      for (const p of CITY_SEAM_PROPS) this.load.image(`city_seam_${p.id}`, `assets/city/seams/${p.id}.webp`);
      for (const n of ["S", "N", "E", "W"]) this.load.image(`cloudwall_${n}`, `assets/city/cloudwall/${n}.png`);
    }
  }

  create(): void {
    music.play("town");
    this.others.clear();
    this.worldObjs = [];
    this.spotSigns = [];
    this.objectPieces = [];
    this.objectFaded = new Set();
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
    const e = sceneEntry(this, this.lobby.scene);
    CELL = e?.cell ?? CELL;
    const mapW = e?.width ?? TOWN_W * CELL, mapH = e?.height ?? TOWN_H * CELL;
    // tall phone screens: zoom in enough that the map fills the screen (no empty band under it)
    this.cameras.main.setZoom(Math.max(ZOOM, H / mapH, W / mapW)).setBounds(0, 0, mapW, mapH).setBackgroundColor(UI.bg);
    this.drawMap();
    // the shared main city (小黑 2026-12-04): the plaza is the middle of 3x3 districts; the camera may look past its
    // edges into the neighbouring districts (fog until their art and chapter are there)
    if (this.lobby.id === DEFAULT_LOBBY && mapW === CITY.districtW && mapH === CITY.districtH) {
      this.drawCityRing();
      const b = this.cityBounds;
      this.cameras.main.setBounds(b.x, b.y, b.w, b.h);
    }
    this.oldInk = null;
    if (this.lobby.id === DEFAULT_LOBBY && this.textures.exists("npc_oldink")) {
      // beside the spawn, so a new player meets him first; same pixel size as the hero (1.5 world px per art px)
      const x = (TOWN_SPAWN.x - 3.5) * CELL, y = (TOWN_SPAWN.y - 0.4) * CELL;
      // same contact shadow as the players, so he stands on the ground (art supervision 2026-12-04)
      this.world(addShadow(this, 0, 0, 16, 1.6)).setPosition(Math.round(x + this.sunV[0] * 6), Math.round(y + Math.max(0, this.sunV[1]) * 3)).setDepth(y - 0.5);
      this.oldInk = this.world(this.add.sprite(x, y, "npc_oldink", 0).setOrigin(12 / 24, 26 / 27).setScale(A_SCREEN_PX / ZOOM).setDepth(y));
      this.world(text(this, x, y + 1, t("intro.name"), 13, { origin: [0.5, 0], color: "#fff6dc", bold: true }).setStroke("#2e1d10", 4).setDepth(6000));
    }
    // light by the real time of day: the world camera is graded (the UI has its own camera), lamps glow at night
    this.light = timeLight(this, "outdoor", this.cameras.main);
    const te = sceneEntry(this, this.lobby.scene);
    // light and shadow over the painting (cast shadows along the sun of the hour, contact shadows, lamp pool),
    // rebuilt every few minutes as the sun moves
    const lf = te ? (this.cache.json.get(`scene_${te.name}_layers`) as LayersFile | undefined) : undefined;
    if (te && lf && this.textures.exists(`scene_${te.name}_atlas`)) {
      const light = this.light;
      const shade = () => {
        const img = addShade(this, te.name, lf, `scene_${te.name}_atlas`, te.width, te.height, light.weights(), `shade_${te.name}_${Date.now()}`);
        this.world(img);
        this.shadeImg?.destroy();
        this.shadeImg = img;
        this.sunV = sunVector(light.weights());
        // light shafts by day
        this.shaftImg?.destroy(); this.shaftImg = null;
        const sh = buildShafts(te.name, te.width, te.height, light.weights());
        if (sh) {
          const k2 = `shafts_${te.name}_${Date.now()}`;
          this.textures.addCanvas(k2, sh);
          this.shaftImg = this.world(this.add.image(0, 0, k2).setOrigin(0).setDepth(5150).setBlendMode(Phaser.BlendModes.ADD));
        }
        // lamp pools: on the ground under the characters (additive, strong enough to show through the night grade)
        this.poolImg?.destroy(); this.poolImg = null;
        const pool = buildLampPool(te.name, te.width, te.height, light.weights());
        if (pool) {
          const k = `pool_${te.name}_${Date.now()}`;
          this.textures.addCanvas(k, pool);
          this.poolImg = this.world(this.add.image(0, 0, k).setOrigin(0).setDepth(-0.3).setBlendMode(Phaser.BlendModes.ADD));
        }
      };
      shade();
      this.time.addEvent({ delay: 5 * 60_000, loop: true, callback: shade });
    }
    if (te) {
      const glows = addTimeGlows(this, te.name, this.light.weights(), (x, y, r) => ({ x, y, r }), 5500);
      for (const g of glows) this.glow(g);
      flicker(this, glows);
      // scene motion: swaying leaves and reeds, water glints (camera effect), falling leaves, fireflies at night
      addSway(this, this.cameras.main, te.name, te.width, te.height);
      const pts = addParticles(this, te.name, nightAmount(this.light.weights()));
      for (const e of pts.leaves) this.world(e);
      for (const e of pts.fireflies) this.glow(e);
      // chimney smoke, pond ripples, butterflies (小黑 2026-12-01)
      const onAmbient = (o: Phaser.GameObjects.GameObject) => { this.uiCam.ignore(o); this.glowCam.ignore(o); };
      this.events.on("ambient-added", onAmbient);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off("ambient-added", onAmbient));
      for (const o of addAmbient(this, te.name, nightAmount(this.light.weights()))) this.world(o);
    }
    this.toastText = this.ui(text(this, W / 2, 64, "", 16, { origin: 0.5, color: UI.accentText, wrap: W - 40, align: "center" })).setDepth(60);
    this.drawHud();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
    if (this.input.keyboard) {
      const kb = this.input.keyboard;
      this.keys = kb.addKeys("UP,DOWN,LEFT,RIGHT,W,A,S,D") as Record<string, Phaser.Input.Keyboard.Key>;
      // (not again right after a message was sent with Enter: that same key press must not open a new box)
      kb.on("keydown-ENTER", () => { if (!this.chatInput && this.time.now - this.chatClosedAt > 400) this.openChatInput(); });
      const use = () => { if (this.nearSpot && !this.panel && !this.chatInput) this.openSpot(this.nearSpot); };
      kb.on("keydown-SPACE", use);
      kb.on("keydown-ESC", () => { if (this.panel) this.closePanel(); });
      kb.on("keydown-E", use);
    }
    // a tap on the game closes the chat box (the game keeps focus on itself, so the box never lost focus)
    this.input.on("pointerdown", () => { if (this.closeChat) this.closeChat(); });
    this.input.on("pointerup", (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length || this.panel || !this.me) return;
      const wp = this.cameras.main.getWorldPoint(p.x, p.y);
      this.path = this.walk.path(this.me.pos, wp);
    });
    void this.connect();
    // review: bring the cards in step with the server, then 老墨水 may remind you of due words
    this.nudge = null;
    const lang = state.learning;
    if (lang) void syncReview(lang).finally(() => { if (this.scene.isActive()) this.time.delayedCall(1200, () => this.nudgeReview()); });
  }

  /** Objects drawn in world space (zoomed camera) vs. screen space (UI camera). */
  /**
   * The eight districts around the plaza until their art arrives: a muted meadow under fog (thick while locked, thin
   * once the chapter is open), the district's name, and a soft fog edge along the plaza so the seam does not show.
   */
  private drawCityRing(): void {
    const stars = state.learning ? starsFor(state.learning) : {};
    const W = CITY.districtW, H = CITY.districtH;
    // districts with art: their ground, pieces sorted with the characters by foot line, and their feet mask joined to
    // the plaza's (a district still under thick fog stays closed)
    const parts: { mask: WalkMask; x: number; y: number }[] = [];
    const open = new Set<string>();
    this.cityPieces = [];
    for (const d of CITY_DISTRICTS) {
      const pieces = CITY_ART[d.id];
      if (!pieces || !this.textures.exists(`city_${d.id}_ground`)) continue;
      const o = districtOrigin(d), fog = districtFog(d, stars);
      this.world(this.add.image(o.x, o.y, `city_${d.id}_ground`).setOrigin(0).setDepth(-100000));
      for (const p of pieces) {
        const key = `city_${d.id}_${p.id}`;
        if (!this.textures.exists(key)) continue;
        const img = this.world(this.add.image(o.x + p.x, o.y + p.y, key).setOrigin(0).setDepth(o.y + p.foot));
        this.cityPieces.push(img);
      }
      if (fog > 0) {
        // fog still over it: a veil above everything in the district (thick while locked, thin while its boss stands)
        const g = this.world(this.add.graphics().setDepth(5050));
        const rnd = new Phaser.Math.RandomDataGenerator([d.id]);
        g.fillStyle(0xeef0ea, fog >= 1 ? 0.55 : 0.14).fillRect(o.x, o.y, W, H);
        for (let k = 0; k < 10; k++) g.fillStyle(0xf6f5ee, fog >= 1 ? 0.2 : 0.07).fillEllipse(o.x + rnd.between(0, W), o.y + rnd.between(0, H), rnd.between(260, 520), rnd.between(90, 180));
      }
      const walk = this.cache.json.get(`city_${d.id}_walk`) as FineGrid | undefined;
      if (walk && fog < 1) { parts.push({ mask: WalkMask.fromFine(walk), x: o.x, y: o.y }); open.add(d.id); }
    }
    // pieces across the joins (bushes, crowns) hide where houses and trees are cut by the edge of a picture
    for (const p of CITY_SEAM_PROPS) {
      const key = `city_seam_${p.id}`;
      if (this.textures.exists(key)) this.cityPieces.push(this.world(this.add.image(p.x, p.y, key).setOrigin(0).setDepth(p.foot)));
    }
    // every picture of the city by its place in the 3x3 grid: built (art in) and open (walkable now)
    const plazaKey = `scene_${sceneEntry(this, this.lobby.scene)?.name ?? "town-d"}`;
    const pics = new Map<string, { d: (typeof CITY_DISTRICTS)[number]; key: string | null; open: boolean }>();
    for (const d of CITY_DISTRICTS) {
      const key = d.id === "plaza" ? (this.textures.exists(plazaKey) ? plazaKey : null) : CITY_ART[d.id] && this.textures.exists(`city_${d.id}_ground`) ? `city_${d.id}_ground` : null;
      pics.set(`${d.at[0]},${d.at[1]}`, { d, key, open: d.id === "plaza" || open.has(d.id) });
    }
    const at = (cx: number, cy: number) => pics.get(`${cx},${cy}`);
    // blend the ground across every join between two built pictures (drawing only; 12/29: all joins, not only the
    // plaza's - 浮空學院 | 市集 and 浮空學院 | 麵包谷 showed a hard line)
    const src = (k: string) => this.textures.get(k).getSourceImage() as HTMLImageElement;
    for (const A of pics.values()) for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
      const B = at(A.d.at[0] + dx, A.d.at[1] + dy);
      if (!A.key || !B?.key) continue;
      const vertical = dx === 1;
      const bl = seamBlend(src(A.key), src(B.key), vertical, vertical ? H : W, A.d.id.length * 7919 + B.d.id.length * 131 + A.d.at[0] * 31 + A.d.at[1]);
      const lx = (B.d.at[0] - 1) * W, ly = (B.d.at[1] - 1) * H; // B's top-left: the line between them, in world px
      const put = (cv: HTMLCanvasElement, side: "a" | "b") => {
        const key = `seam_${A.d.id}_${B.d.id}_${side}`;
        if (this.textures.exists(key)) this.textures.remove(key);
        this.textures.addCanvas(key, cv);
        const x = vertical ? (side === "a" ? lx - cv.width : lx) : (A.d.at[0] - 1) * W, y = vertical ? (A.d.at[1] - 1) * H : (side === "a" ? ly - cv.height : ly);
        // just above the ground of the side it is drawn on (the plaza's ground is at -1, a district's at -100000)
        const onPlaza = (side === "a" ? A : B).d.id === "plaza";
        this.world(this.add.image(x, y, key).setOrigin(0).setDepth(onPlaza ? -0.95 : -99999));
      };
      put(bl.a, "a"); put(bl.b, "b");
    }
    if (parts.length) {
      const seams = CITY_SEAMS.filter((s) => open.has(s.district)).map((s) => s.px);
      this.walk = WalkMask.city(this.walk, -W, -H, W * 3, H * 3, parts, seams);
    }
    // closed districts (no art yet, or still under thick fog): filled with the cloud shade, a wall of pixel clouds
    // along each open picture's closed side, the last stretch before it closed to feet, and a sign where a road runs
    // into it (小黑 12/29; supervision 12/29: art-thread cloud wall, 2-px cells like the district art, shade #B5C9CF
    // beyond it, puffs reaching at least 48 px into the open picture so its straight edge never shows)
    const FOG_DEPTH = 5040, STOP = 96, SIGN_IN = 190, OUT = 8, CAM_OUT = 40;
    const nameOf = (d: (typeof CITY_DISTRICTS)[number]) => t((d.chapter > 0 ? `city.ch${d.chapter}` : `city.${d.id}`) as I18nKey);
    const fogged = (d: (typeof CITY_DISTRICTS)[number]) => d.chapter > 0 && districtFog(d, stars) >= 1;
    for (const P of pics.values()) {
      if (P.open) continue;
      const o = districtOrigin(P.d);
      this.world(this.add.rectangle(o.x, o.y, W, H, CLOUD_SHADE).setOrigin(0).setDepth(FOG_DEPTH - 1));
      if (P.d.chapter !== 0) {
        const cx = o.x + W / 2, cy = o.y + H / 2;
        this.world(text(this, cx, cy - 22, nameOf(P.d), 44, { origin: 0.5, color: "#fff6dc", bold: true }).setStroke("#2e1d10", 8).setDepth(FOG_DEPTH + 6));
        this.world(text(this, cx, cy + 28, fogged(P.d) ? `🔒 ${t("city.fog")}` : t("city.building"), 24, { origin: 0.5, color: "#fff6dc" }).setStroke("#2e1d10", 6).setDepth(FOG_DEPTH + 6));
      }
    }
    const signs: { x: number; y: number }[] = [];
    const closedBeyond = { n: false, s: false, e: false, w: false };
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const P of pics.values()) {
      if (!P.open) continue;
      const o = districtOrigin(P.d);
      bx0 = Math.min(bx0, o.x); by0 = Math.min(by0, o.y); bx1 = Math.max(bx1, o.x + W); by1 = Math.max(by1, o.y + H);
    }
    for (const P of pics.values()) {
      if (!P.open) continue;
      const o = districtOrigin(P.d);
      for (const side of ["n", "s", "e", "w"] as const) {
        const [dx, dy] = side === "n" ? [0, -1] : side === "s" ? [0, 1] : side === "e" ? [1, 0] : [-1, 0];
        const N = at(P.d.at[0] + dx, P.d.at[1] + dy);
        if (!N || N.open) continue; // the edge of the world, or an open neighbour
        const vertical = side === "e" || side === "w";
        if ((side === "n" && o.y === by0) || (side === "s" && o.y + H === by1) || (side === "w" && o.x === bx0) || (side === "e" && o.x + W === bx1)) closedBeyond[side] = true;
        // the wall: tiled along the edge from a different place on each side (no repeat lines up), its first
        // solid row OUT px outside the edge, so the puffs lie over the open picture's ground
        const wall = CLOUD_WALL[side], key = `cloudwall_${wall.n}`;
        if (this.textures.exists(key)) {
          const len = vertical ? H : W, rnd = new Phaser.Math.RandomDataGenerator([P.d.id + side]);
          const x = side === "e" ? o.x + W + OUT - wall.solid : side === "w" ? o.x - OUT - wall.solid : o.x;
          const y = side === "s" ? o.y + H + OUT - wall.solid : side === "n" ? o.y - OUT - wall.solid : o.y;
          const ts = this.world(this.add.tileSprite(x, y, vertical ? 240 : len, vertical ? len : 240, key).setOrigin(0).setDepth(FOG_DEPTH));
          if (vertical) ts.tilePositionY = rnd.between(0, 511); else ts.tilePositionX = rnd.between(0, 511);
        }
        // feet stop STOP px before the edge
        const r = side === "n" ? [o.x, o.y, W, STOP] : side === "s" ? [o.x, o.y + H - STOP, W, STOP] : side === "e" ? [o.x + W - STOP, o.y, STOP, H] : [o.x, o.y, STOP, H];
        this.walk.block(r[0], r[1], r[2], r[3]);
        // a sign on each road that runs into the fog
        const line = (u: number) => side === "n" ? { x: o.x + u, y: o.y + SIGN_IN } : side === "s" ? { x: o.x + u, y: o.y + H - SIGN_IN } : side === "e" ? { x: o.x + W - SIGN_IN, y: o.y + u } : { x: o.x + SIGN_IN, y: o.y + u };
        const len = vertical ? H : W;
        let run = -1;
        for (let u = 0; u <= len; u += 8) {
          const p = line(u), ok = u < len && this.walk.pointOk(p.x, p.y);
          if (ok && run < 0) run = u;
          if (!ok && run >= 0) {
            const c = line((run + u) / 2 - 4);
            // one sign per opening, never two crowding each other where two pictures' edges meet
            if (u - run >= 48 && !signs.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < 320)) {
              signs.push(c);
              const label = this.world(text(this, c.x, c.y, `${nameOf(N.d)}・${t("city.notOpen")}`, 15, { origin: 0.5, color: "#fff6dc", bold: true }).setStroke("#2e1d10", 5).setDepth(c.y + 13.1));
              // a board standing on the road: sorted with the characters by its foot line
              const g = this.world(this.add.graphics().setDepth(c.y + 13));
              g.fillStyle(0x5a3d26, 0.92).fillRoundedRect(c.x - label.width / 2 - 8, c.y - 13, label.width + 16, 26, 4).lineStyle(2, 0x2e1d10, 1).strokeRoundedRect(c.x - label.width / 2 - 8, c.y - 13, label.width + 16, 26, 4);
            }
            run = -1;
          }
        }
      }
    }
    // the camera stops a little past the open pictures where clouds lie beyond, so the wall reads as clouds and
    // not as the end of a picture (supervision 12/29: clouds at most about a quarter of the screen)
    if (closedBeyond.w) bx0 -= CAM_OUT;
    if (closedBeyond.n) by0 -= CAM_OUT;
    if (closedBeyond.e) bx1 += CAM_OUT;
    // portrait phones: the button bar covers the bottom, so look 60 px further south (supervision 12/29)
    if (closedBeyond.s) by1 += CAM_OUT + (this.scale.height > this.scale.width ? 60 : 0);
    this.cityBounds = { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 };
  }

  private world<T extends Phaser.GameObjects.GameObject>(o: T): T { this.worldObjs.push(o); this.uiCam.ignore(o); this.glowCam.ignore(o); return o; }
  private ui<T extends Phaser.GameObjects.GameObject>(o: T): T { this.uiObjs.push(o); this.cameras.main.ignore(o); this.glowCam.ignore(o); return o; }
  /** Glows: only the glow camera draws them. */
  private glow<T extends Phaser.GameObjects.GameObject>(o: T): T { this.cameras.main.ignore(o); this.uiCam.ignore(o); this.glows.add(o); return o; }
  private glows = new WeakSet<Phaser.GameObjects.GameObject>();
  private glowSeen = new WeakSet<Phaser.GameObjects.GameObject>();

  /** A floating sign over each place you can use (data: town/spots.ts); tap it to walk there and open it. */
  private drawSpots(): void {
    // phones: about 16 css px on screen (the map is zoomed, the 540-wide game shown at ~x0.72; review 2026-12-04)
    const portrait = isPortrait(this), zoom = this.cameras.main.zoom || 1;
    const size = portrait ? Math.max(11, Math.round(22 / zoom)) : 11;
    const due = state.learning ? dueNow(state.learning) : 0;
    for (const sp of this.spots) {
      // the word pool always shows how many words are due (spec 12/26)
      const name = sp.action === "review" && due > 0 ? `${t(sp.labelKey)} ${due}` : t(sp.labelKey);
      const label = text(this, 7, 0, name, size, { origin: 0.5, color: "#fff6dc", bold: true }).setStroke("#2b1d33", portrait ? 5 : 4);
      const ic = pixelIcon(this, -label.width / 2 - (size - 11) / 2, 0, sp.icon, size >= 16 ? 2 : 1);
      const parts: Phaser.GameObjects.GameObject[] = ic ? [ic.setOrigin(0.5), label] : [label.setX(0).setText(`${sp.icon} ${name}`)];
      const c = this.add.container(sp.at.x, sp.at.y, parts).setDepth(5000).setSize(label.width + 24, label.height + 8);
      this.spotSigns.push(c);
      c.setInteractive({ useHandCursor: true }).on("pointerup", () => this.onSpotTap(sp));
      this.tweens.add({ targets: c, y: sp.at.y - 3, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      this.world(c);
    }
  }

  /**
   * 老墨水's review reminder (spec 12/26): on entering the town with 5+ words due, once a day, a different line each
   * time; tapping it walks you to the word pool. Shown over 老墨水 in the plaza, else as a note at the top.
   */
  nudge: Phaser.GameObjects.Container | null = null;
  private nudgeReview(): void {
    const lang = state.learning;
    if (!lang || this.nudge) return;
    const n = dueNow(lang), day = today();
    if (n < REVIEW_NUDGE.minDue || state.nudge?.day === day) return;
    const line = (state.nudge?.line ?? 0) % REVIEW_NUDGE.lines;
    state.nudge = { day, line: line + 1 };
    save();
    const msg = t(`nudge.review${line}` as I18nKey, { n });
    const go = () => { this.nudge?.destroy(); this.nudge = null; this.walkToSpot("well"); };
    const portrait = isPortrait(this), zoom = this.cameras.main.zoom || 1;
    if (this.oldInk) {
      // a speech bubble over his head, in the world (it stays with him as the camera moves; kept inside the screen,
      // its tail pointing at him). Chinese / Japanese lines break after a comma or colon, never inside "8 個字".
      const size = portrait ? Math.max(11, Math.round(22 / zoom)) : Math.max(9, Math.round(13 / zoom));
      const cjk = /[\u3040-\u30ff\u4e00-\u9fff]/.test(msg);
      const body = cjk ? msg.replace(/^(.+?[，、。：！？]|.+?…+)(?=.)/, "$1\n") : msg;
      const tx = text(this, 0, 0, `${body} ▶`, size, { origin: 0.5, color: "#3e2838", bold: true, align: "center", ...(cjk ? {} : { wrap: Math.round(260 / zoom) }) });
      const w = tx.width + 16, h = tx.height + 12;
      const g = this.add.graphics();
      g.fillStyle(0xfff6dc, 1).lineStyle(2, 0x5c3220, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 6).strokeRoundedRect(-w / 2, -h / 2, w, h, 6);
      const tail = this.add.graphics();
      tail.fillStyle(0xfff6dc, 1).lineStyle(2, 0x5c3220, 1).fillTriangle(-6, h / 2 - 1, 6, h / 2 - 1, 0, h / 2 + 8).lineBetween(-6, h / 2, 0, h / 2 + 8).lineBetween(6, h / 2, 0, h / 2 + 8);
      const c = this.add.container(this.oldInk.x, this.oldInk.y - this.oldInk.displayHeight - h / 2 - 10, [g, tail, tx]).setDepth(6500).setSize(w, h);
      c.setInteractive({ useHandCursor: true }).on("pointerup", go);
      c.setData("tail", tail);
      this.world(c);
      this.nudge = c;
      this.placeNudge();
    } else {
      const W = this.scale.width;
      const b = button(this, W / 2, portrait ? 190 : 110, Math.min(W - 40, 520), portrait ? 64 : 44, `📖 ${msg}`, go, portrait ? 18 : 14);
      this.ui(b.container);
      b.container.setDepth(70);
      this.nudge = b.container;
    }
    sound.play("chat");
  }

  /** Keep 老墨水's bubble on screen (phones show a narrow strip of the town), its tail still pointing at him. */
  private placeNudge(): void {
    const c = this.nudge as Phaser.GameObjects.Container | null, ink = this.oldInk;
    if (!c || !ink || !(c instanceof Phaser.GameObjects.Container) || !c.getData("tail")) return;
    const v = this.cameras.main.worldView, half = c.width / 2, pad = 6;
    const x = v.width > c.width + pad * 2 ? Phaser.Math.Clamp(ink.x, v.x + half + pad, v.right - half - pad) : ink.x;
    c.x = Math.round(x);
    (c.getData("tail") as Phaser.GameObjects.Graphics).x = Phaser.Math.Clamp(ink.x - c.x, -half + 12, half - 12);
  }

  /** Walk to a place by its id and open it on arrival (sign taps; also used by tests). */
  walkToSpot(id: string): void {
    const sp = this.spots.find((x) => x.id === id);
    if (sp) this.onSpotTap(sp);
  }

  private onSpotTap(sp: TownSpot): void {
    if (!this.me || this.panel) return;
    if (spotNear(this.me.p, this.spots)?.id === sp.id) { this.openSpot(sp); return; }
    this.pendingSpot = sp;
    this.path = this.walk.path(this.me.pos, this.cellPos(sp.stand.x, sp.stand.y));
  }

  /**
   * The adventure gate: the adventure map, and the other chapter lobbies you have unlocked (design doc §24). Lobbies
   * whose art is not in yet are listed as coming soon.
   */
  private openGate(): void {
    const stars = state.adventure?.[state.learning!] ?? {};
    const others = LOBBIES.filter((l) => l.id !== this.lobby.id && lobbyUnlocked(l.id, stars));
    if (!others.length) { this.scene.start("Adventure"); return; }
    const rows: [string, () => void][] = [[t("lobby.adventure"), () => this.scene.start("Adventure")]];
    for (const l of others) {
      const name = t(`adv.ch${l.chapter}` as I18nKey);
      rows.push(lobbyReady(l.id) ? [t("lobby.go", { name }), () => this.scene.start("Town", { lobby: l.id })] : [t("lobby.soon", { name }), () => this.toast(t("lobby.soon", { name }))]);
    }
    this.openList(t("spot.adventure"), rows, 1);
  }

  /** What each place does (spot action). */
  openSpot(sp: TownSpot): void {
    sound.play("click");
    this.pendingSpot = null;
    switch (sp.action) {
      case "adventure": this.openGate(); break;
      case "duel": this.scene.start("Battle", { mode: "online" }); break;
      case "shop": this.scene.start("Shop"); break;
      case "house": this.scene.start("House"); break;
      case "look": this.scene.start("Avatar", { fromMenu: true }); break;
      case "goals": this.openGoalsPanel(); break;
      case "review": {
        const due = dueNow(state.learning!);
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
    const sp = this.me ? spotNear(this.me.p, this.spots) : null;
    if (sp?.id === this.nearSpot?.id) return;
    this.nearSpot = sp;
    this.prompt?.box.destroy();
    this.prompt = null;
    if (!sp) return;
    const W = this.scale.width, H = this.scale.height;
    const b = button(this, W / 2, (this.dockTop || H - 64) - 30, Math.min(320, W - 40), 36, t("spot.prompt", { place: t(sp.labelKey) }), () => this.openSpot(sp), 16);
    const pic = pixelIcon(this, 0, 0, sp.icon, 2);
    if (pic) { b.label.setX(14); pic.setX(Math.round(14 - b.label.width / 2 - 16)); b.container.add(pic); } else b.label.setText(t("spot.prompt", { place: `${sp.icon} ${t(sp.labelKey)}` }));
    this.ui(b.container);
    b.container.setDepth(60);
    this.prompt = { box: b.container, label: b.label };
  }

  private drawMap(): void {
    this.drawSpots();
    const e = sceneEntry(this, this.lobby.scene), key = e ? `scene_${e.name}` : "scene_town";
    const fine = this.cache.json.get(`${key}_walkfine`) as FineGrid | undefined;
    this.walk = fine ? WalkMask.fromFine(fine) : WalkMask.fromCoarse(this.lobby.grid ?? [], CELL);
    const layers = this.cache.json.get(`${key}_layers`) as LayersFile | undefined;
    if (this.textures.exists(key) && layers && this.textures.exists(`${key}_atlas`)) {
      // every object on its own layer (tools/townLayers.ts): the picture without the moving things, still objects in
      // 2-px columns (depth = their lowest pixel), moving ones (crowns, reeds, bush) swaying by themselves
      this.world(this.add.image(0, 0, key).setOrigin(0).setDepth(-1));
      const L = buildLayers(this, layers, `${key}_atlas`);
      this.objectPieces = L.pieces;
      for (const img of L.pieces) this.world(img);
      this.sways = L.sways;
      this.shapes = L.shapes;
      for (const sl of L.sways) this.world(sl.image);
      if (new URLSearchParams(location.search).get("debug") === "depth") this.drawDepthDebug(layers.layers.map((l) => ({ name: l.name, poly: [[l.x, l.y], [l.x + l.w, l.y], [l.x + l.w, l.y + l.h], [l.x, l.y + l.h]] as [number, number][], base: l.base })));
      return;
    }
    if (this.textures.exists(key)) {
      this.world(this.add.image(0, 0, key).setOrigin(0).setDepth(-1));
      // roofs, tree crowns and cliff tops cover a character standing behind them
      const occ = this.cache.json.get(`${key}_occ`) as CellGrid | undefined;
      for (const img of buildOcclusion(this, key, gridToBools(occ, TOWN_H * 2, TOWN_W * 2), 0, 0, CELL / 2)) this.world(img);
      // outlined objects (notice board, lamp, bench): pixel-accurate cut-outs
      const objs = this.cache.json.get(`${key}_objects`) as { objects?: { name: string; poly: [number, number][] }[] } | undefined;
      this.objectPieces = buildObjectOcclusion(this, key, objs?.objects ?? []);
      for (const img of this.objectPieces) this.world(img);
      if (new URLSearchParams(location.search).get("debug") === "depth") this.drawDepthDebug(objs?.objects ?? []);
      return;
    }
    // no backdrop (should not happen in a build): show the walkable grid so the town still works
    const g = this.add.graphics();
    for (let y = 0; y < TOWN_H; y++) for (let x = 0; x < TOWN_W; x++) {
      g.fillStyle(lobbyWalkable(this.lobby.id, x, y) ? 0xd9c38a : 0x5f9a4a, 1).fillRect(x * CELL, y * CELL, CELL, CELL);
    }
    this.world(g.setDepth(-1));
  }

  /**
   * Lobby HUD (小黑 2026-11-30 like a mobile game lobby; re-laid out 2026-12-02 after 小黑's reference "像這樣"):
   * small dark see-through pills at the edges, the town in the middle stays clear.
   * Top left: player pill (head, name, level, rating), under it the place and coins. Top right: a toolbar of icons
   * (leaderboard, shop, look, friends, menu, settings), today's goals under it. Bottom left: the clock (the town's light
   * follows real time). Bottom middle: the main actions (adventure, duel, words, my house). Bottom right: chat.
   * Every panel it opens has a back button (and a tap outside closes it).
   */
  private drawHud(): void {
    const W = this.scale.width, H = this.scale.height, portrait = isPortrait(this);
    // our own wooden pixel frames (the reference was for where things go)
    this.hudRects = [];
    const glass = (x: number, y: number, w: number, h: number, fill = UI.panel) => { this.hudRects.push({ x: x - 4, y: y - 4, w: w + 8, h: h + 8 }); const g = this.add.graphics(); drawFrame(g, x, y, w, h, fill); return this.ui(g); };
    // player pill
    // phones show the 540-wide game at ~390 css px (x0.72): sizes here are picked so text and numbers are >= 16 css px
    // and buttons >= 44 css px there (art standard §6, review 2026-12-04)
    const cw = portrait ? 236 : 214, ch = portrait ? 64 : 54;
    glass(12, 12, cw, ch);
    // head-and-shoulders portrait cut from the town hero's front frame at a whole x2 (art review 2026-12-27: the old
    // x1.45 blur read as another face); the ring is sized to the crop, never the crop shrunk to the ring
    const PS = 2, pcx = 12, pcy = 14, pcw = 20, pch = 22, iw = pcw * PS, ih = pch * PS;
    const ring = this.ui(this.add.graphics());
    const oy = 12 + Math.round((ch - ih - 4) / 2);
    ring.fillStyle(0xc89a5a, 1).fillRect(18, oy, iw + 4, ih + 4).fillStyle(0x2a1b12, 1).fillRect(20, oy + 2, iw, ih);
    if (AvatarRenderer.useA(this)) {
      this.ui(this.add.image(20 - pcx * PS, oy + 2 - pcy * PS, new AvatarRenderer(this, "a").poseA("frontStand", "soft"))
        .setOrigin(0).setScale(PS).setCrop(pcx, pcy, pcw, pch));
    }
    const ptx = 18 + iw + 4 + 8;
    const name = this.ui(text(this, ptx, portrait ? 31 : 29, state.account?.name ?? "", portrait ? 21 : 14, { origin: [0, 0.5], bold: true }));
    const level = this.ui(text(this, ptx, portrait ? 56 : 50, "Lv –", portrait ? 19 : 11, { origin: [0, 0.5], color: UI.textDim }));
    const cardZone = this.ui(this.add.zone(12, 12, cw, ch).setOrigin(0).setInteractive({ useHandCursor: true }));
    cardZone.on("pointerup", () => { sound.play("click"); this.scene.start("Avatar", { fromMenu: true }); });
    // place + coins pills
    const sh = portrait ? 38 : 24, sy = 12 + ch + 8, sm = sy + sh / 2, pw = portrait ? 112 : 96, cwp = portrait ? 112 : 82;
    const small = (x: number, y: number, w: number) => glass(x, y, w, sh, 0x2e1f16);
    small(12, sy, pw);
    this.ui(this.add.image(19, sm, iconKey(this, "pin")!).setOrigin(0, 0.5).setScale(portrait ? 2 : 1));
    this.ui(text(this, portrait ? 44 : 34, sm, t("app.title"), portrait ? 20 : 12, { origin: [0, 0.5] }));
    const cx = 12 + pw + 8;
    small(cx, sy, cwp);
    const coinG = this.ui(this.add.graphics());
    const cr = portrait ? 10 : 7, ccx = cx + (portrait ? 18 : 14);
    coinG.fillStyle(0x8a5a14, 1).fillCircle(ccx, sm, cr).fillStyle(0xf5c84a, 1).fillCircle(ccx, sm, cr - 1).fillStyle(0xfff0a0, 1).fillRect(ccx - 3, sm - 4, 2, 4);
    const coins = this.ui(text(this, cx + cwp - 8, sm, "–", portrait ? 21 : 12, { origin: [1, 0.5], bold: true, color: "#f5d36a" }));
    this.hudCard = { name, level, coins, rating: level };
    // top right toolbar
    const allTools: [string, string, () => void][] = [
      ["🏆", t("menu.leaderboard"), () => this.scene.start("Leaderboard")],
      // (🛒 drew grey in the system emoji font and read as a disabled button, 2026-12-03)
      ["🏪", t("menu.shop"), () => this.scene.start("Shop")],
      ["👕", t("menu.avatar"), () => this.scene.start("Avatar", { fromMenu: true })],
      ["👥", t("town.friends", { n: 0 }), () => this.openFriends()],
      ["☰", t("town.menu"), () => this.scene.start("Menu")],
      ["⚙", t("menu.settings"), () => this.scene.start("Settings")],
    ];
    // phones: three big buttons (shop, friends, menu); leaderboard, look and settings are one tap away in the menu
    const tools = portrait ? allTools.filter(([icon]) => icon === "🏪" || icon === "👥" || icon === "☰") : allTools;
    const tb = portrait ? 60 : 38, tg = portrait ? 8 : 10, tw = tools.length * tb + (tools.length - 1) * tg, tx = W - tw - 14;
    this.hudRects.push({ x: tx - 4, y: 12, w: tw + 8, h: tb + 8 });
    tools.forEach(([icon, , fn], i) => {
      const x = tx + i * (tb + tg) + tb / 2, y = 16 + tb / 2;
      const px = pixelIcon(this, 0, 0, icon, portrait ? 3 : 2);
      const bt = button(this, x, y, tb, tb, px ? "" : icon, fn, portrait ? 22 : 17);
      if (px) bt.container.add(px);
      bt.container.setName(icon); // tests find icon-only buttons by name (e2e clickText)
      this.ui(bt.container);
      if (icon === "👥") this.friendsBadge = this.ui(text(this, x + tb / 2 - 4, y - tb / 2 + 4, "", portrait ? 24 : 14, { origin: 0.5, bold: true, color: "#ff7a5c" }));
    });
    // today's goals card
    const gw = portrait ? 236 : 214, gx = W - gw - 14, gy = 16 + tb + 18;
    // one line on every screen (review 2026-12-03: the open card hid the duel bench sign); tap opens the full list
    const gh = portrait ? 60 : 44, gt = portrait ? 20 : 14;
    glass(gx, gy, gw, gh);
    this.goalsText = this.ui(text(this, gx + 12, gy + gt, t("goals.button", { done: "–", total: 3 }), portrait ? 20 : 13, { origin: [0, 0.5], bold: true, color: UI.accentText }));
    this.ui(text(this, gx + gw - 12, gy + gt, "›", portrait ? 24 : 16, { origin: [1, 0.5], color: UI.textDim }));
    this.goalsBar = this.ui(this.add.graphics());
    this.goalsRows = [];
    const gz = this.ui(this.add.zone(gx, gy, gw, gh).setOrigin(0).setInteractive({ useHandCursor: true }));
    gz.on("pointerup", () => { sound.play("click"); this.openGoalsPanel(); });
    this.goalsBox = { x: gx + 12, y: gy + (portrait ? 40 : 28), w: gw - 24, rows: 0 };
    // bottom: clock (left), main actions (middle), chat (right)
    const bh = portrait ? 64 : 54, by = H - bh - 14;
    // clock in the same wooden frame as the rest of the HUD (review 2026-12-03: the bare white numbers were the only
    // unframed piece), with a sun / moon mark for the time of day
    const clw = portrait ? 120 : 108, clh = portrait ? 48 : 36, clx = 12, cly = portrait ? by - 70 : by + (bh - clh) / 2;
    glass(clx, cly, clw, clh);
    const clockIcon = this.ui(this.add.image(clx + 10, Math.round(cly + clh / 2), iconKey(this, "sun")!).setOrigin(0, 0.5).setScale(2));
    const clock = this.ui(text(this, clx + clw - 12, cly + clh / 2, "", portrait ? 22 : 19, { origin: [1, 0.5], bold: true, color: UI.accentText }));
    const tick = () => {
      const d = new Date(), h = d.getHours();
      clockIcon.setTexture(iconKey(this, h >= 6 && h < 18 ? "sun" : "moon")!);
      clock.setText(`${String(h).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
    };
    tick();
    this.time.addEvent({ delay: 10_000, loop: true, callback: tick });
    const actions: [string, string, () => void][] = [
      ["🗺", t("menu.adventure"), () => this.scene.start("Adventure")],
      ["⚔", t("hud.duel"), () => this.scene.start("Battle", { mode: "online" })],
      ["📖", dueNow(state.learning!) > 0 ? `${t("hud.review")} ${dueNow(state.learning!)}` : t("hud.review"), () => { const r = this.spots.find((s) => s.action === "review"); if (r) this.openSpot(r); else this.scene.start("Review"); }],
      ["🏠", t("menu.room"), () => this.scene.start("House")],
    ];
    const aw = portrait ? 84 : 84, gap = portrait ? 6 : 8, barW = actions.length * aw + (actions.length - 1) * gap + 16;
    const barX = (W - barW) / 2;
    glass(barX, by - 6, barW, bh + 12, 0x2e1f16);
    actions.forEach(([icon, label, fn], i) => {
      this.iconButton(barX + 8 + i * (aw + gap) + aw / 2, by + bh / 2, aw, bh, icon, label, fn, portrait ? 16 : 11);
    });
    // chat (bottom right; above the action bar on phones)
    const chw = portrait ? 120 : 96, chh = portrait ? 60 : 36, chy = portrait ? by - 76 : by + (bh - 36) / 2;
    this.hudRects.push({ x: W - chw - 18, y: chy - 4, w: chw + 8, h: chh + 8 });
    const chat = button(this, W - chw / 2 - 14, chy + chh / 2, chw, chh, t("hud.chat"), () => this.openList(t("hud.chat"), [
      [t("town.say"), () => this.openChatInput()],
      [t("town.emotes"), () => this.openEmotes()],
      [t("town.phrases"), () => this.openPhrases()],
    ], 1), portrait ? 20 : 13);
    chat.label.setX(portrait ? 16 : 12);
    chat.container.add(pixelIcon(this, -chw / 2 + (portrait ? 24 : 18), 0, "💬", portrait ? 3 : 2)!);
    this.ui(chat.container);
    this.dockTop = portrait ? chy : by;
  }

  private friendsBadge: Phaser.GameObjects.Text | null = null;
  private dockTop = 0;
  private goalsRows: Phaser.GameObjects.Text[] = [];

  /**
   * The player behind a cut-out object (the object is drawn in front and overlaps the character): that whole object
   * turns half see-through until you step out (小黑 2026-11-30: standing behind the notice board hid the character).
   */
  private fadeObjectsInFront(a: Avatar): void {
    const hb0 = a.sprite.getBounds();
    const cam = this.cameras.main, z = cam.zoom;
    for (const c of this.spotSigns) {
      const w = c.width / 2, h = c.height / 2, over = !(c.x + w < hb0.x || c.x - w > hb0.right || c.y + h < hb0.y || c.y - h > hb0.bottom);
      // a label sliding under a HUD panel is hidden instead of being cut in half
      const sx = (c.x - w - cam.worldView.x) * z, sy = (c.y - h - cam.worldView.y) * z, sw = w * 2 * z, sh = h * 2 * z;
      const underHud = this.hudRects.some((r) => sx < r.x + r.w && sx + sw > r.x && sy < r.y + r.h && sy + sh > r.y);
      c.setAlpha(underHud ? 0 : over ? 0.35 : 1);
    }
    // object layers: the object stays solid and a see-through copy of the hero shows instead (updateGhost); fading
    // showed the same object in the picture below, so it looked like standing on top of the stall (小黑 2026-12-01)
    if (!this.objectPieces.length || this.shapes.length) return;
    const hb = hb0, feet = a.pos.y, front = new Set<number>();
    for (const p of this.objectPieces) {
      if (p.depth <= feet) continue;
      if (p.x + p.displayWidth < hb.x || p.x > hb.right || p.y + p.displayHeight < hb.y || p.y > hb.bottom) continue;
      front.add(p.getData("object") as number);
    }
    if (front.size === this.objectFaded.size && [...front].every((k) => this.objectFaded.has(k))) return;
    this.objectFaded = front;
    for (const p of this.objectPieces) {
      const target = front.has(p.getData("object") as number) ? 0.25 : 1;
      if (p.alpha !== target) this.tweens.add({ targets: p, alpha: target, duration: 160 });
    }
  }

  /** ?debug=depth: each cut-out object's outline and the feet line that decides in front / behind; blocked cells. */
  private drawDepthDebug(objects: { name: string; poly: [number, number][]; base?: number }[]): void {
    const g = this.world(this.add.graphics().setDepth(9000));
    // fine walk mask: where feet cannot go
    for (let y = 0; y < this.walk.rows; y++) for (let x = 0; x < this.walk.cols; x++) if (!this.walk.cellOk(x, y)) g.fillStyle(0xff0000, 0.16).fillRect(this.walk.ox + x * this.walk.cell, this.walk.oy + y * this.walk.cell, this.walk.cell, this.walk.cell);
    for (const ob of objects) {
      g.lineStyle(1, 0x00ffff, 1).strokePoints(ob.poly.map(([x, y]) => new Phaser.Math.Vector2(x, y)), true);
      const xs = ob.poly.map((p) => p[0]), base = ob.base ?? Math.max(...ob.poly.map((p) => p[1]));
      g.lineStyle(1, 0xffff00, 1).lineBetween(Math.min(...xs), base, Math.max(...xs), base);
      this.world(text(this, Math.min(...xs), base + 2, `${ob.name} baseY ${base}`, 9, { color: "#ffff66" }).setDepth(9001).setResolution(3));
    }
  }

  /** Walkable town cell (tests and tools). */
  isWalkableCell(x: number, y: number): boolean { return lobbyWalkable(this.lobby.id, x, y); }
  /** Stand me at these feet (tests: the walk-around check). */
  placeFeet(x: number, y: number): void {
    if (!this.me) return;
    this.path = []; this.me.pos = { x, y }; this.me.speed = 0; this.me.target = null; this.me.restSince = this.time.now;
    this.placeAvatar(this.me, this.time.now, 0);
  }
  /** Layer boxes (tests): name, kind, box, depth line. */
  layerBoxes(): { name: string; kind: string; x: number; y: number; w: number; h: number; base: number }[] {
    const e = sceneEntry(this, this.lobby.scene), L = e ? (this.cache.json.get(`scene_${e.name}_layers`) as LayersFile | undefined) : undefined;
    return (L?.layers ?? []).map((l) => ({ name: l.name, kind: l.kind, x: l.x, y: l.y, w: l.w, h: l.h, base: l.base ?? l.y + l.h }));
  }
  /** Feet fit at this world point (fine walk mask; tests and tools). */
  feetOk(x: number, y: number): boolean { return this.walk.feetOk(x, y); }

  /** HUD button: a big icon above a small label (pixel-frame button). */
  private iconButton(x: number, y: number, w: number, h: number, icon: string, label: string, fn: () => void, size: number): Button {
    const b = button(this, x, y, w, h, label, fn, size);
    b.label.setY(h / 2 - size + 1).setWordWrapWidth(w - 4);
    const ic = pixelIcon(this, 0, -size * 0.55, icon, 2) ?? text(this, 0, -size * 0.55, icon, Math.round(h * 0.36), { origin: 0.5 });
    b.container.add(ic);
    this.ui(b.container);
    return b;
  }

  private hudCard: { name: Phaser.GameObjects.Text; level: Phaser.GameObjects.Text; coins: Phaser.GameObjects.Text; rating: Phaser.GameObjects.Text } | null = null;
  private goalsText: Phaser.GameObjects.Text | null = null;
  private goalsBar: Phaser.GameObjects.Graphics | null = null;
  private goalsBox = { x: 0, y: 0, w: 0, rows: 0 };
  private goals: Goals | null = null;
  private goalsOverlay: Phaser.GameObjects.Container | null = null;

  /** Player card and goals card from the profile (name, level, rating in the learning language, coins). */
  private async loadProfile(): Promise<void> {
    const p = await fetchProfile();
    if (!p || !this.scene.isActive() || !this.hudCard) return;
    const lang = state.learning!;
    this.hudCard.name.setText(p.name);
    this.hudCard.level.setText(`${t("menu.level", { level: p.level })} · ${t("hud.rating", { n: p.ratings[lang] ?? 1000 })}`);
    this.hudCard.coins.setText(String(p.coins));
    if (p.goals) this.setGoals(p.goals);
  }

  private setGoals(g: Goals): void {
    this.goals = g;
    const done = g.goals.filter((x) => x.progress >= x.target).length, ready = g.goals.some((x) => x.progress >= x.target && !x.claimed);
    this.goalsText?.setText(`${ready ? "★ " : ""}${t("goals.button", { done, total: g.goals.length })}`);
    const b = this.goalsBox, bar = this.goalsBar;
    if (!bar) return;
    bar.clear();
    for (const r of this.goalsRows) r.destroy();
    this.goalsRows = [];
    if (!b.rows) {
      // phone: one bar for all of today's goals
      bar.fillStyle(0x24170f, 1).fillRect(b.x, b.y - 4, b.w, 6).fillStyle(done === g.goals.length ? 0x8cb33f : 0xf5b453, 1).fillRect(b.x, b.y - 4, b.w * (done / Math.max(1, g.goals.length)), 6);
      return;
    }
    g.goals.slice(0, b.rows).forEach((goal, i) => {
      const y = b.y + i * 24, ok = goal.progress >= goal.target;
      const label = this.ui(text(this, b.x, y, `${ok ? "✓ " : ""}${t(`goals.kind.${goal.kind}` as never, { n: goal.target })}`, 11, { origin: [0, 0], color: ok ? UI.goodText : UI.text }));
      while (label.width > b.w && label.text.length > 4) label.setText(`${label.text.slice(0, -2)}…`);
      this.goalsRows.push(label);
      bar.fillStyle(0x24170f, 1).fillRect(b.x, y + 15, b.w, 4).fillStyle(ok ? 0x8cb33f : 0xf5b453, 1).fillRect(b.x, y + 15, b.w * Math.min(1, goal.progress / Math.max(1, goal.target)), 4);
    });
  }

  private openGoalsPanel(): void {
    this.goalsOverlay?.destroy();
    const close = () => { this.goalsOverlay?.destroy(); this.goalsOverlay = null; this.panel = null; };
    this.goalsOverlay = this.ui(goalsPanel(this, this.goals, (g) => { this.setGoals(g); this.openGoalsPanel(); }, close));
    this.panel = this.goalsOverlay;
  }

  private async connect(): Promise<void> {
    this.toast(t("battle.connecting"), 0);
    try {
      const net = new TownClient();
      this.net = net;
      const room = await net.join(state.learning!, state.native, this.enterAt, this.enterAt ? undefined : loadTownPos() ?? undefined, this.lobby.id);
      // left the town while still connecting (e.g. straight to the menu): leave the room now, or a ghost of us
      // stays in town for everyone else
      if (this.net !== net || !this.scene.isActive()) { void room.leave(); return; }
      // messages can still arrive after we left the town (e.g. a friend update while the battle starts); ignore them,
      // or HUD text that no longer exists gets updated (town e2e: "reading 'drawImage'" page error)
      const on = <T>(type: string, fn: (m: T) => void) => room.onMessage(type, (m: T) => { if (this.net === net && this.scene.isActive()) fn(m); });
      on(TOWN_MSG.init, (m: TownInitMsg) => this.onInit(m));
      on(TOWN_MSG.joined, (p: TownPlayer) => this.addAvatar(p));
      on(TOWN_MSG.left, (m: { id: string }) => this.removeAvatar(m.id));
      on(TOWN_MSG.moved, (m: { id: string; x: number; y: number; px?: number; py?: number }) => this.moveAvatar(this.others.get(m.id), m.x, m.y, false, m.px, m.py));
      on(TOWN_MSG.moveRejected, (m: { x: number; y: number; px?: number; py?: number }) => {
        this.path = [];
        if (!this.me) return;
        this.moveAvatar(this.me, m.x, m.y, true, m.px, m.py);
        this.lastSent = { x: m.x, y: m.y, px: this.me.pos.x, py: this.me.pos.y, at: this.time.now };
      });
      on(TOWN_MSG.bubble, (b: ChatBubble) => this.onBubble(b));
      on(TOWN_MSG.chatRejected, (m: { reason: string }) => this.onChatRejected(m.reason));
      on(TOWN_MSG.friendUpdate, (m: { id: string; name: string; online?: boolean; friend?: boolean; request?: boolean }) => this.onFriendUpdate(m));
      on(TOWN_MSG.invited, (m: { fromId: string; fromName: string }) => this.onInvited(m));
      on(TOWN_MSG.inviteResult, (m: InviteResult) => this.onInviteResult(m));
      on(TOWN_MSG.matched, (m: { reservation: unknown }) => {
        sound.play("start");
        this.scene.start("Battle", { mode: "friendly", reservation: m.reservation });
      });
      // the server restarted or went to sleep (free hosting, 12/29): its rooms are gone, so the SDK's own
      // reconnect can't help; wait for the server, then join again where we stood
      let rejoining = false;
      const rejoin = (): void => {
        if (rejoining || !this.scene.isActive() || this.net !== net) return;
        rejoining = true;
        this.toast(t("town.reconnecting"), 0);
        void wakeServer(true).then((ok) => {
          if (!this.scene.isActive() || this.net !== net) return;
          if (ok) this.scene.restart({ lobby: this.lobby.id }); else this.toast(t("town.offline"), 0);
        });
      };
      let dropTimer: Phaser.Time.TimerEvent | null = null;
      room.onDrop(() => {
        if (this.net !== net || !this.scene.isActive()) return;
        this.toast(t("town.reconnecting"), 0);
        // a short network blip reconnects by itself within a few seconds; longer means the room is gone
        dropTimer = this.time.delayedCall(6000, () => { if (rejoining) return; rejoin(); void room.leave(); });
      });
      room.onReconnect(() => { dropTimer?.remove(); dropTimer = null; if (!rejoining) this.toast(""); });
      room.onLeave((code) => {
        // 1000 / 4000: we left on purpose (Colyseus CloseCode NORMAL_CLOSURE / CONSENTED)
        if (code === 1000 || code === 4000 || rejoining || !this.scene.isActive() || this.net !== net) return;
        // this account opened the town somewhere else: don't fight over the seat
        if (code === SEAT_REPLACED_CODE) { this.toast(t("town.offline"), 0); return; }
        rejoin();
      });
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
    this.lastSent = { x: this.me.p.x, y: this.me.p.y, px: this.me.pos.x, py: this.me.pos.y, at: 0 };
    for (const p of m.players) this.addAvatar(p);
    this.follow = this.world(this.add.zone(this.me.pos.x, this.me.pos.y, 1, 1));
    this.cameras.main.startFollow(this.follow, true, 0.2, 0.2);
    this.refreshFriendsButton();
    void this.loadProfile(); // player card + goals (the account exists now)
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
    const a: Avatar = { p: { ...p }, pos: { x: 0, y: 0 }, facing: "down", flip: false, speed: 0, dir: { x: 0, y: 1 }, dist: 0, target: null, restSince: 0, sprite, av, shadow, label, bubble: null, lastBubbleId: null, lastText: null };
    this.moveAvatar(a, p.x, p.y, true, p.px, p.py);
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
   * Put a character in cell (x, y) - at feet (px, py) when given and they fit, else the nearest spot that fits near
   * the cell - jumping there when `instant` (joining, tests), else gliding there (other players).
   */
  private moveAvatar(a: Avatar | undefined | null, x: number, y: number, instant = false, px?: number, py?: number): void {
    if (!a) return;
    a.p.x = x; a.p.y = y;
    const want = px !== undefined && py !== undefined ? { x: px, y: py } : this.cellPos(x, y);
    const to = this.walk?.nearest(want.x, want.y, 10) ?? want;
    if (instant || !a.target && Math.hypot(to.x - a.pos.x, to.y - a.pos.y) > CELL * 4) {
      a.pos = { ...to }; a.target = null; a.speed = 0; a.restSince = this.time.now;
      this.placeAvatar(a, this.time.now, 0);
      return;
    }
    a.target = { ...to };
  }

  /** Walking speed (px/s): the old pace of one cell per step. */
  private get speedPx(): number { return (CELL * 1000) / STEP_MS; }

  /**
   * Move a character by (vx, vy) * speed * dt, sliding along edges (if the straight way is blocked: the free axis, or
   * a small sidestep around a corner). Returns how far it actually went.
   */
  private stepFeet(a: Avatar, vx: number, vy: number, dist: number): number {
    const w = this.walk, p = a.pos;
    const tryAt = (x: number, y: number) => (w.feetOk(x, y) ? { x, y } : null);
    let to = tryAt(p.x + vx * dist, p.y + vy * dist);
    if (!to && vx && vy) to = tryAt(p.x + Math.sign(vx) * dist, p.y) ?? tryAt(p.x, p.y + Math.sign(vy) * dist);
    if (!to) {
      // round a corner: try going forward with a sidestep of up to 4 px either way
      for (let k = 1; k <= 4 && !to; k++) {
        for (const sgn of [1, -1]) {
          const sx = -vy * k * sgn, sy = vx * k * sgn;
          if (tryAt(p.x + sx, p.y + sy) && (to = tryAt(p.x + sx + vx * dist * 0.5, p.y + sy + vy * dist * 0.5))) break;
        }
      }
    }
    if (!to) return 0;
    const d = Math.hypot(to.x - p.x, to.y - p.y);
    a.pos = to;
    return d;
  }

  /** Facing from a movement direction (mostly sideways when walking diagonally, like before). */
  private faceToward(a: Avatar, vx: number, vy: number): void {
    if (!vx && !vy) return;
    if (Math.abs(vx) >= Math.abs(vy) * 0.7) { a.facing = "side"; a.flip = vx < 0; } else a.facing = vy < 0 ? "up" : "down";
  }

  /** Frame and bob for this moment (walk frames by distance walked), sprite at the feet. */
  private placeAvatar(a: Avatar, now: number, moved: number): void {
    let bob = 0;
    const artPx = a.av ? a.av.image.scaleY : 1;
    if (moved > 0) {
      a.dist += moved;
      a.restSince = now;
      if (a.av) {
        const walk = a.facing === "up" ? "walkUp" : a.facing === "down" ? "walkDown" : "walkSide";
        // a step = one cell of distance; frames: [stepA, pass, stepB, pass] - contact frame in the first half of a
        // step, passing frame (up 1 px) after
        const stride = CELL, k = a.dist / stride, foot = Math.floor(k) % 2, half = k % 1 < 0.5 ? 0 : 1;
        a.av.showFrame(walk, foot * 2 + half);
        if (half) bob = -artPx;
      }
    } else if (a.av && now - a.restSince > 90) {
      const idle = a.facing === "up" ? "idleUp" : a.facing === "down" ? "idleDown" : "idleSide";
      a.av.showFrame(idle, 0);
    }
    if (a.av) a.av.image.setFlipX(a.facing === "side" && a.flip);
    a.sprite.setPosition(Math.round(a.pos.x), Math.round(a.pos.y + bob)).setDepth(a.pos.y);
    if (a === this.me) this.follow?.setPosition(a.pos.x, a.pos.y);
  }

  /** My walking for this frame: keys (8 directions) or the tapped path. Returns the distance moved. */
  private walkMe(a: Avatar, dt: number): number {
    const k = this.keys, blocked = !!(this.panel || this.chatInput);
    const hx = blocked ? 0 : k.LEFT?.isDown || k.A?.isDown ? -1 : k.RIGHT?.isDown || k.D?.isDown ? 1 : 0;
    const hy = blocked ? 0 : k.UP?.isDown || k.W?.isDown ? -1 : k.DOWN?.isDown || k.S?.isDown ? 1 : 0;
    let vx = 0, vy = 0;
    if (hx || hy) {
      this.path = [];
      const n = Math.hypot(hx, hy); vx = hx / n; vy = hy / n;
    } else if (this.path.length && !blocked) {
      const wp = this.path[0], dx = wp.x - a.pos.x, dy = wp.y - a.pos.y, d = Math.hypot(dx, dy);
      if (d < 3) { this.path.shift(); if (!this.path.length) { a.speed = 0; return 0; } return this.walkMe(a, dt); }
      vx = dx / d; vy = dy / d;
      // slow down into the last waypoint
      if (this.path.length === 1 && d < this.speedPx * 0.08) { const dd = Math.min(d, this.speedPx * dt); return this.stepFeet(a, vx, vy, dd); }
    }
    const want = vx || vy ? this.speedPx : 0;
    a.speed += (want - a.speed) * Math.min(1, (dt * 1000) / EASE_MS);
    if (vx || vy) { a.dir = { x: vx, y: vy }; this.faceToward(a, vx, vy); }
    if (a.speed < 4) { a.speed = want ? a.speed : 0; if (!want) return 0; }
    // never step past the next waypoint: at a low frame rate a step longer than the distance overshot it, the next
    // frame turned back and overshot again, and the hero rocked on the spot for ever (e2e town, 2 browsers ~10 fps)
    let step = a.speed * dt;
    if (!(hx || hy) && this.path.length) step = Math.min(step, Math.hypot(this.path[0].x - a.pos.x, this.path[0].y - a.pos.y));
    const moved = this.stepFeet(a, a.dir.x, a.dir.y, step);
    if (!moved && (vx || vy)) a.speed = 0;
    // walked into something: stop (a frame with almost no time passing moves nothing, and is not a wall)
    if (!moved && this.path.length && a.speed * dt > 0.5) this.path = [];
    return moved;
  }

  /** Report my cell and feet: on a new cell, and once after stopping (so others see where I really stand). */
  private sendMe(now: number): void {
    const me = this.me;
    if (!me || now - this.lastSent.at < SEND_MS) return;
    const cx = Math.floor(me.pos.x / CELL), cy = Math.floor(me.pos.y / CELL);
    const newCell = cx !== this.lastSent.x || cy !== this.lastSent.y;
    const nudged = Math.hypot(me.pos.x - this.lastSent.px, me.pos.y - this.lastSent.py) > 2 && me.speed === 0;
    if (!newCell && !nudged) return;
    if (!lobbyWalkable(this.lobby.id, cx, cy)) return; // a sliver of fine ground in a cell the server does not take: report it later
    // more than one cell away (a long frame): go through a neighbour first
    const sx = this.lastSent.x < 0 ? cx : this.lastSent.x + Math.sign(cx - this.lastSent.x), sy = this.lastSent.y < 0 ? cy : this.lastSent.y + Math.sign(cy - this.lastSent.y);
    const exact = sx === cx && sy === cy;
    if (!exact && !lobbyWalkable(this.lobby.id, sx, sy)) return;
    this.net?.move(sx, sy, exact ? me.pos.x : undefined, exact ? me.pos.y : undefined);
    this.lastSent = { x: sx, y: sy, px: exact ? me.pos.x : this.lastSent.px, py: exact ? me.pos.y : this.lastSent.py, at: now };
    me.p.x = sx; me.p.y = sy;
    saveTownPos({ x: sx, y: sy, ...(exact ? { px: me.pos.x, py: me.pos.y } : {}), facing: me.facing, flip: me.flip }); // also survives a page reload
  }

  /** Others glide to their relayed feet at walking pace (a little faster when behind). */
  private glide(a: Avatar, dt: number): number {
    const t = a.target;
    if (!t) return 0;
    const dx = t.x - a.pos.x, dy = t.y - a.pos.y, d = Math.hypot(dx, dy);
    if (d < 0.5) { a.target = null; a.speed = 0; return 0; }
    const sp = this.speedPx * (d > CELL * 1.5 ? 1.35 : 1.05), step = Math.min(d, sp * dt);
    this.faceToward(a, dx, dy);
    a.pos = { x: a.pos.x + (dx / d) * step, y: a.pos.y + (dy / d) * step };
    return step;
  }

  /** A district's foreground piece in front of feet at `feet` covers this point (an opaque pixel of it). */
  private cityCovers(x: number, y: number, feet: number): boolean {
    for (const p of this.cityPieces) {
      if (p.depth <= feet || x < p.x || y < p.y || x >= p.x + p.width || y >= p.y + p.height) continue;
      const a = this.textures.getPixelAlpha(Math.floor(x - p.x), Math.floor(y - p.y), p.texture.key);
      if ((a ?? 0) > 128) return true;
    }
    return false;
  }

  /** While an object in front (tree crown, stall, fence, board...) covers part of me, a see-through copy of me is drawn on top. */
  private updateGhost(a: Avatar): void {
    const img = a.av?.image;
    if (!img) return;
    if (!img.visible) { this.ghost?.setVisible(false); return; }
    const b = img.getBounds(), feet = a.pos.y;
    let hit = 0;
    // 12 columns so a thin post (a street lamp) in front of the hero is not missed between samples
    for (let i = 0; i < 12; i++) for (let j = 0; j < 8; j++) {
      const x = b.x + b.width * (0.225 + i * 0.05), y = b.y + b.height * (0.1 + j * 0.11);
      if (this.sways.some((sl) => (sl.entry.base ?? sl.entry.y + sl.entry.h) > feet && sl.covers(x, y)) || this.shapes.some((sh) => sh.covers(x, y, feet)) || this.cityCovers(x, y, feet)) hit++;
    }
    if (hit < 3) { this.ghost?.setVisible(false); return; }
    if (!this.ghost) this.ghost = this.world(this.add.image(0, 0, img.texture.key).setDepth(5900).setAlpha(0.55));
    this.ghost.setVisible(true).setTexture(img.texture.key, img.frame.name).setOrigin(img.originX, img.originY).setScale(img.scaleX, img.scaleY).setFlipX(img.flipX).setPosition(img.x, img.y);
  }

  update(time: number, delta: number): void {
    const mc = this.cameras.main, dt = Math.min(0.05, (delta || 16) / 1000);
    if (this.glowCam) {
      this.glowCam.setZoom(mc.zoom).setScroll(mc.scrollX, mc.scrollY);
      // the glow camera draws glows only: hide everything else from it (objects added anywhere, any time)
      for (const o of this.children.list) if (!this.glowSeen.has(o)) { this.glowSeen.add(o); if (!this.glows.has(o)) this.glowCam.ignore(o); }
    }
    for (const sl of this.sways) sl.update(time / 1000);
    this.placeNudge();
    // 老墨水 turns to talk when you come close
    if (this.oldInk && this.me) {
      const near = Phaser.Math.Distance.Between(this.me.pos.x, this.me.pos.y, this.oldInk.x, this.oldInk.y) < CELL * 3;
      const f = near ? 1 : 0;
      if (Number(this.oldInk.frame.name) !== f) this.oldInk.setFrame(f);
      this.oldInk.setFlipX(near && this.me.pos.x < this.oldInk.x);
    }
    for (const a of [this.me, ...this.others.values()]) {
      if (!a) continue;
      const moved = a === this.me ? this.walkMe(a, dt) : this.glide(a, dt);
      this.placeAvatar(a, time, moved);
      // name tags and chat bubbles always on top (a roof / bush in front of you must not hide them)
      a.label.setPosition(a.sprite.x, a.sprite.y + 2).setDepth(6000 + a.sprite.depth / 1000);
      // shadow leans away from the sun (a little: the character is short)
      a.shadow?.setPosition(Math.round(a.pos.x + this.sunV[0] * 6), Math.round(a.pos.y + Math.max(0, this.sunV[1]) * 3)).setDepth(a.sprite.depth - 0.5);
      // walking into tree / house shade darkens the character a step (review 2026-12-02: "走進樹蔭也不會變暗")
      {
        const s = shadeAt(a.pos.x, a.pos.y) / 255; // 0..~0.55
        const base = a === this.me ? 0xffffff : 0xf29bb8;
        const k = 1 - Math.min(0.32, s * 0.75);
        const ch = (v: number) => Math.round(((v * k) | 0));
        const tint = (ch((base >> 16) & 255) << 16) | (ch((base >> 8) & 255) << 8) | ch(base & 255);
        if (a.sprite.tintTopLeft !== tint) a.sprite.setTint(tint);
      }
      a.bubble?.setPosition(Math.round(a.pos.x + 2), Math.round(a.pos.y - a.sprite.displayHeight * 0.62));
    }
    if (this.me) {
      this.fadeObjectsInFront(this.me);
      this.updateGhost(this.me);
      this.sendMe(time);
      this.updatePrompt();
      // tapped a place from afar: open it once we get there
      if (this.pendingSpot && this.path.length === 0 && this.me.speed === 0 && spotNear(this.me.p, this.spots)?.id === this.pendingSpot.id && !this.panel) this.openSpot(this.pendingSpot);
    }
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
    const img = this.add.image(0, 0, bt.key).setOrigin(bt.tailX / bt.w, 1).setScale(A_SCREEN_PX / this.cameras.main.zoom / bt.k);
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

  /** When the chat box last closed (an Enter that sent a message must not reopen it). */
  private chatClosedAt = -1e9;
  private closeChat: (() => void) | null = null;

  /**
   * Chat box (小黑 2026-12-04: it stayed on screen after sending; no way to leave it): a text field with Send and ✕,
   * closed by Enter (sends), Esc, ✕, or a tap anywhere on the game. Enter while an input method is still composing
   * (Chinese / Japanese) only confirms the characters.
   */
  private openChatInput(): void {
    if (this.chatInput || !this.me) return;
    this.closePanel();
    const canvas = this.game.canvas.getBoundingClientRect();
    const box = document.createElement("div");
    Object.assign(box.style, {
      position: "fixed", left: `${canvas.left + 10}px`, width: `${canvas.width - 20}px`, top: `${canvas.top + canvas.height * 0.72}px`,
      display: "flex", gap: "6px", zIndex: "10", padding: "6px", background: "#4a3123", border: "3px solid #140d08", outline: "2px solid #c89a5a", outlineOffset: "-5px",
    } as CSSStyleDeclaration);
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = CHAT.maxChars;
    input.placeholder = t("town.chatPlaceholder");
    Object.assign(input.style, { flex: "1", minWidth: "0", font: "16px system-ui, sans-serif", padding: "10px", border: "2px solid #140d08", background: "#fbf0dc", color: "#2b1d14" } as CSSStyleDeclaration);
    const mkBtn = (label: string, aria: string) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = label; b.setAttribute("aria-label", aria);
      Object.assign(b.style, { minWidth: "48px", minHeight: "44px", font: "bold 15px system-ui, sans-serif", border: "2px solid #140d08", background: "#c89a5a", color: "#2b1d14", cursor: "pointer", padding: "0 12px" } as CSSStyleDeclaration);
      return b;
    };
    const send = mkBtn(t("town.say"), t("town.say"));
    const cancel = mkBtn("✕", t("common.back"));
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      box.remove();
      this.chatInput = null;
      this.closeChat = null;
      this.chatClosedAt = this.time.now;
    };
    const submit = () => {
      const v = input.value.trim();
      const err = v ? validateChatText(v) : null;
      if (err) { this.onChatRejected(err); input.focus(); return; }
      if (v) this.net?.chat({ kind: "text", text: v });
      close();
    };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return; // still choosing characters in an input method
      if (e.key === "Escape") { e.preventDefault(); close(); }
      if (e.key === "Enter") { e.preventDefault(); submit(); }
    });
    input.addEventListener("keyup", (e) => e.stopPropagation());
    send.addEventListener("click", submit);
    cancel.addEventListener("click", close);
    box.append(input, send, cancel);
    document.body.appendChild(box);
    input.focus();
    this.chatInput = input;
    this.closeChat = close;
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
    // toolbar badge: friend requests waiting
    this.friendsBadge?.setText(this.requests.length ? "•" : "").setColor("#ff7a5c");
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
    // a tap outside the panel closes it
    blocker.on("pointerup", (p: Phaser.Input.Pointer) => { if (p.x < px || p.x > px + pw || p.y < py || p.y > py + ph) this.closePanel(); });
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
    this.goalsOverlay = null;
  }

  private toast(s: string, ms = 3500): void {
    // network callbacks can arrive after the player has left the town (scene shut down, texts destroyed)
    if (!this.scene.isActive() || !this.toastText?.active) return;
    this.toastText.setText(s);
    if (ms > 0) this.time.delayedCall(ms, () => { if (this.toastText.text === s) this.toastText.setText(""); });
  }

  private cleanup(): void {
    if (this.me) saveTownPos({ x: this.me.p.x, y: this.me.p.y, facing: this.me.facing, flip: this.me.flip });
    this.closeChat?.();
    this.chatInput = null;
    this.net?.leave();
    this.net = null;
  }
}
