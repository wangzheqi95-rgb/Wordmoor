/** Languages a player can LEARN. */
export const LEARNING_LANGS = ["en", "ja", "es", "zh"] as const;
export type LearningLang = (typeof LEARNING_LANGS)[number];

/** Languages a player can use as NATIVE / UI language. */
export const NATIVE_LANGS = ["zh-Hant", "zh-Hans", "en", "ja", "es"] as const;
export type NativeLang = (typeof NATIVE_LANGS)[number];

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type Cefr = (typeof CEFR_LEVELS)[number];

export const PARTS_OF_SPEECH = [
  "noun", "verb", "adj", "adv", "pron", "prep", "conj", "num", "interj", "phrase",
] as const;
export type PartOfSpeech = (typeof PARTS_OF_SPEECH)[number];

/** One vocabulary concept in a learning language. */
export interface WordEntry {
  id: string;
  lang: LearningLang;
  lemma: string;
  /** kana for Japanese, pinyin for Mandarin. */
  reading?: string;
  pos: PartOfSpeech;
  cefr: Cefr;
  /** Meaning shown as an answer option, keyed by native language. */
  translations: Partial<Record<NativeLang, string>>;
  /** A short example sentence in the learning language (word bank v2). */
  example?: string;
  /** Free tags, e.g. "topic:food", "root:act" (related words; at most 2 per match share a root). */
  tags?: string[];
  /** "draft" = AI-drafted, waiting for native review; "reviewed" = checked by a native speaker. */
  status?: "draft" | "reviewed";
}

/** Native languages that make no sense for a given learning language (same language). */
export function isSameLanguage(learning: LearningLang, native: NativeLang): boolean {
  if (learning === "zh") return native === "zh-Hant" || native === "zh-Hans";
  return learning === native;
}

export function isLearningLang(v: unknown): v is LearningLang {
  return typeof v === "string" && (LEARNING_LANGS as readonly string[]).includes(v);
}
export function isNativeLang(v: unknown): v is NativeLang {
  return typeof v === "string" && (NATIVE_LANGS as readonly string[]).includes(v);
}
export function isCefr(v: unknown): v is Cefr {
  return typeof v === "string" && (CEFR_LEVELS as readonly string[]).includes(v);
}
