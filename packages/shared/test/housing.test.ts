import { describe, expect, it } from "vitest";
import { buyItem, newHouse, placeItem, sellItem, shopToday, upgradeHouse, dailyRotation, FURNITURE, HOUSE_TIERS } from "../src/index.js";

const day = "2026-11-27";
const rich = { coins: 100_000, level: 60 };

describe("housing", () => {
  it("buys permanent items and today's rotation, nothing else", () => {
    const h = newHouse();
    expect(buyItem(h, rich, "stool", day, "a").ok).toBe(true);
    const rot = dailyRotation(day)[0];
    expect(buyItem(h, rich, rot.id, day, "b").ok).toBe(true);
    const notToday = FURNITURE.find((f) => !f.permanent && !shopToday(day).includes(f));
    if (notToday) expect(buyItem(h, rich, notToday.id, day, "c")).toEqual({ ok: false, error: "not-in-shop" });
    expect(buyItem(h, rich, "nope", day, "d")).toEqual({ ok: false, error: "unknown-item" });
  });
  it("checks coins and level", () => {
    expect(buyItem(newHouse(), { coins: 10, level: 60 }, "stool", day, "a")).toEqual({ ok: false, error: "not-enough-coins" });
    expect(buyItem(newHouse(), { coins: 9999, level: 1 }, "bookshelf", day, "a")).toEqual({ ok: false, error: "level-too-low" });
  });
  it("sells back at 30%", () => {
    const b = buyItem(newHouse(), { coins: 1000, level: 1 }, "stool", day, "x");
    if (!b.ok) throw new Error();
    expect(b.value.coins).toBe(900);
    const s = sellItem(b.value.house, { coins: 900, level: 1 }, "x");
    expect(s.ok && s.value.coins).toBe(930);
    expect(s.ok && s.value.house.items).toHaveLength(0);
  });
  it("upgrades houses only upwards, gated by level and coins", () => {
    const h = newHouse();
    expect(upgradeHouse(h, { coins: 1999, level: 10 }, "wooden")).toEqual({ ok: false, error: "not-enough-coins" });
    expect(upgradeHouse(h, { coins: 5000, level: 1 }, "wooden")).toEqual({ ok: false, error: "level-too-low" });
    const up = upgradeHouse(h, { coins: 5000, level: 10 }, "wooden");
    expect(up.ok && up.value).toEqual({ house: { tier: "wooden", items: [] }, coins: 3000 });
    if (up.ok) expect(upgradeHouse(up.value.house, rich, "hut")).toEqual({ ok: false, error: "not-an-upgrade" });
  });
  it("places within the grid without overlaps, and can store items", () => {
    let h = newHouse();
    for (const [id, uid] of [["straw_bed", "bed"], ["stool", "s1"], ["stool", "s2"]]) {
      const r = buyItem(h, rich, id, day, uid);
      if (r.ok) h = r.value.house;
    }
    const g = HOUSE_TIERS[0].grid;
    let r = placeItem(h, "bed", { x: 0, y: 0 });
    expect(r.ok).toBe(true);
    if (r.ok) h = r.value;
    expect(placeItem(h, "s1", { x: 1, y: 0 })).toEqual({ ok: false, error: "overlap" });
    expect(placeItem(h, "s1", { x: g.w, y: 0 })).toEqual({ ok: false, error: "out-of-bounds" });
    expect(placeItem(h, "bed", { x: g.w - 1, y: 0 })).toEqual({ ok: false, error: "out-of-bounds" });
    expect(placeItem(h, "s1", { x: 0.5, y: 1 })).toEqual({ ok: false, error: "out-of-bounds" });
    r = placeItem(h, "s1", { x: 2, y: 0 });
    expect(r.ok).toBe(true);
    if (r.ok) h = r.value;
    r = placeItem(h, "bed", null);
    expect(r.ok && r.value.items.find((i) => i.uid === "bed")!.at).toBeNull();
    expect(placeItem(h, "zzz", null)).toEqual({ ok: false, error: "unknown-uid" });
  });
});
