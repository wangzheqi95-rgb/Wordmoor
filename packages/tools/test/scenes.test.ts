import { describe, expect, it } from "vitest";
import { createImage } from "../src/sprite.js";
import { gridFromMask, gridSize, keyOutMagenta, validGrid } from "../src/importScenes.js";

describe("scene backdrops", () => {
  it("town uses the server's 48x32 grid; other scenes ~32px cells", () => {
    expect(gridSize("town", 1376, 768)).toEqual({ cols: 48, rows: 32 });
    expect(gridSize("house", 1024, 768)).toEqual({ cols: 32, rows: 24 });
    expect(gridSize("house-hut", 1024, 896)).toEqual({ cols: 8, rows: 7 });
    expect(gridSize("house-manor", 1408, 960)).toEqual({ cols: 22, rows: 15 });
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
