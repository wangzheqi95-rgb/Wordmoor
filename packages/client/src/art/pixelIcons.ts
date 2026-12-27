/**
 * Our own 12x12 pixel icons for the HUD (review 2026-12-03: the system emoji clashed with the pixel art, and 🛒 drew
 * grey like a disabled button). Drawn from text maps, scaled by whole numbers only, never smoothed.
 * Colours follow the warm town palette (art-direction.md): warm dark-brown ink instead of black.
 */
import Phaser from "phaser";

const PAL: Record<string, string> = {
  k: "#2b1d14", y: "#f2c14e", Y: "#b8862b", w: "#fff3d6", p: "#e8dcc0", b: "#6b9bd1", B: "#3f6a9a",
  r: "#c8553d", R: "#8a3324", g: "#7bb35a", G: "#4a7a3a", n: "#9a6a3e", N: "#5e3f25", s: "#b7bec2", S: "#6f777c", a: "#b8a68e", A: "#7a6650",
};

const ICONS: Record<string, string[]> = {
  lock: [
    "............", "....kkkk....", "...kSSSSk...", "..kS.kk.Sk..", "..kS....Sk..", ".kkkkkkkkkk.",
    ".kyyyyyyyyk.", ".kyyykkyyyk.", ".kYYYkkYYYk.", ".kYYYYYYYYk.", ".kkkkkkkkkk.", "............",
  ],
  trophy: [
    "............", ".kkkkkkkkkk.", "kykyyyyyywky", "kykyyyyyywky", ".kkyyyyyykk.", "..kyyyyyyk..",
    "...kyyyyk...", "....kYYk....", ".....kk.....", "....kyyk....", "...kYYYYk...", "...kkkkkk...",
  ],
  shop: [
    "............", ".kkkkkkkkkk.", "krwrwrwrwrwk", "kRwRwRwRwRwk", ".kkkkkkkkkk.", ".kn......nk.",
    ".kn.kkkk.nk.", ".kn.kyyk.nk.", ".kn.kkkk.nk.", ".knnnnnnnnk.", ".kNNNNNNNNk.", ".kkkkkkkkkk.",
  ],
  shirt: [
    "............", "...kk..kk...", ".kkbbkkbbkk.", "kbbbbbbbbbbk", "kbbbbbbbbbbk", ".kkkbbbbkkk.",
    "...kbbbbk...", "...kbbbbk...", "...kbbbbk...", "...kBBBBk...", "...kkkkkk...", "............",
  ],
  friends: [
    "............", "..kkk...kkk.", ".kpppk.kpppk", ".kpppk.kpppk", "..kkk...kkk.", ".kbbbk.kgggk",
    "kbbbbbkggggk", "kbbbbbkggggk", "kBBBBBkGGGGk", "kkkkkkkkkkkk", "............", "............",
  ],
  menu: [
    "............", ".kkkkkkkkkk.", ".kwwwwwwwwk.", ".kkkkkkkkkk.", "............", ".kkkkkkkkkk.",
    ".kwwwwwwwwk.", ".kkkkkkkkkk.", "............", ".kkkkkkkkkk.", ".kwwwwwwwwk.", ".kkkkkkkkkk.",
  ],
  gear: [
    "....kkkk....", ".kk.kaak.kk.", ".kakaaaakak.", ".kaaakkaaak.", "kkaak..kaakk", "kaak....kaak",
    "kaak....kaak", "kkaak..kaakk", ".kaaakkaaak.", ".kakaaaakak.", ".kk.kaak.kk.", "....kkkk....",
  ],
  map: [
    "kkkkkkkkkkkk", "kpppgggpppbk", "kppggggppbbk", "kpgggppprbbk", "kpggpprprbbk", "kppppprppbbk",
    "kbbppppppbpk", "kbbbpppggppk", "kbbbppggggpk", "kbbpppggggpk", "kppppppgggpk", "kkkkkkkkkkkk",
  ],
  swords: [
    "k..........k", "ksk......ksk", ".ksk....ksk.", "..ksk..ksk..", "...kskksk...", "....kssk....",
    "....kssk....", "...kskksk...", "..nnk..knn..", ".knnk..knnk.", "kyk......kyk", "kk........kk",
  ],
  book: [
    "............", ".kkkk..kkkk.", "kppppkkppppk", "kpkkpkkpkkpk", "kppppkkppppk", "kpkkpkkpkkpk",
    "kppppkkppppk", "kpkkpkkppppk", "kppppkkppppk", "krrrrrrrrrrk", ".kkkkkkkkkk.", "............",
  ],
  house: [
    ".....kk.....", "....krrk....", "...krrrrk...", "..krrrrrrk..", ".krRRRRRRrk.", "kkkkkkkkkkkk",
    ".kppppppppk.", ".kbbppkkkpk.", ".kbbppknkpk.", ".kppppknkpk.", ".kppppknkpk.", "kkkkkkkkkkkk",
  ],
  chat: [
    "............", ".kkkkkkkkkk.", "kwwwwwwwwwwk", "kwwwwwwwwwwk", "kwkkwkkwkkwk", "kwwwwwwwwwwk",
    "kwwwwwwwwwwk", ".kkwwkkkkkk.", ".kwwk.......", ".kwk........", ".kk.........", "............",
  ],
  target: [
    "....kkkk....", "..kkrrrrkk..", ".krrwwwwrrk.", ".krwwwwwwrk.", "krwwrrrrwwrk", "krwwrRRrwwrk",
    "krwwrRRrwwrk", "krwwrrrrwwrk", ".krwwwwwwrk.", ".krrwwwwrrk.", "..kkrrrrkk..", "....kkkk....",
  ],
  pin: [
    "....kkkk....", "...krrrrk...", "..krrwrrrk..", "..krwwrrrk..", "..krrrrrrk..", "..krrrrrrk..",
    "...krrrrk...", "....krrk....", "....krrk....", ".....kk.....", "............", "............",
  ],
  medal: [
    ".kbbk..kbbk.", ".kbbbkkbbbk.", "..kbbbbbbk..", "...kbbbbk...", "....kkkk....", "...kyyyyk...",
    "..kyywwyyk..", "..kywyyyyk..", "..kyyyyyYk..", "..kyyyyYYk..", "...kYYYYk...", "....kkkk....",
  ],
  sun: [
    "......y.....", "..y...y...y.", "...y.....y..", ".....kkk....", "....kyyyk...", "yy.kyyyyyk.y",
    "...kyyyyyk..", "....kyyyk...", ".....kkk....", "...y.....y..", "..y...y...y.", "......y.....",
  ],
  moon: [
    "....kkkk....", "..kkyyyk....", ".kyyyyk.....", ".kyyyk......", "kyyyk.......", "kyyyk.......",
    "kyyyk.......", "kyyyyk......", ".kyyyyk.....", ".kyyyyykkk..", "..kkyyyyyk..", "....kkkkk...",
  ],
};

/** Emoji used across the HUD -> our icon (anything not listed keeps its text). */
export const EMOJI_ICON: Record<string, string> = {
  "🏆": "trophy", "🏪": "shop", "🛒": "shop", "👕": "shirt", "👥": "friends", "☰": "menu", "⚙": "gear",
  "🗺": "map", "⚔": "swords", "📖": "book", "🏠": "house", "💬": "chat", "☀": "sun", "🌙": "moon", "🎯": "target", "📍": "pin", "🏅": "medal", "🔒": "lock",
};

/** Texture key for an icon (made once per game). */
export function iconKey(scene: Phaser.Scene, name: string): string | null {
  // drawn art from the art line replaces a text-map icon when it is loaded (BootScene: "pxart_<name>")
  if (scene.textures.exists(`pxart_${name}`)) return `pxart_${name}`;
  const rows = ICONS[name];
  if (!rows) return null;
  const key = `pxicon_${name}`;
  if (scene.textures.exists(key)) return key;
  const c = document.createElement("canvas"); c.width = 12; c.height = 12;
  const g = c.getContext("2d")!;
  rows.forEach((row, y) => { for (let x = 0; x < 12; x++) { const col = PAL[row[x] ?? "."]; if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); } } });
  scene.textures.addCanvas(key, c);
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/** An icon image at a whole-number scale (2 = 24 px), or null if there is no pixel icon for that emoji. */
export function pixelIcon(scene: Phaser.Scene, x: number, y: number, emoji: string, scale = 2): Phaser.GameObjects.Image | null {
  const name = EMOJI_ICON[emoji];
  const key = name ? iconKey(scene, name) : null;
  return key ? scene.add.image(Math.round(x), Math.round(y), key).setScale(Math.max(1, Math.round(scale))) : null;
}
