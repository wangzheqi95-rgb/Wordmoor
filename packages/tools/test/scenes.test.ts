import { describe, expect, it } from "vitest";
import { createImage } from "../src/sprite.js";
import { gridFromMask, gridSize, keyOutMagenta, validGrid } from "../src/importScenes.js";

describe("scene backdrops", () => {
  it("square cells, never stretched: town 48 wide, houses fit their tier grid, others ~32px", () => {
    expect(gridSize("town", 1376, 768)).toMatchObject({ cols: 48, rows: 26, ox: 0, oy: 0 });
    expect(gridSize("town", 1536, 1024)).toMatchObject({ cols: 48, rows: 32, cell: 32 });
    const hut = gridSize("house-hut", 1024, 768); // 8x7 grid in a 4:3 image
    expect(hut).toMatchObject({ cols: 8, rows: 7 });
    expect(hut.cell).toBeCloseTo(768 / 7);
    expect(hut.ox).toBeCloseTo((1024 - 8 * (768 / 7)) / 2);
    expect(hut.oy).toBe(0);
    expect(gridSize("house-manor", 1376, 768)).toMatchObject({ cols: 22, rows: 15 });
    expect(gridSize("demo", 1376, 768)).toMatchObject({ cols: 43, rows: 24 });
  });
  it("reads a black/white mask per cell", () => {
    const m = createImage(40, 20);
    for (let y = 0; y < 20; y++) for (let x = 0; x < 40; x++) m.data.set(x >= 20 ? [255, 255, 255, 255] : [0, 0, 0, 255], (y * 40 + x) * 4);
    const g = gridFromMask(m, 4, 2);
    expect(g.cells).toEqual(["0011", "0011"]);
    expect(validGrid(g)).toBe(true);
    expect(validGrid({ cols: 4, rows: 2, cells: ["0011", "00x1"] })).toBe(false);
    expect(validGrid({ cols: 4, rows: 2, cells: ["0011"] })).toBe(false);
  });
  it("keys out the magenta background of a foreground layer", () => {
    const f = createImage(2, 1);
    f.data.set([255, 0, 255, 255, 40, 120, 60, 255]);
    const o = keyOutMagenta(f);
    expect(o.data[3]).toBe(0);
    expect(o.data[7]).toBe(255);
  });
});
