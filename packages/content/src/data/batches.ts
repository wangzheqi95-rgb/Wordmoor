/** Word bank v2 batches (docs/wordbank-plan.md). Each language has its own list (batches-<lang>.ts): register a new
 * batch there, so the game client can load only the language being learned. */
import type { BatchSource } from "./batch-type.js";
import { BATCHES_EN } from "./batches-en.js";
import { BATCHES_ES } from "./batches-es.js";
import { BATCHES_JA } from "./batches-ja.js";
import { BATCHES_ZH } from "./batches-zh.js";

export type { BatchSource };
export const BATCHES: BatchSource[] = [...BATCHES_EN, ...BATCHES_JA, ...BATCHES_ES, ...BATCHES_ZH];
