import { cefrDistance, cefrNeighbourhood } from "./cefr.js";
import { shuffle, weightedPick, type Rng } from "./rng.js";
import type { Cefr, LearningLang, NativeLang, WordEntry } from "./types.js";

export const OPTIONS_PER_QUESTION = 4;

/** A question as known by the authority (server or offline engine). */
export interface Question {
  promptId: string;
  lemma: string;
  reading?: string;
  /** entry ids, in display order */
  optionIds: string[];
  correctIndex: number;
}

/** What one player sees: prompt + options in that player's native language. */
export interface PlayerQuestion {
  lemma: string;
  reading?: string;
  options: string[];
}

/** Split a translation into normalized senses ("run; jog" -> ["run","jog"]). */
export function senses(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)|（[^）]*）/g, "")
    .split(/[,;/、，；]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** True if the two translations share any sense (i.e. would both be "correct"). */
export function translationsOverlap(a: string, b: string): boolean {
  const sa = senses(a);
  const sb = new Set(senses(b));
  return sa.some((s) => sb.has(s));
}

export function hasTranslations(e: WordEntry, natives: readonly NativeLang[]): boolean {
  return natives.every((n) => !!e.translations[n]);
}

/**
 * Pick 3 distractors for `prompt`: same language, same POS, nearby CEFR first,
 * then widening. A candidate is rejected when, in ANY of the players' native
 * languages, its meaning overlaps the answer's or another chosen option's.
 */
export function pickDistractors(
  bank: readonly WordEntry[],
  prompt: WordEntry,
  natives: readonly NativeLang[],
  rng: Rng,
  count = OPTIONS_PER_QUESTION - 1,
): WordEntry[] {
  const pool = bank.filter(
    (e) => e.lang === prompt.lang && e.id !== prompt.id && e.lemma !== prompt.lemma && hasTranslations(e, natives),
  );
  const tiers: ((e: WordEntry) => boolean)[] = [
    (e) => e.pos === prompt.pos && cefrDistance(e.cefr, prompt.cefr) <= 1,
    (e) => e.pos === prompt.pos,
    (e) => cefrDistance(e.cefr, prompt.cefr) <= 1,
    () => true,
  ];
  const chosen: WordEntry[] = [];
  const clashes = (e: WordEntry) =>
    [prompt, ...chosen].some((o) =>
      natives.some((n) => translationsOverlap(o.translations[n]!, e.translations[n]!)),
    );
  for (const tier of tiers) {
    for (const cand of shuffle(rng, pool.filter(tier))) {
      if (chosen.length >= count) return chosen;
      if (chosen.includes(cand) || clashes(cand)) continue;
      chosen.push(cand);
    }
  }
  if (chosen.length < count) {
    throw new Error(`Not enough distractors for ${prompt.id} (${natives.join(",")})`);
  }
  return chosen;
}

export interface PromptPickOptions {
  /** Allowed levels (e.g. the overlap of both players' bands). Falls back to any level if none usable. */
  levels: readonly Cefr[];
  /** Entry ids already used in this battle. */
  exclude?: ReadonlySet<string>;
  /** Extra weight per entry id (e.g. spaced-repetition review items). Default weight 1. */
  weights?: ReadonlyMap<string, number>;
}

export function pickPrompt(
  bank: readonly WordEntry[],
  lang: LearningLang,
  natives: readonly NativeLang[],
  rng: Rng,
  opts: PromptPickOptions,
): WordEntry {
  const usable = bank.filter((e) => e.lang === lang && hasTranslations(e, natives) && !opts.exclude?.has(e.id));
  if (usable.length === 0) throw new Error(`No usable entries for ${lang}`);
  const allowed = new Set(opts.levels);
  let nearPool = usable.filter((e) => allowed.has(e.cefr));
  if (nearPool.length < 4) {
    // Small banks: widen to neighbouring levels before falling back to everything.
    const widened = new Set(opts.levels.flatMap((l) => cefrNeighbourhood(l, 1)));
    nearPool = usable.filter((e) => widened.has(e.cefr));
  }
  const pool = nearPool.length > 0 ? nearPool : usable;
  return weightedPick(rng, pool, (e) => opts.weights?.get(e.id) ?? 1);
}

export function buildQuestion(
  bank: readonly WordEntry[],
  prompt: WordEntry,
  natives: readonly NativeLang[],
  rng: Rng,
): Question {
  const distractors = pickDistractors(bank, prompt, natives, rng);
  const ordered = shuffle(rng, [prompt, ...distractors]);
  return {
    promptId: prompt.id,
    lemma: prompt.lemma,
    reading: prompt.reading,
    optionIds: ordered.map((e) => e.id),
    correctIndex: ordered.indexOf(prompt),
  };
}

export function toPlayerQuestion(
  q: Question,
  byId: ReadonlyMap<string, WordEntry>,
  native: NativeLang,
): PlayerQuestion {
  return {
    lemma: q.lemma,
    reading: q.reading,
    options: q.optionIds.map((id) => byId.get(id)!.translations[native]!),
  };
}
