/** Word bank v2 batches for en: add a new en batch here (import + one row at the end). Split per language so the game loads only the language being learned. */
import type { BatchSource } from "./batch-type.js";
import enA1 from "./en-a1.js";
import enA2 from "./en-a2.js";
import enB1 from "./en-b1.js";
import enB1b from "./en-b1b.js";
import enB2a from "./en-b2a.js";
import enB2b from "./en-b2b.js";
import enA2b from "./en-a2b.js";
import enB1c from "./en-b1c.js";
import enB2c from "./en-b2c.js";
import enB2d from "./en-b2d.js";
import enA2c from "./en-a2c.js";
import enB1d from "./en-b1d.js";
import enB1e from "./en-b1e.js";
import enAdv1 from "./en-adv1.js";
import enAdv2 from "./en-adv2.js";
import enCore1 from "./en-core1.js";
import enAdv3 from "./en-adv3.js";
import enBulk1a from "./en-bulk1a.js";
import enBulk1b from "./en-bulk1b.js";
import enBulk1c from "./en-bulk1c.js";
import enBulk1d from "./en-bulk1d.js";
import enBulk1e from "./en-bulk1e.js";
import enBulk1f from "./en-bulk1f.js";
import enBulk1g from "./en-bulk1g.js";
import enBulk1h from "./en-bulk1h.js";

export const BATCHES_EN: BatchSource[] = [
  { lang: "en", name: "en-a1", text: enA1 },
  { lang: "en", name: "en-a2", text: enA2 },
  { lang: "en", name: "en-b1", text: enB1 },
  { lang: "en", name: "en-b1b", text: enB1b },
  { lang: "en", name: "en-b2a", text: enB2a },
  { lang: "en", name: "en-b2b", text: enB2b },
  { lang: "en", name: "en-a2b", text: enA2b },
  { lang: "en", name: "en-b1c", text: enB1c },
  { lang: "en", name: "en-b2c", text: enB2c },
  { lang: "en", name: "en-b2d", text: enB2d },
  { lang: "en", name: "en-a2c", text: enA2c },
  { lang: "en", name: "en-b1d", text: enB1d },
  { lang: "en", name: "en-b1e", text: enB1e },
  { lang: "en", name: "en-adv1", text: enAdv1 },
  { lang: "en", name: "en-adv2", text: enAdv2 },
  { lang: "en", name: "en-core1", text: enCore1 },
  { lang: "en", name: "en-adv3", text: enAdv3 },
  { lang: "en", name: "en-bulk1a", text: enBulk1a },
  { lang: "en", name: "en-bulk1b", text: enBulk1b },
  { lang: "en", name: "en-bulk1c", text: enBulk1c },
  { lang: "en", name: "en-bulk1d", text: enBulk1d },
  { lang: "en", name: "en-bulk1e", text: enBulk1e },
  { lang: "en", name: "en-bulk1f", text: enBulk1f },
  { lang: "en", name: "en-bulk1g", text: enBulk1g },
  { lang: "en", name: "en-bulk1h", text: enBulk1h },
];
