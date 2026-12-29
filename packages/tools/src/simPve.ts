/**
 * Adventure battle simulation (decision B, docs/simulation-pve.md): runs the real engine (BattleSession with the
 * pve rules) many times per monster tier and player profile and prints win rates and stars.
 *   npx tsx packages/tools/src/simPve.ts [games=600]
 * Player model: answers correctly with probability `acc`; answer time ~ normal(mean, 0.15) as a share of the time
 * limit; dodges a monster attack with probability `dodge` (QTE on). Bosses use their real phases, shield and seal.
 */
import { BattleSession, BOSSES, createRng, MSG, pveRules, PVE_TIERS, type MonsterTier, type PveRules, type RoundResultMsg, type RoundStartMsg, type WordEntry } from "@lingo/shared";

const tr = (i: number) => ({ en: `word ${i}`, "zh-Hant": `字${i}`, "zh-Hans": `字${i}`, ja: `語${i}`, es: `palabra ${i}` });
// spellable words (letters only, 5+) so the boss seal behaves as in English / Spanish / Japanese
const bank = Array.from({ length: 120 }, (_, i) => {
  const lemma = `wo${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}rd`;
  return { id: `en:${lemma}:noun`, lang: "en", lemma, pos: "noun", cefr: "A2", translations: tr(i), example: `I like the ${lemma} a lot.`, tags: ["topic:daily"] } as unknown as WordEntry;
});

export interface Player { name: string; acc: number; speed: number; dodge: number }
export const PLAYERS: Player[] = [
  { name: "60%", acc: 0.6, speed: 0.6, dodge: 0.5 },
  { name: "75%", acc: 0.75, speed: 0.45, dodge: 0.6 },
  { name: "85%", acc: 0.85, speed: 0.38, dodge: 0.7 },
  { name: "95%", acc: 0.95, speed: 0.3, dodge: 0.8 },
];

export function play(tier: MonsterTier, p: Player, seed: number, rules: PveRules = pveRules(tier), noQte = false): { won: boolean; stars: number; rounds: number } {
  const rng = createRng(seed), r2 = createRng(seed * 7 + 1);
  let t = 0, done = false, won = false, stars = 0, rounds = 0;
  const timers: { at: number; fn: () => void }[] = [];
  let s!: BattleSession;
  const gauss = () => { let u = 0, v = 0; while (!u) u = r2(); while (!v) v = r2(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  s = new BattleSession({
    bank, rng, now: () => t,
    setTimer: (fn, ms) => { const h = { at: t + ms, fn }; timers.push(h); return h; },
    clearTimer: (h) => { const i = timers.indexOf(h as never); if (i >= 0) timers.splice(i, 1); },
    send: (side, type, payload) => {
      if (side !== 0) return;
      if (type === MSG.roundStart) {
        const m = payload as RoundStartMsg;
        const e = bank.find((w) => w.lemma === m.question.lemma)!;
        const right = m.question.kind === "fill" || m.question.kind === "spell" ? m.question.options.indexOf(e.lemma) : m.question.options.indexOf(e.translations.en!);
        const ok = r2() < p.acc;
        const choice = ok ? right : (right + 1) % m.question.options.length;
        const frac = Math.min(0.97, Math.max(0.12, p.speed + 0.15 * gauss()));
        timers.push({ at: t + frac * m.timeLimitMs, fn: () => s.answer(0, m.round, choice) });
      }
      if (type === MSG.roundResult) {
        const m = payload as RoundResultMsg;
        rounds = m.round;
        if (m.counter && m.counter.windowMs > 0) {
          const dodged = r2() < p.dodge;
          timers.push({ at: t + 300, fn: () => s.dodge(0, m.round, dodged ? "dodged" : "hit") });
        }
      }
    },
  }, {
    learning: "en", levels: ["A2"], introMs: 0, pve: rules, noQte,
    ...(tier === "boss" ? { boss: BOSSES.gatekeeper } : {}),
    participants: [
      { native: "en", card: { name: "you", rating: 1000, isBot: false, sprite: "hero" } },
      { native: "en", card: { name: "m", rating: 1000, isBot: true, sprite: "m" }, bot: { rating: 1000, accuracy: 0.5, meanMs: 4000 } },
    ],
  });
  s.onFinish = (sum) => { done = true; won = sum.state.winner === 0; stars = sum.sides[0].stats.stars ?? 0; };
  s.start();
  for (let n = 0; n < 20000 && !done; n++) { timers.sort((a, b) => a.at - b.at); const nx = timers.shift(); if (!nx) break; t = nx.at; nx.fn(); }
  return { won, stars, rounds };
}

export function table(games: number, noQte = false, rulesFor: (t: MonsterTier) => PveRules = (t) => pveRules(t)) {
  const rows: { tier: MonsterTier; player: string; win: number; stars: number; rounds: number; fell: number }[] = [];
  for (const tier of ["small", "medium", "boss"] as MonsterTier[]) for (const p of PLAYERS) {
    let w = 0, st = 0, rd = 0, fell = 0;
    const rules = rulesFor(tier);
    for (let g = 1; g <= games; g++) { const r = play(tier, p, g * 31 + p.acc * 1000, rules, noQte); if (r.won) { w++; st += r.stars; } rd += r.rounds; if (r.rounds < rules.rounds) fell++; }
    rows.push({ tier, player: p.name, win: w / games, stars: w ? st / w : 0, rounds: rd / games, fell: fell / games });
  }
  return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const games = Number(process.argv[2] ?? 600);
  console.log("tiers", JSON.stringify(PVE_TIERS));
  for (const noQte of [false, true]) {
    console.log(noQte ? "\n-- QTE off (half damage) --" : "-- QTE on --");
    for (const r of table(games, noQte)) console.log(`${r.tier.padEnd(6)} ${r.player}: win ${(r.win * 100).toFixed(1)}%  stars(win) ${r.stars.toFixed(2)}  questions ${r.rounds.toFixed(1)}  hero fell before the last question ${(r.fell * 100).toFixed(1)}%`);
  }
}
