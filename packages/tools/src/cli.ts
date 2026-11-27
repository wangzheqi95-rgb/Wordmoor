/**
 * npm run art -- <source.png> --key mossling --kind battle --size 64 [--height 64] [--align bottom|center] [--dry]
 * Writes packages/client/public/assets/<folder>/<key>.png and marks the manifest entry as provided.
 */
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { readPng, writePng } from "./png.js";
import { processSprite } from "./sprite.js";
import { upsertManifestEntry, type ManifestEntry } from "./manifest.js";

const FOLDERS: Record<ManifestEntry["kind"], string> = {
  battle: "sprites/battle", town: "sprites/town", tile: "tiles", furniture: "furniture", background: "backgrounds",
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    key: { type: "string" },
    kind: { type: "string", default: "battle" },
    size: { type: "string" },
    height: { type: "string" },
    align: { type: "string" },
    tolerance: { type: "string" },
    dry: { type: "boolean", default: false },
  },
});

const src = positionals[0];
const kind = values.kind as ManifestEntry["kind"];
if (!src || !values.key || !(kind in FOLDERS)) {
  console.error("usage: npm run art -- <source.png> --key <manifestKey> --kind battle|town|tile|furniture --size <px> [--height <px>] [--align bottom|center] [--dry]");
  process.exit(2);
}
const defaultSize = { battle: 64, town: 32, tile: 16, furniture: 16, background: 344 }[kind];
const frameW = Number(values.size ?? defaultSize);
const frameH = Number(values.height ?? values.size ?? defaultSize);
const align = (values.align ?? (kind === "battle" || kind === "town" ? "bottom" : "center")) as "bottom" | "center";

const result = processSprite(readPng(src), { frameW, frameH, align, tolerance: values.tolerance ? Number(values.tolerance) : undefined });
console.log(`grid: ${result.grid.size}px blocks (offset ${result.grid.offX},${result.grid.offY}); max palette error ${result.maxPaletteError.toFixed(1)}`);
if (result.maxPaletteError > 40) console.warn("warning: some colours are far from the palette; check the source colours");

const file = `${FOLDERS[kind]}/${values.key.replace(/[^\w-]/g, "-")}.png`;
const root = fileURLToPath(new URL("../../client/public/assets/", import.meta.url));
if (values.dry) {
  console.log(`(dry run) would write ${root}${file}`);
} else {
  writePng(`${root}${file}`, result.image);
  upsertManifestEntry(`${root}manifest.json`, { key: values.key, kind, file, provided: true, frameWidth: frameW, frameHeight: frameH });
  console.log(`wrote ${root}${file} and updated manifest.json (${values.key} provided)`);
}
