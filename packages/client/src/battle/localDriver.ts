import {
  BattleSession, botProfileFor, createRng, MSG, NEW_WORD_WEIGHT, OWN_WORD_WEIGHT, pveRules, reviewPriorityWeights, SRS, tierForStage, type BattleEndMsg, type BossSpec, type Cefr, type LearningLang, type StageSpec,
  type NativeLang, type WordEntry, type Card } from "@lingo/shared";
import { MONSTERS } from "../art/sprites";
import { t } from "../i18n";
import type { BattleDriver, BattleHandlers } from "./driver";
import { reviewList, state } from "../state";
import { dueWords, tz } from "../srsClient";

/** Rounds (0-based) that ask a due review word in adventure fights: small monsters 1, medium and bosses 2. */
const ADVENTURE_REVIEW = { small: [2], medium: [2, 5], boss: [3, 7] } as const;
import { findStage } from "../adventure";

const BAND_RATING: Record<Cefr, number> = { A1: 1000, A2: 1150, B1: 1300, B2: 1450, C1: 1600, C2: 1750 };

/** Fully offline battle vs a monster, using the same BattleSession as the server. */
export class LocalDriver implements BattleDriver {
  private session: BattleSession | null = null;

  constructor(
    private bank: readonly WordEntry[],
    private learning: LearningLang,
    private native: NativeLang,
    private band: Cefr,
    /** Review drill: strongly prefer words from the review list. */
    private focusReview = false,
    /** Chapter boss instead of a random monster. */
    private boss?: BossSpec,
    /** Adventure: the stage's monster, the chapter's words (entry ids) and the stage's new words (entry ids). */
    private stage?: { spec?: StageSpec; wordIds: string[]; newIds: string[]; ownIds?: string[]; levels: Cefr[]; timeCutMs?: number },
  ) {}

  start(h: BattleHandlers): void {
    const rng = createRng((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
    const boss = this.boss;
    const st = this.stage?.spec;
    const monster = boss ? { nameKey: boss.nameKey, sprite: boss.sprite }
      : st ? { nameKey: `monster.${st.monster}`, sprite: st.monster }
      : MONSTERS[Math.floor(rng() * MONSTERS.length)];
    const rating = BAND_RATING[this.band];
    // the review drill (字之池) asks due words whatever their level (spec 12/26: a B1 player's due A1 words were never
    // asked, the drill filtered by the player's band); adventure fights mix in 1-2 due words from anywhere
    const due = dueWords(this.learning, SRS.dailyCap);
    const byId = new Map(this.bank.map((e) => [e.id, e]));
    const dueEntries = due.map((d) => byId.get(d.entryId)).filter((e): e is WordEntry => !!e && e.lang === this.learning);
    const drill = this.focusReview && dueEntries.length > 0;
    const levels: Cefr[] = this.stage ? this.stage.levels : drill ? [...new Set(dueEntries.map((e) => e.cefr))] : [this.band];
    const reviewRounds = this.stage ? this.adventureReview(dueEntries, boss ? "boss" : tierForStage(findStage(st?.id ?? "")?.index ?? 0)) : [];
    const bot = boss ? boss.bot : st ? st.bot : botProfileFor(rating);
    const timers = new Map<unknown, ReturnType<typeof setTimeout>>();
    let id = 0;
    const session = new BattleSession(
      {
        bank: this.bank,
        rng,
        now: () => performance.now(),
        setTimer: (fn, ms) => { const k = ++id; timers.set(k, setTimeout(() => { timers.delete(k); fn(); }, ms)); return k; },
        clearTimer: (k) => { const tm = timers.get(k); if (tm) clearTimeout(tm); timers.delete(k); },
        send: (side, type, payload) => {
          if (side !== 0) return;
          if (type === MSG.matchStart) h.matchStart(payload as never);
          else if (type === MSG.roundStart) h.roundStart(payload as never);
          else if (type === MSG.roundResult) h.roundResult(payload as never);
          else if (type === MSG.cardUsed) h.cardUsed(payload as never);
          else if (type === MSG.counterResult) h.counterResult?.(payload as never);
        },
      },
      {
        learning: this.learning,
        // adventure chapters are A1; everything else plays at the player's band
        levels,
        ...(boss ? { boss } : {}),
        ...(st ? { foe: { hp: st.hp } } : {}),
        ...(this.stage ? { wordIds: this.stage.wordIds } : drill ? { wordIds: dueEntries.map((e) => e.id) } : {}),
        ...(reviewRounds.length ? { reviewRounds } : {}),
        // adventure stages and chapter bosses use the adventure rules (pve.ts, decision B 2026-11-28): only the hero
        // answers, speed is damage, the monster strikes back and the hero can dodge; practice battles keep PvP rules
        ...(boss ? { pve: pveRules("boss") } : st ? { pve: pveRules(tierForStage(findStage(st.id)?.index ?? 0)) } : {}),
        ...((boss || st) && !state.settings.qte ? { noQte: true } : {}),
        // single-player accessibility: longer answer time (Settings); online battles never get this
        ...(state.settings.timeScale > 1 ? { timeScale: state.settings.timeScale } : {}),
        ...(this.stage?.timeCutMs ? { timeCutMs: this.stage.timeCutMs } : {}),
        participants: [
          { native: this.native, card: { name: t("hero.you"), rating, isBot: false, sprite: "hero" }, reviewWeights: this.weights() },
          { native: this.native, card: { name: monster.nameKey, rating: bot.rating, isBot: true, sprite: monster.sprite }, bot },
        ],
      },
    );
    session.onFinish = (s) => {
      const w = s.state.winner;
      const msg: BattleEndMsg = {
        result: w === "draw" ? "draw" : w === 0 ? "win" : "loss",
        reason: s.reason,
        missed: s.sides[0].missed,
        correctIds: s.sides[0].correctIds,
        answers: s.sides[0].answers,
        practice: true,
        stats: s.sides[0].stats,
      };
      setTimeout(() => h.battleEnd(msg), 1200);
    };
    this.session = session;
    session.start();
  }

  /**
   * Due words mixed into an adventure fight (spec 12/26): a small monster 1, medium monsters and bosses 2, from any
   * chapter, never one of this stage's own words; on early-middle rounds so the fight still ends on its own words.
   */
  private adventureReview(due: WordEntry[], kind: "small" | "medium" | "boss"): { round: number; entryId: string }[] {
    const own = new Set(this.stage?.wordIds ?? []);
    const pick = due.filter((e) => !own.has(e.id)).slice(0, ADVENTURE_REVIEW[kind].length);
    return pick.map((e, k) => ({ round: ADVENTURE_REVIEW[kind][k], entryId: e.id }));
  }

  private weights(): Map<string, number> {
    // missed words come back: due review words are about 30% of the questions (shared/srs.ts), out of the words this
    // battle can ask (the chapter's words in adventure, else every word at the levels)
    const levels = this.stage ? this.stage.levels : [this.band];
    const pool = this.stage?.wordIds.length ?? this.bank.filter((e) => e.lang === this.learning && levels.includes(e.cefr)).length;
    const w = reviewPriorityWeights(reviewList(this.learning), Date.now(), pool, undefined, tz());
    // review drill: review-list words first while any are left (the bank is large now, so a mild boost
    // would still mostly pick other words)
    if (this.focusReview) for (const [k, v] of w) w.set(k, v * 1e6);
    // adventure: this stage's new words come up more often
    for (const id of this.stage?.newIds ?? []) w.set(id, Math.max(w.get(id) ?? 1, NEW_WORD_WEIGHT));
    // the monster's own words come up most (about 3 in 4 questions)
    for (const id of this.stage?.ownIds ?? []) w.set(id, Math.max(w.get(id) ?? 1, OWN_WORD_WEIGHT));
    return w;
  }

  useCard(round: number, card: Card): void {
    this.session?.useCard(0, round, card);
  }

  answer(round: number, choice: number): void {
    this.session?.answer(0, round, choice);
  }

  dodge(round: number, outcome: "dodged" | "hit"): void {
    this.session?.dodge(0, round, outcome);
  }

  dispose(): void {
    this.session?.dispose();
    this.session = null;
  }
}
