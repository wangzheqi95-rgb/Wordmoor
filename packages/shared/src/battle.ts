/**
 * Pure, deterministic battle rules. Used by the server (authoritative) and by
 * the offline client engine. No clocks or randomness in here: callers pass
 * measured times in.
 */

export interface BattleConfig {
  maxHp: number;
  rounds: number;
  /** Answer window per round, as seen by the player. */
  roundTimeMs: number;
  baseDamage: number;
  /** Extra damage for an instant answer; scales linearly to 0 at the time limit. */
  maxSpeedBonus: number;
  /** Damage multiplier bonus per consecutive correct answer before this one. */
  comboStep: number;
  maxComboBonus: number;
  /** HP lost by a player who does not answer at all (discourages idling). */
  timeoutSelfDamage: number;
  /** Max latency (one-way) the server forgives when timing an answer. */
  latencyAllowanceMaxMs: number;
  /** Pause between rounds for result animations. */
  interRoundMs: number;
}

export const DEFAULT_BATTLE_CONFIG: BattleConfig = {
  maxHp: 100,
  rounds: 10,
  roundTimeMs: 7000,
  baseDamage: 10,
  maxSpeedBonus: 10,
  comboStep: 0.1,
  maxComboBonus: 0.5,
  timeoutSelfDamage: 3,
  latencyAllowanceMaxMs: 250,
  interRoundMs: 2200,
};

export type AnswerOutcome = "correct" | "wrong" | "timeout";
export type Side = 0 | 1;
export type BattleWinner = Side | "draw";

export interface PlayerBattleState {
  hp: number;
  combo: number;
  correct: number;
  wrong: number;
  timeouts: number;
  /** Sum of (effective) answer times of correct answers; tie-breaker. */
  correctTimeMs: number;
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
  /** Chosen option index, or null for no answer. */
  choice: number | null;
  /** Effective answer time in ms (after latency allowance). Ignored for null. */
  elapsedMs: number;
}

export interface RoundResult {
  outcome: AnswerOutcome;
  /** Damage this player dealt to the opponent. */
  damageDealt: number;
  /** Damage this player took from their own timeout. */
  selfDamage: number;
  /** Combo after this round. */
  combo: number;
}

export function createBattle(config: BattleConfig = DEFAULT_BATTLE_CONFIG): BattleState {
  const p = (): PlayerBattleState => ({ hp: config.maxHp, combo: 0, correct: 0, wrong: 0, timeouts: 0, correctTimeMs: 0 });
  return { config, round: 0, players: [p(), p()], finished: false, winner: null };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function classifyAnswer(answer: RoundAnswer, correctIndex: number, cfg: BattleConfig): AnswerOutcome {
  if (answer.choice === null || answer.elapsedMs > cfg.roundTimeMs) return "timeout";
  return answer.choice === correctIndex ? "correct" : "wrong";
}

/** Damage for a correct answer given answer time and the combo BEFORE this answer. */
export function damageFor(elapsedMs: number, comboBefore: number, cfg: BattleConfig): number {
  const speed = 1 - clamp(elapsedMs / cfg.roundTimeMs, 0, 1);
  const raw = cfg.baseDamage + cfg.maxSpeedBonus * speed;
  const mult = 1 + Math.min(comboBefore * cfg.comboStep, cfg.maxComboBonus);
  return Math.round(raw * mult);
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
  if (aDead && !bDead) return 1;
  if (bDead && !aDead) return 0;
  if (a.hp !== b.hp) return a.hp > b.hp ? 0 : 1;
  if (a.correct !== b.correct) return a.correct > b.correct ? 0 : 1;
  if (a.correctTimeMs !== b.correctTimeMs) return a.correctTimeMs < b.correctTimeMs ? 0 : 1;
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
  const players = state.players.map((p) => ({ ...p })) as [PlayerBattleState, PlayerBattleState];
  const results = answers.map((ans, i) => {
    const p = players[i];
    const outcome = classifyAnswer(ans, correctIndex, cfg);
    let damageDealt = 0;
    let selfDamage = 0;
    if (outcome === "correct") {
      damageDealt = damageFor(ans.elapsedMs, p.combo, cfg);
      p.combo += 1;
      p.correct += 1;
      p.correctTimeMs += Math.round(ans.elapsedMs);
    } else {
      p.combo = 0;
      if (outcome === "wrong") p.wrong += 1;
      else {
        p.timeouts += 1;
        selfDamage = cfg.timeoutSelfDamage;
      }
    }
    return { outcome, damageDealt, selfDamage, combo: p.combo };
  }) as [RoundResult, RoundResult];

  players[0].hp = Math.max(0, players[0].hp - results[1].damageDealt - results[0].selfDamage);
  players[1].hp = Math.max(0, players[1].hp - results[0].damageDealt - results[1].selfDamage);

  const next: BattleState = { ...state, players, round: state.round + 1 };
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
