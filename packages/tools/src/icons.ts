/** Generates the PWA icons from a 16x16 pixel map (palette colours, nearest-neighbour). */
import { fileURLToPath } from "node:url";
import { PALETTE } from "@lingo/shared";
import { writePng } from "./png.js";
import { createImage } from "./sprite.js";

const ICON = [
  "0000000000000000",
  "0111111111111110",
  "0111111891111110",
  "0111116666111110",
  "0111166666611110",
  "0111666666661110",
  "0116666666666110",
  "011kkkkkkkkkk110",
  "011kk88kkhhkk110",
  "011kk88kkhhkk110",
  "011kkkkiikkkk110",
  "011kkkkiikkkk110",
  "0bbbbbbiibbbbbb0",
  "0bcbbbbllbbbbcb0",
  "0bbbbbbllbbbbbb0",
  "0000000000000000",
];

export function renderIcon(size: number, padding = 0) {
  const img = createImage(size, size);
  const inner = size - padding * 2;
  const scale = Math.floor(inner / 16);
  const off = Math.floor((size - scale * 16) / 2);
  const bg = parseInt(PALETTE["0"].slice(1), 16);
  for (let i = 0; i < size * size; i++) img.data.set([(bg >> 16) & 255, (bg >> 8) & 255, bg & 255, 255], i * 4);
  ICON.forEach((row, y) => [...row].forEach((ch, x) => {
    const n = parseInt(PALETTE[ch].slice(1), 16);
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      img.data.set([(n >> 16) & 255, (n >> 8) & 255, n & 255, 255], ((off + y * scale + dy) * size + off + x * scale + dx) * 4);
    }
  }));
  return img;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pub = fileURLToPath(new URL("../../client/public/", import.meta.url));
  writePng(`${pub}icon-192.png`, renderIcon(192));
  writePng(`${pub}icon-512.png`, renderIcon(512));
  writePng(`${pub}icon-maskable-512.png`, renderIcon(512, 64)); // safe zone for maskable icons
  console.log("wrote icon-192.png, icon-512.png, icon-maskable-512.png");
}
