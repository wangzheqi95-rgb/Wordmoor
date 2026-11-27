/**
 * First-run order (企劃書, 小黑): title page -> languages -> make your look -> placement quiz -> menu.
 * Each step calls next() when done; it skips steps already completed.
 */
import type Phaser from "phaser";
import { state } from "./state";

export function nextStep(scene: Phaser.Scene): void {
  if (!state.learning) scene.scene.start("Language");
  else if (!state.avatar) scene.scene.start("Avatar");
  else if (!state.bands[state.learning]) scene.scene.start("Placement");
  else scene.scene.start("Menu");
}
