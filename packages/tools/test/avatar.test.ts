import { describe, expect, it } from "vitest";
import { AVATAR_H, AVATAR_W, COLOR_KEYS, sheetCells } from "@lingo/shared";
import { createImage } from "../src/sprite.js";
import { detectLayout, extractDressedPart, fillPinholes, gridDownsample, processAvatarSheet, type CellAnchor } from "../src/importAvatar.js";

/** A synthetic 'top' sheet: each cell has a key-yellow torso block at a cell-specific x (to check alignment is kept). */
function synthSheet(scale: number) {
  const n = sheetCells("top").length;
  const img = createImage(AVATAR_W * n * scale, AVATAR_H * scale);
  for (let i = 0; i < img.data.length; i += 4) img.data.set([216, 216, 216, 255], i);
  const yellow = [255, 255, 0];
  for (let k = 0; k < n; k++) {
    const x0 = 6 + (k % 3); // shifts per cell
    for (let y = 17; y < 25; y++) for (let x = x0; x < x0 + 8; x++) {
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
        const px = (k * AVATAR_W + x) * scale + dx, py = y * scale + dy;
        img.data.set([yellow[0] - 3, yellow[1] - 2, yellow[2] + 2, 255], (py * img.width + px) * 4);
      }
    }
  }
  return img;
}

describe("avatar part import", () => {
  it("keeps each cell's position (no trimming) and snaps to the key colour", () => {
    const out = processAvatarSheet(synthSheet(6), "top");
    expect([out.width, out.height]).toEqual([AVATAR_W * sheetCells("top").length, AVATAR_H]);
    const at = (x: number, y: number) => Array.from(out.data.slice((y * out.width + x) * 4, (y * out.width + x) * 4 + 4));
    const key = [255, 255, 0, 255];
    expect(COLOR_KEYS.top[0]).toBe("#ffff00");
    // cell 0 block starts at x=6, cell 1 at x=7 (+24), cell 2 at x=8 (+48)
    expect(at(6, 20)).toEqual(key);
    expect(at(5, 20)[3]).toBe(0);
    expect(at(24 + 7, 20)).toEqual(key);
    expect(at(24 + 6, 20)[3]).toBe(0);
    expect(at(48 + 8, 20)).toEqual(key);
    expect(at(0, 0)[3]).toBe(0); // background removed
  });
  it("exact-size cells pass through unchanged", () => {
    const cell = createImage(AVATAR_W, AVATAR_H);
    cell.data.set([255, 0, 255, 255], (10 * AVATAR_W + 5) * 4);
    const out = gridDownsample(cell, AVATAR_W, AVATAR_H);
    expect(Array.from(out.data.slice((10 * AVATAR_W + 5) * 4, (10 * AVATAR_W + 5) * 4 + 4))).toEqual([255, 0, 255, 255]);
  });
});

describe("sheet layout detection", () => {
  it("one row, a 7x4 grid for 26 body cells, and 4x4 for 14 top cells", () => {
    expect(detectLayout(24 * 26 * 8, 32 * 8, 26)).toEqual({ cols: 26, rows: 1 });
    expect(detectLayout(1344, 1024, 26)).toEqual({ cols: 7, rows: 4 });
    expect(detectLayout(768, 1024, 14)).toEqual({ cols: 4, rows: 4 });
    expect(detectLayout(1152, 256, 6)).toEqual({ cols: 6, rows: 1 });
  });
});

describe("dressed sheet extraction", () => {
  /** One 24x32 cell at scale 4: magenta body column, with (optionally) a Gemini-yellow shirt block, slightly shifted. */
  function dressed(withShirt: boolean, drift = 0) {
    const S = 4, img = createImage(AVATAR_W * S, AVATAR_H * S);
    for (let i = 0; i < img.data.length; i += 4) img.data.set([216, 216, 216, 255], i);
    const fill = (x0: number, y0: number, w: number, h: number, c: number[]) => {
      for (let y = y0 * S + drift; y < (y0 + h) * S + drift; y++) for (let x = x0 * S + drift; x < (x0 + w) * S + drift; x++) img.data.set([...c, 255], (y * img.width + x) * 4);
    };
    fill(7, 4, 10, 27, [0x1a, 0x14, 0x23]);
    fill(8, 5, 8, 25, [255, 0, 255]);
    if (withShirt) { fill(7, 15, 10, 9, [0x1a, 0x14, 0x23]); fill(8, 16, 8, 7, [250, 252, 4]); fill(8, 21, 8, 2, [0xc0, 0xc0, 0]); }
    return img;
  }
  const anchor: CellAnchor = { cx: 12 * 4, bottom: 31 * 4, scale: 4, cellX: 0, cellY: 0, cellW: AVATAR_W * 4, cellH: AVATAR_H * 4 };

  it("keeps only the part, maps Gemini key colours to the game channel, tolerates drift", () => {
    const part = extractDressedPart(dressed(true, 2), [anchor], "top");
    const at = (x: number, y: number) => [...part.data.subarray((y * part.width + x) * 4, (y * part.width + x) * 4 + 4)];
    const hex = (c: string) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 255];
    expect(at(12, 18)).toEqual(hex(COLOR_KEYS.top[0]));
    expect(at(12, 22)).toEqual(hex(COLOR_KEYS.top[1]));
    expect(at(12, 8)[3]).toBe(0); // skin (head) is not part of the top
    expect(at(12, 28)[3]).toBe(0);
    const none = extractDressedPart(dressed(false), [anchor], "top");
    expect(none.data.some((v, i) => i % 4 === 3 && v > 0)).toBe(false);
  });

  it("fills one-pixel holes", () => {
    const img = createImage(AVATAR_W, AVATAR_H);
    for (const x of [10, 12]) img.data.set([255, 255, 0, 255], (5 * AVATAR_W + x) * 4);
    fillPinholes(img, 0);
    expect(img.data[(5 * AVATAR_W + 11) * 4 + 3]).toBe(255);
  });
});
