/** Word bank v2 batches, registered here so every tool and the game load them (docs/wordbank-plan.md). */
import type { LearningLang } from "@lingo/shared";
import enA1 from "./en-a1.js";
import enA2 from "./en-a2.js";
import enB1 from "./en-b1.js";
import enB1b from "./en-b1b.js";
import enB2a from "./en-b2a.js";
import enB2b from "./en-b2b.js";
import jaA1 from "./ja-a1.js";
import jaA2 from "./ja-a2.js";
import jaB1 from "./ja-b1.js";
import jaB1b from "./ja-b1b.js";
import jaB2a from "./ja-b2a.js";
import jaB2b from "./ja-b2b.js";
import esA1 from "./es-a1.js";
import esA2 from "./es-a2.js";
import esB1 from "./es-b1.js";
import esB1b from "./es-b1b.js";
import esB2a from "./es-b2a.js";
import esB2b from "./es-b2b.js";
import zhA1 from "./zh-a1.js";
import zhA2 from "./zh-a2.js";
import zhB1 from "./zh-b1.js";
import zhB1b from "./zh-b1b.js";
import zhB2a from "./zh-b2a.js";
import zhB2b from "./zh-b2b.js";

export const BATCHES: { lang: LearningLang; name: string; text: string }[] = [
  { lang: "en", name: "en-a1", text: enA1 },
  { lang: "en", name: "en-a2", text: enA2 },
  { lang: "en", name: "en-b1", text: enB1 },
  { lang: "en", name: "en-b1b", text: enB1b },
  { lang: "en", name: "en-b2a", text: enB2a },
  { lang: "en", name: "en-b2b", text: enB2b },
  { lang: "ja", name: "ja-a1", text: jaA1 },
  { lang: "ja", name: "ja-a2", text: jaA2 },
  { lang: "ja", name: "ja-b1", text: jaB1 },
  { lang: "ja", name: "ja-b1b", text: jaB1b },
  { lang: "ja", name: "ja-b2a", text: jaB2a },
  { lang: "ja", name: "ja-b2b", text: jaB2b },
  { lang: "es", name: "es-a1", text: esA1 },
  { lang: "es", name: "es-a2", text: esA2 },
  { lang: "es", name: "es-b1", text: esB1 },
  { lang: "es", name: "es-b1b", text: esB1b },
  { lang: "es", name: "es-b2a", text: esB2a },
  { lang: "es", name: "es-b2b", text: esB2b },
  { lang: "zh", name: "zh-a1", text: zhA1 },
  { lang: "zh", name: "zh-a2", text: zhA2 },
  { lang: "zh", name: "zh-b1", text: zhB1 },
  { lang: "zh", name: "zh-b1b", text: zhB1b },
  { lang: "zh", name: "zh-b2a", text: zhB2a },
  { lang: "zh", name: "zh-b2b", text: zhB2b },
];
