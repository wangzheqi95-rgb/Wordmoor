import Phaser from "phaser";
import { generatePlaceholder, type ManifestEntry } from "../art/placeholders";
import { state } from "../state";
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
      | { entries: ManifestEntry[]; sounds?: Record<string, { file: string; provided: boolean }> }
      | undefined;
    this.entries = manifest?.entries ?? [];
    sound.register(manifest?.sounds);
    const failed = new Set<string>();
    for (const e of this.entries) {
      if (e.provided) this.load.spritesheet(e.key, `assets/${e.file}`, { frameWidth: e.frameWidth, frameHeight: e.frameHeight });
    }
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (f: Phaser.Loader.File) => failed.add(f.key));
    this.load.once(Phaser.Loader.Events.COMPLETE, () => {
      for (const e of this.entries) {
        if (!e.provided || failed.has(e.key) || !this.textures.exists(e.key)) generatePlaceholder(this, e);
      }
      document.title = t("app.title");
      if (!state.learning) this.scene.start("Language");
      else if (!state.bands[state.learning]) this.scene.start("Placement");
      else this.scene.start("Menu");
    });
    this.load.start();
  }
}
