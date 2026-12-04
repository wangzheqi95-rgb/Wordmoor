import { cefrDistance, cefrNeighbourhood } from "./cefr.js";
import { shuffle, weightedPick, type Rng } from "./rng.js";
import type { Cefr, LearningLang, NativeLang, WordEntry } from "./types.js";

export const OPTIONS_PER_QUESTION = 4;

/**
 * Question types (design doc §4.7, v3.6 order): meaning = see the word, pick its meaning; listen = hear the word
 * (the client hides the text until the reveal), pick its meaning; fill = a sentence with the word blanked, pick the
 * word (options in the learning language; the word's meaning is shown as a hint so exactly one option fits).
 * Tile spelling is untimed and stays out of battles (spell.ts).
 */
export const QUESTION_KINDS = ["meaning", "listen", "fill", "spell"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];
/** Time limit per type (design doc §4.7). */
export const KIND_TIME_MS: Record<QuestionKind, number> = { meaning: 7000, listen: 8000, fill: 10000, spell: 10000 };
export const BLANK = "＿＿＿";

/** A question as known by the authority (server or offline engine). */
export interface Question {
  kind: QuestionKind;
  /** fill: the example sentence with the word replaced by BLANK. */
  sentence?: string;
  /** spell: the four spellings shown (the right one and three misspellings); optionIds then all name the prompt. */
  optionTexts?: string[];
  promptId: string;
  lemma: string;
  reading?: string;
  /** entry ids, in display order */
  optionIds: string[];
  correctIndex: number;
}

/** What one player sees: prompt + options in that player's native language. */
export interface PlayerQuestion {
  kind: QuestionKind;
  lemma: string;
  /** fill: sentence with a blank, and the word's meaning in this player's language as the hint. */
  sentence?: string;
  hint?: string;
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
/**
 * Topic families (2026-11-28 distractor pass): the bank's free `topic:` tags have many near-synonyms (feeling /
 * feelings / psychology ...), so wrong options look for the same tag first, then the same family.
 */
const TOPIC_FAMILIES: Record<string, readonly string[]> = {
  food: ["food", "drink", "restaurant", "cooking"],
  nature: ["nature", "weather", "environment", "animals", "animal", "geography", "season", "seasons"],
  places: ["travel", "transport", "city", "place", "places", "direction", "position"],
  school: ["school", "education", "language", "grammar", "question"],
  work: ["work", "business", "economy", "money", "shopping", "technology", "tech", "media", "science"],
  home: ["home", "objects", "family", "clothes", "clothing", "fashion", "color", "colour", "colors", "shapes", "size"],
  people: ["people", "relationships", "relationship", "social", "society", "culture", "politics", "law", "communication", "greeting"],
  feelings: ["feelings", "feeling", "psychology", "character", "personality", "opinion"],
  body: ["body", "health", "sport", "sports"],
  leisure: ["hobby", "hobbies", "leisure", "fun", "entertainment", "arts", "art", "music", "play", "fantasy"],
  time: ["time", "number", "numbers", "frequency", "amount", "degree", "speed"],
};
const FAMILY_OF = new Map<string, string>(Object.entries(TOPIC_FAMILIES).flatMap(([f, ts]) => ts.map((t) => [t, f] as [string, string])));

/** The entry's topic tags (without the "topic:" prefix). */
export function topicsOf(e: WordEntry): string[] {
  return (e.tags ?? []).filter((t) => t.startsWith("topic:")).map((t) => t.slice(6));
}
// derived tags are cached per entry: pickDistractors scans the whole language for every question, and with 10,000+
// words per language re-splitting every entry's tags each time made bank validation quadratic in allocations
interface Derived { topics: string[]; fams: string[]; roots: string[] }
const derivedCache = new WeakMap<WordEntry, Derived>();
function derived(e: WordEntry): Derived {
  let d = derivedCache.get(e);
  if (!d) {
    const topics = topicsOf(e);
    d = { topics, fams: topics.map((t) => FAMILY_OF.get(t)).filter((f): f is string => !!f), roots: (e.tags ?? []).filter((t) => t.startsWith("root:")) };
    derivedCache.set(e, d);
  }
  return d;
}
const familiesOf = (e: WordEntry): string[] => derived(e).fams;
const rootsOf = (e: WordEntry): string[] => derived(e).roots;
const cachedTopics = (e: WordEntry): string[] => derived(e).topics;
/** Length of the first sense of the gloss (wrong options of a very different length stand out). */
const glossLen = (e: WordEntry, n: NativeLang): number => [...(e.translations[n] ?? "").split(/[；;,，]/)[0].trim()].length;

/**
 * Pick wrong options that are hard to rule out at a glance (2026-11-28): same part of speech, same CEFR level (one
 * step either way at most), same or related topic, a gloss of similar length; never a synonym of the answer (any
 * overlapping meaning in a player's language) and never a word of the same root. `prefer` (e.g. the adventure
 * chapter's words) is tried first. Falls back step by step so a question can always be built.
 */
export function pickDistractors(
  bank: readonly WordEntry[],
  prompt: WordEntry,
  natives: readonly NativeLang[],
  rng: Rng,
  count = OPTIONS_PER_QUESTION - 1,
  prefer?: ReadonlySet<string>,
): WordEntry[] {
  const roots = rootsOf(prompt);
  const pool = bank.filter(
    (e) => e.lang === prompt.lang && e.id !== prompt.id && e.lemma !== prompt.lemma && hasTranslations(e, natives) &&
      (roots.length === 0 || !rootsOf(e).some((r) => roots.includes(r))),
  );
  const topics = new Set(cachedTopics(prompt)), fams = new Set(familiesOf(prompt));
  const samePos = (e: WordEntry) => e.pos === prompt.pos;
  const near = (e: WordEntry) => cefrDistance(e.cefr, prompt.cefr) <= 1;
  const tiers: ((e: WordEntry) => boolean)[] = [
    (e) => !!prefer?.has(e.id) && samePos(e),
    (e) => samePos(e) && near(e) && cachedTopics(e).some((t) => topics.has(t)),
    (e) => samePos(e) && near(e) && familiesOf(e).some((f) => fams.has(f)),
    (e) => samePos(e) && cefrDistance(e.cefr, prompt.cefr) === 0,
    (e) => samePos(e) && near(e),
    (e) => !!prefer?.has(e.id),
    samePos,
    near,
    () => true,
  ];
  const n0 = natives[0], len = glossLen(prompt, n0);
  const similarLength = (e: WordEntry) => { const l = glossLen(e, n0); return Math.max(l, len) <= 2 * Math.max(1, Math.min(l, len)) + 1; };
  const chosen: WordEntry[] = [];
  const clashes = (e: WordEntry) =>
    [prompt, ...chosen].some((o) =>
      natives.some((n) => translationsOverlap(o.translations[n]!, e.translations[n]!)),
    );
  for (const tier of tiers) {
    const cands = shuffle(rng, pool.filter(tier));
    // within a tier, glosses of a similar length first
    for (const cand of [...cands.filter(similarLength), ...cands.filter((c) => !similarLength(c))]) {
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
  /** Only entries passing this (e.g. words with a usable example for a fill question). Ignored if nothing passes. */
  filter?: (e: WordEntry) => boolean;
  /** Ask only these entry ids (an adventure chapter's words) while any are left; then any word at the levels. */
  only?: ReadonlySet<string>;
}

export function pickPrompt(
  bank: readonly WordEntry[],
  lang: LearningLang,
  natives: readonly NativeLang[],
  rng: Rng,
  opts: PromptPickOptions,
): WordEntry {
  let base = bank.filter((e) => e.lang === lang && hasTranslations(e, natives) && !opts.exclude?.has(e.id));
  if (opts.only) { const only = opts.only; const inSet = base.filter((e) => only.has(e.id)); if (inSet.length) base = inSet; }
  const filtered = opts.filter ? base.filter(opts.filter) : base;
  const allowedLevels = new Set(opts.levels);
  // a filter that leaves nothing at the match's levels is dropped (the caller falls back to a plain question)
  const usable = opts.filter && filtered.some((e) => allowedLevels.has(e.cefr)) ? filtered : base;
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

/**
 * The example sentence with the word blanked, or null when the example does not contain the word as written
 * (inflected forms such as "cries" for "cry" are skipped rather than guessed). en/es match whole words, any case.
 * ja/zh have no word boundaries: words of 2+ characters only; reviewers can add the tag "fill:no" to opt a word out.
 */
export function blankSentence(e: WordEntry): string | null {
  const ex = e.example;
  if (!ex || e.tags?.includes("fill:no")) return null;
  if (e.lang === "ja" || e.lang === "zh") {
    // no spaces between words: a one-character word is too likely to sit inside a longer one (学 in 学校)
    if ([...e.lemma].length < 2) return null;
    const i = ex.indexOf(e.lemma);
    return i < 0 || ex.indexOf(e.lemma, i + 1) >= 0 ? null : ex.slice(0, i) + BLANK + ex.slice(i + e.lemma.length);
  }
  const esc = e.lemma.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^|[^\\p{L}])${esc}(?=$|[^\\p{L}])`, "giu");
  const hits = [...ex.matchAll(re)];
  if (hits.length !== 1) return null;
  const at = hits[0].index! + hits[0][1].length;
  return ex.slice(0, at) + BLANK + ex.slice(at + e.lemma.length);
}

/**
 * The spelling a "spell" question asks for: the word itself (English, Spanish: letters only, 4+), or the kana
 * reading (Japanese, 3+ kana), or the pinyin with tone marks (Mandarin: the wrong options change the tones).
 */
export function spellingOf(e: WordEntry): string | null {
  if (e.lang === "en" || e.lang === "es") return /^\p{L}{4,}$/u.test(e.lemma) ? e.lemma : null;
  if (e.lang === "ja") { const r = e.reading || e.lemma; return /^[ぁ-ゖァ-ヺー]{3,}$/.test(r) ? r : null; }
  // Mandarin: the pinyin with tone marks (a "which tones are right" question)
  return e.reading && [...e.reading].some((c) => TONE_OF.has(c)) ? e.reading : null;
}

/** Pinyin vowels by tone: index 0 is the bare vowel, 1-4 the tone marks. */
const TONE_ROWS = ["aāáǎà", "eēéěè", "iīíǐì", "oōóǒò", "uūúǔù", "üǖǘǚǜ"];
const TONE_OF = new Map<string, { row: string; tone: number }>();
for (const row of TONE_ROWS) for (let t = 1; t <= 4; t++) TONE_OF.set(row[t], { row, tone: t });

/** Pinyin with one or more tones changed (the syllables stay the same), e.g. píngguǒ → pīngguǒ, píngguò. */
export function toneVariants(pinyin: string): string[] {
  const ch = [...pinyin], marks = ch.map((c, i) => [i, TONE_OF.get(c)] as const).filter((m) => m[1]);
  const out = new Set<string>();
  for (const [i, m] of marks) for (let t = 1; t <= 4; t++) if (t !== m!.tone) { const c = [...ch]; c[i] = m!.row[t]; out.add(c.join("")); }
  // two syllables changed at once (only adds variety for longer words)
  for (let a = 0; a + 1 < marks.length; a++) {
    const [i, mi] = marks[a], [j, mj] = marks[a + 1];
    const c = [...ch]; c[i] = mi!.row[(mi!.tone % 4) + 1]; c[j] = mj!.row[(mj!.tone % 4) + 1]; out.add(c.join(""));
  }
  out.delete(pinyin);
  return [...out];
}

const VOWELS = "aeiou";
/** Kana that are easy to mix up (with / without dakuten, small / large). */
const KANA_SWAP: Record<string, string> = {
  か: "が", が: "か", き: "ぎ", ぎ: "き", く: "ぐ", ぐ: "く", け: "げ", げ: "け", こ: "ご", ご: "こ", さ: "ざ", ざ: "さ", し: "じ", じ: "し",
  す: "ず", ず: "す", せ: "ぜ", ぜ: "せ", そ: "ぞ", ぞ: "そ", た: "だ", だ: "た", て: "で", で: "て", と: "ど", ど: "と", は: "ば", ば: "は",
  ひ: "び", び: "ひ", ふ: "ぶ", ぶ: "ふ", へ: "べ", べ: "へ", ほ: "ぼ", ぼ: "ほ", つ: "っ", っ: "つ", や: "ゃ", ゃ: "や", ゆ: "ゅ", ゅ: "ゆ",
  よ: "ょ", ょ: "よ", う: "お", お: "う", ち: "し", ぬ: "め", め: "ぬ", る: "ろ", ろ: "る",
};

/** Three believable misspellings (swapped / dropped / doubled / changed letters or kana), none of them a real word in `avoid`. */
export function misspellings(word: string, lang: LearningLang, rng: Rng, avoid: ReadonlySet<string>): string[] {
  if (lang === "zh") return shuffle(rng, toneVariants(word)).slice(0, 3);
  const ch = [...word], n = ch.length, cands = new Set<string>();
  for (let i = 0; i + 1 < n; i++) if (ch[i] !== ch[i + 1]) { const c = [...ch]; [c[i], c[i + 1]] = [c[i + 1], c[i]]; cands.add(c.join("")); }
  for (let i = 1; i < n; i++) cands.add([...ch.slice(0, i), ...ch.slice(i + 1)].join(""));
  for (let i = 1; i < n; i++) if (ch[i] !== ch[i - 1]) cands.add([...ch.slice(0, i + 1), ch[i], ...ch.slice(i + 1)].join(""));
  if (lang === "ja") for (let i = 0; i < n; i++) { const s = KANA_SWAP[ch[i]]; if (s) cands.add([...ch.slice(0, i), s, ...ch.slice(i + 1)].join("")); }
  else for (let i = 0; i < n; i++) if (VOWELS.includes(ch[i])) for (const v of VOWELS) if (v !== ch[i]) cands.add([...ch.slice(0, i), v, ...ch.slice(i + 1)].join(""));
  const ok = [...cands].filter((c) => c !== word && c.length >= 2 && !avoid.has(c));
  return shuffle(rng, ok).slice(0, 3);
}

/** Whether `kind` can be asked about this word (fill needs a usable example sentence, spell a spellable word). */
export function supportsKind(e: WordEntry, kind: QuestionKind): boolean {
  if (kind === "fill") return blankSentence(e) !== null;
  if (kind === "spell") return spellingOf(e) !== null;
  return true;
}

/**
 * Which type each round of a match uses: the first 3 rounds are always "meaning" (warm-up), then a mix of
 * 2–3 types (design doc §4.7: one match mixes 2–3 types). fill only when the match reaches A2.
 */
export function planKinds(rounds: number, levels: readonly Cefr[], rng: Rng): QuestionKind[] {
  const fillOk = levels.some((l) => l !== "A1");
  const extra: QuestionKind[] = fillOk ? (rng() < 0.5 ? ["listen", "fill"] : rng() < 0.5 ? ["listen"] : ["fill"]) : ["listen"];
  const plan: QuestionKind[] = [];
  for (let r = 0; r < rounds; r++) {
    if (r < 3) { plan.push("meaning"); continue; }
    plan.push(rng() < 0.5 ? "meaning" : extra[Math.floor(rng() * extra.length)]);
  }
  // make sure the mix actually shows up when the match is long enough
  if (rounds > 4 && !plan.some((k) => k !== "meaning")) plan[3 + Math.floor(rng() * (rounds - 3))] = extra[0];
  return plan;
}

export function buildQuestion(
  bank: readonly WordEntry[],
  prompt: WordEntry,
  natives: readonly NativeLang[],
  rng: Rng,
  kind: QuestionKind = "meaning",
  /** Entry ids to take wrong options from first (an adventure chapter's words: same theme). */
  prefer?: ReadonlySet<string>,
): Question {
  const sentence = kind === "fill" ? blankSentence(prompt) : null;
  if (kind === "fill" && !sentence) kind = "meaning";
  if (kind === "spell") {
    const right = spellingOf(prompt);
    const avoid = new Set(bank.filter((e) => e.lang === prompt.lang).flatMap((e) => [e.lemma, e.reading ?? ""]));
    const wrong = right ? misspellings(right, prompt.lang, rng, avoid) : [];
    if (right && wrong.length === 3) {
      const texts = shuffle(rng, [right, ...wrong]);
      return { kind, promptId: prompt.id, lemma: prompt.lemma, reading: prompt.reading, optionIds: texts.map(() => prompt.id), optionTexts: texts, correctIndex: texts.indexOf(right) };
    }
    kind = "meaning"; // not spellable: ask the meaning instead
  }
  const distractors = pickDistractors(bank, prompt, natives, rng, OPTIONS_PER_QUESTION - 1, prefer);
  const ordered = shuffle(rng, [prompt, ...distractors]);
  return {
    kind,
    ...(sentence ? { sentence } : {}),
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
  if (q.kind === "spell") {
    // pick the right spelling; the meaning is the prompt (the word is spoken, not shown)
    const e = byId.get(q.promptId)!;
    return { kind: "spell", lemma: q.lemma, reading: q.reading, hint: e.translations[native] ?? "", options: q.optionTexts ?? [] };
  }
  if (q.kind === "fill") {
    // the options are words in the learning language (same for both players); the hint is the meaning
    const e = byId.get(q.promptId)!;
    return { kind: "fill", lemma: q.lemma, reading: q.reading, sentence: q.sentence, hint: e.translations[native] ?? "", options: q.optionIds.map((id) => byId.get(id)!.lemma) };
  }
  return {
    kind: q.kind,
    lemma: q.lemma,
    reading: q.reading,
    options: q.optionIds.map((id) => byId.get(id)!.translations[native]!),
  };
}
