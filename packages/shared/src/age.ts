/**
 * Age check (design doc §1.1, §16): only the birth year and month are asked (no default, nothing else kept), and
 * only the resulting group is stored.
 *   child (under 13): offline practice only until a parent agrees (no account, nothing sent to the server)
 *   teen (13-17): stricter defaults (house visits: friends only)
 *   adult (18+)
 * Some places set the digital-consent age higher (for example 16 in parts of the EU); that per-country table
 * is a legal decision and is not applied yet.
 */
export const AGE_GROUPS = ["child", "teen", "adult"] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];
export const AGE = { childUnder: 13, adultFrom: 18 } as const;

/** Whole years of age at `now` for someone born in that year and month (counted from the first of the month). */
export function ageInYears(year: number, month: number, now: Date): number {
  let age = now.getUTCFullYear() - year;
  if (now.getUTCMonth() + 1 < month) age--;
  return age;
}

export function ageGroupFrom(year: number, month: number, now: Date = new Date()): AgeGroup | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return null;
  const age = ageInYears(year, month, now);
  if (age < 0 || age > 120) return null;
  return age < AGE.childUnder ? "child" : age < AGE.adultFrom ? "teen" : "adult";
}

export const isAgeGroup = (v: unknown): v is AgeGroup => (AGE_GROUPS as readonly unknown[]).includes(v);
