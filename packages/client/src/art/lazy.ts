/**
 * On-demand art (2026-11-28 performance pass): battle backgrounds, chapter maps and C monsters are big, so Boot no
 * longer loads them; each scene queues only what it shows in its own preload(). Anything missing from the manifest is
 * simply skipped and the scene falls back to what it already has (the meadow, the stone golem).
 */
import type Phaser from "phaser";

interface Entry { key: string; kind: string; file: string; provided: boolean }
interface MonsterC { id: string; file: string; frameWidth: number; frameHeight: number }
interface Manifest { entries?: Entry[]; monstersC?: MonsterC[] }

const manifest = (scene: Phaser.Scene) => (scene.cache.json.get("asset-manifest") ?? {}) as Manifest;

/** Entries Boot leaves for later: backgrounds and chapter maps (loaded by the scene that shows them). */
export const isLazyEntry = (e: Entry): boolean => e.kind === "background";

/** Queue a background / chapter map by manifest key (no-op if loaded, unknown or not drawn yet). */
export function queueBackground(scene: Phaser.Scene, key: string | undefined): void {
  if (!key || scene.textures.exists(key)) return;
  const e = manifest(scene).entries?.find((x) => x.key === key && x.provided);
  if (e) scene.load.image(key, `assets/${e.file}`);
}

/** Queue C monster strips (`cm_<id>`, 3 frames) by monster id. */
export function queueMonsters(scene: Phaser.Scene, ids: readonly (string | undefined)[]): void {
  const all = manifest(scene).monstersC ?? [];
  for (const id of ids) {
    if (!id || scene.textures.exists(`cm_${id}`)) continue;
    const mc = all.find((m) => m.id === id);
    if (mc) scene.load.spritesheet(`cm_${id}`, `assets/${mc.file}`, { frameWidth: mc.frameWidth, frameHeight: mc.frameHeight });
  }
}
