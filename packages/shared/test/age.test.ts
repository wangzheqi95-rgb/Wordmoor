import { describe, expect, it } from "vitest";
import { ageGroupFrom, ageInYears } from "../src/index.js";

describe("age check (design doc §1.1)", () => {
  const now = new Date(Date.UTC(2026, 10, 28)); // 2026-11-28
  it("counts whole years from the birth month", () => {
    expect(ageInYears(2013, 11, now)).toBe(13);
    expect(ageInYears(2013, 12, now)).toBe(12);
  });
  it("groups: under 13 child, 13-17 teen, 18+ adult; nonsense is refused", () => {
    expect(ageGroupFrom(2013, 12, now)).toBe("child");
    expect(ageGroupFrom(2013, 11, now)).toBe("teen");
    expect(ageGroupFrom(2008, 12, now)).toBe("teen");
    expect(ageGroupFrom(2008, 11, now)).toBe("adult");
    expect(ageGroupFrom(1990, 13, now)).toBeNull();
    expect(ageGroupFrom(2030, 1, now)).toBeNull();
    expect(ageGroupFrom(1850, 1, now)).toBeNull();
  });
});
