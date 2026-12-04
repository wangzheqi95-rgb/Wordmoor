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

import enA2b from "./en-a2b.js";
import enB1c from "./en-b1c.js";
import enB2c from "./en-b2c.js";
import enB2d from "./en-b2d.js";
import jaA2b from "./ja-a2b.js";
import jaB1c from "./ja-b1c.js";
import jaB2c from "./ja-b2c.js";
import jaB2d from "./ja-b2d.js";
import esA2b from "./es-a2b.js";
import esB1c from "./es-b1c.js";
import esB2c from "./es-b2c.js";
import esB2d from "./es-b2d.js";
import zhA2b from "./zh-a2b.js";
import zhB1c from "./zh-b1c.js";
import zhB2c from "./zh-b2c.js";
import zhB2d from "./zh-b2d.js";
import enA2c from "./en-a2c.js";
import enB1d from "./en-b1d.js";
import jaA2c from "./ja-a2c.js";
import jaB1d from "./ja-b1d.js";
import esA2c from "./es-a2c.js";
import esB1d from "./es-b1d.js";
import zhA2c from "./zh-a2c.js";
import zhB1d from "./zh-b1d.js";
import enB1e from "./en-b1e.js";
import jaB1e from "./ja-b1e.js";
import esB1e from "./es-b1e.js";
import zhB1e from "./zh-b1e.js";
import enAdv1 from "./en-adv1.js";
import jaAdv1 from "./ja-adv1.js";
import zhAdv1 from "./zh-adv1.js";
import enAdv2 from "./en-adv2.js";
import jaAdv2 from "./ja-adv2.js";
import esAdv2 from "./es-adv2.js";
import zhAdv2 from "./zh-adv2.js";
import enCore1 from "./en-core1.js";
import jaCore1 from "./ja-core1.js";
import esCore1 from "./es-core1.js";
import zhCore1 from "./zh-core1.js";
import enAdv3 from "./en-adv3.js";
import jaAdv3 from "./ja-adv3.js";
import esAdv3 from "./es-adv3.js";
import zhAdv3 from "./zh-adv3.js";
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
  // round 3 (2026-11-28): A2 / B1 / B2 toward 2,500 words per language, drafts
  { lang: "en", name: "en-a2b", text: enA2b },
  { lang: "en", name: "en-b1c", text: enB1c },
  { lang: "en", name: "en-b2c", text: enB2c },
  { lang: "en", name: "en-b2d", text: enB2d },
  { lang: "ja", name: "ja-a2b", text: jaA2b },
  { lang: "ja", name: "ja-b1c", text: jaB1c },
  { lang: "ja", name: "ja-b2c", text: jaB2c },
  { lang: "ja", name: "ja-b2d", text: jaB2d },
  { lang: "es", name: "es-a2b", text: esA2b },
  { lang: "es", name: "es-b1c", text: esB1c },
  { lang: "es", name: "es-b2c", text: esB2c },
  { lang: "es", name: "es-b2d", text: esB2d },
  { lang: "zh", name: "zh-a2b", text: zhA2b },
  { lang: "zh", name: "zh-b1c", text: zhB1c },
  { lang: "zh", name: "zh-b2c", text: zhB2c },
  { lang: "zh", name: "zh-b2d", text: zhB2d },
  // round 4 (2026-11-28): A2 / B1 toward 3,000 words per language, drafts
  { lang: "en", name: "en-a2c", text: enA2c },
  { lang: "en", name: "en-b1d", text: enB1d },
  { lang: "ja", name: "ja-a2c", text: jaA2c },
  { lang: "ja", name: "ja-b1d", text: jaB1d },
  { lang: "es", name: "es-a2c", text: esA2c },
  { lang: "es", name: "es-b1d", text: esB1d },
  { lang: "zh", name: "zh-a2c", text: zhA2c },
  { lang: "zh", name: "zh-b1d", text: zhB1d },
  { lang: "en", name: "en-b1e", text: enB1e },
  { lang: "ja", name: "ja-b1e", text: jaB1e },
  { lang: "es", name: "es-b1e", text: esB1e },
  { lang: "zh", name: "zh-b1e", text: zhB1e },
  // adventure words (2026-12-04, words-and-stages thread): what the five chapters need that the bank lacked, drafts
  { lang: "en", name: "en-adv1", text: enAdv1 },
  { lang: "ja", name: "ja-adv1", text: jaAdv1 },
  { lang: "zh", name: "zh-adv1", text: zhAdv1 },
  { lang: "en", name: "en-adv2", text: enAdv2 },
  { lang: "ja", name: "ja-adv2", text: jaAdv2 },
  { lang: "es", name: "es-adv2", text: esAdv2 },
  { lang: "zh", name: "zh-adv2", text: zhAdv2 },
  // core everyday words missing at A1 (2026-12-04, words-and-stages thread), drafts
  { lang: "en", name: "en-core1", text: enCore1 },
  { lang: "ja", name: "ja-core1", text: jaCore1 },
  { lang: "es", name: "es-core1", text: esCore1 },
  { lang: "zh", name: "zh-core1", text: zhCore1 },
  // adventure words for the thick-fog (A2) stages and toward 10,000 words (2026-12-04, words-and-stages thread), drafts
  { lang: "en", name: "en-adv3", text: enAdv3 },
  { lang: "ja", name: "ja-adv3", text: jaAdv3 },
  { lang: "es", name: "es-adv3", text: esAdv3 },
  { lang: "zh", name: "zh-adv3", text: zhAdv3 },
];
