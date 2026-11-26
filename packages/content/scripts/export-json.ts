import { mkdirSync, writeFileSync } from "node:fs";
import { BANK_META, loadSeedBank } from "../src/index.js";

// Export for DB import (e.g. Supabase `words` table).
mkdirSync(new URL("../dist", import.meta.url), { recursive: true });
const out = new URL("../dist/wordbank.json", import.meta.url);
writeFileSync(out, JSON.stringify({ meta: BANK_META, entries: loadSeedBank() }, null, 2));
console.log(`wrote ${out.pathname}`);
