import { cefrCompatible, cefrDistance, type Cefr, type LearningLang } from "@lingo/shared";

export interface Ticket {
  id: string;
  userId: string;
  learning: LearningLang;
  rating: number;
  band: Cefr;
  joinedAt: number;
}

export interface QueueConfig {
  /** Rating window at t=0. */
  baseWindow: number;
  /** Window growth per second waited. */
  windowPerSec: number;
  maxWindow: number;
  /** After this long without a human, the player gets a bot. */
  botAfterMs: number;
}

export const DEFAULT_QUEUE_CONFIG: QueueConfig = {
  baseWindow: 100,
  windowPerSec: 40,
  maxWindow: 600,
  botAfterMs: 10_000,
};

export function ratingWindow(t: Ticket, now: number, cfg: QueueConfig): number {
  return Math.min(cfg.maxWindow, cfg.baseWindow + ((now - t.joinedAt) / 1000) * cfg.windowPerSec);
}

/** Can these two tickets be matched right now? */
export function canPair(a: Ticket, b: Ticket, now: number, cfg: QueueConfig): boolean {
  if (a.userId === b.userId) return false;
  if (a.learning !== b.learning) return false;
  if (!cefrCompatible(a.band, b.band)) return false;
  const diff = Math.abs(a.rating - b.rating);
  // Both players' windows must accept the other (the longer waiter can't force a mismatch on a fresh player
  // beyond what the fresh player's own window allows).
  return diff <= Math.min(ratingWindow(a, now, cfg), ratingWindow(b, now, cfg));
}

export interface TickResult {
  pairs: [Ticket, Ticket][];
  bots: Ticket[];
}

/**
 * Pure matchmaking queue. `tick(now)` pairs the longest-waiting players first
 * with their closest compatible opponent, then hands anyone waiting longer than
 * botAfterMs to a bot. Tickets returned are removed from the queue.
 */
export class MatchQueue {
  private tickets = new Map<string, Ticket>();
  constructor(public cfg: QueueConfig = DEFAULT_QUEUE_CONFIG) {}

  add(t: Ticket): void {
    // One ticket per user (e.g. two tabs on the same account): newest wins.
    for (const [id, other] of this.tickets) if (other.userId === t.userId) this.tickets.delete(id);
    this.tickets.set(t.id, t);
  }

  remove(id: string): boolean {
    return this.tickets.delete(id);
  }

  has(id: string): boolean {
    return this.tickets.has(id);
  }

  get size(): number {
    return this.tickets.size;
  }

  tick(now: number): TickResult {
    const waiting = [...this.tickets.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    const taken = new Set<string>();
    const pairs: [Ticket, Ticket][] = [];
    for (const a of waiting) {
      if (taken.has(a.id)) continue;
      let best: Ticket | null = null;
      let bestScore = Infinity;
      for (const b of waiting) {
        if (b.id === a.id || taken.has(b.id) || !canPair(a, b, now, this.cfg)) continue;
        const score = Math.abs(a.rating - b.rating) + 50 * cefrDistance(a.band, b.band);
        if (score < bestScore) { best = b; bestScore = score; }
      }
      if (best) {
        taken.add(a.id).add(best.id);
        pairs.push([a, best]);
      }
    }
    const bots = waiting.filter((t) => !taken.has(t.id) && now - t.joinedAt >= this.cfg.botAfterMs);
    for (const t of [...taken, ...bots.map((b) => b.id)]) this.tickets.delete(t);
    return { pairs, bots };
  }
}
