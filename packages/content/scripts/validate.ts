import { BANK_META, loadSeedBank, validateBank } from "../src/index.js";

const report = validateBank(loadSeedBank());
console.log(`Word bank ${BANK_META.version} — review status: ${BANK_META.reviewStatus}`);
for (const [lang, s] of Object.entries(report.stats)) {
  console.log(`  ${lang}: ${s.total} entries  cefr=${JSON.stringify(s.byCefr)}  pos=${JSON.stringify(s.byPos)}`);
}
for (const w of report.warnings) console.warn(`  warn: ${w}`);
for (const e of report.errors) console.error(`  ERROR: ${e}`);
console.log(`${report.errors.length} error(s), ${report.warnings.length} warning(s)`);
process.exit(report.errors.length ? 1 : 0);
