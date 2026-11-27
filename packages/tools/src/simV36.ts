/**
 * v3.6 questions, simulated on the shared rules (battleV3.ts):
 *  A. "I don't know" cost 1 vs 2 (wrong 6 x mult, fast wrong 10 x mult, timeout 6 x mult stay)
 *  B. comeback bonus +4 / +6 x eligibility "answered" (v3.5) / "accuracy" (v3.6 proposal)
 *   npx tsx packages/tools/src/simV36.ts [--n 20000] [--out docs/simulation-v3.6.md]
 */
import { writeFileSync } from "node:fs";
import { createRng, multiplier, V3, type V3Config } from "@lingo/shared";
import { playMatch, winRate, type Policy, type PlayerModel } from "./battleSim.js";

const P = (name: string, know: number, meanMs: number, policy: Policy = "optimal", cards = true): PlayerModel =>
  ({ name, know, partial: [0.4, 0.35, 0.25], meanMs, policy, cards });
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Net HP swing of guessing among n options vs the opponent (+damage dealt, −self penalty), answer at 3 s. */
function guessSwing(n: number, combo: number, cfg: V3Config): number {
  const m = multiplier(combo, cfg);
  const dmg = Math.floor((cfg.base + cfg.speed * (1 - 3000 / cfg.limitMs)) * m + 0.5);
  const pen = Math.floor(cfg.wrong * m + 0.5);
  return dmg / n - (pen * (n - 1)) / n;
}

export function report(n: number): string {
  const L: string[] = [];
  L.push(`# v3.6 模擬（共用結算程式 battleV3.ts，每組 ${n} 場；答錯 6×倍率、1.2 秒內答錯 10×倍率、超時 6×倍率不變）`);
  // A1: per-question expected value
  L.push("\n## A. 「不知道」扣 1 還是 2\n", "### A1. 單題期望值（相對於對手的血量差，3 秒作答；正數＝亂猜划算）\n",
    "| 情況 | 連擊 0 | 連擊 2 | 連擊 4 | 不知道（扣 1） | 不知道（扣 2） |", "|---|---|---|---|---|---|");
  for (const opts of [4, 3, 2]) {
    const row = [0, 2, 4].map((c) => guessSwing(opts, c, V3).toFixed(2));
    L.push(`| 亂猜，剩 ${opts} 個選項 | ${row.join(" | ")} | −1 | −2 |`);
  }
  L.push("\n（讀法：同一列的亂猜期望值比「不知道」那欄高，代表那種情況亂猜比誠實划算。）");
  // A2: whole matches
  L.push("\n### A2. 整場勝率（雙方會 60%、3 秒、都用輔助卡）\n", "| 對戰（前者勝率） | 不知道扣 1 | 不知道扣 2 |", "|---|---|---|");
  const rows: [string, PlayerModel, PlayerModel][] = [
    ["誠實（完全不會才按不知道）vs 一律亂猜", P("a", .6, 3000, "honest"), P("b", .6, 3000, "guesser")],
    ["不會就按不知道（使用率約 40%）vs 一律亂猜", P("a", .6, 3000, "idkAll"), P("b", .6, 3000, "guesser")],
    ["不會就按不知道（約 40%）vs 最佳策略", P("a", .6, 3000, "idkAll"), P("b", .6, 3000, "optimal")],
    ["一律亂猜 vs 最佳策略", P("a", .6, 3000, "guesser"), P("b", .6, 3000, "optimal")],
  ];
  rows.forEach(([label, a, b], i) => {
    const r1 = winRate(a, b, n, 9100 + i, { ...V3, idk: 1 }), r2 = winRate(a, b, n, 9100 + i, { ...V3, idk: 2 });
    L.push(`| ${label} | ${pct(r1.win)} | ${pct(r2.win)} |`);
  });
  // B: comeback variants
  L.push("\n## B. 逆境追擊：加成 × 資格\n",
    "資格「舊」＝第 8 回合後落後 20 以上、有效作答 ≥ 5；「新」＝落後 20 以上、前 8 回合答對 ≥ 6、正確率比對手低不超過 5 個百分點；「折衷」＝落後 20 以上、答對 ≥ 4、正確率比對手低不超過 15／25 個百分點。\n",
    "| 規則 | 觸發場次 | 因此改變勝負 | 落後 20 以上者最後贏 | 會 70% vs 60% | 故意前 3 題答錯 vs 最佳策略 |", "|---|---|---|---|---|---|");
  const variants: [string, Partial<V3Config>][] = [
    ["沒有逆轉機制", { pursuitBonus: 0 }],
    ["+4、舊資格", { pursuitBonus: 4, pursuitRule: "answered" }],
    ["+6、舊資格（v3.5）", { pursuitBonus: 6, pursuitRule: "answered" }],
    ["+4、新資格", { pursuitBonus: 4, pursuitRule: "accuracy", pursuitMinCorrect: 6, pursuitAccGap: 0.05 }],
    ["+6、新資格", { pursuitBonus: 6, pursuitRule: "accuracy", pursuitMinCorrect: 6, pursuitAccGap: 0.05 }],
    ["+6、折衷（答對 ≥ 4、正確率差 ≤ 15 點）— v3.6 採用", { pursuitBonus: 6, pursuitRule: "accuracy", pursuitMinCorrect: 4, pursuitAccGap: 0.15 }],
    ["+6、折衷（答對 ≥ 4、正確率差 ≤ 25 點）", { pursuitBonus: 6, pursuitRule: "accuracy", pursuitMinCorrect: 4, pursuitAccGap: 0.25 }],
  ];
  variants.forEach(([label, patch], vi) => {
    const cfg: V3Config = { ...V3, ...patch };
    const base: V3Config = { ...V3, pursuitBonus: 0 };
    let trig = 0, flips = 0, trailN = 0, trailW = 0;
    for (let k = 0; k < n; k++) {
      const m1 = playMatch(P("a", .75, 3000), P("b", .75, 3000), createRng(70000 + k), cfg);
      const m0 = playMatch(P("a", .75, 3000), P("b", .75, 3000), createRng(70000 + k), base);
      if (m1.winner !== m0.winner) flips++;
      if (m1.pursuitTriggered) trig++;
      if (m1.hpAfter8 && Math.abs(m1.hpAfter8[0] - m1.hpAfter8[1]) >= 20) {
        trailN++;
        const trailer = m1.hpAfter8[0] < m1.hpAfter8[1] ? 0 : 1;
        if (m1.winner === trailer) trailW++;
      }
    }
    const skill = winRate(P("a", .7, 3000), P("b", .6, 3000), n, 8200 + vi, cfg);
    const sand = winRate(P("a", .75, 3000, "sandbag"), P("b", .75, 3000), n, 8300 + vi, cfg);
    L.push(`| ${label} | ${pct(trig / n)} | ${pct(flips / n)} | ${pct(trailW / Math.max(1, trailN))} | ${pct(skill.win)} | ${pct(sand.win)} |`);
  });
  return L.join("\n");
}

if (process.argv[1]?.endsWith("simV36.ts")) {
  const args = process.argv.slice(2);
  const n = Number(args[args.indexOf("--n") + 1] || 20000) || 20000;
  const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
  const md = report(n);
  if (out) writeFileSync(out, md + "\n");
  console.log(md);
}
