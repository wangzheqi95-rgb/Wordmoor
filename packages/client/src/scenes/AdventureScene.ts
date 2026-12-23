/**
 * Adventure chapter map (design doc §5.2.2, M10): 6 stages and the chapter boss along a path. A stage shows its
 * monster and new words; before a stage with new words, new-word cards introduce them (untimed: word, reading,
 * meaning, example, sound). Stars and unlocks are kept on this device for now.
 * The map art is a placeholder (the town backdrop, dimmed) until the C-style chapter map arrives.
 */
import Phaser from "phaser";
import { goHome } from "../flow";
import { BOSSES, bossStarId, pveRules, tierForStage, bossUnlocked, chapterUnlocked, CHAPTERS, deepestFogTier, FOG_TIERS, fogTierUnlocked, stageAtTier, stageUnlocked, withTier, type ChapterSpec, type I18nKey, type WordEntry } from "@lingo/shared";
import { chapterWords, mergeStars, pushLocalClears, starsFor, tierStageWords } from "../adventure";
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

/** The C chapter map (1376x768) and its 7 clearings, marked by hand on the art: market, bakery, bridge,
 *  orchard, fish market, farm kitchen, stone gate (boss). */
const MAP_KEY = "bg_chapter1_map";
// 麵包谷 map (art thread 2026-12-04, bridge fix): baking slope, milk river, apple orchard, rice-field stream, breakfast
// market, picnic meadow, oven castle (boss); centres measured from the dirt clearings
const CH1_MAP_SPOTS: [number, number][] = [[253, 620], [356, 528], [630, 409], [821, 343], [928, 532], [1125, 486], [1062, 343]];
/** Chapter maps (C art) and their stage spots; a chapter without its map yet uses the drawn placeholder. */
const MAPS: Record<string, { key: string; spots: [number, number][]; clearing?: [number, number] }> = {
  // clearing: half-axes of the dirt clearings in map px, so the stage marker covers the whole patch (supervision 12/04)
  ch1: { key: MAP_KEY, spots: CH1_MAP_SPOTS, clearing: [46, 31] },
  // gate, corridor, library, music room, sports field, garden, clock tower (clearings picked by eye on the 1376x768 map)
  ch2: { key: "bg_chapter2_map", spots: [[840, 630], [315, 630], [210, 340], [545, 445], [1120, 565], [1190, 305], [840, 180]] },
  // small station, bus stop, by the river, shops, park, hospital, big station platform (boss; the map has six clearings)
  ch3: { key: "bg_chapter3_map", spots: [[405, 140], [128, 345], [160, 630], [1238, 155], [1055, 345], [910, 625], [1215, 690]] },
  // spring meadow, spring path, sunflowers, forest by the stream, autumn grove, snowfield, windmill hilltop (boss)
  ch4: { key: "bg_chapter4_map", spots: [[200, 240], [165, 640], [525, 630], [620, 245], [885, 425], [1210, 645], [1220, 205]] },
};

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

  constructor() { super("Adventure"); }

  /** Which chapter to show (default: the furthest open one). */
  init(data: { chapterId?: string; intro?: boolean; tier?: number }): void {
    // Phaser keeps the last start data when a later start passes none: show the intro only once
    this.intro = !!data?.intro && !state.introDone;
    const stars = state.learning ? starsFor(state.learning) : {};
    const open = CHAPTERS.filter((c) => chapterUnlocked(c, stars));
    this.chapter = CHAPTERS.find((c) => c.id === data?.chapterId) ?? open[open.length - 1] ?? CHAPTERS[0];
    // the tier asked for when it is open, else the deepest open one
    const want = data?.tier;
    this.tier = typeof want === "number" && fogTierUnlocked(this.chapter, want, stars) ? want : deepestFogTier(this.chapter, stars);
  }

  /** This chapter's map and monsters (stage cards show them), loaded on entry (art/lazy.ts); no map yet -> the town backdrop. */
  preload(): void {
    const key = MAPS[this.chapter.id]?.key;
    queueBackground(this, key);
    queueMonsters(this, this.chapter.stages.map((s) => s.monster));
    if (this.intro && !this.textures.exists("npc_oldink_bust")) this.load.image("npc_oldink_bust", "assets/sprites/npc/oldink-bust.png");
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
    const locked = !chapterUnlocked(this.chapter, stars);
    if (map && map.spots.length === n && this.textures.exists(map.key)) {
      // the C chapter map: markers on its clearings; portrait shows the full height and drags sideways
      const mapKey = map.key;
      const src = this.textures.get(mapKey).getSourceImage() as HTMLImageElement;
      const sc = portrait ? (H - 56) / src.height : Math.max(W / src.width, H / src.height);
      const mapW = src.width * sc, mapH = src.height * sc;
      layer = this.add.container(0, portrait ? 56 : (H - mapH) / 2);
      layer.add(this.add.image(0, 0, mapKey).setOrigin(0).setScale(sc));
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
        });
      } else layer.x = (W - mapW) / 2;
    } else {
      // placeholder: the town backdrop, dimmed, with a drawn path
      const te = sceneEntry(this, "town"), tk = te ? `scene_${te.name}` : "scene_town";
      const mapKey = this.textures.exists(tk) ? tk : null;
      if (mapKey) {
        const img = this.add.image(W / 2, H / 2, mapKey);
        img.setScale(Math.max(W / img.width, H / img.height));
        this.add.rectangle(0, 0, W, H, 0x1a1423, 0.45).setOrigin(0);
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
    // title bar on top of the map
    const bar = this.add.graphics();
    bar.fillStyle(UI.bg, 0.85).fillRect(0, 0, W, 56);
    // chapter badge (design doc §5.2.2) once the boss is beaten
    const done = (stars[`${this.chapter.id}-boss`] ?? 0) > 0;
    text(this, 16, 28, `${t(this.chapter.titleKey as I18nKey)}${done ? `  🏅 ${t("adv.chapterDone")}` : ""}`, 20, { origin: [0, 0.5], color: "#f5b453", bold: true });
    button(this, W - 66, 28, 112, 36, t("common.back"), () => goHome(this), 15);
    if (!locked) this.tierBar(stars);
    // chapter switcher
    const idx = CHAPTERS.indexOf(this.chapter);
    const prev = CHAPTERS[idx - 1], next = CHAPTERS[idx + 1];
    const by = H - 30;
    if (prev) button(this, 80, by, 140, 36, t("adv.prevChapter"), () => this.scene.restart({ chapterId: prev.id }), 14);
    if (next) button(this, W - 80, by, 140, 36, t("adv.nextChapter"), () => this.scene.restart({ chapterId: next.id }), 14);
    if (locked) {
      const box = this.add.graphics();
      box.fillStyle(0x1a1423, 0.8).fillRoundedRect(W / 2 - 220, H / 2 - 34, 440, 68, 10);
      text(this, W / 2, H / 2, `🔒 ${t("adv.chapterLocked")}`, 17, { origin: 0.5, color: "#f5b453", bold: true, wrap: 420, align: "center" });
    }
    if (this.intro) this.openIntro();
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
    made.push(text(this, x, y, open ? label : "🔒", boss ? 15 : 14, { origin: 0.5, color: open ? "#1a1423" : "#efe6c8", bold: true }));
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
    const pw = Math.min(520, W - 30), ph = 320, x0 = (W - pw) / 2, y0 = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(0, 0, W, H, 0x000000, 0.5).setOrigin(0).setInteractive(), panel(this, x0, y0, pw, ph)];
    items.push(text(this, W / 2, y0 + 24, `${this.chapter.stages[i].id}${this.tier ? ` · ${t(`adv.tier${this.tier}` as I18nKey)}` : ""} · ${t(`monster.${st.monster}` as I18nKey)}`, 20, { origin: 0.5, color: "#f5b453", bold: true }));
    const cm = `cm_${st.monster}`; // C monster (idle frame) when imported, else the older art
    if (this.textures.exists(cm)) items.push(fitSprite(this.add.image(x0 + 80, y0 + 120, cm, 0), 120));
    else if (this.textures.exists(st.monster)) items.push(fitSprite(this.add.image(x0 + 80, y0 + 120, st.monster), 110));
    items.push(text(this, x0 + 150, y0 + 60, `HP ${pveRules(tierForStage(i)).monsterHp}`, 15, { color: UI.textDim }));
    items.push(text(this, x0 + 150, y0 + 86, fresh.length ? t("adv.newWords") : t("adv.mixed"), 15, { color: "#a6dcef", bold: true }));
    fresh.forEach((e, k) => items.push(text(this, x0 + 150, y0 + 112 + k * 26, `${e.lemma}${e.reading && e.reading !== e.lemma ? ` (${e.reading})` : ""} — ${e.translations[state.native] ?? ""}`, 15, { wrap: pw - 170 })));
    const best = starsFor(state.learning!)[st.id] ?? 0; // st is the tier's stage, its id carries the tier
    items.push(text(this, W / 2, y0 + ph - 96, `${t("adv.best")} ${"★".repeat(best)}${"☆".repeat(3 - best)}`, 15, { origin: 0.5, color: "#f5b453" }));
    items.push(text(this, W / 2, y0 + ph - 72, t("adv.starsHow"), 12, { origin: 0.5, color: UI.textDim, wrap: pw - 30, align: "center" }));
    const go = () => this.startStage(i);
    items.push(button(this, W / 2 - 100, y0 + ph - 36, 180, 44, t("adv.start"), go, 17).container);
    items.push(button(this, W / 2 + 100, y0 + ph - 36, 180, 44, t("common.back"), () => this.closeOverlay(), 16).container);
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

  /** Fog tiers under the title bar: the open ones, and the next one locked (beat this tier's boss to open it). */
  private tierBar(stars: Readonly<Record<string, number>>): void {
    const W = this.scale.width;
    const deepest = deepestFogTier(this.chapter, stars);
    const shown = Math.min(FOG_TIERS, deepest + 2);
    const bw = Math.min(118, (W - 20) / shown - 6), y = 80;
    const x0 = W / 2 - (shown * (bw + 6) - 6) / 2 + bw / 2;
    for (let k = 0; k < shown; k++) {
      const open = k <= deepest, on = k === this.tier;
      const label = `${on ? "▸ " : ""}${open ? "" : "🔒 "}${t(`adv.tier${k}` as I18nKey)}`;
      const b = button(this, x0 + k * (bw + 6), y, bw, 32, label, () => {
        if (open && !on) this.scene.restart({ chapterId: this.chapter.id, tier: k });
        else if (!open) this.toast(t("adv.tierLocked"));
      }, 13);
      b.container.setAlpha(open ? 1 : 0.6);
    }
  }

  private toast(msg: string): void {
    const W = this.scale.width;
    const tx = text(this, W / 2, 118, msg, 14, { origin: 0.5, color: "#f5b453", bold: true }).setDepth(50);
    this.tweens.add({ targets: tx, alpha: 0, delay: 1600, duration: 400, onComplete: () => tx.destroy() });
  }

  /** Start a stage: new-word cards first when it has new words, then the fight (also used by tests). */
  startStage(i: number): void {
    const id = withTier(this.chapter.stages[i].id, this.tier);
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
    const pw = Math.min(480, W - 30), ph = 240, x0 = (W - pw) / 2, y0 = (H - ph) / 2;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(0, 0, W, H, 0x000000, 0.5).setOrigin(0).setInteractive(), panel(this, x0, y0, pw, ph)];
    items.push(text(this, W / 2, y0 + 26, `${t(boss.nameKey as I18nKey)}${this.tier ? ` · ${t(`adv.tier${this.tier}` as I18nKey)}` : ""}`, 22, { origin: 0.5, color: "#f08a5c", bold: true }));
    items.push(text(this, W / 2, y0 + 86, t("adv.bossInfo", { hp: pveRules("boss").monsterHp, rounds: pveRules("boss").rounds }), 15, { origin: 0.5, wrap: pw - 40, align: "center" }));
    items.push(button(this, W / 2 - 100, y0 + ph - 36, 180, 44, t("adv.start"), () => this.scene.start("Battle", { mode: "boss", chapterId: withTier(this.chapter.id, this.tier) }), 17).container);
    items.push(button(this, W / 2 + 100, y0 + ph - 36, 180, 44, t("common.back"), () => this.closeOverlay(), 16).container);
    this.overlay = this.add.container(0, 0, items).setDepth(100);
    this.onEnter = () => this.scene.start("Battle", { mode: "boss", chapterId: withTier(this.chapter.id, this.tier) });
  }
}
