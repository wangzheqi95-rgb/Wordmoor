import { describe, expect, it } from "vitest";
import { loadLanguageLevels, loadSeedBank } from "../src/index.js";

describe("fog-tier stage words", () => {
  const bank = loadSeedBank();
  for (const lang of ["en", "ja", "es", "zh"] as const) {
    it(`${lang}: every word of every chapter and tier is in the bank`, async () => {
      const have = new Set(bank.filter((e) => e.lang === lang).map((e) => e.lemma));
      const levels = await loadLanguageLevels(lang);
      expect(Object.keys(levels).length).toBe(15);
      const missing: string[] = [];
      for (const [ch, tiers] of Object.entries(levels)) for (const [t, stages] of tiers.entries()) {
        if (t > 0) expect(stages, `${ch} tier ${t}`).not.toBeNull();
        for (const [name, pool] of stages ?? []) {
          expect(name.length).toBe(3);
          for (const w of [...name, ...pool]) if (!have.has(w)) missing.push(`${ch}/${t}/${w}`);
        }
      }
      expect(missing).toEqual([]);
    });
  }
});
