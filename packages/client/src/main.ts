import Phaser from "phaser";
import { BootScene } from "./scenes/BootScene";
import { LanguageScene } from "./scenes/LanguageScene";
import { PlacementScene } from "./scenes/PlacementScene";
import { MenuScene } from "./scenes/MenuScene";
import { BattleScene } from "./scenes/BattleScene";
import { ResultScene } from "./scenes/ResultScene";
import { ReviewScene } from "./scenes/ReviewScene";
import { SpellScene } from "./scenes/SpellScene";
import { AdventureScene } from "./scenes/AdventureScene";
import { PracticeScene } from "./scenes/PracticeScene";
import { HouseScene } from "./scenes/HouseScene";
import { ShopScene } from "./scenes/ShopScene";
import { LeaderboardScene } from "./scenes/LeaderboardScene";
import { SettingsScene } from "./scenes/SettingsScene";
import { TownScene } from "./scenes/TownScene";
import { ArtSampleScene } from "./scenes/ArtSampleScene";
import { BackdropScene } from "./scenes/BackdropScene";
import { TitleScene } from "./scenes/TitleScene";
import { installMusicHooks } from "./music";
import { finishLoginFromUrl } from "./net/login";
import { installErrorReports } from "./net/errorReport";
import { AvatarScene } from "./scenes/AvatarScene";

// Pick a landscape or portrait virtual resolution once, from the device shape. The short side is
// fixed (540) and the long side follows the screen's aspect ratio (within limits) to avoid letterboxing.
const portrait = window.innerHeight > window.innerWidth * 1.1;
const aspect = Math.max(window.innerWidth, window.innerHeight) / Math.max(1, Math.min(window.innerWidth, window.innerHeight));
const long = Math.round(Math.min(1200, Math.max(960, 540 * aspect)));
const width = portrait ? 540 : long;
const height = portrait ? long : 540;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width,
  height,
  backgroundColor: "#1a1423",
  pixelArt: true,
  roundPixels: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [BootScene, TitleScene, AvatarScene, LanguageScene, PlacementScene, MenuScene, BattleScene, ResultScene, ReviewScene, SpellScene, AdventureScene, PracticeScene, HouseScene, ShopScene, LeaderboardScene, SettingsScene, TownScene, ArtSampleScene, BackdropScene],
});

// uncaught errors in the released game go to our server (operations page and host logs)
if (import.meta.env.PROD) installErrorReports(() => game.scene.getScenes(true)[0]?.scene.key);

// Expose for automated browser tests / debugging.
(window as unknown as { __game: Phaser.Game }).__game = game;

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

// If the device rotates to the other orientation, reload into the matching layout.
let lastPortrait = portrait;
window.addEventListener("resize", () => {
  const p = window.innerHeight > window.innerWidth * 1.1;
  if (p !== lastPortrait) {
    lastPortrait = p;
    const active = game.scene.getScenes(true)[0]?.scene.key;
    if (active !== "Battle" && active !== "Town") location.reload();
  }
});

installMusicHooks();

// back from Google / an email sign-in link: hand the login to our server (the token is removed from the address bar)
void finishLoginFromUrl();
