import type { BattleEndMsg, Card, CardUsedMsg, CounterResultMsg, MatchStartMsg, OpponentStatusMsg, RoundResultMsg, RoundStartMsg } from "@lingo/shared";

export type DriverStatus =
  | { kind: "connecting" }
  | { kind: "searching"; waitedMs: number }
  | { kind: "error"; message: string };

export interface BattleHandlers {
  status(s: DriverStatus): void;
  matchStart(m: MatchStartMsg): void;
  roundStart(m: RoundStartMsg): void;
  roundResult(m: RoundResultMsg): void;
  battleEnd(m: BattleEndMsg): void;
  opponentStatus(m: OpponentStatusMsg): void;
  cardUsed(m: CardUsedMsg): void;
  /** Adventure rules: the monster's attack landed (or was dodged). */
  counterResult?(m: CounterResultMsg): void;
}

/** The battle scene talks to a driver; offline and online play look identical to it. */
export interface BattleDriver {
  start(h: BattleHandlers): void;
  answer(round: number, choice: number): void;
  useCard(round: number, card: Card): void;
  /** Adventure rules: the hero's dodge (QTE) for the monster's attack of `round`. */
  dodge?(round: number, outcome: "dodged" | "hit"): void;
  dispose(): void;
}
