import {
  BattleSession, botProfileFor, createRng, MSG, NEW_WORD_WEIGHT, OWN_WORD_WEIGHT, pveRules, reviewPriorityWeights, tierForStage, type BattleEndMsg, type BossSpec, type Cefr, type LearningLang, type StageSpec,
  type NativeLang, type WordEntry, type Card } from "@lingo/shared";
import { MONSTERS } from "../art/sprites";
import { t } from "../i18n";
import type { BattleDriver, BattleHandlers } from "./driver";
import { reviewList, state } from "../state";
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
        levels: this.stage ? this.stage.levels : [this.band],
        ...(boss ? { boss } : {}),
        ...(st ? { foe: { hp: st.hp } } : {}),
        ...(this.stage ? { wordIds: this.stage.wordIds } : {}),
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
        practice: true,
        stats: s.sides[0].stats,
      };
      setTimeout(() => h.battleEnd(msg), 1200);
    };
    this.session = session;
    session.start();
  }

  private weights(): Map<string, number> {
    // missed words come back: due review words are about 30% of the questions (shared/srs.ts), out of the words this
    // battle can ask (the chapter's words in adventure, else every word at the levels)
    const levels = this.stage ? this.stage.levels : [this.band];
    const pool = this.stage?.wordIds.length ?? this.bank.filter((e) => e.lang === this.learning && levels.includes(e.cefr)).length;
    const w = reviewPriorityWeights(reviewList(this.learning), Date.now(), pool);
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
