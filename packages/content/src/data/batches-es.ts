/** Word bank v2 batches for es: add a new es batch here (import + one row at the end). Split per language so the game loads only the language being learned. */
import type { BatchSource } from "./batch-type.js";
import esA1 from "./es-a1.js";
import esA2 from "./es-a2.js";
import esB1 from "./es-b1.js";
import esB1b from "./es-b1b.js";
import esB2a from "./es-b2a.js";
import esB2b from "./es-b2b.js";
import esA2b from "./es-a2b.js";
import esB1c from "./es-b1c.js";
import esB2c from "./es-b2c.js";
import esB2d from "./es-b2d.js";
import esA2c from "./es-a2c.js";
import esB1d from "./es-b1d.js";
import esB1e from "./es-b1e.js";
import esAdv2 from "./es-adv2.js";
import esCore1 from "./es-core1.js";
import esAdv3 from "./es-adv3.js";
import esBulk1a from "./es-bulk1a.js";
import esBulk1b from "./es-bulk1b.js";
import esBulk1c from "./es-bulk1c.js";
import esBulk1d from "./es-bulk1d.js";
import esBulk1e from "./es-bulk1e.js";
import esBulk1f from "./es-bulk1f.js";
import esBulk1g from "./es-bulk1g.js";
import esBulk2 from "./es-bulk2.js";

export const BATCHES_ES: BatchSource[] = [
  { lang: "es", name: "es-a1", text: esA1 },
  { lang: "es", name: "es-a2", text: esA2 },
  { lang: "es", name: "es-b1", text: esB1 },
  { lang: "es", name: "es-b1b", text: esB1b },
  { lang: "es", name: "es-b2a", text: esB2a },
  { lang: "es", name: "es-b2b", text: esB2b },
  { lang: "es", name: "es-a2b", text: esA2b },
  { lang: "es", name: "es-b1c", text: esB1c },
  { lang: "es", name: "es-b2c", text: esB2c },
  { lang: "es", name: "es-b2d", text: esB2d },
  { lang: "es", name: "es-a2c", text: esA2c },
  { lang: "es", name: "es-b1d", text: esB1d },
  { lang: "es", name: "es-b1e", text: esB1e },
  { lang: "es", name: "es-adv2", text: esAdv2 },
  { lang: "es", name: "es-core1", text: esCore1 },
  { lang: "es", name: "es-adv3", text: esAdv3 },
  { lang: "es", name: "es-bulk1a", text: esBulk1a },
  { lang: "es", name: "es-bulk1b", text: esBulk1b },
  { lang: "es", name: "es-bulk1c", text: esBulk1c },
  { lang: "es", name: "es-bulk1d", text: esBulk1d },
  { lang: "es", name: "es-bulk1e", text: esBulk1e },
  { lang: "es", name: "es-bulk1f", text: esBulk1f },
  { lang: "es", name: "es-bulk1g", text: esBulk1g },
  { lang: "es", name: "es-bulk2", text: esBulk2 },
];
