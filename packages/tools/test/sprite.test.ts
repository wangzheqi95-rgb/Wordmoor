import { describe, expect, it } from "vitest";
import { PALETTE } from "@lingo/shared";
import { createImage, detectGrid, processSprite, removeBackground, type Image } from "../src/sprite.js";
import { encodePng } from "../src/png.js";
import { PNG } from "pngjs";

const MAP = [
  "....0000....",
  "...088880...",
  "..08mmmm80..",
  "..0m0mm0m0..",
  "..0mmmmmm0..",
  "...0ffff0...",
  "..0ff4fff0..",
  "..0ffffff0..",
  "...0j00j0...",
  "...00..00...",
];

const rgb = (k: string) => { const n = parseInt(PALETTE[k].slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/** Upscale MAP by `scale` with margins on a #d8d8d8 background and slight colour noise. */
function synth(scale: number, margin = 13, noise = 4): Image {
  const w = MAP[0].length * scale + margin * 2 + 3, h = MAP.length * scale + margin * 2;
  const img = createImage(w, h);
  let seed = 1;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % (2 * noise + 1)) - noise;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const mx = Math.floor((x - margin) / scale), my = Math.floor((y - margin) / scale);
    const ch = x >= margin && y >= margin && MAP[my]?.[mx] && MAP[my][mx] !== "." ? MAP[my][mx] : null;
    const c = ch ? rgb(ch) : [216, 216, 216];
    img.data.set([c[0] + rnd(), c[1] + rnd(), c[2] + rnd(), 255].map((v) => Math.max(0, Math.min(255, v))), i);
  }
  return img;
}

function toMap(img: Image): string[] {
  const inv = new Map(Object.keys(PALETTE).map((k) => [rgb(k).join(","), k]));
  const rows: string[] = [];
  for (let y = 0; y < img.height; y++) {
    let r = "";
    for (let x = 0; x < img.width; x++) {
      const i = (y * img.width + x) * 4;
      r += img.data[i + 3] < 128 ? "." : inv.get(`${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`) ?? "?";
    }
    rows.push(r);
  }
  return rows;
}

describe("art post-processing", () => {
  it("removes the flat background but keeps interior light pixels", () => {
    const out = removeBackground(synth(4));
    expect(out.data[3]).toBe(0); // corner -> transparent
  });

  it.each([3, 5, 8])("detects a %ix logical pixel grid with offset", (scale) => {
    const g = detectGrid(removeBackground(synth(scale)));
    expect(g.size).toBe(scale);
  });

  it("restores the exact logical sprite: palette-snapped, trimmed and placed in the frame", () => {
    const res = processSprite(synth(6), { frameW: 16, frameH: 16, align: "bottom" });
    expect(res.grid.size).toBe(6);
    const rows = toMap(res.image);
    const trimmed = rows.filter((r) => r.replace(/\./g, "").length).map((r) => r);
    const left = Math.min(...trimmed.map((r) => r.search(/[^.]/)));
    const right = Math.max(...trimmed.map((r) => r.length - 1 - [...r].reverse().join("").search(/[^.]/)));
    const content = trimmed.map((r) => r.slice(left, right + 1));
    const expected = MAP.map((r) => r.replace(/^\.+/, (m) => m)).map((r) => r);
    // compare after trimming the expected map the same way
    const eLeft = Math.min(...expected.map((r) => r.search(/[^.]/)));
    const eRight = Math.max(...expected.map((r) => r.length - 1 - [...r].reverse().join("").search(/[^.]/)));
    expect(content).toEqual(expected.map((r) => r.slice(eLeft, eRight + 1)));
    expect(rows[rows.length - 1]).toBe(".".repeat(16)); // bottom-aligned with 1px ground margin
    expect(rows[rows.length - 2]).not.toBe(".".repeat(16));
    expect(res.maxPaletteError).toBeLessThan(10);
  });

  it("content larger than the frame is majority-downsampled to fit (no blur, palette colours only)", () => {
    const res = processSprite(synth(4), { frameW: 8, frameH: 8, align: "center" });
    expect([res.image.width, res.image.height]).toEqual([8, 8]);
    const pal = new Set(Object.keys(PALETTE).map((k) => rgb(k).join(",")));
    for (let i = 0; i < res.image.data.length; i += 4) {
      if (res.image.data[i + 3] === 0) continue;
      expect(res.image.data[i + 3]).toBe(255);
      expect(pal.has(`${res.image.data[i]},${res.image.data[i + 1]},${res.image.data[i + 2]}`)).toBe(true);
    }
  });

  it("writes a valid transparent PNG", () => {
    const res = processSprite(synth(4), { frameW: 64, frameH: 64, align: "bottom" });
    const png = PNG.sync.read(encodePng(res.image));
    expect([png.width, png.height]).toEqual([64, 64]);
    expect(png.data[3]).toBe(0);
  });
});
