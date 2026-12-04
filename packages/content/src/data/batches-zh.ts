/** Word bank v2 batches for zh: add a new zh batch here (import + one row at the end). Split per language so the game loads only the language being learned. */
import type { BatchSource } from "./batch-type.js";
import zhA1 from "./zh-a1.js";
import zhA2 from "./zh-a2.js";
import zhB1 from "./zh-b1.js";
import zhB1b from "./zh-b1b.js";
import zhB2a from "./zh-b2a.js";
import zhB2b from "./zh-b2b.js";
import zhA2b from "./zh-a2b.js";
import zhB1c from "./zh-b1c.js";
import zhB2c from "./zh-b2c.js";
import zhB2d from "./zh-b2d.js";
import zhA2c from "./zh-a2c.js";
import zhB1d from "./zh-b1d.js";
import zhB1e from "./zh-b1e.js";
import zhAdv1 from "./zh-adv1.js";
import zhAdv2 from "./zh-adv2.js";
import zhCore1 from "./zh-core1.js";
import zhAdv3 from "./zh-adv3.js";
import zhBulk1a from "./zh-bulk1a.js";
import zhBulk1b from "./zh-bulk1b.js";
import zhBulk1c from "./zh-bulk1c.js";
import zhBulk1d from "./zh-bulk1d.js";
import zhBulk1e from "./zh-bulk1e.js";
import zhBulk1f from "./zh-bulk1f.js";
import zhBulk1g from "./zh-bulk1g.js";
import zhBulk2 from "./zh-bulk2.js";

export const BATCHES_ZH: BatchSource[] = [
  { lang: "zh", name: "zh-a1", text: zhA1 },
  { lang: "zh", name: "zh-a2", text: zhA2 },
  { lang: "zh", name: "zh-b1", text: zhB1 },
  { lang: "zh", name: "zh-b1b", text: zhB1b },
  { lang: "zh", name: "zh-b2a", text: zhB2a },
  { lang: "zh", name: "zh-b2b", text: zhB2b },
  { lang: "zh", name: "zh-a2b", text: zhA2b },
  { lang: "zh", name: "zh-b1c", text: zhB1c },
  { lang: "zh", name: "zh-b2c", text: zhB2c },
  { lang: "zh", name: "zh-b2d", text: zhB2d },
  { lang: "zh", name: "zh-a2c", text: zhA2c },
  { lang: "zh", name: "zh-b1d", text: zhB1d },
  { lang: "zh", name: "zh-b1e", text: zhB1e },
  { lang: "zh", name: "zh-adv1", text: zhAdv1 },
  { lang: "zh", name: "zh-adv2", text: zhAdv2 },
  { lang: "zh", name: "zh-core1", text: zhCore1 },
  { lang: "zh", name: "zh-adv3", text: zhAdv3 },
  { lang: "zh", name: "zh-bulk1a", text: zhBulk1a },
  { lang: "zh", name: "zh-bulk1b", text: zhBulk1b },
  { lang: "zh", name: "zh-bulk1c", text: zhBulk1c },
  { lang: "zh", name: "zh-bulk1d", text: zhBulk1d },
  { lang: "zh", name: "zh-bulk1e", text: zhBulk1e },
  { lang: "zh", name: "zh-bulk1f", text: zhBulk1f },
  { lang: "zh", name: "zh-bulk1g", text: zhBulk1g },
  { lang: "zh", name: "zh-bulk2", text: zhBulk2 },
];
