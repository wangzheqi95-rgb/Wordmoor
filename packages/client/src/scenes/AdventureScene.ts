/**
 * Adventure chapter map (design doc §5.2.2, M10): 6 stages and the chapter boss along a path. A stage shows its
 * monster and new words; before a stage with new words, new-word cards introduce them (untimed: word, reading,
 * meaning, example, sound). Stars and unlocks are kept on this device for now.
 * The map art is a placeholder (the town backdrop, dimmed) until the C-style chapter map arrives.
 */
import Phaser from "phaser";
import { goHome } from "../flow";
import { BOSSES, bossStarId, FOG_TIER_TINT, pveRules, tierForStage, bossUnlocked, chapterUnlocked, CHAPTERS, deepestFogTier, FOG_TIERS, fogTierUnlocked, startTierForBand, stageAtTier, stageUnlocked, withTier, type ChapterSpec, type I18nKey, type WordEntry } from "@lingo/shared";
import { chapterWords, fogTitle, mergeStars, pushLocalClears, starsFor, tierStageWords } from "../adventure";
import { adventureApi, ensureAccount, fetchProfile } from "../net/api";
import { queueBackground, queueMonsters } from "../art/lazy";
import { loadBackdrop, sceneEntry } from "../art/backdrop";
import { UI } from "../art/palette";
import { t } from "../i18n";
import { music } from "../music";
import { sound } from "../sound";
import { speakAlways } from "../speech";
import { save, state } from "../state";
import { button, fitSprite, isPortrait, panel, text } from "../ui";
import { pixelIcon } from "../art/pixelIcons";
import { practiceSkippable, stagePracticeWords } from "./PracticeScene";

/** The C chapter map (1376x768) and its 7 clearings, marked by hand on the art: market, bakery, bridge,
 *  orchard, fish market, farm kitchen, stone gate (boss). */
const MAP_KEY = "bg_chapter1_map";
// 麵包谷 map (art thread 2026-12-04, bridge fix): baking slope, milk river, apple orchard, rice-field stream, breakfast
// market, picnic meadow, oven castle (boss); centres measured from the dirt clearings
const CH1_MAP_SPOTS: [number, number][] = [[253, 620], [356, 528], [630, 409], [821, 343], [928, 532], [1125, 486], [1062, 343]];
/** Chapter maps (C art) and their stage spots; a chapter without its map yet uses the drawn placeholder. */
export const MAPS: Record<string, { key: string; spots: [number, number][]; clearing?: [number, number] }> = {
  // clearing: half-axes of the dirt clearings in map px, so the stage marker covers the whole patch (supervision 12/04)
  ch1: { key: MAP_KEY, spots: CH1_MAP_SPOTS, clearing: [46, 31] },
  // 浮空學院 map (art thread 2026-12-27): paper-plane bridge, blackboard classroom, flying-book library, gear clock tower,
  // two mixed clearings, the clock spire (boss); centres from the art line's clearings json
  ch2: { key: "bg_chapter2_map", spots: [[213, 623], [427, 521], [482, 300], [652, 410], [906, 538], [890, 300], [1088, 336]] },
  // 蝸牛鐵道 map (art thread 2026-12-29): snail-shell platform, map square, walking bridge, cloud shop street, lamp
  // square and shell top (mixed), the snail terminal (boss); centres from the art line's clearings json
  ch3: { key: "bg_chapter3_map", spots: [[281, 608], [412, 505], [448, 326], [698, 479], [865, 570], [891, 217], [1084, 287]] },
  // 天氣工坊 map (art thread 2026-12-30): rain-jar floor, cloud-drying balcony, snow windmill, leaf stairs, thunder drum tower,
  // frost window pavilion (mixed), workshop rooftop (boss); centres from the art line's clearings json
  ch4: { key: "bg_chapter4_map", spots: [[272, 606], [412, 507], [586, 385], [692, 481], [831, 349], [856, 572], [1083, 288]] },
  // 鯨背港 map (art thread 2026-12-30): whale-back beach, gull pier, fluff alley, tug deck, bottle bay, seahorse ranch, the
  // fog-horn ship (boss); centres from the art line's clearings json. Chapter 5 itself is still off (CHAPTER5_ENABLED).
  ch5: { key: "bg_chapter5_map", spots: [[235, 619], [430, 515], [681, 362], [715, 566], [851, 443], [962, 358], [1174, 298]] },
  // chapter 6 藥草溫泉鄉 (12/30 art): 手腳溫泉, 藥草坡, 繃帶診所, 蒸氣浴池, 藥鋪街, 候診長廊, boss 源泉神殿; chapter data not in yet
  ch6: { key: "bg_chapter6_map", spots: [[300, 635], [270, 415], [440, 517], [825, 292], [885, 557], [485, 292], [1078, 285]] },
  // chapter 7 茶杯屋村 (12/30 art): 茶杯屋, 衣櫃巷, 洗衣坡, 閣樓, 縫紉角, 午睡房, boss 大宅客廳
  ch7: { key: "bg_chapter7_map", spots: [[278, 428], [483, 282], [443, 518], [825, 278], [653, 402], [885, 548], [1068, 285]] },
};

/** Chapters with finished content; later ones show "coming soon" (direction review 2026-12-27). */
export const PLAYABLE_CHAPTERS = new Set(["ch1", "ch2"]);
// dev builds only: ?preview=ch2 opens a chapter whose art is still coming in, for review screenshots
if (import.meta.env.DEV && typeof location !== "undefined") for (const id of new URLSearchParams(location.search).getAll("preview")) PLAYABLE_CHAPTERS.add(id);

export class AdventureScene extends Phaser.Scene {
  private chapter: ChapterSpec = CHAPTERS[0];
  /** Fog tier being played (0 淡霧 .. 4 霧源): same map, new words. */
  tier = 0;
  private overlay: Phaser.GameObjects.Container | null = null;
  /** Pixels dragged since the last press (portrait map panning). */
  private dragged = 0;
  /** Half-axes (screen px) a stage marker must cover on the current map; null = plain round markers. */
  private cover: [number, number] | null = null;
  /** First run: 老墨水 introduces the fog and takes the player to the first monster. */
  private intro = false;
  /** The fog tier whose boss was just beaten for the first time: play the chapter ending (openOutro). */
  private outro: number | null = null;
  /** The map's frame on screen (C maps): the chapter ending's fog stays inside it. */
  private mapView: { x: number; y: number; w: number; h: number } | null = null;

  constructor() { super("Adventure"); }

  /** Which chapter to show (default: the furthest open one). */
  /** The fog tier the player's placement opens from the start (小黑 12/27: "依程度開霧層"). */
  private startTier(): number { return state.learning ? startTierForBand(state.bands?.[state.learning]) : 0; }

  init(data: { chapterId?: string; intro?: boolean; tier?: number; outro?: number }): void {
    // Phaser keeps the last start data when a later start passes none: show the intro only once
    this.intro = !!data?.intro && !state.introDone;
    this.mapView = null;
    this.outro = typeof data?.outro === "number" ? data.outro : null;
    const stars = state.learning ? starsFor(state.learning) : {};
    const open = CHAPTERS.filter((c) => chapterUnlocked(c, stars) && PLAYABLE_CHAPTERS.has(c.id));
    this.chapter = CHAPTERS.find((c) => c.id === data?.chapterId) ?? open[open.length - 1] ?? CHAPTERS[0];
    // the tier asked for when it is open, else the deepest open one (the outro shows the tier just cleared)
    const want = this.outro ?? data?.tier;
    const start = this.startTier();
    this.tier = typeof want === "number" && fogTierUnlocked(this.chapter, want, stars, start) ? want : deepestFogTier(this.chapter, stars, start);
  }

  /** This chapter's map and monsters (stage cards show them), loaded on entry (art/lazy.ts); no map yet -> the town backdrop. */
  preload(): void {
    const key = MAPS[this.chapter.id]?.key;
    queueBackground(this, key);
    queueMonsters(this, this.chapter.stages.map((s) => s.monster));
    if ((this.intro || this.outro !== null) && !this.textures.exists("npc_oldink_bust")) this.load.image("npc_oldink_bust", "assets/sprites/npc/oldink-bust.png");
    const drawn = (this.cache.json.get("asset-manifest") as { entries?: { key: string; provided: boolean }[] } | undefined)?.entries?.some((e) => e.key === key && e.provided);
    const town = sceneEntry(this, "town");
    if (!drawn && town) loadBackdrop(this, town);
  }

  create(): void {
    this.onEnter = null;
    this.input.keyboard?.on("keydown", (e: KeyboardEvent) => {
      if ((e.key === "Enter" || e.key === " ") && this.onEnter) this.onEnter();
      else if (e.key === "Escape") this.closeOverlay();
    });
    music.play("town");
    this.overlay = null;
    const W = this.scale.width, H = this.scale.height, portrait = isPortrait(this);
    const lang = state.learning!;
    const stars = starsFor(lang);
    // stars earned on another device come from the server
    void fetchProfile().then(async (p) => {
      if (!p) return;
      // offline clears the server missed go up first (in order), then stars from other devices come down
      await pushLocalClears(lang, p.adventure?.[lang], (id, n) => adventureApi.clear(id, lang, n));
      if (this.scene.isActive() && mergeStars(lang, p.adventure?.[lang])) this.scene.restart();
    });
    const n = this.chapter.stages.length + 1;
    let pts: { x: number; y: number }[];
    let layer: Phaser.GameObjects.Container | null = null;
    const map = MAPS[this.chapter.id];
    this.cover = null;
    const soon = !PLAYABLE_CHAPTERS.has(this.chapter.id);
    const locked = soon || !chapterUnlocked(this.chapter, stars);
    if (map && map.spots.length === n && this.textures.exists(map.key)) {
      // the C chapter map: markers on its clearings; portrait shows the full height and drags sideways
      const mapKey = map.key;
      const src = this.textures.get(mapKey).getSourceImage() as HTMLImageElement;
      // landscape: the whole map between the title bar and the bottom row (fog-tier tabs between the chapter buttons),
      // centred (supervision 12/27: the boss spire was under the title and tabs)
      const top = 56, bottom = H - 50;
      const sc = portrait ? (H - 56) / src.height : Math.min(W / src.width, (bottom - top) / src.height);
      const mapW = src.width * sc, mapH = src.height * sc;
      // the sides are plain dark (a dimmed copy showed a second castle beside the map, supervision 12/27) and the map has a
      // 2px #2F2718 frame
      if (!portrait) this.add.rectangle(0, 0, W, H, 0x1a1423).setOrigin(0);
      layer = this.add.container(0, portrait ? 56 : top + (bottom - top - mapH) / 2);
      if (!portrait) this.add.rectangle((W - mapW) / 2 - 1, layer.y - 1, mapW + 2, mapH + 2).setOrigin(0).setStrokeStyle(2, 0x2f2718);
      layer.add(this.add.image(0, 0, mapKey).setOrigin(0).setScale(sc));
      // the fog's drifting banks reach past the picture: clip them to the map (supervision 12/30: grey bands on the dark sides)
      const fogC = this.fogOver(mapW, mapH);
      layer.add(fogC);
      const fogClip = this.make.graphics({}, false).fillStyle(0xffffff).fillRect(0, 0, mapW, mapH);
      fogC.setMask(fogClip.createGeometryMask());
      const syncClip = () => fogClip.setPosition(layer!.x, layer!.y);
      this.mapView = portrait ? { x: 0, y: layer.y, w: W, h: Math.min(mapH, H - layer.y) } : { x: (W - mapW) / 2, y: layer.y, w: mapW, h: mapH };
      pts = map.spots.map(([x, y]) => ({ x: x * sc, y: y * sc }));
      if (map.clearing) this.cover = [map.clearing[0] * sc, map.clearing[1] * sc];
      const minX = Math.min(0, W - mapW);
      if (portrait) {
        // start on the furthest open stage
        let focus = 0;
        this.chapter.stages.forEach((_, k) => { if (stageUnlocked(this.chapter, k, stars, this.tier)) focus = k; });
        if (bossUnlocked(this.chapter, stars, this.tier)) focus = n - 1;
        layer.x = Phaser.Math.Clamp(W / 2 - pts[focus].x, minX, 0);
        this.input.on("pointerdown", () => { this.dragged = 0; });
        this.input.on("pointermove", (ptr: Phaser.Input.Pointer) => {
          if (!ptr.isDown || this.overlay || !layer) return;
          const dx = ptr.position.x - ptr.prevPosition.x;
          this.dragged += Math.abs(dx);
          layer.x = Phaser.Math.Clamp(layer.x + dx, minX, 0);
          syncClip();
        });
      } else layer.x = (W - mapW) / 2;
      syncClip();
    } else {
      // placeholder: the town backdrop, dimmed, with a drawn path
      const te = sceneEntry(this, "town"), tk = te ? `scene_${te.name}` : "scene_town";
      const mapKey = this.textures.exists(tk) ? tk : null;
      if (mapKey) {
        const img = this.add.image(W / 2, H / 2, mapKey);
        img.setScale(Math.max(W / img.width, H / img.height));
        this.add.rectangle(0, 0, W, H, 0x1a1423, 0.45).setOrigin(0);
        this.fogOver(W, H);
      } else this.add.rectangle(0, 0, W, H, 0x2f5d3a).setOrigin(0);
      pts = Array.from({ length: n }, (_, k) => {
        const f = k / (n - 1);
        return portrait
          ? { x: W * (k % 2 === 0 ? 0.3 : 0.7), y: 110 + f * (H - 200) }
          : { x: W * (0.09 + f * 0.82), y: H * (k % 2 === 0 ? 0.42 : 0.7) };
      });
      const path = this.add.graphics();
      path.lineStyle(10, 0xe8d3a3, 0.9);
      path.beginPath(); path.moveTo(pts[0].x, pts[0].y);
      for (const q of pts.slice(1)) path.lineTo(q.x, q.y);
      path.strokePath();
    }
    this.chapter.stages.forEach((st, k) => {
      const open = !locked && stageUnlocked(this.chapter, k, stars, this.tier);
      this.node(layer, pts[k].x, pts[k].y, st.id, stars[withTier(st.id, this.tier)] ?? 0, open, false, () => this.openStage(k));
    });
    const bossOpen = !locked && bossUnlocked(this.chapter, stars, this.tier);
    this.node(layer, pts[n - 1].x, pts[n - 1].y, t("adv.boss"), stars[bossStarId(this.chapter.id, this.tier)] ? 3 : 0, bossOpen, true, () => this.openBoss());
    if (soon) {
      // not made yet: the old map stays under the fog source's colour (art review 2026-12-27: its bright greens clashed)
      this.add.rectangle(0, 0, W, H, 0x8c9ba5, 0.55).setOrigin(0);
    }
    // title bar on top of the map
    const bar = this.add.graphics();
    bar.fillStyle(UI.bg, 0.85).fillRect(0, 0, W, 56);
    // chapter badge (design doc §5.2.2) once the boss is beaten
    // the title names the fog tier and its progress (or 🏅 once this tier's boss is beaten)
    const tierName = t(`adv.tier${this.tier}` as I18nKey);
    const ids = [...this.chapter.stages.map((st) => withTier(st.id, this.tier)), bossStarId(this.chapter.id, this.tier)];
    const cleared = ids.filter((id) => (stars[id] ?? 0) > 0).length;
    const done = (stars[bossStarId(this.chapter.id, this.tier)] ?? 0) > 0;
    const fs = (n: number) => (portrait ? Math.round(n * 1.4) : n); // phones: about 14 css px at least
    const title = text(this, 16, 28, `${t(this.chapter.titleKey as I18nKey)} · ${tierName}${locked || done ? "" : `  ${cleared}/${ids.length}`}`, 20, { origin: [0, 0.5], color: "#f5b453", bold: true });
    const backW = portrait ? 120 : 112;
    // this tier's boss is beaten: a pixel medal, and (wide screens) the title it earned
    const earned = done && !locked ? fogTitle(this.chapter, this.tier) : "";
    const room = W - backW - 32 - (earned ? (portrait ? 48 : 48 + earned.length * 18) : 0);
    if (title.width > room) title.setScale(room / title.width);
    if (earned) {
      const mx = 16 + title.displayWidth + 10;
      const medal = pixelIcon(this, 0, 28, "🏅", 2);
      const mw = medal?.displayWidth ?? 24;
      medal?.setX(Math.round(mx + mw / 2));
      if (!portrait) text(this, mx + mw + 6, 28, earned, 17, { origin: [0, 0.5], color: "#e8b04a", bold: true });
    }
    button(this, W - backW / 2 - 10, 28, backW, portrait ? 48 : 36, t("common.back"), () => goHome(this), fs(15));
    if (!locked) this.tierBar(stars);
    // chapter switcher
    const idx = CHAPTERS.indexOf(this.chapter);
    const prev = CHAPTERS[idx - 1], next = CHAPTERS[idx + 1];
    const by = H - 30;
    const cw = portrait ? 180 : 140, ch = portrait ? 56 : 36, cy = portrait ? H - 38 : by;
    if (prev) button(this, cw / 2 + 10, cy, cw, ch, t("adv.prevChapter"), () => this.scene.restart({ chapterId: prev.id }), fs(14)).label.setFontStyle("bold");
    if (next) button(this, W - cw / 2 - 10, cy, cw, ch, t("adv.nextChapter"), () => this.scene.restart({ chapterId: next.id }), fs(14)).label.setFontStyle("bold");
    if (locked) {
      const box = this.add.graphics();
      box.fillStyle(0x1a1423, 0.8).fillRoundedRect(W / 2 - 220, H / 2 - 34, 440, 68, 10);
      text(this, W / 2, H / 2, `🔒 ${t(soon ? "adv.comingSoon" : "adv.chapterLocked")}`, 17, { origin: 0.5, color: "#f5b453", bold: true, wrap: 420, align: "center" });
    }
    if (this.intro) this.openIntro();
    else if (this.outro !== null && !locked) this.openOutro(layer, pts[n - 1]);
  }

  /**
   * After a tier's boss falls the first time (direction review 2026-12-27: the chapter had no ending): the fog over
   * the map blows away from the boss, then 老墨水 says what was earned (title, and at the first tier the furniture
   * now in your house) and what comes next: the next fog tier, or the town.
   */
  private openOutro(layer: Phaser.GameObjects.Container | null, at: { x: number; y: number }): void {
    const tier = this.outro ?? 0;
    this.outro = null;
    const W = this.scale.width, H = this.scale.height;
    const ox = (layer?.x ?? 0) + at.x, oy = (layer?.y ?? 0) + at.y;
    // fog blowing off: soft banks drift outward from the boss and thin out; a ring of light where it stood
    // inside the map's frame and under the title bar and buttons (supervision 12/29: grey rings showed over the UI)
    const v = this.mapView ?? { x: 0, y: 0, w: W, h: H };
    const fog = this.add.container(0, 0);
    if (layer) this.children.moveAbove(fog as never, layer as never);
    const clip = this.make.graphics({}, false).fillStyle(0xffffff).fillRect(v.x, v.y, v.w, v.h);
    fog.setMask(clip.createGeometryMask());
    fog.add(this.add.rectangle(v.x, v.y, v.w, v.h, 0x8c9ba5, 0.45).setOrigin(0));
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2, e = this.add.ellipse(ox + Math.cos(a) * 60, oy + Math.sin(a) * 40, 360, 120, 0xdfe5e8, 0.55);
      fog.add(e);
      this.tweens.add({ targets: e, x: ox + Math.cos(a) * (W + 200), y: oy + Math.sin(a) * (H + 200), alpha: 0, duration: 1700, ease: "Quad.easeIn" });
    }
    this.tweens.add({ targets: fog, alpha: 0, duration: 1700, onComplete: () => { fog.destroy(); clip.destroy(); } });
    const glow = this.add.circle(ox, oy, 20, 0xfff3c4, 0.8);
    fog.add(glow);
    this.tweens.add({ targets: glow, radius: 140, alpha: 0, duration: 1100, ease: "Quad.easeOut", onComplete: () => glow.destroy() });
    sound.play("fanfare");
    this.time.delayedCall(1500, () => {
      if (!this.scene.isActive()) return;
      const ch = this.chapter, stars = starsFor(state.learning!);
      const nextTier = tier + 1 < FOG_TIERS && fogTierUnlocked(ch, tier + 1, stars, this.startTier()) ? tier + 1 : null;
      const lines = [
        t("outro.line1", { boss: t((BOSSES[ch.boss]?.nameKey ?? "adv.boss") as I18nKey) }),
        tier === this.startTier() ? t("outro.reward", { title: fogTitle(ch, tier), item: t(`furn.${ch.rewardItem}` as I18nKey) }) : t("outro.rewardTitle", { title: fogTitle(ch, tier) }),
        nextTier !== null ? t("outro.next", { tier: t(`adv.tier${nextTier}` as I18nKey) }) : t("outro.last"),
      ];
      const go = nextTier !== null ? () => this.scene.restart({ chapterId: ch.id, tier: nextTier }) : () => goHome(this);
      this.talk(lines, nextTier !== null ? t("outro.goNext", { tier: t(`adv.tier${nextTier}` as I18nKey) }) : t("outro.home"), go,
        nextTier !== null ? [t("outro.home"), () => goHome(this)] : null);
    });
  }

  /** 老墨水's talk panel (bust, name, lines) with a main button and an optional second one. */
  private talk(lines: string[], goLabel: string, go: () => void, second: [string, () => void] | null): void {
    this.closeOverlay();
    const W = this.scale.width, H = this.scale.height;
    const port = isPortrait(this), fs = port ? 23 : 16; // phones: the ending is the longest talk, keep it well above 14 css px (review 2026-12-27)
    const pw = Math.min(560, W - 30), ph = port ? 540 : 320, x0 = (W - pw) / 2, y0 = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(0, 0, W, H, 0x000000, 0.45).setOrigin(0).setInteractive(), panel(this, x0, y0, pw, ph, 0xfff6dc)];
    const bx = x0 + (port ? 46 : 60);
    if (this.textures.exists("npc_oldink_bust")) items.push(this.add.image(bx, y0 + (port ? 72 : 92), "npc_oldink_bust").setScale(port ? 1.5 : 2));
    else items.push(this.inkwell(bx, y0 + 92, pw < 420 ? 5 : 6));
    items.push(text(this, bx, y0 + (port ? 142 : 160), t("intro.name"), port ? 18 : 16, { origin: 0.5, color: "#5c3220", bold: true }));
    const tx = x0 + (port ? 92 : 120), tw = pw - (port ? 108 : 140);
    const texts: Phaser.GameObjects.Text[] = [];
    let y = y0 + 22;
    for (const l of lines) { const tt = text(this, tx, y, l, fs, { color: "#2e1d10", wrap: tw }); texts.push(tt); y += tt.height + 10; }
    items.push(...texts);
    for (let size = fs - 1; y > y0 + ph - 72 && size >= (port ? 20 : 12); size--) {
      y = y0 + 22;
      for (const tt of texts) { tt.setFontSize(size).setY(y); y += tt.height + 8; }
    }
    const bw = Math.min(220, (pw - 40) / 2), bh = port ? 60 : 46, by = y0 + ph - (port ? 42 : 34);
    if (second) {
      items.push(button(this, W / 2 - bw / 2 - 8, by, bw, bh, goLabel, go, port ? 22 : 17).container);
      items.push(button(this, W / 2 + bw / 2 + 8, by, bw, bh, second[0], second[1], port ? 22 : 15).container);
    } else items.push(button(this, W / 2, by, bw, bh, goLabel, go, port ? 22 : 17).container);
    this.overlay = this.add.container(0, 0, items).setDepth(100);
    this.onEnter = go;
  }

  /** Inkwell portrait for 老墨水 until its art exists: a small pixel bottle drawn in code. */
  private inkwell(x: number, y: number, s = 6): Phaser.GameObjects.Graphics {
    const g = this.add.graphics({ x: x - 6 * s, y: y - 8 * s });
    const px = (c: number, rows: string[]) => rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === "#") g.fillStyle(c, 1).fillRect(i * s, j * s, s, s); }));
    px(0x2e1d10, ["....####....", "...#....#...", "...#....#...", "..##....##..", ".#........#.", "#..........#", "#..........#", "#..........#", "#..........#", "#..........#", ".#........#.", "..########.."]);
    px(0xc98a4b, ["", "....####....", "....####...."]); // cork
    px(0x2c4a8a, ["", "", "", "", "", "", ".##########.", ".##########.", ".##########.", ".##########.", "..########.."]); // ink
    px(0xdfe9ff, ["", "", "", "", "", "", "", "..#.......", "..#......."]); // shine
    px(0x1a1423, ["", "", "", "", "", "", "", "", "....#..#....", "............", ".....##....."]); // face
    return g;
  }

  /** 老墨水's first-run talk: the fog, how waking monsters works, then straight to stage 1 (or the town). */
  private openIntro(): void {
    this.closeOverlay();
    state.introDone = true;
    save();
    // the first run comes here before the town, which is what normally makes the guest account: make it now so the
    // first clear (and its coins) reaches the server (direction review 2026-12-04); under-13s stay offline
    if (!state.account && state.ageGroup !== "child") void ensureAccount(state.native).catch(() => undefined);
    const W = this.scale.width, H = this.scale.height;
    // phone (portrait, shown at ~x0.72): text >= 14 css px, so 20 game px; taller panel, smaller bust (supervision 12/04)
    const port = isPortrait(this), fs = port ? 20 : 16;
    const pw = Math.min(560, W - 30), ph = port ? 400 : 300, x0 = (W - pw) / 2, y0 = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(0, 0, W, H, 0x000000, 0.55).setOrigin(0).setInteractive(), panel(this, x0, y0, pw, ph, 0xfff6dc)];
    // 老墨水's drawn bust (art thread 2026-12-04), x2 nearest; the code-drawn bottle stays as the fallback
    const bx = x0 + (port ? 46 : 60);
    if (this.textures.exists("npc_oldink_bust")) items.push(this.add.image(bx, y0 + (port ? 72 : 92), "npc_oldink_bust").setScale(port ? 1.5 : 2));
    else items.push(this.inkwell(bx, y0 + 92, pw < 420 ? 5 : 6));
    items.push(text(this, bx, y0 + (port ? 142 : 160), t("intro.name"), port ? 18 : 16, { origin: 0.5, color: "#5c3220", bold: true }));
    const tx = x0 + (port ? 92 : 120), tw = pw - (port ? 108 : 140);
    const l1 = text(this, tx, y0 + 22, t("intro.line1"), fs, { color: "#2e1d10", wrap: tw });
    const l2 = text(this, tx, l1.y + l1.height + 12, t("intro.line2"), fs, { color: "#2e1d10", wrap: tw });
    items.push(l1, l2);
    // long languages on a narrow phone: shrink until both lines sit above the buttons
    for (let size = fs - 1; l2.y + l2.height > y0 + ph - 72 && size >= (port ? 18 : 12); size--) {
      l1.setFontSize(size); l2.setFontSize(size); l2.setY(l1.y + l1.height + 10);
    }
    const go = () => { this.closeOverlay(); this.startStage(0); };
    const bw = Math.min(200, (pw - 40) / 2);
    const bh = port ? 60 : 46, by = y0 + ph - (port ? 42 : 34);
    items.push(button(this, W / 2 - bw / 2 - 8, by, bw, bh, t("intro.go"), go, port ? 24 : 18).container);
    items.push(button(this, W / 2 + bw / 2 + 8, by, bw, bh, t("intro.skip"), () => goHome(this), port ? 22 : 15).container);
    this.overlay = this.add.container(0, 0, items).setDepth(100);
    this.onEnter = go;
  }

  private node(layer: Phaser.GameObjects.Container | null, x: number, y: number, label: string, stars: number, open: boolean, boss: boolean, onTap: () => void): void {
    const r = boss ? 34 : 26;
    const made: Phaser.GameObjects.GameObject[] = [];
    const g = this.add.graphics(); made.push(g);
    const fill = open ? (boss ? 0xe0703a : 0xf5b453) : 0x5a4632;
    if (this.cover) {
      // a flat plate over the whole clearing, so no ring of dirt shows around the marker
      const rx = Math.max(r, this.cover[0] + 4), ry = Math.max(r * 0.8, this.cover[1] + 4);
      g.fillStyle(0x1a1423, 1).fillEllipse(x, y + 3, rx * 2 + 6, ry * 2 + 6);
      g.fillStyle(fill, 1).fillEllipse(x, y, rx * 2, ry * 2);
      g.lineStyle(3, 0xfff6dc, open ? 1 : 0.4).strokeEllipse(x, y, rx * 2, ry * 2);
    } else {
      g.fillStyle(0x1a1423, 1).fillCircle(x, y + 3, r + 3);
      g.fillStyle(fill, 1).fillCircle(x, y, r);
      g.lineStyle(3, 0xfff6dc, open ? 1 : 0.4).strokeCircle(x, y, r);
    }
    const lock = open ? null : pixelIcon(this, x, y, "🔒", 2);
    // the chapter's own boss mark when it has one (art 12/29), else the word
    const mark = boss && open && this.textures.exists(`bossicon_${this.chapter.id}`) ? this.add.image(x, y, `bossicon_${this.chapter.id}`).setScale(3) : null;
    made.push(lock ?? mark ?? text(this, x, y, open ? label : "🔒", boss ? 15 : 14, { origin: 0.5, color: open ? "#1a1423" : "#efe6c8", bold: true }));
    if (!boss || stars) made.push(...this.starRow(x, y + Math.max(r, this.cover?.[1] ?? 0) + 12, stars));
    const z = this.add.zone(x, y, r * 2 + 10, r * 2 + 10).setInteractive({ useHandCursor: open });
    made.push(z);
    // a drag across the map (portrait) is not a tap on a stage
    z.on("pointerup", () => { if (this.dragged > 12) return; if (open) { sound.play("click"); onTap(); } else this.flash(t("adv.locked")); });
    layer?.add(made);
  }

  /** Earned stars bright gold, missing ones grey, so progress reads at a glance on the busy map. */
  private starRow(cx: number, y: number, n: number): Phaser.GameObjects.Text[] {
    const out: Phaser.GameObjects.Text[] = [];
    const w = 17;
    for (let k = 0; k < 3; k++) {
      out.push(text(this, cx + (k - 1) * w, y, "★", 17, { origin: 0.5, color: k < n ? "#ffd23f" : "#a39580" }).setStroke("#1a1423", 4));
    }
    return out;
  }

  private flash(msg: string): void {
    const tx = text(this, this.scale.width / 2, this.scale.height - 30, msg, 15, { origin: 0.5, color: "#f29bb8" }).setStroke("#1a1423", 4);
    this.time.delayedCall(1600, () => tx.destroy());
  }

  private closeOverlay(): void { this.overlay?.destroy(); this.overlay = null; this.onEnter = null; }

  /** Stage card: monster, its HP, the new words, stars; start (with new-word cards first). */
  private openStage(i: number): void {
    this.closeOverlay();
    const W = this.scale.width, H = this.scale.height;
    const st = stageAtTier(this.chapter.stages[i], this.tier);
    const fresh = this.freshWords(i);
    const port = isPortrait(this), fz = (n: number) => (port ? Math.max(20, Math.round(n * 1.3)) : n); // phones: >= 14 css px
    const pw = Math.min(520, W - 30), ph = port ? 440 : 320, x0 = (W - pw) / 2, y0 = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(0, 0, W, H, 0x000000, 0.5).setOrigin(0).setInteractive(), panel(this, x0, y0, pw, ph)];
    items.push(text(this, W / 2, y0 + 24, `${this.chapter.stages[i].id}${this.tier ? ` · ${t(`adv.tier${this.tier}` as I18nKey)}` : ""} · ${t(`monster.${st.monster}` as I18nKey)}`, 20, { origin: 0.5, color: "#f5b453", bold: true }));
    const cm = `cm_${st.monster}`; // C monster (idle frame) when imported, else the older art
    // a stage already won shows its monster awake (strip frame 3, ch1 art) instead of fog-bound
    const woke = (starsFor(state.learning!)[st.id] ?? 0) > 0 && this.textures.exists(cm) && this.textures.get(cm).frameTotal > 4 ? 3 : 0;
    if (this.textures.exists(cm)) items.push(fitSprite(this.add.image(x0 + 80, y0 + 120, cm, woke), 120).setTint(woke ? 0xffffff : FOG_TIER_TINT[this.tier] ?? 0xffffff));
    else if (this.textures.exists(st.monster)) items.push(fitSprite(this.add.image(x0 + 80, y0 + 120, st.monster), 110));
    items.push(text(this, x0 + 150, y0 + (isPortrait(this) ? 50 : 60), `HP ${pveRules(tierForStage(i)).monsterHp}`, fz(15), { color: UI.textDim }));
    items.push(text(this, x0 + 150, y0 + (port ? 84 : 86), fresh.length ? t("adv.newWords") : t("adv.mixed"), fz(15), { color: "#a6dcef", bold: true }));
    fresh.forEach((e, k) => items.push(text(this, x0 + 150, y0 + (port ? 122 : 112) + k * (port ? 34 : 26), `${e.lemma}${e.reading && e.reading !== e.lemma ? ` (${e.reading})` : ""} — ${e.translations[state.native] ?? ""}`, fz(15), { wrap: pw - 170 })));
    const best = starsFor(state.learning!)[st.id] ?? 0; // st is the tier's stage, its id carries the tier
    items.push(text(this, W / 2, y0 + ph - (port ? 132 : 96), `${t("adv.best")} ${"★".repeat(best)}${"☆".repeat(3 - best)}`, fz(15), { origin: 0.5, color: "#f5b453" }));
    items.push(text(this, W / 2, y0 + ph - (port ? 92 : 72), t("adv.starsHow"), port ? 20 : 12, { origin: 0.5, color: UI.textDim, wrap: pw - 30, align: "center" }));
    const go = () => this.startStage(i);
    const id = withTier(this.chapter.stages[i].id, this.tier);
    {
      // start (practice first, the first time), the stage's word list, back
      const bw = Math.min(160, (pw - 40) / 3);
      const first = i < 4 && !practiceSkippable(id);
      items.push(button(this, W / 2 - bw - 8, y0 + ph - (port ? 42 : 36), bw, port ? 56 : 44, first ? t("practice.first") : t("adv.start"), go, fz(16)).container);
      items.push(button(this, W / 2, y0 + ph - (port ? 42 : 36), bw, port ? 56 : 44, t("practice.list"), () => this.scene.start("Practice", { stageId: id, listOnly: true }), fz(16)).container);
      items.push(button(this, W / 2 + bw + 8, y0 + ph - (port ? 42 : 36), bw, port ? 56 : 44, t("common.back"), () => this.closeOverlay(), fz(16)).container);
    }
    this.overlay = this.add.container(0, 0, items).setDepth(100);
    this.onEnter = go;
  }

  /** A stage's new words at the current tier (its name words under deeper fog; none for mixed stages). */
  private freshWords(i: number): WordEntry[] {
    if (this.tier > 0) {
      const tw = tierStageWords(this.chapter, i, this.tier, state.learning!);
      if (tw) return i < 4 ? tw.own : [];
    }
    const words = chapterWords(this.chapter, state.learning!);
    return this.chapter.stages[i].newWords.map((k) => words[k]).filter((e): e is WordEntry => !!e);
  }

  /** Fog tiers under the title bar: the open ones (✓ once their boss is beaten), and the next one locked. */
  private tierBar(stars: Readonly<Record<string, number>>): void {
    const W = this.scale.width, portrait = isPortrait(this);
    const deepest = deepestFogTier(this.chapter, stars, this.startTier());
    // the open tiers and the next (locked) one; a phone shows three of them around the current tier
    const last = Math.min(FOG_TIERS - 1, deepest + 1);
    let from = 0, to = last;
    if (portrait && last > 2) { from = Math.max(0, Math.min(this.tier - 1, last - 2)); to = from + 2; }
    const shown = to - from + 1;
    const bh = portrait ? 60 : 34, y = portrait ? 56 + 8 + bh / 2 : this.scale.height - 30;
    // landscape: between the chapter buttons (140 wide each) at the bottom
    const bw = Math.min(portrait ? 200 : 130, ((portrait ? W - 20 : W - 320)) / shown - 6);
    const x0 = W / 2 - (shown * (bw + 6) - 6) / 2 + bw / 2;
    for (let k = from; k <= to; k++) {
      const open = k <= deepest, on = k === this.tier;
      const beaten = (stars[bossStarId(this.chapter.id, k)] ?? 0) > 0;
      const label = `${beaten ? "✓ " : ""}${t(`adv.tier${k}` as I18nKey)}`;
      const x = x0 + (k - from) * (bw + 6);
      const b = button(this, x, y, bw, bh, label, () => {
        if (open && !on) this.scene.restart({ chapterId: this.chapter.id, tier: k });
        else if (!open) this.toast(t("adv.tierLocked"));
      }, portrait ? 20 : 16);
      // 14 px made 深霧 read as 淡霧 (art review 2026-12-27): bigger, bold
      b.label.setFontStyle("bold");
      if (on) {
        b.setTint("selected"); b.label.setColor("#e8b04a");
        b.container.add(this.add.rectangle(0, 0, bw + 2, bh + 2).setStrokeStyle(3, 0xe8b04a));
      }
      if (!open) {
        // locked: darkened (text stays readable) with a pixel lock
        b.label.setColor("#d8c8ae");
        b.container.add(this.add.rectangle(0, 0, bw - 4, bh - 4, 0x1a1423, 0.35));
        const ic = pixelIcon(this, -bw / 2 + (portrait ? 22 : 16), 0, "🔒", portrait ? 2 : 1);
        if (ic) { b.container.add(ic); b.label.setX(portrait ? 12 : 8); }
      }
    }
  }

  /**
   * Fog over the map picture only (markers, stars, buttons and text stay above it): cool grey-blue, thicker each
   * tier (art supervision 12/23: 0 / 15% / ~27% / ~32% / at most 35%), fading in, with a few slow fog bands at the edges.
   */
  private fogOver(w: number, h: number): Phaser.GameObjects.Container {
    const alpha = [0, 0.15, 0.27, 0.32, 0.35][this.tier] ?? 0.35;
    const c = this.add.container(0, 0);
    if (!alpha) return c;
    const veil = this.add.rectangle(0, 0, w, h, 0x8c9ba5, 1).setOrigin(0);
    c.add(veil);
    const bands = [[0.0, 0.08], [1.0, 0.9], [0.15, 0.95]].slice(0, this.tier >= 2 ? 3 : 2);
    for (const [fx, fy] of bands) {
      const g = this.add.ellipse(w * fx, h * fy, w * 0.7, h * 0.22, 0xc9d2d8, 0.35);
      c.add(g);
      this.tweens.add({ targets: g, x: g.x + (fx > 0.5 ? -60 : 60), duration: 9000, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    }
    // the container's alpha is the tier's fog strength (the veil is opaque inside it); it fades in on entry
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha, duration: 400 });
    return c;
  }

  private toast(msg: string): void {
    const W = this.scale.width;
    const tx = text(this, W / 2, 118, msg, 14, { origin: 0.5, color: "#f5b453", bold: true }).setDepth(50);
    this.tweens.add({ targets: tx, alpha: 0, delay: 1600, duration: 400, onComplete: () => tx.destroy() });
  }

  /** Start a stage: new-word cards first when it has new words, then the fight (also used by tests). */
  startStage(i: number): void {
    const id = withTier(this.chapter.stages[i].id, this.tier);
    // single stages: practice (word list + drill) before the fight; skippable once done (PracticeScene)
    // every tier (小黑 12/24 "每關"): single stages 1-4; mixed stages and the boss ask words practised before
    if (i < 4 && stagePracticeWords(id)?.own.length) { this.scene.start("Practice", { stageId: id }); return; }
    const fresh = this.freshWords(i);
    if (fresh.length) this.openCards(fresh, 0, id);
    else this.scene.start("Battle", { mode: "stage", stageId: id });
  }

  /** Next card, or the fight after the last one (also used by tests). */
  cardIndex = 0;
  /** Keyboard: Enter / Space does the open panel's main action (start the stage, next card, fight); Esc closes it. */
  private onEnter: (() => void) | null = null;
  nextCard: () => void = () => {};

  /** New-word cards (design doc §5.5): one word at a time, untimed, with sound; then the fight. */
  private openCards(words: WordEntry[], k: number, stageId: string): void {
    this.closeOverlay();
    const W = this.scale.width, H = this.scale.height;
    const e = words[k];
    const pw = Math.min(460, W - 30), ph = 330, x0 = (W - pw) / 2, y0 = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive(), panel(this, x0, y0, pw, ph, 0xfff6dc)];
    items.push(text(this, W / 2, y0 + 22, `${t("adv.card")} ${k + 1}/${words.length}`, 14, { origin: 0.5, color: "#5c3220", bold: true }));
    items.push(text(this, W / 2, y0 + 90, e.lemma, 44, { origin: 0.5, color: "#1a1423", bold: true }));
    if (e.reading && e.reading !== e.lemma) items.push(text(this, W / 2, y0 + 136, e.reading, 18, { origin: 0.5, color: "#5c3220" }));
    items.push(text(this, W / 2, y0 + 172, e.translations[state.native] ?? "", 24, { origin: 0.5, color: "#3e2838", bold: true }));
    if (e.example) items.push(text(this, W / 2, y0 + 214, e.example, 15, { origin: 0.5, color: "#5c3220", wrap: pw - 40, align: "center" }));
    items.push(button(this, x0 + pw - 50, y0 + 90, 64, 40, "🔊", () => speakAlways(e.lemma, state.learning!), 18).container);
    const last = k === words.length - 1;
    this.cardIndex = k;
    this.nextCard = () => { if (last) this.scene.start("Battle", { mode: "stage", stageId }); else this.openCards(words, k + 1, stageId); };
    items.push(button(this, W / 2, y0 + ph - 34, 220, 44, last ? t("adv.fight") : t("adv.nextCard"), () => {
      if (last) this.scene.start("Battle", { mode: "stage", stageId });
      else this.openCards(words, k + 1, stageId);
    }, 17).container);
    this.overlay = this.add.container(0, 0, items).setDepth(100);
    this.onEnter = () => this.nextCard();
    speakAlways(e.lemma, state.learning!);
  }

  private openBoss(): void {
    this.closeOverlay();
    const W = this.scale.width, H = this.scale.height;
    const boss = BOSSES[this.chapter.boss];
    const port = isPortrait(this), fz = (n: number) => (port ? Math.max(20, Math.round(n * 1.3)) : n); // phones: >= 14 css px
    const pw = Math.min(480, W - 30), ph = port ? 300 : 240, x0 = (W - pw) / 2, y0 = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(0, 0, W, H, 0x000000, 0.5).setOrigin(0).setInteractive(), panel(this, x0, y0, pw, ph)];
    items.push(text(this, W / 2, y0 + 26, `${t(boss.nameKey as I18nKey)}${this.tier ? ` · ${t(`adv.tier${this.tier}` as I18nKey)}` : ""}`, 22, { origin: 0.5, color: "#f08a5c", bold: true }));
    items.push(text(this, W / 2, y0 + 86, t("adv.bossInfo", { hp: pveRules("boss").monsterHp, rounds: pveRules("boss").rounds }), fz(15), { origin: 0.5, wrap: pw - 40, align: "center" }));
    const bh = port ? 56 : 44;
    items.push(button(this, W / 2 - 100, y0 + ph - bh / 2 - 14, 180, bh, t("adv.start"), () => this.scene.start("Battle", { mode: "boss", chapterId: withTier(this.chapter.id, this.tier) }), fz(17)).container);
    items.push(button(this, W / 2 + 100, y0 + ph - bh / 2 - 14, 180, bh, t("common.back"), () => this.closeOverlay(), fz(16)).container);
    this.overlay = this.add.container(0, 0, items).setDepth(100);
    this.onEnter = () => this.scene.start("Battle", { mode: "boss", chapterId: withTier(this.chapter.id, this.tier) });
  }
}
