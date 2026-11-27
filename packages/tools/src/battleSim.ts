/**
 * Monte Carlo battle simulator on the SHARED rule code (packages/shared/src/battleV3.ts).
 *   npx tsx packages/tools/src/battleSim.ts [--n 20000] [--out docs/simulation-v3.3.md]
 */
import { writeFileSync } from "node:fs";
import { createRng, newV3State, resolveV3, V3, multiplier, type V3Action, type V3Cards, type V3Config, type V3State } from "@lingo/shared";

export type Policy = "optimal" | "guesser" | "spammer" | "idkAll" | "afk" | "honest" | "comboGamble" | "sandbag";
export interface PlayerModel {
  name: string;
  know: number; // P(knows the word)
  partial: [number, number, number]; // when unknown: P(rule out 0 / 1 / 2 wrong options)
  meanMs: number; // answer time when known
  policy: Policy;
  cards: boolean;
  noRemove?: boolean; // cards on, but never uses 刪去 (to isolate its effect)
}

const SLIP = 0.03;

function gaussFactory(rng: () => number) {
  return () => {
    let u = 0, v = 0;
    while (!u) u = rng();
    while (!v) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
}

interface Used { remove: boolean; shield: boolean; strike: boolean }

/** Expected value of guessing among n options right now (used by the optimal policy). */
function guessEV(n: number, s: V3State, i: 0 | 1, ms: number, cfg: V3Config): number {
  const m = multiplier(s.combo[i], cfg);
  const decider = s.round + 1 >= cfg.deciderFrom;
  const dm = decider ? (s.hp[i] < s.hp[1 - i] ? cfg.deciderTrailingMult : cfg.deciderLeadingMult) : 1;
  const dmg = Math.floor((cfg.base + cfg.speed * (1 - ms / cfg.limitMs)) * m * dm + 0.5);
  const pen = Math.floor(cfg.wrong * m + 0.5);
  return dmg / n - (pen * (n - 1)) / n;
}

function decide(p: PlayerModel, s: V3State, i: 0 | 1, used: Used, rng: () => number, gauss: () => number, cfg: V3Config): { action: V3Action; cards: V3Cards } {
  const cards: V3Cards = {};
  if (p.policy === "afk") return { action: { kind: "timeout" }, cards };
  if (p.policy === "spammer") return { action: { kind: "answer", correct: rng() < 0.25, ms: 600 }, cards };
  // sandbag: deliberately answer wrong in rounds 1-3 (still counts as answered) to fall behind, then play optimally
  if (p.policy === "sandbag" && s.round < 3) return { action: { kind: "answer", correct: false, ms: 3000 }, cards };
  const known = rng() < p.know;
  const roundNo = s.round + 1;
  const decider = roundNo >= cfg.deciderFrom;
  if (p.cards) {
    if (!used.shield && (decider || s.hp[i] < 50)) { cards.shield = true; used.shield = true; }
    if (!used.strike && known && (decider || roundNo >= 6)) { cards.strike = true; used.strike = true; }
  }
  if (known) {
    const ms = Math.max(600, Math.min(cfg.limitMs - 100, p.meanMs + gauss() * 700));
    return { action: { kind: "answer", correct: rng() >= SLIP, ms }, cards };
  }
  const r = rng();
  let elim = r < p.partial[0] ? 0 : r < p.partial[0] + p.partial[1] ? 1 : 2;
  if (p.cards && !p.noRemove && !used.remove && elim < 2) { cards.remove = true; used.remove = true; elim += 1; }
  const n = 4 - elim;
  const ms = Math.max(800, Math.min(cfg.limitMs - 100, p.meanMs + 1500 + gauss() * 900));
  const guess = (): V3Action => ({ kind: "answer", correct: rng() < 1 / n, ms });
  if (p.policy === "guesser") return { action: guess(), cards };
  if (p.policy === "idkAll") return { action: { kind: "idk" }, cards };
  // honest: blind (nothing ruled out) -> always idk; otherwise guess
  if (p.policy === "honest") return { action: n === 4 ? { kind: "idk" } : guess(), cards };
  // comboGamble: like honest, but guesses blind when on a 3+ combo to try to keep it
  if (p.policy === "comboGamble") return { action: n === 4 && s.combo[i] < 3 ? { kind: "idk" } : guess(), cards };
  // optimal: guess when it beats an honest "I don't know"
  return { action: guessEV(n, s, i, ms, cfg) > -cfg.idk ? guess() : { kind: "idk" }, cards };
}

export interface MatchLog { winner: 0 | 1 | "draw"; rounds: number; hpAfter8: [number, number] | null; removeUsedBy0: boolean; pursuitTriggered: boolean }

export function playMatch(a: PlayerModel, b: PlayerModel, rng: () => number, cfg: V3Config = V3): MatchLog {
  const gauss = gaussFactory(rng);
  let s = newV3State(cfg);
  const used: [Used, Used] = [{ remove: false, shield: false, strike: false }, { remove: false, shield: false, strike: false }];
  let hpAfter8: [number, number] | null = null;
  let pursuitTriggered = false;
  while (!s.finished) {
    const da = decide(a, s, 0, used[0], rng, gauss, cfg);
    const db = decide(b, s, 1, used[1], rng, gauss, cfg);
    s = resolveV3(s, [da.action, db.action], [da.cards, db.cards], cfg).state;
    if (s.round === 8 && !s.finished) hpAfter8 = [...s.hp] as [number, number];
    if (s.pursuit[0] || s.pursuit[1]) pursuitTriggered = true;
  }
  return { winner: s.winner!, rounds: s.round, hpAfter8, removeUsedBy0: used[0].remove, pursuitTriggered };
}

export function winRate(a: PlayerModel, b: PlayerModel, n: number, seed: number, cfg: V3Config = V3): { win: number; rounds: number } {
  const rng = createRng(seed);
  let w = 0, r = 0;
  for (let k = 0; k < n; k++) {
    const m = playMatch(a, b, rng, cfg);
    w += m.winner === 0 ? 1 : m.winner === "draw" ? 0.5 : 0;
    r += m.rounds;
  }
  return { win: w / n, rounds: r / n };
}

const P = (name: string, know: number, meanMs: number, policy: Policy = "optimal", cards = true, extra: Partial<PlayerModel> = {}): PlayerModel =>
  ({ name, know, partial: [0.4, 0.35, 0.25], meanMs, policy, cards, ...extra });

export function report(n: number): string {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const lines: string[] = [];
  const table = (title: string, rows: [string, PlayerModel, PlayerModel, V3Config?][]) => {
    lines.push(`\n### ${title}\n`, "| 對戰 | 前者勝率 | 平均回合 |", "|---|---|---|");
    rows.forEach(([label, a, b, cfg], idx) => {
      const r = winRate(a, b, n, 1000 + idx * 7, cfg ?? V3);
      lines.push(`| ${label} | ${pct(r.win)} | ${r.rounds.toFixed(1)} |`);
    });
  };
  table("1. 實力差距（雙方都用最佳策略＋輔助卡）", [
    ["會 80%、2 秒 vs 會 80%、4 秒（只差速度）", P("a", .8, 2000), P("b", .8, 4000)],
    ["會 70% vs 會 60%（同 3 秒）", P("a", .7, 3000), P("b", .6, 3000)],
    ["會 90%、4 秒 vs 會 80%、2 秒（準 vs 快）", P("a", .9, 4000), P("b", .8, 2000)],
    ["會 85% vs 會 85%（鏡像）", P("a", .85, 3000), P("b", .85, 3000)],
  ]);
  table("2. 不同打法 vs 同程度的最佳策略（都是會 60%、3 秒）", [
    ["一律亂猜（不按不知道）", P("a", .6, 3000, "guesser"), P("b", .6, 3000)],
    ["0.6 秒亂按（不看題）", P("a", 0, 600, "spammer"), P("b", .6, 3000)],
    ["不會就一律按不知道（連能刪的也不猜）", P("a", .6, 3000, "idkAll"), P("b", .6, 3000)],
    ["掛機（全部超時）", P("a", 0, 3000, "afk"), P("b", .6, 3000)],
  ]);
  table("3. 輔助卡的影響（同程度：會 70%、3 秒）", [
    ["有用 3 張卡 vs 完全不用卡", P("a", .7, 3000), P("b", .7, 3000, "optimal", false)],
    ["有用刪去卡 vs 其他卡都用、只是不用刪去", P("a", .7, 3000), P("b", .7, 3000, "optimal", true, { noRemove: true })],
  ]);
  // comeback: 逆境追擊 variants (common random numbers: same seeds with and without the rule)
  lines.push("\n### 4. 逆轉機制：逆境追擊（第 8 回合後落後 20 以上、且前 8 回合有效作答 ≥ 5 → 第 9–10 回合答對 +N，不乘倍率）\n",
    "| 規則 | 第 8 回合有人落後 20 以上的場次 | 因此改變勝負的場次 | 落後 20 以上者最後贏 | 會 70% vs 60% | 故意前 3 題答錯 vs 最佳策略 |", "|---|---|---|---|---|---|");
  const variants: [string, Partial<V3Config>][] = [
    ["沒有逆轉機制", { pursuitBonus: 0 }],
    ["追擊 +4", { pursuitBonus: 4 }],
    ["追擊 +6（採用）", { pursuitBonus: 6 }],
    ["追擊 +8", { pursuitBonus: 8 }],
    ["參考：決勝題只有落後方 ×1.25（v3.3 初稿）", { pursuitBonus: 0, deciderTrailingMult: 1.25 }],
  ];
  variants.forEach(([label, patch], vi) => {
    const cfg = { ...V3, ...patch };
    const base = { ...V3, pursuitBonus: 0, deciderTrailingMult: 1, deciderLeadingMult: 1 };
    let active = 0, flips = 0, trailN = 0, trailW = 0;
    for (let k = 0; k < n; k++) {
      const m1 = playMatch(P("a", .75, 3000), P("b", .75, 3000), createRng(50000 + k), cfg);
      const m0 = playMatch(P("a", .75, 3000), P("b", .75, 3000), createRng(50000 + k), base);
      if (m1.winner !== m0.winner) flips++;
      if (m1.hpAfter8 && Math.abs(m1.hpAfter8[0] - m1.hpAfter8[1]) >= 20) {
        trailN++;
        if ((cfg.pursuitBonus ?? 0) > 0) active++;
        const trailer = m1.hpAfter8[0] < m1.hpAfter8[1] ? 0 : 1;
        if (m1.winner === trailer) trailW++;
      }
    }
    const skill = winRate(P("a", .7, 3000), P("b", .6, 3000), n, 4242 + vi, cfg);
    const sand = winRate(P("a", .75, 3000, "sandbag"), P("b", .75, 3000), n, 4343 + vi, cfg);
    lines.push(`| ${label} | ${pct(active / n)} | ${pct(flips / n)} | ${pct(trailW / Math.max(1, trailN))} | ${pct(skill.win)} | ${pct(sand.win)} |`);
  });
  lines.push("\n### 5. 「不知道」扣多少：整場模擬（同程度、都對上「完全不會就按不知道」的誠實玩家）\n",
    "| 程度 | 不知道扣血 | 誠實 | 連擊 3 以上時亂猜保連擊 | 一律亂猜 |", "|---|---|---|---|---|");
  for (const know of [0.6, 0.8]) for (const idk of [1, 2]) {
    const cfg = { ...V3, idk };
    const cell = (pol: Policy, seed: number) => pct(winRate(P("a", know, 3000, pol), P("b", know, 3000, "honest"), n, seed, cfg).win);
    lines.push(`| 會 ${Math.round(know * 100)}% | −${idk} | ${cell("honest", 600 + idk)} | ${cell("comboGamble", 700 + idk)} | ${cell("guesser", 800 + idk)} |`);
  }
  return lines.join("\n");
}

if (process.argv[1]?.endsWith("battleSim.ts")) {
  const args = process.argv.slice(2);
  const n = Number(args[args.indexOf("--n") + 1] || 20000) || 20000;
  const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
  const md = `# 對戰模擬結果（共用結算程式 battleV3.ts，每組 ${n} 場）\n` + report(n);
  if (out) writeFileSync(out, md + "\n");
  console.log(md);
}
