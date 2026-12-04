import { NATIVE_LANGS, OPTIONS_PER_QUESTION, createRng, pickDistractors, senses, type WordEntry } from "@lingo/shared";
import { requiredNatives } from "./schema.js";

export interface ValidationReport {
  errors: string[];
  warnings: string[];
  stats: Record<string, { total: number; byCefr: Record<string, number>; byPos: Record<string, number> }>;
}

const KANA = /^[぀-ヿー\s]+$/;

/** How many words per language get the full distractor check, and below what part-of-speech size every word does. */
const DISTRACTOR_SAMPLE = 600, SMALL_POS = 150;

export function validateBank(bank: readonly WordEntry[]): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const stats: ValidationReport["stats"] = {};
  const ids = new Set<string>();

  for (const e of bank) {
    if (ids.has(e.id)) errors.push(`duplicate id ${e.id}`);
    ids.add(e.id);
    for (const n of requiredNatives(e.lang)) {
      if (!e.translations[n]) errors.push(`${e.id}: missing ${n} translation`);
    }
    if (e.lang === "ja" && !e.reading && !KANA.test(e.lemma)) errors.push(`${e.id}: Japanese entry with kanji needs a reading`);
    if (e.lang === "zh" && !e.reading) errors.push(`${e.id}: Mandarin entry needs pinyin`);
    if ((e.lang === "en" || e.lang === "es") && e.reading) warnings.push(`${e.id}: unexpected reading`);
    if (e.lang === "en" && e.translations.en && senses(e.translations.en).some((s) => s.split(/\s+/).includes(e.lemma.toLowerCase()))) {
      warnings.push(`${e.id}: English gloss contains the lemma`);
    }
    const s = (stats[e.lang] ??= { total: 0, byCefr: {}, byPos: {} });
    s.total++;
    s.byCefr[e.cefr] = (s.byCefr[e.cefr] ?? 0) + 1;
    s.byPos[e.pos] = (s.byPos[e.pos] ?? 0) + 1;
  }

  // Same meaning twice in one learning language => two "correct" options possible.
  for (const lang of Object.keys(stats)) {
    const entries = bank.filter((e) => e.lang === lang);
    for (const n of NATIVE_LANGS) {
      const seen = new Map<string, string>();
      for (const e of entries) {
        const t = e.translations[n];
        if (!t) continue;
        for (const sense of senses(t)) {
          const prev = seen.get(sense);
          if (prev && prev !== e.id) warnings.push(`${lang}/${n}: "${sense}" shared by ${prev} and ${e.id} (never shown together)`);
          seen.set(sense, e.id);
        }
      }
    }
    // Every entry must be askable: enough non-clashing distractors for each native language.
    // Checking every word is quadratic (each pick scans the language): with 10,000+ words per language that took minutes.
    // A word can only run short when few same-language words are left after the clash rules, so check every word of a
    // small part of speech and an even sample of the rest (always the same words, so results are repeatable).
    const rng = createRng(1);
    const posCount = new Map<string, number>();
    for (const e of entries) posCount.set(e.pos, (posCount.get(e.pos) ?? 0) + 1);
    const step = Math.max(1, Math.floor(entries.length / DISTRACTOR_SAMPLE));
    for (const [i, e] of entries.entries()) {
      if (i % step !== 0 && (posCount.get(e.pos) ?? 0) >= SMALL_POS) continue;
      for (const n of requiredNatives(e.lang)) {
        try {
          const d = pickDistractors(entries, e, [n], rng); // same language only: pickDistractors keeps just e.lang, so the whole bank is not scanned per word
          if (d.length !== OPTIONS_PER_QUESTION - 1) errors.push(`${e.id}/${n}: not enough distractors`);
        } catch (err) {
          errors.push(String((err as Error).message));
        }
      }
    }
  }
  return { errors, warnings, stats };
}
