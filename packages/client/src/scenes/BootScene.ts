import Phaser from "phaser";
import { generatePlaceholder, type ManifestEntry } from "../art/placeholders";
import { isLazyEntry } from "../art/lazy";
import { state } from "../state";
import { ensureBank } from "../bank";
import { music } from "../music";
import { sound } from "../sound";
import { t } from "../i18n";
import { text } from "../ui";

/** Loads the asset manifest, real PNGs where provided, placeholders otherwise. */
export class BootScene extends Phaser.Scene {
  private entries: ManifestEntry[] = [];
  constructor() { super("Boot"); }

  preload(): void {
    text(this, this.scale.width / 2, this.scale.height / 2, "…", 24, { origin: 0.5 });
    this.load.json("asset-manifest", "assets/manifest.json");
  }

  create(): void {
    const manifest = this.cache.json.get("asset-manifest") as
      | {
          entries: ManifestEntry[];
          sounds?: Record<string, { file: string; provided: boolean }>;
          avatarParts?: { layer: string; id: string; file: string; provided: boolean; heads?: { x: number; y: number }[] }[];
          avatarParts2x?: { layer: string; id: string; file: string; provided: boolean }[];
          avatarC?: { frame: number; poses: string[]; parts: { layer: string; id: string; file: string }[] };
          avatarA?: { frame: number; poses: string[]; file: string };
          music?: Record<string, { file: string; provided: boolean }>;
          monstersC?: { id: string; file: string; frameWidth: number; frameHeight: number }[];
          avatarD?: { file: string; frameW: number; frameH: number; poses: string[]; battle?: { file: string; frameW: number; frameH: number; poses: string[] } };
        }
      | undefined;
    // Double-resolution art (obj2x_, furn2x_, avatar 48x64) is only for the dev comparison page.
    const artSample = ["artsample", "backdrop"].includes(new URLSearchParams(location.search).get("scene") ?? "");
    // big pictures (battle backgrounds, chapter maps) load in the scene that shows them (art/lazy.ts); the dev pages load all
    this.entries = (manifest?.entries ?? []).filter((e) => artSample || (!/^(obj|furn)2x_/.test(e.key) && !(e.provided && isLazyEntry(e))));
    if (artSample) for (const p of manifest?.avatarParts2x ?? []) if (p.provided) this.load.image(`av2_${p.layer}_${p.id}`, `assets/${p.file}`);
    // Style A character (chosen 2026-11-28): used by battles and the scene pages
    // A back-view battle hero (2026-12-04, art thread): 5 frames 72x76, feet centre at (32, 73): idle attack dodge hurt victory
    this.load.image("hero_backA", "assets/sprites/battle/hero-back-a.png");
    // 16x16 pixel medal (art line 2026-12-27), replaces the text-map medal icon
    this.load.image("pxart_medal", "assets/ui/medal.png");
    // chapter boss marks on the adventure map (16x16, drawn x3; chapter 1 keeps its word label)
    this.load.image("bossicon_ch1", "assets/ui/bossicon-ch1.png");
    this.load.image("bossicon_ch2", "assets/ui/bossicon-ch2.png");
    this.load.image("bossicon_ch3", "assets/ui/bossicon-ch3.png");
    this.load.image("bossicon_ch4", "assets/ui/bossicon-ch4.png");
    this.load.image("bossicon_ch5", "assets/ui/bossicon-ch5.png");
    this.load.image("bossicon_ch6", "assets/ui/bossicon-ch6.png");
    if (manifest?.avatarA) {
      this.registry.set("avatarA", { frame: manifest.avatarA.frame, poses: manifest.avatarA.poses });
      this.load.image("ava_full", `assets/${manifest.avatarA.file}`);
    }
    // Art direction D hero (2026-11-29): walking sheet for the town / house, back-view battle poses
    if (manifest?.avatarD) {
      const d = manifest.avatarD;
      this.registry.set("avatarD", d);
      this.load.spritesheet("avd_hero", `assets/${d.file}`, { frameWidth: d.frameW, frameHeight: d.frameH });
      if (d.battle) this.load.spritesheet("avd_battle", `assets/${d.battle.file}`, { frameWidth: d.battle.frameW, frameHeight: d.battle.frameH });
    }
    // C-style characters (art direction C): loaded on the dev pages until they replace the old set in game
    if (artSample && manifest?.avatarC) {
      this.registry.set("avatarC", { frame: manifest.avatarC.frame, poses: manifest.avatarC.poses });
      for (const p of manifest.avatarC.parts) this.load.image(`avc_${p.layer}_${p.id}`, `assets/${p.file}`);
    }
    sound.register(manifest?.sounds);
    music.register(manifest?.music);
    // C-style monsters (3 poses per strip) load with the battle / chapter that shows them (art/lazy.ts)
    if (artSample) for (const mc of manifest?.monstersC ?? []) this.load.spritesheet(`cm_${mc.id}`, `assets/${mc.file}`, { frameWidth: mc.frameWidth, frameHeight: mc.frameHeight });
    const failed = new Set<string>();
    for (const p of manifest?.avatarParts ?? []) {
      if (!p.provided) continue;
      this.load.image(`av_${p.layer}_${p.id}`, `assets/${p.file}`);
      if (p.heads) this.registry.set(`av_heads_${p.layer}_${p.id}`, p.heads);
    }
    for (const e of this.entries) {
      if (e.provided) this.load.spritesheet(e.key, `assets/${e.file}`, { frameWidth: e.frameWidth, frameHeight: e.frameHeight });
    }
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (f: Phaser.Loader.File) => failed.add(f.key));
    this.load.once(Phaser.Loader.Events.COMPLETE, () => {
      for (const e of this.entries) {
        if (!e.provided || failed.has(e.key) || !this.textures.exists(e.key)) generatePlaceholder(this, e);
      }
      document.title = t("app.title");
      // Dev-only art sample page.
      if (new URLSearchParams(location.search).get("scene") === "artsample") { this.scene.start("ArtSample"); return; }
      if (new URLSearchParams(location.search).get("scene") === "backdrop") { this.scene.start("Backdrop"); return; }
      // the learning language's words (its own file) load alongside the art; a failure is retried when they are needed
      void bankReady.finally(() => this.scene.start("Title"));
    });
    const bankReady = state.learning ? ensureBank(state.learning).catch(() => undefined) : Promise.resolve();
    this.load.start();
  }
}
