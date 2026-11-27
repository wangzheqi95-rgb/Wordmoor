/** Word bank v2 batches, registered here so every tool and the game load them (docs/wordbank-plan.md). */
import type { LearningLang } from "@lingo/shared";
import enA1 from "./en-a1.js";
import enA2 from "./en-a2.js";
import enB1 from "./en-b1.js";
import jaA1 from "./ja-a1.js";
import jaA2 from "./ja-a2.js";
import jaB1 from "./ja-b1.js";

export const BATCHES: { lang: LearningLang; name: string; text: string }[] = [
  { lang: "en", name: "en-a1", text: enA1 },
  { lang: "en", name: "en-a2", text: enA2 },
  { lang: "en", name: "en-b1", text: enB1 },
  { lang: "ja", name: "ja-a1", text: jaA1 },
  { lang: "ja", name: "ja-a2", text: jaA2 },
  { lang: "ja", name: "ja-b1", text: jaB1 },
];
