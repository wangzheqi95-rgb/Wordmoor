/**
 * First-run order (企劃書, 小黑): title page -> languages -> make your look -> placement quiz -> 老墨水's intro and the first monster -> town.
 * Each step calls next() when done; it skips steps already completed.
 */
import type Phaser from "phaser";
import { CHAPTERS } from "@lingo/shared";
import { starsFor } from "./adventure";
import { state } from "./state";

export function nextStep(scene: Phaser.Scene): void {
  if (!state.learning) scene.scene.start("Language");
  else if (!state.avatar) scene.scene.start("Avatar");
  else if (!state.bands[state.learning]) scene.scene.start("Placement");
  // first run: 老墨水 takes the new player straight to the first monster (企劃書: first monster within 90 seconds)
  else if (!state.introDone && !starsFor(state.learning)[CHAPTERS[0].stages[0].id]) scene.scene.start("Adventure", { chapterId: CHAPTERS[0].id, intro: true });
  else goHome(scene);
}

/**
 * The home screen: the town (lobby, 2026-11-28) when it is on and the player can be online, else the button menu.
 * Under-13s play offline, so they always get the menu; the town itself falls back to the menu when offline.
 */
export function goHome(scene: Phaser.Scene, at?: string): void {
  if (state.settings.townLobby && state.ageGroup !== "child") scene.scene.start("Town", at ? { at } : undefined);
  else scene.scene.start("Menu");
}

/** Label for a "go home" button: back to town (lobby) or the main menu. */
export function homeLabelKey(): "result.town" | "result.menu" {
  return state.settings.townLobby && state.ageGroup !== "child" ? "result.town" : "result.menu";
}

