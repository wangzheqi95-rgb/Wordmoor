/**
 * Check new word-bank batch files before registering them (docs/wordbank-plan.md §5):
 *   npx tsx packages/content/scripts/check-batch.ts <lang> <file.ts> [more files...]
 * Runs the full validator on the current bank plus these files and prints only the problems they add,
 * and how many of their examples can be blanked for a fill question.
 */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { blankSentence, type LearningLang } from "@lingo/shared";
import { loadSeedBank, parseRows, validateBank } from "../src/index.js";

const [lang, ...files] = process.argv.slice(2) as [LearningLang, ...string[]];
const base = loadSeedBank();
const before = validateBank(base);
const added = [];
for (const f of files) {
  const text = (await import(pathToFileURL(resolve(f)).href)).default as string;
  const rows = parseRows(lang, text);
  const bad = rows.filter((e) => !e.example || !blankSentence(e));
  console.log(`${f}: ${rows.length} rows, ${rows.length - bad.length} usable for fill questions`);
  added.push(...rows);
}
const after = validateBank([...base, ...added]);
const newErr = after.errors.filter((e) => !before.errors.includes(e));
const newWarn = after.warnings.filter((w) => !before.warnings.includes(w));
for (const w of newWarn) console.warn(`  warn: ${w}`);
for (const e of newErr) console.error(`  ERROR: ${e}`);
console.log(`${newErr.length} new error(s), ${newWarn.length} new warning(s)`);
process.exit(newErr.length ? 1 : 0);
