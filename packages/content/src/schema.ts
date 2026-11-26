import {
  isCefr, isLearningLang, NATIVE_LANGS, PARTS_OF_SPEECH, isSameLanguage,
  type LearningLang, type NativeLang, type PartOfSpeech, type WordEntry,
} from "@lingo/shared";

export const ROW_HEADER = "lemma|reading|pos|cefr|zh-Hant|zh-Hans|en|ja|es";
const COLS = ROW_HEADER.split("|");

export interface BankMeta {
  version: string;
  reviewStatus: "needs-human-review" | "reviewed";
  source: string;
  notes: string;
}

export const BANK_META: BankMeta = {
  version: "0.1.0-seed",
  reviewStatus: "needs-human-review",
  source: "Original entries written for this project (AI-drafted); not copied from any dictionary or word list.",
  notes: "Translations must be checked by native speakers before commercial release.",
};

/** Stable id: <lang>:<lemma>:<pos> */
export function entryId(lang: LearningLang, lemma: string, pos: PartOfSpeech): string {
  return `${lang}:${lemma}:${pos}`;
}

export interface ParseIssue {
  line: number;
  message: string;
}

/** Parse the pipe-separated seed format into entries. Throws on malformed rows. */
export function parseRows(lang: LearningLang, text: string): WordEntry[] {
  const { entries, issues } = parseRowsLenient(lang, text);
  if (issues.length) throw new Error(`${lang}: ${issues.map((i) => `line ${i.line}: ${i.message}`).join("; ")}`);
  return entries;
}

export function parseRowsLenient(lang: LearningLang, text: string): { entries: WordEntry[]; issues: ParseIssue[] } {
  const entries: WordEntry[] = [];
  const issues: ParseIssue[] = [];
  const lines = text.split("\n");
  let sawHeader = false;
  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    if (!sawHeader) {
      if (line !== ROW_HEADER) issues.push({ line: idx + 1, message: "bad header" });
      sawHeader = true;
      return;
    }
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length !== COLS.length) {
      issues.push({ line: idx + 1, message: `expected ${COLS.length} columns, got ${cells.length}` });
      return;
    }
    const [lemma, reading, pos, cefr] = cells;
    if (!lemma) issues.push({ line: idx + 1, message: "empty lemma" });
    if (!(PARTS_OF_SPEECH as readonly string[]).includes(pos)) issues.push({ line: idx + 1, message: `bad pos ${pos}` });
    if (!isCefr(cefr)) issues.push({ line: idx + 1, message: `bad cefr ${cefr}` });
    const translations: Partial<Record<NativeLang, string>> = {};
    NATIVE_LANGS.forEach((n) => {
      const v = cells[COLS.indexOf(n)];
      if (v) translations[n] = v;
    });
    entries.push({
      id: entryId(lang, lemma, pos as PartOfSpeech),
      lang, lemma, pos: pos as PartOfSpeech, cefr: cefr as WordEntry["cefr"], translations,
      ...(reading ? { reading } : {}),
    });
  });
  if (!sawHeader) issues.push({ line: 0, message: "missing header" });
  return { entries, issues };
}

/** Native languages an entry of `lang` must translate into. */
export function requiredNatives(lang: LearningLang): NativeLang[] {
  return NATIVE_LANGS.filter((n) => !isSameLanguage(lang, n));
}

export function isValidLearningLang(v: unknown): v is LearningLang {
  return isLearningLang(v);
}
