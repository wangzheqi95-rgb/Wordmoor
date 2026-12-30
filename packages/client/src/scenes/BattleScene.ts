import Phaser from "phaser";
import { timeLight } from "../art/timeLight";
import { goHome } from "../flow";
import { music } from "../music";
import { defaultAvatar } from "../avatar/defaults";
import { AvatarRenderer, AvatarSprite } from "../avatar/render";
import { baseId, BLANK, BOSSES, FOG_TIER_LEVELS, FOG_TIER_TIME_CUT_MS, FOG_TIER_TINT, fogTierOf, CARDS, MONSTER_KEYS, type Cefr, type LearningLang, type StageSpec, DEFAULT_BATTLE_CONFIG, IDK_CHOICE, type BattleEndMsg, type Card, type CardUsedMsg, type CounterResultMsg, type MatchStartMsg, type RoundResult, type RoundResultMsg, type RoundStartMsg } from "@lingo/shared";
import { UI } from "../art/palette";
import { queueBackground, queueMonsters } from "../art/lazy";
import { BANK } from "../bank";
import { chapterById, chapterWords, findStage, tierStageWords } from "../adventure";
import type { BattleDriver, DriverStatus } from "../battle/driver";
import { LocalDriver } from "../battle/localDriver";
import { t } from "../i18n";
import { OnlineDriver } from "../net/onlineDriver";
import { motionOK, state } from "../state";
import { sound } from "../sound";
import { canSpeak, speak, speakAlways } from "../speech";
import { bubbleTexture } from "../art/bubble";
import { button, drawFrame, fitSprite, isPortrait, panel, text, type Button } from "../ui";

const SPRITE_BOX = 128;
/** The player is "closer to the camera": drawn bigger than the opponent. */
const YOU_BOX = 192;
const BG_KEY = "bg_battle_moor";
/** Art direction C battle field (Google Flow, 1200x896): drawn 1:1, a crop chosen per orientation. */
const MEADOW_KEY = "bg_battle_meadow";
/** Adventure fields by stage (C art): market stages and the boss gate; everything else plays on the meadow. */
const FIELD_BY_STAGE: Record<string, string> = {
  "1-1": "bg_battle_market", "1-5": "bg_battle_market",
  // chapter 2 (12/29 art, supervision's pairing): campus for the bird, chalk, satchel and bell; the library for the eraser and abacus
  "2-1": "bg_battle_schoolyard", "2-2": "bg_battle_schoolyard", "2-3": "bg_battle_schoolyard", "2-4": "bg_battle_library", "2-5": "bg_battle_library", "2-6": "bg_battle_schoolyard",
  // chapter 3 (12/30 art, supervision's pairing): the platform for the moth, wallet and lamp; the rail bridge for the map, turtle and snail
  "3-1": "bg_battle_platform", "3-2": "bg_battle_bridge", "3-3": "bg_battle_bridge", "3-4": "bg_battle_platform", "3-5": "bg_battle_platform", "3-6": "bg_battle_bridge",
  // chapter 4 (12/30 art, supervision's pairing): the drying balcony for the sunflower, fox and drum; the tower stairs for the cloud, rabbit and owl
  "4-1": "bg_battle_stairs", "4-2": "bg_battle_balcony", "4-3": "bg_battle_stairs", "4-4": "bg_battle_balcony", "4-5": "bg_battle_balcony", "4-6": "bg_battle_stairs",
  // chapter 5 (12/30 art, supervision's pairing): the pier for the crab, gull and bottle; the seahorse ranch for the fluff pack, tug and rancher
  "5-1": "bg_battle_pier", "5-2": "bg_battle_pier", "5-3": "bg_battle_ranch", "5-4": "bg_battle_ranch", "5-5": "bg_battle_pier", "5-6": "bg_battle_ranch",
  // chapter 6 (12/30 art, supervision's pairing): the spring pool for the frog, turtle and crane; the herb street for the sprite, mummy and bee
  "6-1": "bg_battle_pool", "6-2": "bg_battle_herbstreet", "6-3": "bg_battle_herbstreet", "6-4": "bg_battle_pool", "6-5": "bg_battle_herbstreet", "6-6": "bg_battle_pool",
};
/** Boss field per chapter (the gate for chapter 1 and the menu's boss button). */
const BOSS_FIELD_BY_CHAPTER: Record<string, string> = { ch1: "bg_battle_gate", ch2: "bg_battle_clocktower", ch3: "bg_battle_hall", ch4: "bg_battle_roof", ch5: "bg_battle_deck", ch6: "bg_battle_shrine" };
const BOSS_FIELD = "bg_battle_gate";
/** Move the monster sideways on a field (screen px, landscape / portrait): the clock tower's bell stands behind the boss spot. */
const FIELD_OPP_DX: Record<string, [number, number]> = { bg_battle_clocktower: [-70, -24], bg_battle_stairs: [-90, -40], bg_battle_deck: [-70, -24] };
/** Where each field picture is cut (1:1): landscape band top, portrait band bottom; feet land on its road. */
const FIELD_CROP: Record<string, { top: number; bottom: number }> = {
  bg_battle_meadow: { top: 360, bottom: 728 },
  bg_battle_market: { top: 500, bottom: 840 },
  bg_battle_gate: { top: 380, bottom: 800 },
  bg_battle_schoolyard: { top: 340, bottom: 880 },
  bg_battle_library: { top: 360, bottom: 880 },
  bg_battle_clocktower: { top: 260, bottom: 880 },
  bg_battle_platform: { top: 340, bottom: 880 },
  bg_battle_bridge: { top: 340, bottom: 880 },
  bg_battle_hall: { top: 300, bottom: 880 },
  bg_battle_station: { top: 420, bottom: 880 },
  bg_battle_street: { top: 420, bottom: 880 },
  bg_battle_balcony: { top: 340, bottom: 880 },
  bg_battle_stairs: { top: 340, bottom: 880 },
  bg_battle_roof: { top: 300, bottom: 880 },
  bg_battle_pier: { top: 340, bottom: 880 },
  bg_battle_ranch: { top: 340, bottom: 880 },
  bg_battle_deck: { top: 300, bottom: 880 },
  bg_battle_pool: { top: 340, bottom: 880 },
  bg_battle_herbstreet: { top: 340, bottom: 880 },
  bg_battle_shrine: { top: 300, bottom: 880 },
  bg_battle_hill: { top: 420, bottom: 880 },
  bg_battle_snowfield: { top: 420, bottom: 880 },
  bg_battle_skytop: { top: 420, bottom: 880 },
};
/** Style A hero: pose per battle state (the sheet's side poses face right, towards the monster). */
/**
 * Battle composition (play-test item 6, 2026-11-29): the hero stands bottom-left with its back to the camera, big
 * and close (legs behind the question box); the monster stands top-right on an oval platform, further away. Until the
 * back-view battle art (docs/character-audit.md §3) arrives, the town sheet's back poses stand in.
 */
const A_POSE = { idle: "backStand", attack: "backWalkA", hurt: "backWalkB", victory: "backStand" } as const;
/** Style A hero scale: whole number so the pixels stay square (44 px frames -> 220 px, the hero ~145 px tall). */
// x3 keeps the hero's pixels close to the field art's (~3-4 screen px each; art standard: at most 1.5x apart)
const A_SCALE = 3;
/** How far the hero's feet sit below the top of the question box (the box covers the legs: closer to the camera). */
const HERO_SINK = 18;
/** Frame index per pose in battle character strips (see packages/tools/src/importStyleA.ts). */
const POSE = { idle: 0, attack: 1, hurt: 2, victory: 3 } as const;
/** Monster strips: frame 3 is the awake look shown when the player wins (art line 2026-12; ch1 monsters). */
const AWAKE_FRAME = 3;
type Pose = keyof typeof POSE;

/** Switch pose if the texture is a multi-frame strip; single-frame art (placeholders, monsters) is unchanged. */
function setPose(img: Phaser.GameObjects.Image, pose: Pose): void {
  const a = img.getData("aPoses") as Record<Pose, string> | undefined;
  if (a) { img.setTexture(a[pose]); return; }
  const tex = img.texture;
  if (tex.frameTotal > POSE[pose] + 1) img.setFrame(POSE[pose]);
}

interface Layout {
  oppInfo: [number, number]; youInfo: [number, number]; infoW: number;
  oppSprite: [number, number]; youSprite: [number, number];
  /** C field: the monster's feet y range [nearest-to-horizon, lowest]; a tall monster stands lower so it fits. */
  oppFeet?: [number, number];
  promptY: number; promptH: number;
  options: { x: number; y: number; w: number; h: number }[];
}

class HpBar {
  private g: Phaser.GameObjects.Graphics;
  private label: Phaser.GameObjects.Text;
  private shown: number;
  constructor(private scene: Phaser.Scene, private x: number, private y: number, private w: number, private max: number) {
    this.g = scene.add.graphics();
    this.label = text(scene, x + w + 8, y - 2, "", 12, { color: UI.textDim });
    this.shown = max;
    this.draw(max);
  }
  destroy(): void { this.g.destroy(); this.label.destroy(); }
  set(hp: number): void {
    this.scene.tweens.addCounter({
      from: this.shown, to: hp, duration: 500, ease: "Quad.easeOut",
      onUpdate: (tw) => this.draw(tw.getValue() ?? hp),
    });
    this.shown = hp;
  }
  private draw(hp: number): void {
    const r = Math.max(0, hp) / this.max;
    const color = r > 0.5 ? UI.hpHigh : r > 0.2 ? UI.hpMid : UI.hpLow;
    this.g.clear();
    this.g.fillStyle(UI.bg, 1).fillRect(this.x - 2, this.y - 2, this.w + 4, 14);
    this.g.fillStyle(UI.panelLight, 1).fillRect(this.x, this.y, this.w, 10);
    this.g.fillStyle(color, 1).fillRect(this.x, this.y, Math.round(this.w * r), 10);
    this.label.setText(`HP ${Math.max(0, Math.round(hp))}/${this.max}`);
  }
}

/** D battle hero height on screen (game px); the body is ~79% of its frame. */
const D_BATTLE_H = 150;
/** Style A drawn back-view battle strip: frame size and the feet centre inside each frame. */
const HERO_A = { w: 72, h: 76, fx: 32, fy: 73 } as const;
const HERO_A_FRAMES = ["idle", "attack", "dodge", "hurt", "victory"] as const;
/** Texture of one frame of the A battle strip (cut from hero_backA, cached). */
function heroAFrame(scene: Phaser.Scene, i: number): string {
  const key = `heroA_${i}`;
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement("canvas");
  canvas.width = HERO_A.w; canvas.height = HERO_A.h;
  const c = canvas.getContext("2d")!;
  c.imageSmoothingEnabled = false;
  c.drawImage(scene.textures.get("hero_backA").getSourceImage() as HTMLImageElement, i * HERO_A.w, 0, HERO_A.w, HERO_A.h, 0, 0, HERO_A.w, HERO_A.h);
  scene.textures.addCanvas(key, canvas);
  return key;
}

/** Texture of one D battle pose (cut from the avd_battle sheet, cached). */
function dBattlePose(scene: Phaser.Scene, pose: string): string {
  const key = `avdb_${pose}`;
  if (scene.textures.exists(key)) return key;
  const d = (scene.registry.get("avatarD") as { battle: { frameW: number; frameH: number; poses: string[] } }).battle;
  const canvas = document.createElement("canvas");
  canvas.width = d.frameW; canvas.height = d.frameH;
  const c = canvas.getContext("2d")!;
  c.imageSmoothingEnabled = false;
  c.drawImage(scene.textures.get("avd_battle").getSourceImage() as HTMLImageElement, Math.max(0, d.poses.indexOf(pose)) * d.frameW, 0, d.frameW, d.frameH, 0, 0, d.frameW, d.frameH);
  scene.textures.addCanvas(key, canvas);
  return key;
}

/** Oval battle platform (Pokemon-like stage under the monster): pixel ellipse, rim + earth top + light inner ring. */
function platformTexture(scene: Phaser.Scene, w: number): string {
  const key = `fx_platform_${w}`;
  if (scene.textures.exists(key)) return key;
  const h = Math.max(20, Math.round(w * 0.26)), rimH = Math.max(4, Math.round(h * 0.22));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h + rimH;
  const c = canvas.getContext("2d")!;
  const oval = (cy: number, rx: number, ry: number, color: string) => {
    c.fillStyle = color;
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / rx, dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) c.fillRect(x, y, 1, 1);
    }
  };
  oval(h / 2 + rimH, w / 2, h / 2, "#6b4a2e");            // side / rim (thickness = perspective)
  oval(h / 2, w / 2, h / 2, "#3a2418");                   // outline of the top
  oval(h / 2, w / 2 - 2, h / 2 - 2, "#c9a26a");           // earth top
  oval(h / 2 - 1, w / 2 - 10, h / 2 - 6, "#d8b67e");      // lighter middle
  oval(h / 2 + 1, w * 0.18, h * 0.12, "#b88f5a");         // worn spot where it stands
  scene.textures.addCanvas(key, canvas);
  return key;
}

export class BattleScene extends Phaser.Scene {
  private driver: BattleDriver | null = null;
  private mode: "ai" | "online" | "friendly" | "boss" | "stage" = "ai";
  /** Adventure: the stage being played, or the chapter whose boss this is. */
  private stageId: string | null = null;
  private chapterId: string | null = null;
  private reservation: unknown = null;
  private focusReview = false;
  private L!: Layout;
  private overlay: Phaser.GameObjects.Container | null = null;
  private match: MatchStartMsg | null = null;
  private youSprite!: Phaser.GameObjects.Image;
  private oppSprite!: Phaser.GameObjects.Image;
  private youHp!: HpBar;
  private oppHp!: HpBar;
  private oppName!: Phaser.GameObjects.Text;
  private youName!: Phaser.GameObjects.Text;
  private roundText!: Phaser.GameObjects.Text;
  private lemma!: Phaser.GameObjects.Text;
  private reading!: Phaser.GameObjects.Text;
  /** Boss battles: phase and shield, under the boss's name plate. */
  private bossText: Phaser.GameObjects.Text | null = null;
  /** A listening question is open (tap the prompt to hear it again). */
  private listening = false;
  private message!: Phaser.GameObjects.Text;
  private timerBar!: Phaser.GameObjects.Graphics;
  private timerTween: Phaser.Tweens.Tween | null = null;
  private buttons: Button[] = [];
  private idkButton?: Button;
  /** Card buttons (shield / strike / remove), each usable once per match. */
  private cardButtons = new Map<Card, Button>();
  private usedCards = new Set<Card>();
  private cardThisRound = false;
  /** The open round's question (for the reveal line and pronunciation). */
  private question: RoundStartMsg["question"] | null = null;
  private round = 0;
  private answered = true;
  private chosen: number | null = null;

  constructor() { super("Battle"); }

  /** Adventure rules (pve.ts): stages and chapter bosses - only the hero answers, monsters strike back, dodge QTE. */
  private get pve(): boolean { return this.mode === "stage" || this.mode === "boss"; }
  /** The open dodge window: round, when it closes, and the ring drawn around the hero. */
  private qte: { round: number; until: number; ring: Phaser.GameObjects.Graphics; label: Phaser.GameObjects.Text; done: boolean } | null = null;

  /** Only this battle's field picture and monster (art/lazy.ts); the meadow and the stone golem are the fallbacks. */
  preload(): void {
    const found = this.stageId ? findStage(this.stageId) : null;
    const chapter = found?.chapter ?? (this.chapterId ? chapterById(this.chapterId) : undefined);
    queueBackground(this, this.mode === "boss" ? (this.chapterId && BOSS_FIELD_BY_CHAPTER[baseId(this.chapterId)]) || BOSS_FIELD : this.stageId ? FIELD_BY_STAGE[baseId(this.stageId)] : undefined);
    queueBackground(this, MEADOW_KEY);
    const monsters = this.mode === "boss" ? [BOSSES[chapter?.boss ?? "gatekeeper"]?.sprite]
      : found ? [found.stage.monster]
      : [...MONSTER_KEYS]; // practice and online battles pick one of the classic monsters
    queueMonsters(this, [...monsters, "stoneGolem"]);
  }

  init(data: { mode?: "ai" | "online" | "friendly" | "boss" | "stage"; reservation?: unknown; focusReview?: boolean; stageId?: string; chapterId?: string }): void {
    this.stageId = data.stageId ?? null;
    this.chapterId = data.chapterId ?? null;
    this.mode = data.mode ?? "ai";
    this.focusReview = !!data.focusReview;
    this.reservation = data.reservation ?? null;
    this.match = null;
    this.round = 0;
    this.ended = false;
    this.answered = true;
    this.chosen = null;
    this.buttons = [];
    this.overlay = null;
  }

  /** The player's own little character in the question panel: cheers, slumps, scratches its head. */
  private buddy?: AvatarSprite;

  create(): void {
    music.play(this.mode === "boss" ? "boss" : "battle");
    this.L = this.layout();
    { const dx = FIELD_OPP_DX[this.field()]; if (dx) this.L.oppSprite = [this.L.oppSprite[0] + dx[isPortrait(this) ? 1 : 0], this.L.oppSprite[1]]; }
    this.platform = null;
    // light by the real time of day on the field, the fighters and the platform (panels stay as they are)
    this.light = timeLight(this, "battle", null);
    this.drawField();
    this.drawHud();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.driver?.dispose(); this.driver = null; });
    this.input.keyboard?.on("keydown", (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (e.key === " " && this.qte) { this.tryDodge(); return; }
      if (n >= 1 && n <= 4) this.choose(n - 1);
      else if (e.key === "0" || e.key === "?") this.choose(IDK_CHOICE);
      else { const k = "qwe".indexOf(e.key.toLowerCase()); if (k >= 0) this.playCard(CARDS[k]); }
    });

    const lang = state.learning!;
    const band = state.bands[lang] ?? "A1";
    this.driver = this.mode === "ai" || this.mode === "boss" || this.mode === "stage"
      ? new LocalDriver(BANK, lang, state.native, band, this.focusReview, this.mode === "boss" ? BOSSES[(this.chapterId ? chapterById(this.chapterId)?.boss : undefined) ?? "gatekeeper"] : undefined, this.adventureWords(lang))
      : new OnlineDriver(lang, state.native, band, this.mode === "friendly" ? this.reservation : undefined);
    this.driver.start({
      status: (s) => this.onStatus(s),
      matchStart: (m) => this.onMatchStart(m),
      roundStart: (m) => this.onRoundStart(m),
      roundResult: (m) => this.onRoundResult(m),
      battleEnd: (m) => this.onBattleEnd(m),
      opponentStatus: (m) => this.say(t(m.connected ? "battle.oppBack" : "battle.oppLeft"), UI.textDim),
      cardUsed: (m) => this.onCardUsed(m),
      counterResult: (m) => this.onCounterResult(m),
    });
    // tap anywhere during the dodge window = dodge (touch screens)
    this.input.on("pointerdown", () => { if (this.qte) this.tryDodge(); });
  }

  /** Adventure: the stage's monster and words, or (chapter boss) the chapter's words. */
  private adventureWords(lang: LearningLang): { spec?: StageSpec; wordIds: string[]; newIds: string[]; ownIds?: string[]; levels: Cefr[]; timeCutMs?: number } | undefined {
    const found = this.stageId ? findStage(this.stageId) : null;
    const chapter = found?.chapter ?? (this.chapterId ? chapterById(this.chapterId) : undefined);
    if (!chapter) return undefined;
    // deeper fog: the tier's own words (and harder filler levels); falls back to the chapter's words if the table is missing
    const tier = fogTierOf(this.stageId ?? this.chapterId ?? "");
    const tw = tier > 0 ? tierStageWords(chapter, found ? found.index : -1, tier, lang) : null;
    if (tw && tw.own.length) {
      return {
        ...(found ? { spec: found.stage } : {}),
        wordIds: [...tw.own, ...tw.pool].map((e) => e.id),
        newIds: found && found.index < 4 ? tw.own.map((e) => e.id) : [],
        ownIds: tw.own.map((e) => e.id),
        levels: FOG_TIER_LEVELS[tier] ?? chapter.levels,
        timeCutMs: FOG_TIER_TIME_CUT_MS[tier] ?? 0,
      };
    }
    const words = chapterWords(chapter, lang);
    return {
      ...(found ? { spec: found.stage } : {}),
      wordIds: words.map((e) => e.id),
      newIds: (found?.stage.newWords ?? []).map((i) => words[i]?.id).filter((x): x is string => !!x),
      // the monster's own words: most questions (and what the hero shouts)
      ownIds: (found?.stage.ownWords ?? found?.stage.newWords ?? []).map((i) => words[i]?.id).filter((x): x is string => !!x),
      levels: chapter.levels,
    };
  }

  private layout(): Layout {
    const W = this.scale.width, H = this.scale.height;
    if (isPortrait(this)) {
      const ow = W - 40, oh = 64, top = H - 4 * (oh + 14) - 20;
      const promptH = 100, promptY = top - promptH - 30; // field fills whatever height is left
      const field = this.textures.exists(this.field());
      return {
        // C field: rival's plate top-left (the monster is top-right), yours right above the question box (hero bottom-left)
        oppInfo: field ? [20, 20] : [W - 300, 20], youInfo: field ? [W - 300, promptY - 72] : [20, Math.round(promptY * 0.72) - 150], infoW: 280,
        oppSprite: [W * 0.7, Math.round(promptY * 0.36)],
        youSprite: field ? [Math.round(W * 0.26), promptY + HERO_SINK] : [W * 0.28, Math.round(promptY * 0.72)],
        // feet on the road further back (review 2026-12-04: higher up, the platform floated over the roofs)
        oppFeet: [Math.round(promptY * 0.7), Math.round(promptY * 0.78)],
        promptY, promptH,
        options: [0, 1, 2, 3].map((i) => ({ x: W / 2, y: top + i * (oh + 14) + oh / 2, w: ow, h: oh })),
      };
    }
    const ow = 440, oh = 52;
    const field = 292;
    const bg = this.textures.exists(BG_KEY);
    if (this.textures.exists(this.field())) {
      // C field: monster top-right (further away, on a platform), its plate top-left; hero bottom-left with its back to
      // us, its plate between the two just above the question box
      const hx = Math.round(W * 0.2);
      return {
        oppInfo: [24, 20], youInfo: [hx + 120, 302 - 70], infoW: 280,
        oppSprite: [Math.round(W * 0.76), 200], youSprite: [hx, 302 + HERO_SINK], oppFeet: [200, 262],
        promptY: 302, promptH: 82,
        options: [0, 1, 2, 3].map((i) => ({
          x: W / 2 + (i % 2 === 0 ? -(ow / 2 + 10) : ow / 2 + 10), y: 432 + Math.floor(i / 2) * (oh + 16), w: ow, h: oh,
        })),
      };
    }
    return {
      // each name plate next to its own fighter: the rival's under the monster (right), yours above your hero (left)
      oppInfo: [W - 324, 200], youInfo: [24, 20], infoW: 300,
      // With the moor background: opponent on the upper-right plateau, player on the lower-left ledge.
      oppSprite: bg ? [W * 0.8, Math.round(field * 0.45) - SPRITE_BOX / 2] : [W * 0.72, 118],
      youSprite: bg ? [W * 0.2, Math.round(field * 0.94) - YOU_BOX / 2] : [W * 0.24, 236],
      promptY: 302, promptH: 82,
      options: [0, 1, 2, 3].map((i) => ({
        x: W / 2 + (i % 2 === 0 ? -(ow / 2 + 10) : ow / 2 + 10), y: 432 + Math.floor(i / 2) * (oh + 16), w: ow, h: oh,
      })),
    };
  }

  /** The battle field picture: the stage's (or the boss gate), else the meadow. */
  private field(): string {
    const want = this.mode === "boss" ? (this.chapterId && BOSS_FIELD_BY_CHAPTER[baseId(this.chapterId)]) || BOSS_FIELD : this.stageId ? FIELD_BY_STAGE[baseId(this.stageId)] : undefined;
    return want && this.textures.exists(want) ? want : MEADOW_KEY;
  }

  /** Where the hero's feet go: on the road of the C meadow, else under the old layout's centre point. */
  private heroFeetY(): number {
    if (!this.textures.exists(this.field())) return this.L.youSprite[1] + YOU_BOX / 2;
    // style A (x3, smaller): lift it so head to waist show above the question box, legs behind it (art review 2026-12-04)
    // desktop (supervision 12/04): feet just above the question box, clear of the plates and the stalls
    if (AvatarRenderer.useA(this) && !isPortrait(this)) return this.L.promptY - 8;
    if (AvatarRenderer.useA(this)) return this.L.youSprite[1] - Math.round(this.youSprite.displayHeight * 0.3);
    return this.L.youSprite[1];
  }

  private drawField(): void {
    const W = this.scale.width;
    const groundY = this.L.promptY - 10;
    const fieldKey = this.field();
    if (this.textures.exists(fieldKey)) {
      // 1:1, no resampling: landscape shows the road band (signpost, river, fence); portrait is tall
      // enough to keep the village on the horizon with the road at the bottom.
      const src = this.textures.get(fieldKey).getSourceImage() as HTMLImageElement;
      const fw = Math.min(W, src.width), fh = Math.min(groundY + 10, src.height);
      const x0 = isPortrait(this) ? Math.round((src.width - fw) / 2) : 0;
      const crop = FIELD_CROP[fieldKey] ?? FIELD_CROP.bg_battle_meadow;
      const y0 = Math.min(src.height - fh, isPortrait(this) ? Math.max(0, crop.bottom - fh) : crop.top);
      const field = this.add.image(Math.round((W - fw) / 2), 0, fieldKey).setOrigin(0).setCrop(x0, y0, fw, fh).setPosition(Math.round((W - fw) / 2) - x0, -y0);
      this.light?.add(field);
      return;
    }
    if (this.textures.exists(BG_KEY)) {
      // Cover the field area with the background (integer-ish nearest scaling, anchored to the bottom).
      const img = this.add.image(W / 2, groundY, BG_KEY).setOrigin(0.5, 1);
      img.setScale(Math.max(W / img.width, groundY / img.height));
      if (isPortrait(this)) {
        // Portrait crops most of the scene horizontally: keep small ground patches under the fighters.
        const g = this.add.graphics();
        const [ox, oy] = this.L.oppSprite, [yx, yy] = this.L.youSprite;
        g.fillStyle(0x4f7a3a, 0.9).fillEllipse(ox, oy + 58, 190, 34);
        g.fillStyle(0x4f7a3a, 0.9).fillEllipse(yx, yy + 58, 210, 38);
      }
      return;
    }
    const g = this.add.graphics();
    const bands = [0xa6dcef, 0x9ccfe6, 0x8fc2dd];
    bands.forEach((c, i) => g.fillStyle(c, 1).fillRect(0, (groundY * i) / 3, W, groundY / 3 + 1));
    g.fillStyle(0x4f7a3a, 1).fillRect(0, groundY * 0.55, W, groundY * 0.45);
    g.fillStyle(0x8cb33f, 1).fillRect(0, groundY * 0.55, W, 4);
    // two dirt clearings for the combatants
    const [ox, oy] = this.L.oppSprite, [yx, yy] = this.L.youSprite;
    g.fillStyle(0xd9a878, 1).fillEllipse(ox, oy + 58, 200, 40);
    g.fillStyle(0xa4714a, 1).fillEllipse(ox, oy + 62, 180, 24);
    g.fillStyle(0xd9a878, 1).fillEllipse(yx, yy + 58, 220, 44);
    g.fillStyle(0xa4714a, 1).fillEllipse(yx, yy + 62, 200, 26);
    // a few pixel trees in the back
    for (let x = 30; x < W; x += 150) {
      g.fillStyle(0x3e2a1f, 1).fillRect(x + 10, groundY * 0.55 - 18, 6, 18);
      g.fillStyle(0x2c4a2e, 1).fillRect(x, groundY * 0.55 - 42, 26, 26);
    }
  }

  private drawHud(): void {
    const W = this.scale.width;
    const L = this.L;
    this.oppSprite = this.add.image(L.oppSprite[0], L.oppSprite[1], "mossling").setVisible(false);
    this.youSprite = this.add.image(L.youSprite[0], L.youSprite[1], "hero").setVisible(false);

    panel(this, L.oppInfo[0], L.oppInfo[1], L.infoW, 58);
    this.oppName = text(this, L.oppInfo[0] + 12, L.oppInfo[1] + 8, "", 18, { bold: true });
    this.oppHp = new HpBar(this, L.oppInfo[0] + 12, L.oppInfo[1] + 36, L.infoW - 118, DEFAULT_BATTLE_CONFIG.maxHp);
    this.bossText = this.mode === "boss" ? text(this, L.oppInfo[0] + 4, L.oppInfo[1] + 64, "", 14, { color: "#f29bb8", bold: true }).setStroke("#1a1423", 4) : null;

    panel(this, L.youInfo[0], L.youInfo[1], L.infoW, 58);
    this.youName = text(this, L.youInfo[0] + 12, L.youInfo[1] + 8, "", 18, { bold: true });
    this.youHp = new HpBar(this, L.youInfo[0] + 12, L.youInfo[1] + 36, L.infoW - 118, DEFAULT_BATTLE_CONFIG.maxHp);

    panel(this, 20, L.promptY, W - 40, L.promptH);
    // style A when loaded (whole-number scale so it stays sharp), else the layered set
    const styleA = AvatarRenderer.useA(this);
    // portrait: x2 at the left edge (long words need the centre); landscape: x2/x3 clear of the round label
    const bs = styleA ? (isPortrait(this) ? 2 : Math.max(2, Math.floor((L.promptH - 8) / 30))) : Math.max(2, Math.floor((L.promptH - 8) / 32));
    const bx = styleA ? (isPortrait(this) ? 62 : 165) : 34 + 12 * bs;
    // D hero (2026-11-29): the small portrait matches the battle hero; its reactions (cheer, slump) are not drawn yet
    // 小黑 2026-12-04 (art review): the battle hero and this portrait use style A until A's back view is drawn
    this.buddy = AvatarRenderer.styleD(this) && !styleA
      ? new AvatarSprite(this, new AvatarRenderer(this, "d"), state.avatar ?? defaultAvatar(), bx, L.promptY + L.promptH - 2, (L.promptH - 14) / (AvatarRenderer.dFrame(this).h * 0.8), "battle")
      : new AvatarSprite(this, new AvatarRenderer(this, styleA ? "a" : 1), state.avatar ?? defaultAvatar(), bx, L.promptY + L.promptH - 4, bs, "battle");
    this.roundText = text(this, 32, L.promptY + 6, "", 14, { color: UI.textDim });
    this.lemma = text(this, W / 2, L.promptY + L.promptH * 0.42, "", 34, { origin: 0.5, bold: true, align: "center" });
    this.lemma.setInteractive({ useHandCursor: true }).on("pointerdown", () => {
      if (this.listening && !this.answered && this.question) speakAlways(this.question.lemma, state.learning!);
    });
    this.reading = text(this, W / 2, L.promptY + L.promptH * 0.78, "", 16, { origin: 0.5, color: UI.textDim });
    this.message = text(this, W - 32, L.promptY + 6, "", 16, { origin: [1, 0], color: UI.accentText });
    this.timerBar = this.add.graphics();

    // "I don't know": cheap (−1 HP), honest, and the word goes to the review list
    const portrait = isPortrait(this);
    this.idkButton = button(this, W - 24 - (portrait ? 64 : 78), L.promptY + L.promptH * 0.56, portrait ? 112 : 136, 34, t("battle.idk"), () => this.choose(IDK_CHOICE), 15);
    this.idkButton.setEnabled(false);
    // cards: a small row at the bottom right of the field (Q / W / E), each once per match
    CARDS.forEach((card, i) => {
      const cw = portrait ? 104 : 96;
      // landscape: centred under the field (clear of the HP panels); portrait: right-aligned
      // (centred unless that row would run into your HP plate: then it starts right of the plate, 2026-12-03)
      const rowY0 = L.promptY - 24, plateHit = rowY0 + 16 > L.youInfo[1] && rowY0 - 16 < L.youInfo[1] + 58 + 4;
      // phone: the row goes just above your plate instead
      const rowY = portrait && plateHit ? L.youInfo[1] - 26 : rowY0;
      const centred = W / 2 + (i - 1) * (cw + 8), leftEdge = W / 2 - 1.5 * cw - 8;
      const x = portrait ? W - 24 - cw / 2 - (CARDS.length - 1 - i) * (cw + 8)
        : plateHit && leftEdge < L.youInfo[0] + L.infoW + 8 ? L.youInfo[0] + L.infoW + 18 + cw / 2 + i * (cw + 8) : centred;
      const b = button(this, x, rowY, cw, 32, `${t(`card.${card}` as never)} ${"QWE"[i]}`, () => this.playCard(card), 14);
      b.setEnabled(false);
      if (this.pve) b.container.setVisible(false); // adventure rules: no cards (speed is the power)
      this.cardButtons.set(card, b);
    });
    L.options.forEach((o, i) => {
      const b = button(this, o.x, o.y, o.w, o.h, "", () => this.choose(i), 20);
      b.setEnabled(false);
      this.buttons.push(b);
    });
  }

  private onStatus(s: DriverStatus): void {
    const W = this.scale.width, H = this.scale.height;
    this.overlay?.destroy();
    const g = this.add.graphics();
    g.fillStyle(UI.bg, 0.85).fillRect(0, 0, W, H);
    drawFrame(g, W / 2 - 220, H / 2 - 90, 440, 180, UI.panel);
    const msg = s.kind === "connecting" ? t("battle.connecting")
      : s.kind === "searching" ? `${t("battle.searching")}  ${t("battle.waited", { s: Math.floor(s.waitedMs / 1000) })}`
      : s.message;
    const tx = text(this, W / 2, H / 2 - 30, msg, 20, { origin: 0.5, wrap: 400, align: "center" });
    const b = button(this, W / 2, H / 2 + 45, 200, 44, s.kind === "error" ? t("common.back") : t("battle.cancel"), () => goHome(this), 18);
    this.overlay = this.add.container(0, 0, [g, tx, b.container]).setDepth(100);
  }

  private displayName(c: MatchStartMsg["opponent"]): string {
    // Bots carry an i18n key (e.g. "monster.mossling") so every player sees it in their own language.
    return c.isBot ? t(c.name as never) : c.name;
  }

  private onMatchStart(m: MatchStartMsg): void {
    const resuming = !!m.resume && !!this.match;
    this.match = m;
    this.overlay?.destroy();
    this.overlay = null;
    const cm = `cm_${m.opponent.sprite}`;
    if (this.textures.exists(cm)) {
      // C monster strip (idle / attack / hurt), drawn 1:1 (crisp) with its feet on its platform
      this.oppSprite.setTexture(cm, 0).setOrigin(0.5, 1).setScale(1).setVisible(true);
      this.placeMonster();
    } else if (this.textures.exists("cm_stoneGolem") && !this.textures.exists(m.opponent.sprite)) {
      // art not made yet (e.g. a new boss): a C monster stands in
      this.oppSprite.setTexture("cm_stoneGolem", 0).setOrigin(0.5, 1).setScale(1).setVisible(true);
      this.placeMonster();
    } else fitSprite(this.oppSprite.setTexture(this.textures.exists(m.opponent.sprite) ? m.opponent.sprite : "stoneGolem"), SPRITE_BOX).setVisible(true);
    if (this.textures.exists("avd_battle") && !AvatarRenderer.useA(this)) {
      // D back-view battle hero (2026-11-29): idle / attack / dodge / hurt / victory, ~150 px tall, bottom-left
      const poses = { idle: dBattlePose(this, "idle"), attack: dBattlePose(this, "attack"), hurt: dBattlePose(this, "hurt"), victory: dBattlePose(this, "victory"), dodge: dBattlePose(this, "dodge") };
      const fh = (this.registry.get("avatarD") as { battle?: { frameH: number } } | undefined)?.battle?.frameH ?? 115;
      this.youSprite.setData("aPoses", poses).setTexture(poses.idle).setOrigin(0.5, 1).setScale(D_BATTLE_H / (fh * 0.79)).setVisible(true);
      this.youSprite.setY(this.heroFeetY());
    } else if (AvatarRenderer.useA(this)) {
      // style A stands in for the hero (the Settings / look page can switch back to the classic art)
      if (this.textures.exists("hero_backA")) {
        // drawn back-view poses (art thread 2026-12-04): cut per frame, anchored at the feet centre, x3 nearest
        const poses = Object.fromEntries(HERO_A_FRAMES.map((k, i) => [k, heroAFrame(this, i)])) as Record<Pose | "dodge", string>;
        this.youSprite.setData("aPoses", poses).setTexture(poses.idle).setOrigin(HERO_A.fx / HERO_A.w, HERO_A.fy / HERO_A.h).setScale(A_SCALE).setVisible(true);
      } else {
      const r = new AvatarRenderer(this, "a");
      const poses = Object.fromEntries(Object.entries(A_POSE).map(([k, p]) => [k, r.poseA(p, "battle")])) as Record<Pose, string>;
      this.youSprite.setData("aPoses", poses).setTexture(poses.idle).setOrigin(0.5, 1).setScale(A_SCALE).setVisible(true);
      }
      this.youSprite.setY(this.heroFeetY());
    } else {
      fitSprite(this.youSprite.setTexture(m.you.sprite), this.textures.exists(BG_KEY) || this.textures.exists(this.field()) ? YOU_BOX : SPRITE_BOX).setVisible(true);
      if (this.textures.exists(this.field())) this.youSprite.setOrigin(0.5, 1).setY(this.heroFeetY());
    }
    setPose(this.oppSprite, "idle");
    setPose(this.youSprite, "idle");
    // fighters take half the time-of-day grade so their colours read (supervision 12/04: the yolk went grey at dawn)
    if (!resuming) { this.light?.add(this.oppSprite, true, true); this.light?.add(this.youSprite, true, true); }
    // Human opponents share the hero art: mirror it so they face the player.
    this.oppSprite.setFlipX(!m.opponent.isBot);
    this.oppName.setText(`${this.displayName(m.opponent)}${m.opponent.isBot ? "" : `  · ${m.opponent.rating}`}`);
    this.youName.setText(`${m.you.name}${this.mode === "online" || this.mode === "friendly" ? ` · ${m.you.rating}` : ""}`);
    this.oppHp?.destroy();
    this.youHp?.destroy();
    this.oppHp = new HpBar(this, this.L.oppInfo[0] + 12, this.L.oppInfo[1] + 36, this.L.infoW - 118, m.opponentMaxHp ?? m.maxHp);
    this.youHp = new HpBar(this, this.L.youInfo[0] + 12, this.L.youInfo[1] + 36, this.L.infoW - 118, m.maxHp);
    if (m.resume) {
      this.oppHp.set(m.resume.hp.opponent);
      this.youHp.set(m.resume.hp.you);
      if (resuming) return;
    }
    this.lemma.setText("");
    const name = this.displayName(m.opponent);
    this.say(m.opponent.isBot ? t("battle.appears", { name }) : t("battle.vsPlayer", { name }));
    if (motionOK()) {
      this.tweens.add({ targets: this.oppSprite, x: { from: this.scale.width + 80, to: this.L.oppSprite[0] }, duration: 600, ease: "Back.easeOut" });
      this.tweens.add({ targets: this.youSprite, x: { from: -80, to: this.L.youSprite[0] }, duration: 600, ease: "Back.easeOut" });
    }
  }

  private onRoundStart(m: RoundStartMsg): void {
    this.round = m.round;
    this.question = m.question;
    this.answered = false;
    this.chosen = null;
    this.roundText.setText(t("battle.round", { n: m.round, total: m.totalRounds }));
    if (m.boss && this.bossText) this.bossText.setText(`${t("boss.phase", { n: m.boss.phase })}${m.boss.shield ? `  ·  ${t("boss.shield")}` : ""}${m.boss.seal ? `  ·  ${t("boss.seal")}` : ""}`);
    const q = m.question;
    const lang = state.learning!;
    // listening: hide the word and say it (falls back to showing it when listening is off or no voice exists)
    const listen = q.kind === "listen" && state.settings.listening && canSpeak(lang);
    this.listening = listen;
    // the prompt stays clear of the "I don't know" button on the right (centred text, so twice the gap)
    // portrait: centre the prompt in the free space left of the button; landscape: centred, kept clear of it
    const W = this.scale.width, idkLeft = W - 24 - (isPortrait(this) ? 64 + 56 : 78 + 68);
    const leftFree = 108; // right of the buddy
    const cx = isPortrait(this) ? Math.round((leftFree + idkLeft) / 2) : W / 2;
    const wrap = isPortrait(this) ? idkLeft - leftFree - 8 : Math.min(W - 220, 2 * (idkLeft - W / 2) - 20);
    this.lemma.setX(cx).setFontSize(q.kind === "fill" ? (isPortrait(this) ? 20 : 22) : 34).setWordWrapWidth(wrap, true);
    this.reading.setX(cx);
    if (listen) {
      this.lemma.setText(`🔊  ${t("battle.listen")}`);
      this.reading.setText(t("battle.listenAgain")).setColor(UI.textDim);
      speakAlways(q.lemma, lang);
    } else if (q.kind === "spell" && lang === "zh") {
      // Mandarin tones (boss seal): the characters and meaning are shown, not spoken; pick the right pinyin
      this.lemma.setFontSize(30).setText(`${q.lemma}　${q.hint ?? ""}`);
      this.reading.setText(t("battle.toneHint")).setColor(UI.textDim);
    } else if (q.kind === "spell") {
      // spelling (boss seal): the meaning is shown, the word is spoken; pick the right spelling
      const written = lang === "ja" && q.reading && q.reading !== q.lemma ? `${q.lemma}　` : "";
      this.lemma.setFontSize(28).setText(`${written}${q.hint ?? ""}`);
      this.reading.setText(t("battle.spellHint")).setColor(UI.textDim);
      this.listening = true; // tap the prompt to hear it again
      speakAlways(q.lemma, lang);
    } else if (q.kind === "fill") {
      this.lemma.setText(q.sentence ?? q.lemma);
      this.reading.setText(t("battle.fillHint", { meaning: q.hint ?? "" })).setColor(UI.textDim);
    } else if (q.kind === "listen") {
      // listening is off or there is no voice: the word is shown, but say it is the listening question (the boss's
      // mute shield breaks on it; direction review 2026-12-27 could not tell)
      this.lemma.setText(q.lemma);
      this.reading.setText(t("battle.listenShown")).setColor(UI.textDim);
    } else {
      this.lemma.setText(q.lemma);
      this.reading.setText(q.reading && state.settings.showReading ? q.reading : t("battle.prompt")).setColor(UI.textDim);
    }
    this.message.setText("");
    m.question.options.forEach((o, i) => {
      const b = this.buttons[i];
      b.setLabel(`${i + 1}. ${o}`);
      b.setTint("normal");
      b.setEnabled(true);
    });
    this.idkButton?.setTint("normal");
    this.idkButton?.setEnabled(true);
    this.cardThisRound = false;
    for (const [card, b] of this.cardButtons) { b.setTint("normal"); b.setEnabled(!this.usedCards.has(card)); }
    this.startTimer(m.timeLimitMs);
  }

  private startTimer(ms: number): void {
    const W = this.scale.width, y = this.L.promptY + this.L.promptH - 6;
    this.timerTween?.stop();
    this.timerTween = this.tweens.addCounter({
      from: 1, to: 0, duration: ms,
      onUpdate: (tw) => {
        const v = tw.getValue() ?? 0;
        this.timerBar.clear();
        this.timerBar.fillStyle(v > 0.3 ? UI.accent : UI.bad, 1).fillRect(24, y, (W - 48) * v, 4);
      },
    });
  }

  private choose(i: number): void {
    if (this.answered || !this.match) return;
    this.answered = true;
    this.chosen = i;
    for (const b of this.cardButtons.values()) b.setEnabled(false); // cards only before answering
    this.buttons.forEach((b, j) => { if (j !== i) b.setEnabled(false); });
    if (i === IDK_CHOICE) {
      this.idkButton?.setTint("selected");
      this.buddy?.play("idk");
    } else {
      this.idkButton?.setEnabled(false);
      this.buttons[i].setTint("selected");
    }
    this.driver?.answer(this.round, i);
  }

  /** Play a card in the open round (once per match, one per round, before answering; the timer keeps running). */
  private playCard(card: Card): void {
    if (this.answered || !this.match || this.cardThisRound || this.usedCards.has(card)) return;
    this.cardThisRound = true;
    this.usedCards.add(card);
    for (const [c, b] of this.cardButtons) b.setEnabled(false);
    this.cardButtons.get(card)?.setTint("selected");
    this.buddy?.play("card");
    this.driver?.useCard(this.round, card);
  }

  private onCardUsed(m: CardUsedMsg): void {
    if (m.by === "opponent") { this.say(t("card.oppUsed", { card: t(`card.${m.card}` as never) }), UI.textDim); return; }
    if (m.card === "remove" && m.removed !== undefined) { this.buttons[m.removed].setTint("bad"); this.buttons[m.removed].setEnabled(false); }
  }

  /** A pixel speech bubble over the hero with the word, popping in and fading (the word is spoken too). */
  private shout(word: string): void {
    const bt = bubbleTexture(this, `${word}!`);
    const scale = 2 / bt.k;
    const x = this.youSprite.x + 30, y = this.youSprite.y - this.youSprite.displayHeight * 0.85;
    const img = this.add.image(x, y, bt.key).setOrigin(bt.tailX / bt.w, 1).setScale(scale * 0.6).setDepth(50);
    if (motionOK()) this.tweens.add({ targets: img, scale, duration: 140, ease: "Back.easeOut" });
    else img.setScale(scale);
    this.time.delayedCall(1400, () => this.tweens.add({ targets: img, alpha: 0, duration: 250, onComplete: () => img.destroy() }));
  }

  private onRoundResult(m: RoundResultMsg): void {
    this.answered = true;
    this.timerTween?.stop();
    this.timerBar.clear();
    this.buttons.forEach((b) => b.setEnabled(false));
    this.idkButton?.setEnabled(false);
    for (const b of this.cardButtons.values()) b.setEnabled(false);
    this.buttons[m.correctIndex].setTint("good");
    this.buttons[m.correctIndex].setEnabled(true);
    if (m.yourChoice !== null && m.yourChoice >= 0 && m.yourChoice !== m.correctIndex) {
      this.buttons[m.yourChoice].setTint("bad");
      this.buttons[m.yourChoice].setEnabled(true);
    }
    sound.play(m.you.outcome === "correct" ? "correct" : "wrong");
    const react = { correct: "correct", wrong: "wrong", idk: "idle", timeout: "timeout" } as const;
    if (m.you.outcome !== "idk") this.buddy?.play(react[m.you.outcome]);
    if (m.you.outcome !== "correct" && m.opponent.damageDealt > 0) this.time.delayedCall(800, () => this.buddy?.play("hit"));
    const line = this.outcomeLine(m.you);
    const hit = (m.opponent.damageDealt > 0 ? `  ·  ${t("battle.oppHit", { n: m.opponent.damageDealt })}` : "") + (m.you.blocked ? `  ·  ${t("battle.blocked", { n: m.you.blocked })}` : "");
    this.say(line.text + hit, line.color);
    const ev = m.boss?.event;
    if (ev) this.time.delayedCall(1000, () => { if (this.scene.isActive()) { this.say(t(`boss.${ev}` as never), "#f29bb8"); if (motionOK()) this.cameras.main.shake(180, 0.006); } });
    // reveal: the word, its reading and the right meaning stay on screen, and the word is spoken
    const q = this.question;
    if (q) {
      this.listening = false;
      if (q.kind === "fill") {
        const full = (q.sentence ?? "").replace(BLANK, q.lemma);
        this.lemma.setText(full);
        this.reading.setText(`${q.lemma}${q.reading ? ` (${q.reading})` : ""} ＝ ${q.hint ?? ""}`).setColor(UI.goodText);
        speak(full, state.learning!);
      } else if (q.kind === "spell") {
        this.lemma.setFontSize(34).setText(q.lemma);
        this.reading.setText(`${q.options[m.correctIndex]}  ＝ ${q.hint ?? ""}`).setColor(UI.goodText);
        speak(q.lemma, state.learning!);
      } else {
        this.lemma.setFontSize(34).setText(q.lemma);
        this.reading.setText(`${q.reading ? `${q.reading}  ` : ""}＝ ${q.options[m.correctIndex]}`).setColor(UI.goodText);
        speak(q.lemma, state.learning!);
      }
    }
    // adventure: the hero shouts the word it got right (小黑 2026-12-03: calling the monster's words makes them stick)
    if (this.pve && m.you.outcome === "correct" && q) this.shout(q.lemma);
    if (this.pve) {
      // adventure: the hero's hit (monster flashes white), then the monster may wind up and strike (dodge window)
      this.attack(this.youSprite, this.oppSprite, m.you.damageDealt, () => { this.oppHp.set(m.hp.opponent); this.flashWhite(this.oppSprite); }, 0);
      if (m.counter) this.time.delayedCall(m.you.damageDealt > 0 ? 650 : 250, () => this.windUp(m.round, m.counter!.windowMs));
      return;
    }
    // You attack first, then the opponent.
    this.attack(this.youSprite, this.oppSprite, m.you.damageDealt, () => this.oppHp.set(m.hp.opponent), 0);
    this.attack(this.oppSprite, this.youSprite, m.opponent.damageDealt, () => this.youHp.set(m.hp.you), 650);
    if (m.you.selfDamage) this.time.delayedCall(650, () => { this.youHp.set(m.hp.you); this.floatNumber(this.youSprite, m.you.selfDamage, "#f08a5c"); });
    if (m.opponent.selfDamage) this.time.delayedCall(300, () => { this.oppHp.set(m.hp.opponent); this.floatNumber(this.oppSprite, m.opponent.selfDamage, "#f08a5c"); });
  }

  /** Hit flash: the monster turns white for a moment (and shakes a little unless motion is reduced). */
  private flashWhite(sp: Phaser.GameObjects.Image): void {
    if (!sp?.active) return;
    sp.setTintFill(0xffffff);
    this.time.delayedCall(90, () => { if (!sp.active) return; if (sp === this.oppSprite && this.fogTint !== 0xffffff) sp.setTint(this.fogTint); else sp.clearTint(); });
    if (motionOK()) this.tweens.add({ targets: sp, x: sp.x + 5, duration: 45, yoyo: true, repeat: 2 });
  }

  /**
   * The monster winds up (leans back), then the dodge window opens: a ring around the hero shrinks over `windowMs`;
   * Space / a tap while it is open dodges. windowMs 0 = QTE switched off (half damage, nothing to press).
   */
  private windUp(round: number, windowMs: number): void {
    if (!this.scene.isActive() || !this.oppSprite?.active) return;
    const o = this.oppSprite;
    this.tweens.add({ targets: o, x: o.x + 14, duration: 220, yoyo: true, ease: "Sine.easeInOut" }); // wind-up
    if (windowMs <= 0) return;
    const hero = this.youSprite, cx = hero.x, cy = hero.y - hero.displayHeight * (hero.originY - 0.5);
    const ring = this.add.graphics().setDepth(80);
    // hint beside the ring (not above it: it ran into the HP bar on 2026-11-28 screenshots), toward the open field
    const right = cx < this.scale.width / 2;
    const label = text(this, cx + (right ? 100 : -100), cy, t("pve.dodge"), 18, { origin: [right ? 0 : 1, 0.5], color: "#fff6dc", bold: true })
      .setStroke("#2b1d33", 5).setBackgroundColor("#2b1d33cc").setPadding(8, 4, 8, 4).setDepth(81);
    const start = this.time.now + 220, until = start + windowMs;
    this.qte = { round, until, ring, label, done: false };
    const draw = () => {
      if (!ring.active) return;
      const f = Math.min(1, Math.max(0, (this.time.now - start) / windowMs));
      ring.clear().lineStyle(5, 0xffd23f, 1).strokeCircle(cx, cy, 90 - 55 * f).lineStyle(2, 0xffffff, 0.8).strokeCircle(cx, cy, 35);
    };
    const tick = this.time.addEvent({ delay: 16, loop: true, callback: draw });
    draw();
    this.time.delayedCall(220 + windowMs, () => { tick.remove(); if (this.qte && !this.qte.done) this.endQte("hit"); });
  }

  /** Space / tap during the attack: dodged if the window is open (before that it is too early and does nothing). */
  private tryDodge(): void {
    const q = this.qte;
    if (!q || q.done) return;
    if (this.time.now <= q.until) this.endQte("dodged");
  }

  private endQte(outcome: "dodged" | "hit"): void {
    const q = this.qte;
    if (!q || q.done) return;
    q.done = true;
    q.ring.destroy(); q.label.destroy();
    this.qte = null;
    this.driver?.dodge?.(q.round, outcome);
  }

  /** The monster's attack lands (or is dodged). */
  private onCounterResult(m: CounterResultMsg): void {
    if (this.qte) { this.qte.ring.destroy(); this.qte.label.destroy(); this.qte = null; }
    if (m.outcome === "dodged") {
      this.say(t("pve.dodged"), UI.goodText);
      sound.play("correct");
      const dodgeTex = (this.youSprite?.getData("aPoses") as Record<string, string> | undefined)?.dodge;
      if (dodgeTex && this.youSprite?.active) { this.youSprite.setTexture(dodgeTex); this.time.delayedCall(420, () => this.youSprite?.active && setPose(this.youSprite, "idle")); }
      if (this.youSprite?.active && motionOK()) this.tweens.add({ targets: this.youSprite, x: this.youSprite.x - 26, duration: 120, yoyo: true, ease: "Quad.easeOut" });
      return;
    }
    this.attack(this.oppSprite, this.youSprite, m.damage, () => this.youHp.set(m.hp.you), 0);
    this.buddy?.play("hit");
    this.say(t(m.outcome === "off" ? "pve.hitHalf" : "pve.hit", { n: m.damage }), UI.badText);
  }

  private outcomeLine(r: RoundResult): { text: string; color: string } {
    if (this.pve) {
      if (r.outcome === "correct") return { text: `${t("battle.correct")} ${t("battle.damage", { n: r.damageDealt })}`, color: UI.goodText };
      const head = r.outcome === "idk" ? t("battle.idkResult") : t(r.outcome === "wrong" ? "battle.wrong" : "battle.timeout");
      return { text: `${head} ${t("pve.miss")}`, color: r.outcome === "idk" ? UI.textDim : UI.badText };
    }
    if (r.outcome === "correct") {
      const combo = r.combo > 1 ? `  ${t("battle.combo", { n: r.combo })}` : "";
      const comeback = (r.pursuitBonus ? `  ${t("battle.comeback", { n: r.pursuitBonus })}` : "") + (r.strike > 0 ? `  ${t("battle.strikeHit", { n: r.strike })}` : "");
      return { text: `${t("battle.correct")} ${t("battle.damage", { n: r.damageDealt })}${combo}${comeback}`, color: UI.goodText };
    }
    const cost = t("battle.selfDamage", { n: r.selfDamage }) + (r.strike < 0 ? `  ${t("battle.strikeMiss", { n: -r.strike })}` : "");
    if (r.outcome === "idk") return { text: `${t("battle.idkResult")} ${cost}`, color: UI.textDim };
    const head = r.reason === "fast-wrong" ? t("battle.fastWrong") : t(r.outcome === "wrong" ? "battle.wrong" : "battle.timeout");
    return { text: `${head} ${cost}`, color: UI.badText };
  }

  /** A small number floating up from a fighter (self damage). */
  private floatNumber(on: Phaser.GameObjects.Image, n: number, color: string): void {
    const top = on.y - on.displayHeight * on.originY; // works for centre- and feet-anchored sprites
    const label = text(this, on.x + 30, top + 14, `-${n}`, 20, { origin: 0.5, color, bold: true }).setDepth(50);
    this.tweens.add({ targets: label, y: label.y - 34, alpha: 0, duration: 900, onComplete: () => label.destroy() });
  }


  /**
   * Monster on the C field: feet as close to the horizon as its height allows (a boss stands lower so its head fits),
   * standing on an oval platform (crisp pixel ellipse, earth top with a darker rim) drawn under it.
   */
  private platform: Phaser.GameObjects.Image | null = null;
  private light: ReturnType<typeof timeLight> | null = null;
  /** Monsters under deeper fog wear its colour (FOG_TIER_TINT). */
  private get fogTint(): number { return this.pve ? FOG_TIER_TINT[fogTierOf(this.stageId ?? this.chapterId ?? "")] ?? 0xffffff : 0xffffff; }
  private placeMonster(): void {
    const o = this.oppSprite, L = this.L;
    if (this.fogTint !== 0xffffff) o.setTint(this.fogTint);
    let feet = L.oppSprite[1] + SPRITE_BOX / 2;
    if (L.oppFeet) {
      const top = isPortrait(this) ? 96 : 28; // keep the head clear of the screen edge / the portrait name plate
      feet = Math.max(L.oppFeet[0], Math.min(L.oppFeet[1] + (this.mode === "boss" ? 26 : 0), Math.round(o.displayHeight + top)));
    }
    o.setY(feet);
    // a boss stands on a platform one size up (art supervision 2026-12-23)
    const boss = this.mode === "boss";
    const w = Math.min(boss ? 300 : 240, Math.max(boss ? 190 : 140, Math.round(o.displayWidth * (boss ? 1.3 : 1.1))));
    this.platform?.destroy();
    // a boss stands low (its head must fit): its platform sits a little higher so at least half shows above the question box
    this.platform = this.add.image(L.oppSprite[0], feet + Math.round(w * (boss ? -0.02 : 0.06)) - (isPortrait(this) ? 4 : 0), platformTexture(this, w)).setOrigin(0.5, 0.5); // phones: feet on the top (supervision 12/27)
    this.children.moveBelow(this.platform as never, o as never);
    this.light?.add(this.platform);
  }

  private attack(from: Phaser.GameObjects.Image, to: Phaser.GameObjects.Image, dmg: number, after: () => void, delay: number): void {
    if (dmg <= 0) return;
    const dx = (to.x - from.x) * 0.25, dy = (to.y - from.y) * 0.25;
    this.time.delayedCall(delay, () => setPose(from, "attack"));
    this.tweens.add({
      targets: from, x: from.x + dx, y: from.y + dy, duration: 140, yoyo: true, delay, ease: "Quad.easeOut",
      onComplete: () => setPose(from, "idle"),
      onYoyo: () => {
        after();
        sound.play("hit");
        setPose(to, "hurt");
        this.time.delayedCall(420, () => setPose(to, "idle"));
        if (motionOK()) this.tweens.add({ targets: to, alpha: 0.2, duration: 70, yoyo: true, repeat: 2 }); // hit blink (off with reduced motion)
        // a side-to-side shake, so a hurt frame drawn like the idle one still reads as hit (art supervision 12/27)
        if (motionOK()) { const x0 = to.x; this.tweens.add({ targets: to, x: x0 + 6, duration: 45, yoyo: true, repeat: 2, ease: "Sine.easeInOut", onComplete: () => to.setX(x0) }); }
        const n = text(this, to.x, to.y - 60, `-${dmg}`, 26, { origin: 0.5, color: "#f08a5c", bold: true }).setDepth(50);
        this.tweens.add({ targets: n, y: n.y - 40, alpha: 0, duration: 900, onComplete: () => n.destroy() });
      },
    });
  }

  private say(s: string, color: string = UI.accentText): void {
    this.message.setText(s).setColor(color);
  }

  /** The battle is over (the result screen follows in a moment); read by tests. */
  ended = false;

  private onBattleEnd(m: BattleEndMsg): void {
    this.ended = true;
    this.timerTween?.stop();
    if (m.result === "win") sound.play("fanfare");
    const loser = m.result === "win" ? this.oppSprite : m.result === "loss" ? this.youSprite : null;
    const winner = m.result === "win" ? this.youSprite : m.result === "loss" ? this.oppSprite : null;
    // a monster strip's 4th frame is its awake look (art line 2026-12), not a victory pose: a winning monster stays idle
    if (winner) this.time.delayedCall(250, () => setPose(winner, winner === this.oppSprite ? "idle" : "victory"));
    if (m.result === "win") this.buddy?.play("win", "win");
    else if (m.result === "loss") this.buddy?.play("lose", "doze");
    const opp = this.oppSprite;
    if (loser === opp && opp.texture.key.startsWith("cm_") && opp.texture.frameTotal > AWAKE_FRAME + 1) {
      // the right name wakes the monster (worldview: 喚名): a white flash, then its awake look with a little hop
      this.time.delayedCall(350, () => {
        if (!opp.active) return;
        opp.setTintFill(0xffffff);
        this.time.delayedCall(140, () => {
          if (!opp.active) return;
          opp.clearTint().setFrame(AWAKE_FRAME);
          const y = opp.y;
          this.tweens.add({ targets: opp, y: y - 14, duration: 180, yoyo: true, ease: "Quad.easeOut" });
        });
      });
    } else if (loser) this.tweens.add({ targets: loser, alpha: 0, y: loser.y + 20, duration: 600 });
    this.time.delayedCall(1700, () =>
      this.scene.start("Result", { end: m, mode: this.mode, opponent: this.match?.opponent ?? null, stageId: this.stageId, chapterId: this.chapterId, field: this.field(), monster: this.oppSprite?.texture.key.startsWith("cm_") ? this.oppSprite.texture.key : undefined }),
    );
  }
}
