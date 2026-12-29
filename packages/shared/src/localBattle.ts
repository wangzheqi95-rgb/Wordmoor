/**
 * BattleSession: runs one 1v1 battle (rounds, timers, questions, bot answers)
 * on top of the pure rules in battle.ts. Clock, timers and transport are
 * injected so the SAME code runs authoritatively on the server, offline in the
 * browser, and under a fake clock in tests.
 */
import {
  canUseCard, createBattle, DEFAULT_BATTLE_CONFIG, effectiveElapsed, forfeit, IDK_CHOICE, resolveRound, serverRoundDeadlineMs, useCard,
  type Card,
  type BattleConfig, type BattleState, type RoundAnswer, type RoundResult, type Side,
} from "./battle.js";
import { botAnswer, type BotProfile } from "./bot.js";
import { bossKind, bossPhase, SEAL_BREAK_BONUS, type BossInfo, type BossPhase, type BossSpec } from "./boss.js";
import type { BattleStats, CardUsedMsg, CounterResultMsg, MatchStartMsg, MissedWord, PlayerCard, RoundResultMsg, RoundStartMsg } from "./protocol.js";
import { counterDamage, isFast, monsterAttacks, pveDamage, pvePhase, pveStars, type DodgeOutcome, type PveRules } from "./pve.js";
import { MSG } from "./protocol.js";
import { buildQuestion, KIND_TIME_MS, pickPrompt, planKinds, supportsKind, toPlayerQuestion, type Question, type QuestionKind } from "./quiz.js";
import type { Rng } from "./rng.js";
import type { Cefr, LearningLang, NativeLang, WordEntry } from "./types.js";

export interface SessionParticipant {
  native: NativeLang;
  card: PlayerCard;
  /** Present for AI opponents. */
  bot?: BotProfile;
  /** Spaced-repetition weights for prompt selection. */
  reviewWeights?: ReadonlyMap<string, number>;
}

export interface SessionDeps {
  bank: readonly WordEntry[];
  rng: Rng;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  send: (side: Side, type: string, payload: unknown) => void;
}

export interface SessionOptions {
  learning: LearningLang;
  /** CEFR levels questions are drawn from (see questionLevels). */
  levels: Cefr[];
  participants: [SessionParticipant, SessionParticipant];
  config?: BattleConfig;
  /** Delay before round 1 (intro animation). */
  introMs?: number;
  /** Words to avoid (recent ranked matches); ignored when the bank would get too thin. */
  avoid?: readonly string[];
  /** Question types to mix in (default: meaning + listen + fill as the levels allow; ["meaning"] = classic). */
  kinds?: readonly QuestionKind[];
  /** Chapter boss on side 1 (boss.ts): its own HP, phases, shield; must be knocked out to win. */
  boss?: BossSpec;
  /** Adventure monster on side 1: its own HP (and round count); no comeback bonus; at the round limit the
   *  side with the larger share of its HP left wins. */
  foe?: { hp: number; rounds?: number };
  /** Ask only these words while any are left (an adventure chapter's words). */
  wordIds?: readonly string[];
  /**
   * Due review words to ask on given rounds (0-based) whatever the level or wordIds (adventure: 1 for a small monster,
   * 2 for medium monsters and bosses, srs spec 12/26). Skipped when the word was already asked.
   */
  reviewRounds?: readonly { round: number; entryId: string }[];
  /** Single-player only (accessibility setting): answer time ×1.5 or ×2; speed bonuses scale with it. Never for online. */
  timeScale?: number;
  /** Adventure under deeper fog: this much less answer time per question (never below 3 s). */
  timeCutMs?: number;
  /**
   * Adventure rules (pve.ts, decision B 2026-11-28): only the hero answers; a correct answer hits for base x speed;
   * the monster attacks after a miss (bosses also every few rounds) and the hero may dodge (dodge()).
   * Side 0 is the hero, side 1 the monster (its `bot` profile is ignored).
   */
  pve?: PveRules;
  /** With pve: the dodge QTE is switched off (accessibility) - every attack does half damage, no window. */
  noQte?: boolean;
}

export interface SideSummary {
  missed: MissedWord[];
  /** Words answered correctly and not suspiciously fast (under LEARN_MIN_MS does not count as learning). */
  correctIds: string[];
  answeredRounds: number;
  correct: number;
  stats: BattleStats;
  /** Every answer (spaced repetition grades it, srs.ts): the word, outcome, time used, the time limit, remove card used. */
  answers: AnswerRecord[];
}

export interface AnswerRecord {
  entryId: string;
  outcome: RoundResult["outcome"];
  elapsedMs: number;
  limitMs: number;
  eliminated: boolean;
}

/** Correct answers faster than this are not counted as learning progress (design doc §4.6). */
export const LEARN_MIN_MS = 600;
/** How long the answer stays revealed: after both correct, or when anyone missed (design doc §4.2). */
export const REVEAL_CORRECT_MS = 1200;
export const REVEAL_MISS_MS = 2500;

export interface BattleSummary {
  state: BattleState;
  /** Prompt word ids asked in this match, in order. */
  promptIds: string[];
  reason: "hp" | "rounds" | "forfeit";
  sides: [SideSummary, SideSummary];
}

interface PendingAnswer extends RoundAnswer {
  received: boolean;
}

export class BattleSession {
  state: BattleState;
  readonly config: BattleConfig;
  private question: Question | null = null;
  private kindPlan: QuestionKind[];
  /** Config for the open round: the time limit follows the question type. */
  private roundCfg: BattleConfig;
  private boss: { spec: BossSpec; phase: BossPhase; shield: boolean; seal: boolean; event?: BossInfo["event"] } | null = null;
  private foeHp: number | null = null;
  /** Adventure rules: the monster's attack waiting for the hero's dodge (one at a time). */
  private pendingCounter: { round: number; timer: unknown; full: boolean } | null = null;
  private heroSpeedSum = 0;
  private heroHits = 0;
  private only: ReadonlySet<string> | undefined;
  private canSpell = false;
  private roundSentAt = 0;
  private answers: [PendingAnswer, PendingAnswer] = [this.empty(), this.empty()];
  private timers = new Set<unknown>();
  private deadline: unknown = null;
  private used = new Set<string>();
  private cardThisRound: [boolean, boolean] = [false, false];
  private removed: [number | null, number | null] = [null, null];
  private byId: Map<string, WordEntry>;
  private history: { question: Question; results: [RoundResult, RoundResult]; elapsed: [number, number]; limitMs: number; removed: [boolean, boolean] }[] = [];
  private endReason: BattleSummary["reason"] = "rounds";
  private ended = false;
  onFinish: ((s: BattleSummary) => void) | null = null;
  /** Called after each resolved round (server uses it for logging/tests). */
  onRound: ((round: number, results: [RoundResult, RoundResult]) => void) | null = null;

  constructor(private deps: SessionDeps, private opts: SessionOptions) {
    this.config = opts.config ?? DEFAULT_BATTLE_CONFIG;
    // bosses: more rounds, no comeback bonus (the boss's bigger HP would trigger it at once)
    if (opts.boss) this.config = { ...this.config, rounds: opts.boss.rounds, pursuitBonus: 0 };
    this.state = createBattle(this.config);
    if (opts.boss) {
      this.state.players[1].hp = opts.boss.hp;
      this.boss = { spec: opts.boss, phase: 1, shield: false, seal: false };
    } else if (opts.foe) {
      this.config = { ...this.config, rounds: opts.foe.rounds ?? this.config.rounds, pursuitBonus: 0 };
      this.state = createBattle(this.config);
      this.state.players[1].hp = opts.foe.hp;
      this.foeHp = opts.foe.hp;
    }
    if (opts.pve) {
      // adventure rules: the hero's HP and the number of questions come from the tier; the boss's phases follow
      // the monster HP of these rules
      const pv = opts.pve;
      this.config = { ...this.config, rounds: pv.rounds, maxHp: pv.heroHp, pursuitBonus: 0 };
      this.state = createBattle(this.config);
      this.state.players[1].hp = pv.monsterHp;
      this.foeHp = pv.monsterHp;
      if (opts.boss) this.boss = { spec: { ...opts.boss, hp: pv.monsterHp, rounds: pv.rounds }, phase: 1, shield: false, seal: false };
    }
    this.only = opts.wordIds?.length ? new Set(opts.wordIds) : undefined;
    // the phase-3 seal only makes sense when spelling questions can be asked (Mandarin has none)
    this.canSpell = deps.bank.some((e) => e.lang === opts.learning && (!this.only || this.only.has(e.id)) && supportsKind(e, "spell"));
    this.byId = new Map(deps.bank.map((e) => [e.id, e]));
    const allowed = new Set(opts.kinds ?? ["meaning", "listen", "fill"]);
    this.kindPlan = planKinds(this.config.rounds, opts.levels, deps.rng).map((k) => (allowed.has(k) ? k : "meaning"));
    this.roundCfg = this.config;
    // Avoid recently asked words when enough others remain at the match's levels (3x the rounds).
    if (opts.avoid?.length) {
      const avoid = new Set(opts.avoid), levels = new Set(opts.levels);
      const left = deps.bank.filter((e) => e.lang === opts.learning && levels.has(e.cefr) && !avoid.has(e.id)).length;
      if (left >= this.config.rounds * 3) for (const id of avoid) this.used.add(id);
    }
  }

  get currentRound(): number {
    return this.question ? this.state.round + 1 : 0;
  }

  start(): void {
    const [a, b] = this.opts.participants;
    const base = { rounds: this.config.rounds, maxHp: this.config.maxHp, roundTimeMs: this.config.roundTimeMs, learning: this.opts.learning };
    const oppMax = this.boss?.spec.hp ?? this.foeHp;
    this.deps.send(0, MSG.matchStart, { ...base, you: a.card, opponent: b.card, ...(oppMax ? { opponentMaxHp: oppMax } : {}) } satisfies MatchStartMsg);
    this.deps.send(1, MSG.matchStart, { ...base, you: b.card, opponent: a.card } satisfies MatchStartMsg);
    this.schedule(() => this.startRound(), this.opts.introMs ?? 1500);
  }

  /**
   * Play a card in the open round. Rejected (false) when: no open round / wrong round, the player already
   * answered, a card was already played this round, or that card was used earlier in the match.
   * "remove" hides one wrong option from that player (and an answer on a hidden option is refused).
   */
  useCard(side: Side, round: number, card: Card): boolean {
    if (this.ended || !this.question || round !== this.currentRound) return false;
    if (this.answers[side].received || this.cardThisRound[side] || !canUseCard(this.state, side, card)) return false;
    this.state = useCard(this.state, side, card);
    this.cardThisRound[side] = true;
    let removed: number | undefined;
    if (card === "remove") {
      const wrong = this.question.optionIds.map((_, i) => i).filter((i) => i !== this.question!.correctIndex);
      removed = wrong[Math.floor(this.deps.rng() * wrong.length)];
      this.removed[side] = removed;
    }
    this.deps.send(side, MSG.cardUsed, { by: "you", card, ...(removed !== undefined ? { removed } : {}) } satisfies CardUsedMsg);
    this.deps.send((1 - side) as Side, MSG.cardUsed, { by: "opponent", card } satisfies CardUsedMsg);
    return true;
  }

  /** Record an answer. Returns false if it was rejected (wrong round, duplicate, late, finished). */
  answer(side: Side, round: number, choice: number, oneWayLatencyMs = 0): boolean {
    if (this.ended || !this.question || round !== this.currentRound) return false;
    const slot = this.answers[side];
    if (slot.received) return false;
    const idk = choice === IDK_CHOICE;
    if (!idk && choice === this.removed[side]) return false; // that option was removed by the player's card
    if (!Number.isInteger(choice) || (!idk && (choice < 0 || choice >= this.question.optionIds.length))) return false;
    const elapsed = effectiveElapsed(this.deps.now(), this.roundSentAt, oneWayLatencyMs, this.roundCfg);
    if (elapsed > this.roundCfg.roundTimeMs) return false;
    this.answers[side] = { choice, elapsedMs: elapsed, received: true };
    // adventure rules: only the hero answers, so the round resolves on their answer
    if (this.answers[0].received && (this.opts.pve || this.answers[1].received)) this.resolve();
    return true;
  }

  /** Effective time of the answer `side` gave in the open round (for anti-cheat checks). */
  answerElapsed(side: Side): number | null {
    const a = this.answers[side];
    return a.received ? a.elapsedMs : null;
  }

  get isRunning(): boolean {
    return !this.ended;
  }

  forfeit(loser: Side): void {
    if (this.ended) return;
    this.state = forfeit(this.state, loser);
    this.endReason = "forfeit";
    this.finish();
  }

  dispose(): void {
    for (const t of this.timers) this.deps.clearTimer(t);
    this.timers.clear();
    this.ended = true;
  }

  private empty(): PendingAnswer {
    return { choice: null, elapsedMs: 0, received: false };
  }

  private schedule(fn: () => void, ms: number): unknown {
    const h = this.deps.setTimer(() => {
      this.timers.delete(h);
      fn();
    }, ms);
    this.timers.add(h);
    return h;
  }

  private startRound(): void {
    if (this.ended) return;
    const [a, b] = this.opts.participants;
    const natives = Array.from(new Set([a.native, b.native]));
    const weights = new Map<string, number>();
    for (const p of [a, b]) for (const [id, w] of p.reviewWeights ?? []) weights.set(id, Math.max(weights.get(id) ?? 1, w));
    // while the seal is up, spelling questions (its key) come often, so the seal can be broken in time
    const wanted = this.boss
      ? (this.boss.seal && this.deps.rng() < 0.6 ? "spell" : bossKind(this.boss.phase, this.state.round, this.deps.rng))
      : this.kindPlan[this.state.round] ?? "meaning";
    const forcedId = this.opts.reviewRounds?.find((r) => r.round === this.state.round && !this.used.has(r.entryId))?.entryId;
    const forced = forcedId ? this.byId.get(forcedId) : undefined;
    const prompt = forced && natives.every((n) => forced.translations[n]) ? forced : pickPrompt(this.deps.bank, this.opts.learning, natives, this.deps.rng, {
      levels: this.opts.levels, exclude: this.used, weights, ...(this.only ? { only: this.only } : {}),
      ...(wanted !== "meaning" ? { filter: (e: WordEntry) => supportsKind(e, wanted) } : {}),
    });
    this.used.add(prompt.id);
    const q = prompt === forced ? buildQuestion(this.deps.bank, prompt, natives, this.deps.rng, "meaning") : buildQuestion(this.deps.bank, prompt, natives, this.deps.rng, wanted, this.only);
    this.question = q;
    this.roundCfg = { ...this.config, roundTimeMs: Math.max(3000, Math.round(KIND_TIME_MS[q.kind] * Math.min(2, Math.max(1, this.opts.timeScale ?? 1))) - (this.opts.timeCutMs ?? 0)) };
    this.answers = [this.empty(), this.empty()];
    this.cardThisRound = [false, false];
    this.removed = [null, null];
    this.roundSentAt = this.deps.now();
    const round = this.state.round + 1;
    ([0, 1] as Side[]).forEach((side) => {
      const msg: RoundStartMsg = {
        round, totalRounds: this.config.rounds, timeLimitMs: this.roundCfg.roundTimeMs,
        question: toPlayerQuestion(q, this.byId, this.opts.participants[side].native),
        ...(this.boss ? { boss: { phase: this.boss.phase, shield: this.boss.shield, seal: this.boss.seal } } : {}),
      };
      this.deps.send(side, MSG.roundStart, msg);
      const bot = this.opts.pve ? undefined : this.opts.participants[side].bot; // adventure: monsters do not answer
      if (bot) {
        // a boss in its last phase answers faster
        const prof = this.boss?.phase === 3 && side === 1 ? { ...bot, meanMs: bot.meanMs * this.boss.spec.frenzySpeed } : bot;
        const plan = botAnswer(prof, q.correctIndex, q.optionIds.length, this.roundCfg, this.deps.rng);
        if (plan.choice !== null) {
          const choice = plan.choice;
          // simple bot card use: shield when low on HP, strike late in the match on a word it knows
          const me = this.state.players[side];
          const card: Card | null = me.hp < 50 && !me.usedCards.includes("shield") ? "shield"
            : round >= 6 && choice === q.correctIndex && !me.usedCards.includes("strike") ? "strike" : null;
          if (card) this.schedule(() => this.useCard(side, round, card), Math.max(200, plan.elapsedMs - 400));
          this.schedule(() => this.answer(side, round, choice), plan.elapsedMs);
        }
      }
    });
    this.deadline = this.schedule(() => this.resolve(), serverRoundDeadlineMs(this.roundCfg));
  }

  private resolve(): void {
    if (this.ended || !this.question) return;
    if (this.deadline !== null) {
      this.deps.clearTimer(this.deadline);
      this.timers.delete(this.deadline);
      this.deadline = null;
    }
    const q = this.question;
    const round = this.state.round + 1;
    const answers: [RoundAnswer, RoundAnswer] = [
      { choice: this.answers[0].choice, elapsedMs: this.answers[0].elapsedMs },
      { choice: this.answers[1].choice, elapsedMs: this.answers[1].elapsedMs },
    ];
    // speed and timeouts are judged against this question type's limit
    const r = resolveRound({ ...this.state, config: this.roundCfg }, q.correctIndex, answers);
    let state = { ...r.state, config: this.config };
    const results = r.results;
    if (this.opts.pve) return this.resolvePve(q, round, answers, r.results[0].outcome);
    if (this.boss) state = this.applyBoss(state, results, q);
    else if (this.foeHp !== null && state.finished && state.players[0].hp > 0 && state.players[1].hp > 0) {
      // round limit vs a monster with its own HP: compare the share of HP left
      const mine = state.players[0].hp / this.config.maxHp, theirs = state.players[1].hp / this.foeHp;
      state = { ...state, winner: mine > theirs ? 0 : theirs > mine ? 1 : "draw" };
    }
    this.state = state;
    this.history.push({ question: q, results, elapsed: [answers[0].elapsedMs, answers[1].elapsedMs], limitMs: this.roundCfg.roundTimeMs, removed: [this.removed[0] !== null, this.removed[1] !== null] });
    this.question = null;
    ([0, 1] as Side[]).forEach((side) => {
      const other = (1 - side) as Side;
      const msg: RoundResultMsg = {
        round, correctIndex: q.correctIndex, yourChoice: answers[side].choice,
        you: results[side], opponent: results[other],
        hp: { you: state.players[side].hp, opponent: state.players[other].hp },
        ...(this.boss ? { boss: { phase: this.boss.phase, shield: this.boss.shield, seal: this.boss.seal, ...(this.boss.event ? { event: this.boss.event } : {}) } } : {}),
      };
      this.deps.send(side, MSG.roundResult, msg);
    });
    this.onRound?.(round, results);
    if (state.finished) {
      const p = state.players;
      this.endReason = p[0].hp <= 0 || p[1].hp <= 0 ? "hp" : "rounds";
      this.finish();
    } else {
      // the reveal lasts longer when someone missed, so the right answer can be read (and heard)
      const missed = results.some((r) => r.outcome !== "correct");
      this.schedule(() => this.startRound(), Math.max(this.config.interRoundMs - 1000, missed ? REVEAL_MISS_MS : REVEAL_CORRECT_MS));
    }
  }

  /**
   * Adventure round (pve.ts): only the hero's answer counts. A correct answer hits for base x speed (through the
   * boss's shield / seal); then the monster may attack, which lands after the dodge window (dodge()).
   */
  private resolvePve(q: Question, round: number, answers: [RoundAnswer, RoundAnswer], outcome: RoundResult["outcome"]): void {
    const pv = this.opts.pve!;
    const correct = outcome === "correct";
    // the same hit for every right answer (小黑 12/29): only a perfect run knocks the monster out
    const dmg = correct ? pveDamage(pv) : 0;
    if (correct) { this.heroHits++; this.heroSpeedSum += answers[0].elapsedMs / this.roundCfg.roundTimeMs; }
    const none: RoundResult = { outcome: "timeout", damageDealt: 0, selfDamage: 0, reason: "timeout", combo: 0, pursuitBonus: 0, strike: 0, blocked: 0 };
    const results: [RoundResult, RoundResult] = [
      { outcome, damageDealt: dmg, selfDamage: 0, reason: correct ? "correct" : outcome === "idk" ? "idk" : outcome === "timeout" ? "timeout" : "wrong", combo: 0, pursuitBonus: 0, strike: 0, blocked: 0 },
      none,
    ];
    const players = this.state.players.map((p) => ({ ...p })) as BattleState["players"];
    players[1].hp = Math.max(0, players[1].hp - dmg); players[0].dealt += dmg;
    if (correct) players[0].correct += 1;
    let state: BattleState = { ...this.state, round: this.state.round + 1, players };
    const guardUp = !!this.boss && (this.boss.shield || this.boss.seal);
    if (this.boss) state = this.applyBossPve(state, results, q, round);
    const monsterDown = state.players[1].hp <= 0;
    const outOfRounds = round >= pv.rounds;
    // a boss whose shield / seal stayed up through this answer strikes too (pressure)
    const pressured = guardUp && !!this.boss && (this.boss.shield || this.boss.seal);
    const attack = !monsterDown && (monsterAttacks(pv, round, correct) || pressured);
    const full = !correct;
    const won = monsterDown || (outOfRounds && pveStars(state.players[0].correct, pv.rounds) > 0);
    state = { ...state, finished: monsterDown, winner: monsterDown ? 0 : null };
    this.state = state;
    this.history.push({ question: q, results, elapsed: [answers[0].elapsedMs, answers[1].elapsedMs], limitMs: this.roundCfg.roundTimeMs, removed: [this.removed[0] !== null, this.removed[1] !== null] });
    this.question = null;
    const counter = attack ? { damage: full ? pv.counter : pv.pressure, windowMs: this.opts.noQte ? 0 : pv.dodgeWindowMs } : undefined;
    ([0, 1] as Side[]).forEach((side) => {
      const other = (1 - side) as Side;
      const msg: RoundResultMsg = {
        round, correctIndex: q.correctIndex, yourChoice: answers[side].choice,
        you: results[side], opponent: results[other],
        hp: { you: state.players[side].hp, opponent: state.players[other].hp },
        ...(this.boss ? { boss: { phase: this.boss.phase, shield: this.boss.shield, seal: this.boss.seal, ...(this.boss.event ? { event: this.boss.event } : {}) } } : {}),
        ...(counter && side === 0 ? { counter } : {}),
      };
      this.deps.send(side, MSG.roundResult, msg);
    });
    this.onRound?.(round, results);
    if (monsterDown) { this.endReason = "hp"; this.finish(); return; }
    const next = () => {
      // out of questions: cleared with fewer stars when enough answers were right, else the monster wins
      if (outOfRounds) { this.state = { ...this.state, finished: true, winner: won ? 0 : 1 }; this.endReason = "rounds"; this.finish(); return; }
      this.schedule(() => this.startRound(), correct ? REVEAL_CORRECT_MS : REVEAL_MISS_MS);
    };
    if (!attack) { next(); return; }
    if (this.opts.noQte) { this.landCounter(round, "off", next, full); return; }
    // the attack winds up during the reveal; the window closes REVEAL_MISS_MS later at the latest (no dodge = hit)
    const timer = this.schedule(() => this.landCounter(round, "hit", next, full), pv.dodgeWindowMs + 1200);
    this.pendingCounter = { round, timer, full };
    this.afterCounter = next;
  }

  /**
   * Boss in adventure rules: phases follow the question number (each phase's questions are all asked); the phase-2
   * mute shield and the phase-3 seal no longer cut damage, the boss strikes after every answer while one is up
   * (resolvePve); a right listening answer breaks the shield, a right spelling answer the seal.
   */
  private applyBossPve(state: BattleState, results: [RoundResult, RoundResult], q: Question, round: number): BattleState {
    const b = this.boss!, rounds = this.opts.pve!.rounds;
    b.event = undefined;
    if (results[0].outcome === "correct") {
      if (b.shield && q.kind === "listen") { b.shield = false; b.event = "shieldBroken"; }
      if (b.seal && q.kind === "spell") { b.seal = false; b.event = "sealBroken"; }
    }
    if (round < rounds) {
      const phase = pvePhase(round + 1, rounds);
      if (phase > b.phase) {
        if (phase === 2) { b.shield = true; b.event = "phase2"; }
        if (phase === 3) { b.shield = false; b.seal = this.canSpell; b.event = "phase3"; }
        b.phase = phase;
      }
    }
    return state;
  }

  private afterCounter: (() => void) | null = null;

  /**
   * The hero's dodge for the monster's attack of `round` (adventure rules): "dodged" (QTE hit in time) or "hit"
   * (missed it). Ignored when no attack is waiting. Returns whether it was taken.
   */
  dodge(side: Side, round: number, outcome: "dodged" | "hit"): boolean {
    const pc = this.pendingCounter;
    if (side !== 0 || !pc || pc.round !== round || this.ended) return false;
    this.deps.clearTimer(pc.timer); this.timers.delete(pc.timer);
    this.landCounter(round, outcome, this.afterCounter ?? (() => {}), pc.full);
    return true;
  }

  private landCounter(round: number, outcome: DodgeOutcome, next: () => void, full = true): void {
    if (this.ended) return;
    this.pendingCounter = null; this.afterCounter = null;
    const dmg = counterDamage(this.opts.pve!, outcome, full);
    const players = this.state.players.map((p) => ({ ...p })) as BattleState["players"];
    players[0].hp = Math.max(0, players[0].hp - dmg);
    const heroDown = players[0].hp <= 0;
    this.state = { ...this.state, players, finished: heroDown, winner: heroDown ? 1 : null };
    ([0, 1] as Side[]).forEach((side) => {
      const msg: CounterResultMsg = { round, outcome, damage: dmg, hp: { you: players[side].hp, opponent: players[1 - side].hp } };
      this.deps.send(side, MSG.counterResult, msg);
    });
    if (heroDown) { this.endReason = "hp"; this.finish(); return; }
    next();
  }

  /**
   * Boss rules after a round: the mute shield lets only part of your damage through (a correct listening
   * answer breaks it, at full damage); phases follow the boss's HP; the boss must be knocked out to win.
   */
  private applyBoss(state: BattleState, results: [RoundResult, RoundResult], q: Question): BattleState {
    const b = this.boss!;
    b.event = undefined;
    const players = state.players.map((p) => ({ ...p })) as BattleState["players"];
    if (b.seal && results[0].outcome === "correct" && q.kind === "spell") {
      // a correct spelling breaks the seal, with a burst of damage
      b.seal = false; b.event = "sealBroken";
      players[1].hp -= SEAL_BREAK_BONUS;
      players[0].dealt += SEAL_BREAK_BONUS;
      results[0] = { ...results[0], damageDealt: results[0].damageDealt + SEAL_BREAK_BONUS };
    } else if ((b.shield || b.seal) && results[0].outcome === "correct") {
      if (b.shield && q.kind === "listen") { b.shield = false; b.event = "shieldBroken"; }
      else {
        const factor = b.shield ? b.spec.shieldFactor : b.spec.sealFactor ?? 0.8;
        const refund = results[0].damageDealt - Math.round(results[0].damageDealt * factor);
        players[1].hp += refund;
        players[0].dealt -= refund;
        results[0] = { ...results[0], damageDealt: results[0].damageDealt - refund };
        results[1] = { ...results[1], blocked: results[1].blocked + refund };
      }
    }
    const phase = bossPhase(players[1].hp, b.spec.hp);
    if (phase > b.phase) {
      if (phase >= 2 && b.phase < 2) { b.shield = true; b.event = "phase2"; }
      if (phase === 3) { b.shield = false; b.seal = this.canSpell; b.event = "phase3"; }
      b.phase = phase;
    }
    const dead0 = players[0].hp <= 0, dead1 = players[1].hp <= 0;
    const finished = dead0 || dead1 || state.round >= this.config.rounds;
    // boss rules: knock it out to win; a boss still standing at the end wins
    const winner = !finished ? null : dead0 && dead1 ? "draw" : dead1 ? 0 : 1;
    return { ...state, players, finished, winner };
  }

  private finish(): void {
    if (this.ended) return;
    this.ended = true;
    for (const t of this.timers) this.deps.clearTimer(t);
    this.timers.clear();
    const sides = ([0, 1] as Side[]).map((side) => {
      const native = this.opts.participants[side].native;
      const missed: MissedWord[] = [];
      const correctIds: string[] = [];
      const answers: AnswerRecord[] = this.history.map((h) => ({ entryId: h.question.promptId, outcome: h.results[side].outcome, elapsedMs: h.elapsed[side], limitMs: h.limitMs, eliminated: h.removed[side] }));
      let answered = 0, correctMs = 0, correct = 0, timeouts = 0;
      let fastest: { ms: number; lemma: string } | null = null;
      for (const h of this.history) {
        const r = h.results[side];
        const e = this.byId.get(h.question.promptId)!;
        if (r.outcome !== "timeout") answered++; else timeouts++;
        if (r.outcome === "correct") {
          const ms = h.elapsed[side];
          correct++; correctMs += ms;
          if (!fastest || ms < fastest.ms) fastest = { ms, lemma: e.lemma };
          if (ms >= LEARN_MIN_MS) correctIds.push(e.id);
        } else missed.push({ entryId: e.id, lemma: e.lemma, reading: e.reading, meaning: e.translations[native] ?? "" });
      }
      const stats: BattleStats = { rounds: this.history.length, correct, timeouts, avgCorrectMs: correct ? Math.round(correctMs / correct) : null, fastestMs: fastest?.ms ?? null, fastestLemma: fastest?.lemma ?? null };
      if (this.opts.pve && side === 0) {
        const hpLeft = Math.max(0, this.state.players[0].hp);
        stats.heroHpLeft = hpLeft;
        stats.fast = this.history.filter((h) => h.results[0].outcome === "correct" && isFast(h.elapsed[0], h.limitMs)).length;
        stats.stars = this.state.winner === 0 ? pveStars(this.state.players[0].correct, this.opts.pve.rounds, hpLeft > 0) : 0;
      }
      return { missed, correctIds, answeredRounds: answered, correct: this.state.players[side].correct, stats, answers };
    }) as [SideSummary, SideSummary];
    this.onFinish?.({ state: this.state, reason: this.endReason, sides, promptIds: this.history.map((h) => h.question.promptId) });
  }
}
