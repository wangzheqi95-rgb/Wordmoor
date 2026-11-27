/**
 * Battle resolution for design doc v3.3 (docs/企劃書.md §4). Pure and deterministic.
 * The simulator (packages/tools/src/battleSim.ts) runs on exactly this code; the
 * server switches to it in M7 (today's live rules are in battle.ts).
 */
export interface V3Config {
  hp: number;
  rounds: number;
  limitMs: number;
  base: number;
  speed: number;
  comboStep: number;
  comboMax: number;
  multCap: number;
  wrong: number;
  fastWrong: number;
  fastWrongMs: number;
  idk: number;
  timeout: number;
  /** Rounds >= this are decider rounds. */
  deciderFrom: number;
  /** Damage multiplier in decider rounds for the player who is behind (lower HP at round start) / ahead or level. */
  deciderTrailingMult: number;
  deciderLeadingMult: number;
  shieldFactor: number;
  strikeDamage: number;
  strikePenalty: number;
  /** 逆境追擊: decided once after round `pursuitAfterRound`; flat bonus on correct answers in later rounds. */
  pursuitAfterRound: number;
  pursuitDeficit: number;
  pursuitBonus: number;
  pursuitMinAnswered: number;
  /**
   * Who qualifies for the comeback bonus: "answered" = 20+ behind with `pursuitMinAnswered`+ real answers
   * (v3.5); "accuracy" = 20+ behind with `pursuitMinCorrect`+ correct in the first rounds and an accuracy no
   * more than `pursuitAccGap` below the opponent's (v3.6 proposal, against deliberately falling behind).
   */
  pursuitRule?: "answered" | "accuracy";
  pursuitMinCorrect?: number;
  pursuitAccGap?: number;
}

export const V3: V3Config = {
  hp: 120, rounds: 10, limitMs: 7000,
  base: 10, speed: 3, comboStep: 0.1, comboMax: 0.4, multCap: 1.5,
  wrong: 6, fastWrong: 10, fastWrongMs: 1200, idk: 1, timeout: 6,
  deciderFrom: 9, deciderTrailingMult: 1.0, deciderLeadingMult: 1.0,
  shieldFactor: 0.6, strikeDamage: 4, strikePenalty: 3,
  pursuitAfterRound: 8, pursuitDeficit: 20, pursuitBonus: 6, pursuitMinAnswered: 5,
  // v3.6 (adopted 2026-11-28): qualify by 4+ correct and accuracy no more than 15 points below the rival
  pursuitRule: "accuracy", pursuitMinCorrect: 4, pursuitAccGap: 0.15,
};

export type V3Action =
  | { kind: "answer"; correct: boolean; ms: number }
  | { kind: "idk" }
  | { kind: "timeout" };

export interface V3Cards {
  shield?: boolean;
  strike?: boolean;
  /** Delete only changes what the player sees; resolution does not need it. */
  remove?: boolean;
}

export interface V3State {
  round: number; // completed rounds
  hp: [number, number];
  combo: [number, number];
  correct: [number, number];
  correctMs: [number, number];
  /** Effective answers (correct or wrong; not idk/timeout). */
  answered: [number, number];
  /** 逆境追擊 active for this side. */
  pursuit: [boolean, boolean];
  /** Total damage dealt to the opponent (tie-break after HP). */
  dealt: [number, number];
  finished: boolean;
  winner: 0 | 1 | "draw" | null;
}

export interface V3SideResult {
  outcome: "correct" | "wrong" | "idk" | "timeout";
  damageDealt: number;
  selfDamage: number;
  reason: "correct" | "wrong" | "fast-wrong" | "idk" | "timeout";
}

export function newV3State(cfg: V3Config = V3): V3State {
  return { round: 0, hp: [cfg.hp, cfg.hp], combo: [0, 0], correct: [0, 0], correctMs: [0, 0], answered: [0, 0], pursuit: [false, false], dealt: [0, 0], finished: false, winner: null };
}

/** Round half up (the doc's rounding rule). */
export const roundHalfUp = (x: number): number => Math.floor(x + 0.5);

export function multiplier(combo: number, cfg: V3Config = V3): number {
  return Math.min(cfg.multCap, 1 + Math.min(cfg.comboMax, combo * cfg.comboStep));
}

export function resolveV3(
  s: V3State,
  actions: [V3Action, V3Action],
  cards: [V3Cards, V3Cards] = [{}, {}],
  cfg: V3Config = V3,
): { state: V3State; results: [V3SideResult, V3SideResult] } {
  if (s.finished) throw new Error("finished");
  const roundNo = s.round + 1;
  const decider = roundNo >= cfg.deciderFrom;
  const st: V3State = { ...s, hp: [...s.hp] as [number, number], combo: [...s.combo] as [number, number], correct: [...s.correct] as [number, number], correctMs: [...s.correctMs] as [number, number], answered: [...s.answered] as [number, number], pursuit: [...s.pursuit] as [boolean, boolean], dealt: [...(s.dealt ?? [0, 0])] as [number, number] };
  const results = ([0, 1] as const).map((i) => {
    const a = actions[i];
    const m = multiplier(s.combo[i], cfg);
    const c = cards[i];
    if (a.kind === "answer" && a.correct) {
      const speed = 1 - Math.min(1, Math.max(0, a.ms / cfg.limitMs));
      let dmg = (cfg.base + cfg.speed * speed) * m;
      if (decider) dmg *= s.hp[i] < s.hp[1 - i] ? cfg.deciderTrailingMult : cfg.deciderLeadingMult;
      if (c.strike) dmg += cfg.strikeDamage;
      if (s.pursuit[i]) dmg += cfg.pursuitBonus;
      st.combo[i] = s.combo[i] + 1;
      st.answered[i]++;
      st.correct[i]++;
      st.correctMs[i] += a.ms;
      return { outcome: "correct", damageDealt: roundHalfUp(dmg), selfDamage: 0, reason: "correct" } as V3SideResult;
    }
    st.combo[i] = 0;
    if (a.kind === "answer") {
      st.answered[i]++;
      const fast = a.ms < cfg.fastWrongMs;
      const pen = roundHalfUp((fast ? cfg.fastWrong : cfg.wrong) * m) + (c.strike ? cfg.strikePenalty : 0);
      return { outcome: "wrong", damageDealt: 0, selfDamage: pen, reason: fast ? "fast-wrong" : "wrong" } as V3SideResult;
    }
    if (a.kind === "idk") return { outcome: "idk", damageDealt: 0, selfDamage: cfg.idk, reason: "idk" } as V3SideResult;
    return { outcome: "timeout", damageDealt: 0, selfDamage: roundHalfUp(cfg.timeout * m), reason: "timeout" } as V3SideResult;
  }) as [V3SideResult, V3SideResult];
  for (const i of [0, 1] as const) {
    let incoming = results[1 - i].damageDealt;
    if (cards[i].shield) incoming = roundHalfUp(incoming * cfg.shieldFactor);
    st.hp[i] -= incoming + results[i].selfDamage;
    st.dealt[1 - i] += incoming;
  }
  st.round = roundNo;
  if (roundNo === cfg.pursuitAfterRound && cfg.pursuitBonus > 0) {
    for (const i of [0, 1] as const) {
      const j = 1 - i;
      const behind = st.hp[j] - st.hp[i] >= cfg.pursuitDeficit;
      if (cfg.pursuitRule === "accuracy") {
        const acc = (k: number) => (st.answered[k] ? st.correct[k] / st.answered[k] : 0);
        st.pursuit[i] = behind && st.correct[i] >= (cfg.pursuitMinCorrect ?? 6) && acc(i) >= acc(j) - (cfg.pursuitAccGap ?? 0.05);
      } else st.pursuit[i] = behind && st.answered[i] >= cfg.pursuitMinAnswered;
    }
  }
  const dead0 = st.hp[0] <= 0, dead1 = st.hp[1] <= 0;
  if (dead0 || dead1 || roundNo >= cfg.rounds) {
    st.finished = true;
    // v3.6: both down in the same round = draw; else more HP; then more damage dealt; else draw (no extra round)
    if (dead0 && dead1) st.winner = "draw";
    else if (dead0 || dead1) st.winner = dead0 ? 1 : 0;
    else if (st.hp[0] !== st.hp[1]) st.winner = st.hp[0] > st.hp[1] ? 0 : 1;
    else if (st.dealt[0] !== st.dealt[1]) st.winner = st.dealt[0] > st.dealt[1] ? 0 : 1;
    else st.winner = "draw";
  }
  return { state: st, results };
}
