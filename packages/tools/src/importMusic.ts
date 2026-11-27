/**
 * Music import (design doc §15.5): takes the files 小黑 makes in Google Flow and turns them into game audio.
 * Put files in art-source/music/ named after the track: title, menu, town, house, battle, boss, victory, defeat
 * (any of .mp4 .mov .webm .mp3 .wav .m4a .ogg — Flow exports video, the sound track is taken out).
 * For each one: audio only, stereo 44.1 kHz AAC (.m4a, plays in every browser including iOS Safari),
 * loudness levelled (stingers a bit louder), loops get a short fade at both ends so the seam is soft.
 * Then the manifest's "music" entry is switched to provided: true. Needs ffmpeg.
 *   npm run art:music [-- --src dir --out dir --manifest file]
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const TRACKS = ["title", "menu", "town", "house", "battle", "boss", "victory", "defeat"] as const;
const STINGERS = new Set(["victory", "defeat"]);
const EXTS = [".mp4", ".mov", ".webm", ".mp3", ".wav", ".m4a", ".ogg"];
const MAX_BYTES = 1.5 * 1024 * 1024;

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const root = resolve(import.meta.dirname, "../../..");
const SRC = resolve(arg("src", join(root, "art-source/music")));
const OUT = resolve(arg("out", join(root, "packages/client/public/assets/music")));
const MANIFEST = resolve(arg("manifest", join(root, "packages/client/public/assets/manifest.json")));

function duration(file: string): number {
  const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim();
  return Number(out) || 0;
}
function hasAudio(file: string): boolean {
  return execFileSync("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", file]).toString().trim() !== "";
}

if (!existsSync(SRC)) { console.log(`No ${SRC} yet: put the Flow files there (named title.mp4, town.mp4, ...).`); process.exit(0); }
mkdirSync(OUT, { recursive: true });
const files = readdirSync(SRC);
const manifest = JSON.parse(readFileSync(MANIFEST, "utf8")) as { music?: Record<string, { file: string; provided: boolean }> };
manifest.music ??= {};
const done: string[] = [], problems: string[] = [];

for (const track of TRACKS) {
  const name = files.find((f) => EXTS.some((e) => f.toLowerCase() === track + e));
  if (!name) continue;
  const src = join(SRC, name);
  if (!hasAudio(src)) { problems.push(`${name}: no sound track in the file`); continue; }
  const len = duration(src);
  const stinger = STINGERS.has(track);
  const fade = stinger ? 0.3 : Math.min(1.5, len / 10);
  const filters = [
    `loudnorm=I=${stinger ? -14 : -18}:TP=-1.5:LRA=11`,
    `afade=t=in:d=${stinger ? 0.02 : fade}`,
    `afade=t=out:st=${Math.max(0, len - fade).toFixed(2)}:d=${fade.toFixed(2)}`,
  ].join(",");
  const out = join(OUT, `${track}.m4a`);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", src, "-vn", "-ac", "2", "-ar", "44100", "-af", filters, "-c:a", "aac", "-b:a", stinger ? "128k" : "96k", out]);
  const bytes = readFileSync(out).length;
  manifest.music[track] = { file: `music/${track}.m4a`, provided: true };
  done.push(`${track}: ${name} -> music/${track}.m4a (${len.toFixed(1)} s, ${(bytes / 1024).toFixed(0)} KB)`);
  if (bytes > MAX_BYTES) problems.push(`${track}: ${(bytes / 1048576).toFixed(1)} MB, over the 1.5 MB guide (shorten the loop)`);
  if (!stinger && len < 30) problems.push(`${track}: only ${len.toFixed(0)} s — it will repeat often; a 60 s+ loop is better`);
  if (stinger && len > 8) problems.push(`${track}: ${len.toFixed(0)} s — stingers should be 3–5 s`);
}
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
console.log(done.length ? done.join("\n") : "No track files found (names: " + TRACKS.join(", ") + ").");
if (problems.length) console.log("\nCheck:\n- " + problems.join("\n- "));
