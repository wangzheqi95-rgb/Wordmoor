import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { readPng } from "../src/png.js";
import { A_FRAME, A_POSES } from "../src/importAvatarA.js";

const sheet = readPng(fileURLToPath(new URL("../../client/public/assets/avatarA/full.png", import.meta.url)));
/** Top and bottom opaque rows of a frame. */
function rows(i: number): { top: number; feet: number } {
  let top = A_FRAME, feet = -1;
  for (let y = 0; y < A_FRAME; y++) for (let x = 0; x < A_FRAME; x++) {
    if (sheet.data[(y * sheet.width + i * A_FRAME + x) * 4 + 3] < 128) continue;
    top = Math.min(top, y); feet = Math.max(feet, y);
  }
  return { top, feet };
}

describe("style A character frames (play-test 2026-11-28)", () => {
  const idx = (p: string) => A_POSES.indexOf(p as never);
  it("every pose stands on the same foot row", () => {
    const feet = new Set(A_POSES.map((_, i) => rows(i).feet));
    expect([...feet]).toEqual([42]);
  });
  it("walking is as tall as standing (side walk no longer 4 rows taller)", () => {
    const side = rows(idx("sideStand")).top;
    for (const p of ["sideWalkA", "sideWalkB", "sideWalkC"]) expect(rows(idx(p)).top).toBe(side);
    // front / back walking: at most the hair tuft and a one-row step bob above standing
    for (const [stand, walks] of [["frontStand", ["frontWalkA", "frontWalkB"]], ["backStand", ["backWalkA", "backWalkB"]]] as const) {
      for (const w of walks) expect(rows(idx(stand)).top - rows(idx(w)).top).toBeLessThanOrEqual(2);
    }
  });
  it("front faces have two dark eyes with skin between them and the bangs", () => {
    const px = (i: number, x: number, y: number) => [...sheet.data.subarray((y * sheet.width + i * A_FRAME + x) * 4, (y * sheet.width + i * A_FRAME + x) * 4 + 4)];
    const dark = (c: number[]) => c[3] > 127 && c[0] < 110 && c[1] < 90;
    const skin = (c: number[]) => c[3] > 127 && c[0] > 200 && c[1] > 150;
    for (const [i, ex, ey] of [[0, [18, 25], 25], [1, [18, 25], 24], [2, [18, 25], 25]] as const) {
      for (const x of ex) {
        expect(dark(px(i, x, ey)) && dark(px(i, x, ey + 1))).toBe(true);
        expect(skin(px(i, x, ey - 1))).toBe(true);
      }
    }
  });
});
