-- Fields added with shop/house, town social features and seasons.
alter table users add column if not exists house jsonb not null default '{"tier":"hut","items":[]}'::jsonb;
alter table users add column if not exists social jsonb not null default '{"friends":[],"requests":[],"blocked":[],"likesReceived":0,"likesGiven":{"day":"","ids":[]}}'::jsonb;
alter table users add column if not exists settings jsonb not null default '{"chatFreeText":true}'::jsonb;
alter table users add column if not exists flags jsonb not null default '{"fastAnswers":0,"reviewed":false}'::jsonb;
alter table users add column if not exists season integer not null default 1;
alter table users drop column if exists flag_fast_answers;
alter table users drop column if exists flag_reviewed;
alter table user_lang_stats add column if not exists season_games integer not null default 0;
alter table user_lang_stats drop column if exists season_id;
-- guest tokens are looked up on every request
create index if not exists users_token_hash on users (token_hash);
create index if not exists user_lang_stats_ladder on user_lang_stats (learning_lang, rating desc) where season_games > 0;
