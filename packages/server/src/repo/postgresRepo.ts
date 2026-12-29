import type { Cefr, DailyGoalsState, LearningLang } from "@lingo/shared";
import { withDefaults, type LeaderboardRow, type MatchRecord, type Repository, type UserRecord } from "./types.js";

/** Minimal SQL client: satisfied by node-postgres Pool/Client and by PGlite. */
export interface SqlClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

/** Runs `fn` inside BEGIN/COMMIT on a client that supports it. */
export type TxRunner = <T>(fn: (c: SqlClient) => Promise<T>) => Promise<T>;

interface UserRow {
  id: string; name: string; token_hash: string | null; auth_user_id: string | null; native_lang: string; coins: number; xp: number; games_played: number;
  daily_day: string; daily_earned: number; daily_earned_bots: number; daily_had_human_win: boolean;
  created_ms: string | number; last_seen_ms: string | number; house: unknown; social: unknown; settings: unknown; flags: unknown; season: number;
}
interface StatRow { learning_lang: LearningLang; rating: number; cefr_band: Cefr | null; rated_games: number; season_games: number }

const USER_COLS = `id, name, token_hash, auth_user_id, native_lang, coins, xp, games_played, to_char(daily_day, 'YYYY-MM-DD') as daily_day,
  daily_earned, daily_earned_bots, daily_had_human_win, (extract(epoch from created_at) * 1000)::bigint as created_ms,
  (extract(epoch from last_seen_at) * 1000)::bigint as last_seen_ms, house, social, settings, flags, season`;

const json = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);

/**
 * Postgres implementation (Supabase is Postgres). Schema: supabase/migrations.
 * Each saveUser runs in a transaction; cross-process locking of a single user
 * would use SELECT ... FOR UPDATE (single game-server process for now).
 */
export class PostgresRepository implements Repository {
  constructor(private db: SqlClient, private tx: TxRunner, private onClose: () => Promise<void> = async () => {}) {}

  async createUser(u: UserRecord): Promise<void> {
    await this.tx(async (c) => {
      await c.query(
        `insert into users (id, name, token_hash, native_lang, coins, xp, games_played, daily_day, daily_earned, daily_earned_bots,
          daily_had_human_win, created_at, last_seen_at, house, social, settings, flags, season, auth_user_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10,$11,to_timestamp($12 / 1000.0),to_timestamp($13 / 1000.0),$14,$15,$16,$17,$18,$19)`,
        this.userParams(u),
      );
      await this.writeStats(c, u);
    });
  }

  private userParams(u: UserRecord): unknown[] {
    return [u.id, u.name, u.tokenHash, u.native, u.coins, u.xp, u.gamesPlayed, u.daily.day, u.daily.earned, u.daily.earnedFromBots,
      u.daily.hadHumanWin, u.createdAt, u.lastSeenAt, JSON.stringify(u.house), JSON.stringify(u.social), JSON.stringify(u.settings),
      JSON.stringify({ ...u.flags, bandsSetAt: u.bandsSetAt ?? {}, recentPrompts: u.recentPrompts ?? [], ...(u.goals ? { goals: u.goals } : {}), ...(u.adventure ? { adventure: u.adventure } : {}), ...(u.weekly ? { weekly: u.weekly } : {}), ...(u.gifts ? { gifts: u.gifts } : {}), ...(u.offlineDaily ? { offlineDaily: u.offlineDaily } : {}), ...(u.srs ? { srs: u.srs } : {}) }), u.season, u.authUserId ?? null];
  }

  private async writeStats(c: SqlClient, u: UserRecord): Promise<void> {
    const langs = new Set<LearningLang>([
      ...(Object.keys(u.ratings) as LearningLang[]), ...(Object.keys(u.bands) as LearningLang[]),
      ...(Object.keys(u.ratedGames) as LearningLang[]), ...(Object.keys(u.seasonGames ?? {}) as LearningLang[]),
    ]);
    await c.query(`delete from user_lang_stats where user_id = $1`, [u.id]);
    for (const l of langs) {
      await c.query(
        `insert into user_lang_stats (user_id, learning_lang, rating, cefr_band, rated_games, season_games) values ($1,$2,$3,$4,$5,$6)`,
        [u.id, l, u.ratings[l] ?? 1000, u.bands[l] ?? null, u.ratedGames[l] ?? 0, u.seasonGames?.[l] ?? 0],
      );
    }
  }

  private async load(where: string, param: unknown): Promise<UserRecord | null> {
    const { rows } = await this.db.query<UserRow>(`select ${USER_COLS} from users where ${where} = $1`, [param]);
    const r = rows[0];
    if (!r) return null;
    const stats = (await this.db.query<StatRow>(
      `select learning_lang, rating, cefr_band, rated_games, season_games from user_lang_stats where user_id = $1`, [r.id],
    )).rows;
    const u: UserRecord = {
      id: r.id, name: r.name, tokenHash: r.token_hash ?? "", ...(r.auth_user_id ? { authUserId: r.auth_user_id } : {}), native: r.native_lang as UserRecord["native"],
      createdAt: Number(r.created_ms), lastSeenAt: Number(r.last_seen_ms), coins: r.coins, xp: r.xp, gamesPlayed: r.games_played,
      ratings: {}, ratedGames: {}, seasonGames: {}, bands: {},
      daily: { day: r.daily_day, earned: r.daily_earned, earnedFromBots: r.daily_earned_bots, hadHumanWin: r.daily_had_human_win },
      flags: (({ bandsSetAt: _b, recentPrompts: _r, goals: _g, adventure: _a, weekly: _w, gifts: _gi, offlineDaily: _od, srs: _srs, ...f }) => f)(json(r.flags) as UserRecord["flags"] & { bandsSetAt?: unknown; recentPrompts?: unknown; goals?: unknown; adventure?: unknown; weekly?: unknown; gifts?: unknown; offlineDaily?: unknown; srs?: unknown }) as UserRecord["flags"],
      recentPrompts: ((json(r.flags) as { recentPrompts?: string[] }).recentPrompts ?? []),
      ...((json(r.flags) as { goals?: DailyGoalsState }).goals ? { goals: (json(r.flags) as { goals: DailyGoalsState }).goals } : {}),
      ...((json(r.flags) as { adventure?: UserRecord["adventure"] }).adventure ? { adventure: (json(r.flags) as { adventure: UserRecord["adventure"] }).adventure } : {}),
      ...((json(r.flags) as { weekly?: UserRecord["weekly"] }).weekly ? { weekly: (json(r.flags) as { weekly: UserRecord["weekly"] }).weekly } : {}),
      ...((json(r.flags) as { gifts?: UserRecord["gifts"] }).gifts ? { gifts: (json(r.flags) as { gifts: UserRecord["gifts"] }).gifts } : {}),
      ...((json(r.flags) as { offlineDaily?: UserRecord["offlineDaily"] }).offlineDaily ? { offlineDaily: (json(r.flags) as { offlineDaily: UserRecord["offlineDaily"] }).offlineDaily } : {}),
      ...((json(r.flags) as { srs?: UserRecord["srs"] }).srs ? { srs: (json(r.flags) as { srs: UserRecord["srs"] }).srs } : {}),
      bandsSetAt: ((json(r.flags) as { bandsSetAt?: UserRecord["bandsSetAt"] }).bandsSetAt ?? {}),
      house: json(r.house) as UserRecord["house"],
      social: json(r.social) as UserRecord["social"], settings: json(r.settings) as UserRecord["settings"], season: r.season,
    };
    for (const s of stats) {
      u.ratings[s.learning_lang] = s.rating;
      if (s.rated_games) u.ratedGames[s.learning_lang] = s.rated_games;
      if (s.season_games) u.seasonGames![s.learning_lang] = s.season_games;
      if (s.cefr_band) u.bands[s.learning_lang] = s.cefr_band;
    }
    return withDefaults(u);
  }

  async listForModeration(opts: { q?: string; limit: number; now: number }): Promise<UserRecord[]> {
    const q = opts.q?.trim();
    const limit = Math.max(1, Math.min(100, opts.limit));
    const { rows } = q
      ? await this.db.query<{ id: string }>(
        `select id from users where id::text = $1 or name ilike '%' || $2 || '%' order by last_seen_at desc limit $3`,
        [q, q.replace(/[\\%_]/g, (m) => `\\${m}`), limit])
      : await this.db.query<{ id: string }>(
        `select id from users where
           coalesce(jsonb_array_length(case when jsonb_typeof(flags->'reports') = 'array' then flags->'reports' end), 0) > 0
           or coalesce((flags->>'mutedUntil')::bigint, 0) > $1 or coalesce((flags->>'bannedUntil')::bigint, 0) > $1
           or coalesce((flags->>'underReview')::boolean, false)
         order by last_seen_at desc limit $2`, [opts.now, limit]);
    const out: UserRecord[] = [];
    for (const r of rows) { const u = await this.getUser(r.id); if (u) out.push(u); }
    if (!q) { const weekAgo = opts.now - 7 * 86_400_000; return out.filter((u) => (u.flags.reports ?? []).some((x) => x.at > weekAgo) || (u.flags.mutedUntil ?? 0) > opts.now || (u.flags.bannedUntil ?? 0) > opts.now || !!u.flags.underReview); }
    return out;
  }

  getUser(id: string): Promise<UserRecord | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Promise.resolve(null); // not a uuid: avoid a SQL cast error
    return this.load("id", id);
  }

  findUserByTokenHash(hash: string): Promise<UserRecord | null> {
    return this.load("token_hash", hash);
  }

  findUserByAuthId(authUserId: string): Promise<UserRecord | null> {
    if (!/^[0-9a-f-]{36}$/i.test(authUserId)) return Promise.resolve(null);
    return this.load("auth_user_id", authUserId);
  }

  async saveUser(u: UserRecord): Promise<void> {
    await this.tx(async (c) => {
      const p = this.userParams(u);
      const res = await c.query<{ id: string }>(
        `update users set name=$2, token_hash=$3, native_lang=$4, coins=$5, xp=$6, games_played=$7, daily_day=$8::date, daily_earned=$9,
          daily_earned_bots=$10, daily_had_human_win=$11, created_at=to_timestamp($12 / 1000.0), last_seen_at=to_timestamp($13 / 1000.0),
          house=$14, social=$15, settings=$16, flags=$17, season=$18, auth_user_id=$19 where id=$1 returning id`, p,
      );
      if (res.rows.length === 0) throw new Error("unknown user");
      await this.writeStats(c, u);
    });
  }

  async addMatch(m: MatchRecord): Promise<void> {
    await this.db.query(
      `insert into matches (id, at, learning_lang, player_a, player_b, winner, reason, rounds, rating_after_a, rating_after_b, coins_a, coins_b)
       values ($1, to_timestamp($2 / 1000.0), $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [m.id, m.at, m.learning, m.players[0], m.players[1], String(m.winner), m.reason, m.rounds, m.ratingAfter[0], m.ratingAfter[1], m.coins[0], m.coins[1]],
    );
  }

  async countMatchesBetween(a: string, b: string, since: number): Promise<number> {
    const { rows } = await this.db.query<{ n: string | number }>(
      `select count(*) as n from matches where ((player_a = $1 and player_b = $2) or (player_a = $2 and player_b = $1))
         and at >= to_timestamp($3 / 1000.0)`, [a, b, since],
    );
    return Number(rows[0]?.n ?? 0);
  }

  async leaderboard(lang: LearningLang, limit: number, season: number): Promise<LeaderboardRow[]> {
    const { rows } = await this.db.query<{ id: string; name: string; rating: number }>(
      `select u.id, u.name, s.rating from user_lang_stats s join users u on u.id = s.user_id
        where s.learning_lang = $1 and s.season_games > 0 and u.season = $2
          and coalesce((u.flags->>'underReview')::boolean, false) = false order by s.rating desc, u.id limit $3`,
      [lang, season, limit],
    );
    return rows.map((r) => ({ userId: r.id, name: r.name, rating: r.rating }));
  }

  async deleteUser(id: string): Promise<void> {
    // user_lang_stats and review rows cascade; matches keep the game with an empty seat (on delete set null)
    await this.db.query(`delete from users where id = $1`, [id]);
  }

  async close(): Promise<void> {
    await this.onClose();
  }
}
