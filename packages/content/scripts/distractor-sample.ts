/**
 * Writes docs/distractor-sample.md: 200 sample questions (50 per learning language, fixed seed) with each option's
 * part of speech, level and topic, plus overall rates, so a person can check the wrong options at a glance.
 *   npx tsx packages/content/scripts/distractor-sample.ts
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildQuestion, cefrDistance, createRng, pickPrompt, topicsOf, type LearningLang, type NativeLang, type WordEntry } from "@lingo/shared";
import { loadSeedBank } from "../src/index.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const bank = loadSeedBank();
const byId = new Map(bank.map((e) => [e.id, e]));
const NATIVE: Record<LearningLang, NativeLang> = { en: "zh-Hant", ja: "zh-Hant", es: "zh-Hant", zh: "en" };
const PER_LANG = 50;

export function sample(perLang = PER_LANG, seed = 20261128) {
  const rows: { lang: LearningLang; prompt: WordEntry; options: WordEntry[]; correct: number }[] = [];
  for (const lang of ["en", "ja", "es", "zh"] as LearningLang[]) {
    const rng = createRng(seed + lang.charCodeAt(0));
    const used = new Set<string>();
    for (let i = 0; i < perLang; i++) {
      const level = (["A1", "A2", "B1", "B2"] as const)[i % 4];
      const prompt = pickPrompt(bank, lang, [NATIVE[lang]], rng, { levels: [level], exclude: used });
      used.add(prompt.id);
      const q = buildQuestion(bank, prompt, [NATIVE[lang]], rng, "meaning");
      rows.push({ lang, prompt, options: q.optionIds.map((id) => byId.get(id)!), correct: q.correctIndex });
    }
  }
  return rows;
}

export function rates(rows: ReturnType<typeof sample>) {
  let total = 0, pos = 0, level = 0, topic = 0, topicKnown = 0;
  for (const r of rows) for (const o of r.options) {
    if (o === r.prompt) continue;
    total++;
    if (o.pos === r.prompt.pos) pos++;
    if (cefrDistance(o.cefr, r.prompt.cefr) <= 1) level++;
    const pt = topicsOf(r.prompt);
    if (pt.length) { topicKnown++; if (topicsOf(o).some((t) => pt.includes(t))) topic++; }
  }
  return { total, samePos: pos / total, nearLevel: level / total, sameTopic: topic / Math.max(1, topicKnown) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = sample();
  const r = rates(rows);
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const fmt = (e: WordEntry, native: NativeLang, right: boolean) =>
    `${right ? "**" : ""}${e.translations[native] ?? ""}${right ? "**" : ""} <sub>${e.pos}·${e.cefr}·${topicsOf(e)[0] ?? "—"}</sub>`;
  const lines = [
    "# 干擾選項抽樣（200 題）",
    "",
    "> 由 `npx tsx packages/content/scripts/distractor-sample.ts` 產生（固定亂數種子，可重現）。每種學習語言 50 題，A1／A2／B1／B2 輪流；",
    "> 英日西用繁中選項、中文用英文選項。粗體是正解；小字是「詞性·等級·主題」。",
    "",
    `- 干擾項共 ${r.total} 個：**同詞性 ${pct(r.samePos)}**、**等級差一級以內 ${pct(r.nearLevel)}**、**同主題 ${pct(r.sameTopic)}**（正解有主題標籤時）。`,
    "- 規則（packages/shared/src/quiz.ts `pickDistractors`）：冒險章節的字優先 → 同詞性＋同主題＋等級差一級內 → 同詞性＋相近主題 → 同詞性＋同等級 → …；意思和正解重疊的字、同字根的字一律不出；同一層裡翻譯長度相近的優先。",
    "",
  ];
  for (const lang of ["en", "ja", "es", "zh"] as LearningLang[]) {
    lines.push(`## ${lang}`, "", "| # | 題目 | 選項 |", "|---|---|---|");
    rows.filter((x) => x.lang === lang).forEach((x, i) => {
      const native = NATIVE[lang];
      lines.push(`| ${i + 1} | ${x.prompt.lemma}${x.prompt.reading && x.prompt.reading !== x.prompt.lemma ? ` (${x.prompt.reading})` : ""} <sub>${x.prompt.pos}·${x.prompt.cefr}·${topicsOf(x.prompt)[0] ?? "—"}</sub> | ${x.options.map((o, k) => fmt(o, native, k === x.correct)).join(" ／ ")} |`);
    });
    lines.push("");
  }
  writeFileSync(`${ROOT}docs/distractor-sample.md`, lines.join("\n"));
  console.log(`wrote docs/distractor-sample.md: ${rows.length} questions`, r);
}
