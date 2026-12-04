/** Word bank v2 batches for ja: add a new ja batch here (import + one row at the end). Split per language so the game loads only the language being learned. */
import type { BatchSource } from "./batch-type.js";
import jaA1 from "./ja-a1.js";
import jaA2 from "./ja-a2.js";
import jaB1 from "./ja-b1.js";
import jaB1b from "./ja-b1b.js";
import jaB2a from "./ja-b2a.js";
import jaB2b from "./ja-b2b.js";
import jaA2b from "./ja-a2b.js";
import jaB1c from "./ja-b1c.js";
import jaB2c from "./ja-b2c.js";
import jaB2d from "./ja-b2d.js";
import jaA2c from "./ja-a2c.js";
import jaB1d from "./ja-b1d.js";
import jaB1e from "./ja-b1e.js";
import jaAdv1 from "./ja-adv1.js";
import jaAdv2 from "./ja-adv2.js";
import jaCore1 from "./ja-core1.js";
import jaAdv3 from "./ja-adv3.js";
import jaBulk1a from "./ja-bulk1a.js";
import jaBulk1b from "./ja-bulk1b.js";
import jaBulk1c from "./ja-bulk1c.js";
import jaBulk1d from "./ja-bulk1d.js";
import jaBulk1e from "./ja-bulk1e.js";
import jaBulk1f from "./ja-bulk1f.js";
import jaBulk1g from "./ja-bulk1g.js";

export const BATCHES_JA: BatchSource[] = [
  { lang: "ja", name: "ja-a1", text: jaA1 },
  { lang: "ja", name: "ja-a2", text: jaA2 },
  { lang: "ja", name: "ja-b1", text: jaB1 },
  { lang: "ja", name: "ja-b1b", text: jaB1b },
  { lang: "ja", name: "ja-b2a", text: jaB2a },
  { lang: "ja", name: "ja-b2b", text: jaB2b },
  { lang: "ja", name: "ja-a2b", text: jaA2b },
  { lang: "ja", name: "ja-b1c", text: jaB1c },
  { lang: "ja", name: "ja-b2c", text: jaB2c },
  { lang: "ja", name: "ja-b2d", text: jaB2d },
  { lang: "ja", name: "ja-a2c", text: jaA2c },
  { lang: "ja", name: "ja-b1d", text: jaB1d },
  { lang: "ja", name: "ja-b1e", text: jaB1e },
  { lang: "ja", name: "ja-adv1", text: jaAdv1 },
  { lang: "ja", name: "ja-adv2", text: jaAdv2 },
  { lang: "ja", name: "ja-core1", text: jaCore1 },
  { lang: "ja", name: "ja-adv3", text: jaAdv3 },
  { lang: "ja", name: "ja-bulk1a", text: jaBulk1a },
  { lang: "ja", name: "ja-bulk1b", text: jaBulk1b },
  { lang: "ja", name: "ja-bulk1c", text: jaBulk1c },
  { lang: "ja", name: "ja-bulk1d", text: jaBulk1d },
  { lang: "ja", name: "ja-bulk1e", text: jaBulk1e },
  { lang: "ja", name: "ja-bulk1f", text: jaBulk1f },
  { lang: "ja", name: "ja-bulk1g", text: jaBulk1g },
];
