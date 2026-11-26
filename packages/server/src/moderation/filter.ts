import { existsSync, readFileSync } from "node:fs";
import { ProfanityFilter } from "@lingo/shared";

/**
 * Demo word list (mild insults in the five UI languages) so the pipeline is
 * exercised end to end. Production must supply a maintained, reviewed list via
 * PROFANITY_LIST=/path/to/words.json (array of strings).
 */
const DEMO_WORDS = ["idiot", "stupid", "白痴", "笨蛋", "バカ", "ばか", "tonto", "idiota", "estúpido"];

export function loadFilter(): ProfanityFilter {
  const path = process.env.PROFANITY_LIST;
  if (path && existsSync(path)) {
    const words = JSON.parse(readFileSync(path, "utf8")) as string[];
    return new ProfanityFilter(words);
  }
  return new ProfanityFilter(DEMO_WORDS);
}
