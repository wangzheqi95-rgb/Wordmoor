/**
 * Pure, deterministic battle rules (design doc §4, "v3": settled by the 20k-match simulator,
 * docs/simulation-v3.4.md). Used by the server (authoritative) and by the offline client engine.
 * No clocks or randomness in here: callers pass measured times in.
 *
 * Per round, both answers resolve at the same time:
 * - correct: damage = round((base + speedBonus × speed) × mult) to the opponent (+ comeback bonus),
 *   speed = 1 at an instant answer, 0 at the time limit; mult = 1 + 0.1 per combo step (max +0.4, cap 1.5)
 * - wrong: you lose `wrongPenalty` × mult HP (`fastWrongPenalty` if answered under `fastWrongMs`), combo resets
 * - "I don't know": you lose `idkPenalty` HP, combo resets (the honest choice is cheap)
 * - timeout: you lose `timeoutSelfDamage` × mult HP, combo resets
 * - comeback (逆境追擊): decided once after round `pursuitAfterRound`; a side that is `pursuitDeficit`+ HP
 *   behind, has `pursuitMinCorrect`+ correct answers and an accuracy no more than `pursuitAccGap` below the
 *   rival's (v3.6) deals +`pursuitBonus` on later correct answers
 * End (v3.6): both at 0 HP in the same round = draw; one at 0 = the other wins; after the last round more HP
 * wins, then more total damage dealt to the opponent; otherwise a draw (no extra round).
 */

export interface BattleConfig {
  maxHp: number;
  rounds: number;
  /** Answer window per round, as seen by the player. */
  roundTimeMs: number;
  baseDamage: number;
  /** Extra damage for an instant answer; scales linearly to 0 at the time limit. */
  maxSpeedBonus: number;
  /** Multiplier bonus per consecutive correct answer before this one, its cap, and the overall cap. */
  comboStep: number;
  maxComboBonus: number;
  multCap: number;
  /** Self damage for a wrong answer (× multiplier), and for a very fast wrong answer (guessing). */
  wrongPenalty: number;
  fastWrongPenalty: number;
  fastWrongMs: number;
  /** Self damage for pressing "I don't know". */
  idkPenalty: number;
  /** Self damage (× multiplier) for not answering at all. */
  timeoutSelfDamage: number;
  pursuitAfterRound: number;
  pursuitDeficit: number;
  pursuitBonus: number;
  pursuitMinAnswered: number;
  /** v3.6 eligibility: correct answers needed, and how far below the rival's accuracy one may be. */
  pursuitMinCorrect: number;
  pursuitAccGap: number;
  /** Cards (v3.6): shield multiplies the next damage taken; strike adds flat damage to the next correct answer, or costs extra on a wrong one. */
  shieldFactor: number;
  strikeBonus: number;
  strikePenalty: number;
  /** Max latency (one-way) the server forgives when timing an answer. */
  latencyAllowanceMaxMs: number;
  /** Pause between rounds for result animations. */
  interRoundMs: number;
}

export const DEFAULT_BATTLE_CONFIG: BattleConfig = {
  maxHp: 120,
  rounds: 10,
  roundTimeMs: 7000,
  baseDamage: 10,
  maxSpeedBonus: 3,
  comboStep: 0.1,
  maxComboBonus: 0.4,
  multCap: 1.5,
  wrongPenalty: 6,
  fastWrongPenalty: 10,
  fastWrongMs: 1200,
  idkPenalty: 1,
  timeoutSelfDamage: 6,
  pursuitAfterRound: 8,
  pursuitDeficit: 20,
  pursuitBonus: 6,
  pursuitMinAnswered: 5,
  pursuitMinCorrect: 4,
  pursuitAccGap: 0.15,
  shieldFactor: 0.6,
  strikeBonus: 4,
  strikePenalty: 3,
  latencyAllowanceMaxMs: 250,
  interRoundMs: 2200,
};

/** Answer choice meaning "I don't know" (sent instead of an option index). */
export const IDK_CHOICE = -1;

/** The three cards every player brings to a match (each usable once, at most one per round, before answering). */
export const CARDS = ["shield", "strike", "remove"] as const;
export type Card = (typeof CARDS)[number];

export type AnswerOutcome = "correct" | "wrong" | "idk" | "timeout";
export type Side = 0 | 1;
export type BattleWinner = Side | "draw";

export interface PlayerBattleState {
  hp: number;
  combo: number;
  correct: number;
  wrong: number;
  idks: number;
  timeouts: number;
  /** Sum of (effective) answer times of correct answers; tie-breaker. */
  correctTimeMs: number;
  /** Real answers (correct or wrong; not "I don't know" or timeouts). */
  answered: number;
  /** Comeback bonus active (decided after `pursuitAfterRound`). */
  pursuit: boolean;
  /** Total damage dealt to the opponent (tie-break after HP). */
  dealt: number;
  /** Cards already used this match. */
  usedCards: Card[];
  /** Shield waiting for the next damage taken; strike waiting for the next real answer. */
  shieldReady: boolean;
  strikeReady: boolean;
}

export interface BattleState {
  config: BattleConfig;
  /** Number of completed rounds. */
  round: number;
  players: [PlayerBattleState, PlayerBattleState];
  finished: boolean;
  winner: BattleWinner | null;
}

export interface RoundAnswer {
  /** Chosen option index, IDK_CHOICE for "I don't know", or null for no answer. */
  choice: number | null;
  /** Effective answer time in ms (after latency allowance). Ignored for null. */
  elapsedMs: number;
}

export interface RoundResult {
  outcome: AnswerOutcome;
  /** Damage this player dealt to the opponent. */
  damageDealt: number;
  /** HP this player lost by their own answer (wrong, too-fast wrong, "I don't know", timeout). */
  selfDamage: number;
  /** Why selfDamage applies ("fast-wrong" = a wrong answer given very quickly). */
  reason: "correct" | "wrong" | "fast-wrong" | "idk" | "timeout";
  /** Combo after this round. */
  combo: number;
  /** The comeback bonus added to this round's damage (0 if none). */
  pursuitBonus: number;
  /** Strike card: +bonus added to damage, or extra self damage on a wrong answer (0 if not used). */
  strike: number;
  /** Damage this player's shield blocked this round (0 if none). */
  blocked: number;
}

/** Whether `side` may play `card` now (once per match; the caller also enforces one per round, before answering). */
export function canUseCard(state: BattleState, side: Side, card: Card): boolean {
  return !state.finished && (CARDS as readonly string[]).includes(card) && !state.players[side].usedCards.includes(card);
}

/** Play a card (shield/strike arm for later; remove has no rule effect - the engine hides an option). */
export function useCard(state: BattleState, side: Side, card: Card): BattleState {
  if (!canUseCard(state, side, card)) throw new Error("card not available");
  const players = state.players.map((p) => ({ ...p, usedCards: [...p.usedCards] })) as [PlayerBattleState, PlayerBattleState];
  const p = players[side];
  p.usedCards.push(card);
  if (card === "shield") p.shieldReady = true;
  if (card === "strike") p.strikeReady = true;
  return { ...state, players };
}

export function createBattle(config: BattleConfig = DEFAULT_BATTLE_CONFIG): BattleState {
  const p = (): PlayerBattleState => ({ hp: config.maxHp, combo: 0, correct: 0, wrong: 0, idks: 0, timeouts: 0, correctTimeMs: 0, answered: 0, pursuit: false, dealt: 0, usedCards: [], shieldReady: false, strikeReady: false });
  return { config, round: 0, players: [p(), p()], finished: false, winner: null };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Round half up (the design doc's rounding rule; all values here are positive). */
const roundHalfUp = (x: number) => Math.floor(x + 0.5);

export function classifyAnswer(answer: RoundAnswer, correctIndex: number, cfg: BattleConfig): AnswerOutcome {
  if (answer.choice === null || answer.elapsedMs > cfg.roundTimeMs) return "timeout";
  if (answer.choice === IDK_CHOICE) return "idk";
  return answer.choice === correctIndex ? "correct" : "wrong";
}

/** Combo multiplier for a player whose combo BEFORE this answer is `combo`. */
export function comboMultiplier(combo: number, cfg: BattleConfig): number {
  return Math.min(cfg.multCap, 1 + Math.min(cfg.maxComboBonus, combo * cfg.comboStep));
}

/** Damage for a correct answer given answer time and the combo BEFORE this answer (no comeback bonus). */
export function damageFor(elapsedMs: number, comboBefore: number, cfg: BattleConfig): number {
  const speed = 1 - clamp(elapsedMs / cfg.roundTimeMs, 0, 1);
  return roundHalfUp((cfg.baseDamage + cfg.maxSpeedBonus * speed) * comboMultiplier(comboBefore, cfg));
}

/** Self damage for a missed round. */
export function penaltyFor(outcome: Exclude<AnswerOutcome, "correct">, elapsedMs: number, comboBefore: number, cfg: BattleConfig): number {
  const m = comboMultiplier(comboBefore, cfg);
  if (outcome === "idk") return cfg.idkPenalty;
  if (outcome === "timeout") return roundHalfUp(cfg.timeoutSelfDamage * m);
  return roundHalfUp((elapsedMs < cfg.fastWrongMs ? cfg.fastWrongPenalty : cfg.wrongPenalty) * m);
}

/**
 * Server-side timing: the effective answer time is the time between the server
 * sending the round and receiving the answer, minus the forgiven one-way latency
 * (capped so a player cannot claim a huge lag to gain time).
 */
export function effectiveElapsed(receivedAt: number, roundSentAt: number, oneWayLatencyMs: number, cfg: BattleConfig): number {
  const allowance = clamp(oneWayLatencyMs, 0, cfg.latencyAllowanceMaxMs);
  return Math.max(0, receivedAt - roundSentAt - allowance);
}

/** How long the server waits before closing a round. */
export function serverRoundDeadlineMs(cfg: BattleConfig): number {
  return cfg.roundTimeMs + cfg.latencyAllowanceMaxMs;
}

export function decideWinner(state: BattleState): BattleWinner {
  const [a, b] = state.players;
  const aDead = a.hp <= 0;
  const bDead = b.hp <= 0;
  if (aDead && bDead) return "draw";
  if (aDead) return 1;
  if (bDead) return 0;
  if (a.hp !== b.hp) return a.hp > b.hp ? 0 : 1;
  if (a.dealt !== b.dealt) return a.dealt > b.dealt ? 0 : 1;
  return "draw";
}

/** Apply one round (both answers are resolved simultaneously). Returns a new state. */
export function resolveRound(
  state: BattleState,
  correctIndex: number,
  answers: [RoundAnswer, RoundAnswer],
): { state: BattleState; results: [RoundResult, RoundResult] } {
  if (state.finished) throw new Error("Battle already finished");
  const cfg = state.config;
  const before = state.players;
  const players = state.players.map((p) => ({ ...p, usedCards: [...p.usedCards] })) as [PlayerBattleState, PlayerBattleState];
  const results = answers.map((ans, i) => {
    const p = players[i];
    const comboBefore = before[i].combo;
    const outcome = classifyAnswer(ans, correctIndex, cfg);
    if (outcome === "correct") {
      const bonus = before[i].pursuit ? cfg.pursuitBonus : 0;
      const strike = before[i].strikeReady ? cfg.strikeBonus : 0; // flat, not multiplied by combo
      p.strikeReady = false;
      const damageDealt = damageFor(ans.elapsedMs, comboBefore, cfg) + bonus + strike;
      p.combo += 1;
      p.correct += 1;
      p.answered += 1;
      p.correctTimeMs += Math.round(ans.elapsedMs);
      return { outcome, damageDealt, selfDamage: 0, reason: "correct", combo: p.combo, pursuitBonus: bonus, strike, blocked: 0 };
    }
    p.combo = 0;
    // a strike is spent by the next real answer: a wrong one costs extra; "I don't know" and timeouts keep it armed
    const strike = outcome === "wrong" && before[i].strikeReady ? cfg.strikePenalty : 0;
    if (outcome === "wrong") p.strikeReady = false;
    const selfDamage = penaltyFor(outcome, ans.elapsedMs, comboBefore, cfg) + strike;
    let reason: RoundResult["reason"] = outcome;
    if (outcome === "wrong") {
      p.wrong += 1;
      p.answered += 1;
      if (ans.elapsedMs < cfg.fastWrongMs) reason = "fast-wrong";
    } else if (outcome === "idk") p.idks += 1;
    else p.timeouts += 1;
    return { outcome, damageDealt: 0, selfDamage, reason, combo: 0, pursuitBonus: 0, strike: -strike, blocked: 0 };
  }) as [RoundResult, RoundResult];

  // shields: the next damage taken from the opponent is x0.6 (does not stack, spent when it blocks)
  for (const i of [0, 1] as const) {
    const incoming = results[1 - i].damageDealt;
    if (incoming > 0 && players[i].shieldReady) {
      const reduced = roundHalfUp(incoming * cfg.shieldFactor);
      results[i].blocked = incoming - reduced;
      results[1 - i].damageDealt = reduced;
      players[i].shieldReady = false;
    }
  }
  players[0].hp = Math.max(0, players[0].hp - results[1].damageDealt - results[0].selfDamage);
  players[1].hp = Math.max(0, players[1].hp - results[0].damageDealt - results[1].selfDamage);
  players[0].dealt += results[0].damageDealt;
  players[1].dealt += results[1].damageDealt;

  const next: BattleState = { ...state, players, round: state.round + 1 };
  if (next.round === cfg.pursuitAfterRound && cfg.pursuitBonus > 0) {
    for (const i of [0, 1] as const) {
      const other = players[1 - i];
      const acc = (p: PlayerBattleState) => (p.answered ? p.correct / p.answered : 0);
      // v3.6: behind by the deficit, enough correct answers, and accuracy close to the rival's (no reward for throwing rounds)
      players[i].pursuit = other.hp - players[i].hp >= cfg.pursuitDeficit && players[i].correct >= cfg.pursuitMinCorrect && acc(players[i]) >= acc(other) - cfg.pursuitAccGap;
    }
  }
  if (players[0].hp <= 0 || players[1].hp <= 0 || next.round >= cfg.rounds) {
    next.finished = true;
    next.winner = decideWinner(next);
  }
  return { state: next, results };
}

/** End a battle early because one side left / forfeited. */
export function forfeit(state: BattleState, loser: Side): BattleState {
  return { ...state, finished: true, winner: loser === 0 ? 1 : 0 };
}
