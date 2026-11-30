/**
 * Web copies of the big pictures (2026-11-28 performance pass): battle backgrounds, chapter maps and the town / hut
 * backdrops are 1-2.8 MB as PNG. They are encoded as **lossless** WebP (about half the PNG size): lossy WebP
 * (first tried at quality 88) softened the pixel edges and added compression noise next to the crisp characters
 * (小黑's play-test, 2026-11-28). The originals in art-source/scenes/ are the source and are never changed; only the
 * copies served to the game (packages/client/public/assets) are written. Monsters, characters, furniture stay PNG.
 *   npm run art:web        (needs `cwebp`, e.g. `brew install webp`; run again after re-importing scenes / backgrounds)
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const ASSETS = `${ROOT}packages/client/public/assets/`;
const MANIFEST = `${ASSETS}manifest.json`;
/** Scene backdrops used by the live game (the dev "demo" page keeps its PNG). */
const SCENES = new Set(["town", "house-hut", "town-d", "house-hut-d"]);

const SRC = `${ROOT}art-source/scenes/`;

/** Encode art-source/scenes/<name>.png losslessly to the game copy `file` (its extension becomes .webp). */
function toWebp(file: string): { file: string; before: number; after: number } | null {
  const name = file.replace(/^.*\//, "").replace(/\.(png|webp)$/, "");
  const src = `${SRC}${name}.png`;
  if (!existsSync(src)) return null; // not a Flow scene (e.g. the old style-A moor): left as it is
  const outRel = file.replace(/\.(png|webp)$/, ".webp"), out = `${ASSETS}${outRel}`;
  execFileSync("cwebp", ["-quiet", "-lossless", "-z", "9", "-mt", src, "-o", out]);
  const pngCopy = `${ASSETS}${file.replace(/\.(png|webp)$/, ".png")}`;
  if (existsSync(pngCopy)) rmSync(pngCopy); // the game copy only; the original stays in art-source/
  return { file: outRel, before: statSync(src).size, after: statSync(out).size };
}

export function run(scenesOnly = false): string[] {
  const m = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
    entries: { key: string; kind: string; file: string; provided: boolean }[];
    scenes?: { name: string; file: string }[];
  };
  const log: string[] = [];
  let before = 0, after = 0;
  const note = (r: ReturnType<typeof toWebp>, name: string, set: (f: string) => void) => {
    if (!r) return;
    set(r.file); before += r.before; after += r.after;
    log.push(`${name}: ${(r.before / 1024).toFixed(0)} KB -> ${(r.after / 1024).toFixed(0)} KB`);
  };
  if (!scenesOnly) for (const e of m.entries) if (e.kind === "background" && e.provided) note(toWebp(e.file), e.key, (f) => { e.file = f; });
  for (const s of m.scenes ?? []) if (SCENES.has(s.name)) note(toWebp(s.file), `scene ${s.name}`, (f) => { s.file = f; });
  writeFileSync(MANIFEST, JSON.stringify(m, null, 2) + "\n");
  log.push(`total ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB`);
  return log;
}

// --scenes: only the town / hut backdrops (after re-importing scenes; backgrounds keep their WebP)
if (import.meta.url === `file://${process.argv[1]}`) console.log(run(process.argv.includes("--scenes")).join("\n"));
