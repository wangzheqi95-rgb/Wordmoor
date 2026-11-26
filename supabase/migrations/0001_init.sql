-- Wordmoor initial schema (Postgres / Supabase).
-- Mirrors packages/server/src/repo/types.ts. Not yet applied anywhere:
-- needs a Supabase project (owner action, see PROGRESS.md).

-- gen_random_uuid() is built into Postgres 13+ (Supabase ships 15+); no extension needed.

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,                 -- supabase auth.users.id once accounts are upgraded from guest
  name text not null check (char_length(name) between 2 and 24),
  token_hash text unique,                   -- guest token (sha256), null after upgrade to real auth
  native_lang text not null check (native_lang in ('zh-Hant','zh-Hans','en','ja','es')),
  coins integer not null default 0 check (coins >= 0),
  xp integer not null default 0 check (xp >= 0),
  games_played integer not null default 0,
  daily_day date not null default (now() at time zone 'utc')::date,
  daily_earned integer not null default 0,
  daily_earned_bots integer not null default 0,
  daily_had_human_win boolean not null default false,
  flag_fast_answers integer not null default 0,
  flag_reviewed boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

-- Per learning language: rating, CEFR band, rated games (drives ELO K).
create table if not exists user_lang_stats (
  user_id uuid not null references users(id) on delete cascade,
  learning_lang text not null check (learning_lang in ('en','ja','es','zh')),
  rating integer not null default 1000,
  cefr_band text check (cefr_band in ('A1','A2','B1','B2','C1','C2')),
  rated_games integer not null default 0,
  season_id integer,
  primary key (user_id, learning_lang)
);
create index if not exists user_lang_stats_rating on user_lang_stats (learning_lang, rating desc);

create table if not exists matches (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  learning_lang text not null,
  player_a uuid references users(id) on delete set null,
  player_b uuid references users(id) on delete set null,   -- null = bot
  winner text not null check (winner in ('0','1','draw')),
  reason text not null check (reason in ('hp','rounds','forfeit')),
  rounds integer not null,
  rating_after_a integer,
  rating_after_b integer,
  coins_a integer not null default 0,
  coins_b integer not null default 0
);
create index if not exists matches_pair_time on matches (least(player_a, player_b), greatest(player_a, player_b), at desc);

-- Word bank (exported by `npm run export -w @lingo/content`).
create table if not exists words (
  id text primary key,                      -- <lang>:<lemma>:<pos>
  learning_lang text not null,
  lemma text not null,
  reading text,
  pos text not null,
  cefr text not null,
  translations jsonb not null,              -- { "zh-Hant": "...", ... }
  review_status text not null default 'needs-human-review'
);

create table if not exists review_items (
  user_id uuid not null references users(id) on delete cascade,
  entry_id text not null references words(id) on delete cascade,
  box smallint not null default 0,
  due_at timestamptz not null,
  lapses integer not null default 0,
  last_seen_at timestamptz not null default now(),
  primary key (user_id, entry_id)
);

-- Rows are only written by the game server (service role). Clients get no direct access.
alter table users enable row level security;
alter table user_lang_stats enable row level security;
alter table matches enable row level security;
alter table review_items enable row level security;
alter table words enable row level security;
create policy words_read on words for select using (true);
