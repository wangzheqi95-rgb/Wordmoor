# Wordmoor（字原鎮）

A worldwide language-learning battle game. A word appears in the language you are
learning; pick its meaning (shown in your own language) faster than your rival.
Original retro pixel fantasy RPG presentation. Win coins for a house, later a pixel town.

> Working folder / package scope is still `lingo-duel` / `@lingo/*` (rename pending).

- Learning languages: English, Japanese, Spanish, Mandarin Chinese
- UI / native languages: 繁體中文, 简体中文, English, 日本語, Español
- Levels: CEFR A1–C2. Players learning the same language can meet even with different native languages.

## Requirements
Node.js ≥ 20 (tested on 26), npm ≥ 10.

## Run
```bash
npm install
npm run dev            # game server (:2567) + client (http://localhost:5173)
npm run dev:client     # client only — offline battles vs monsters still work without a server
npm run dev:server     # game server only
```
Two players on one machine: open `http://localhost:5173/?profile=a` and `http://localhost:5173/?profile=b`
(separate local profiles = separate guest accounts), choose **Online duel** in both within 10 s.
A lone player is matched with a bot after ~10 s.

## Checks
```bash
npm run typecheck        # tsc for all packages
npm test                 # vitest: rules, content, matchmaking, server integration (real WebSocket battles)
npm run validate:content # word-bank validator
npm run build            # production client build -> packages/client/dist
npm run check            # all of the above
npm run e2e              # headless Chromium: offline flow (+ offline PWA), two-browser online battle, shop/house, two-browser town
                         # (needs a Chromium; set CHROMIUM_PATH if not auto-found)
```

## Layout
```
packages/shared   rules (battle, ELO, rewards, CEFR, placement, SRS, economy, chat protocol), i18n, BattleSession engine
packages/content  word-bank schema, original seed data (needs human review), validator
packages/server   Colyseus rooms (queue, battle, town), HTTP API, repositories (local JSON; Postgres/Supabase)
packages/client   Vite + Phaser 3 game, PWA
packages/tools    art post-processing (source PNG -> game-ready sprite), PWA icon generator
supabase/         SQL migrations for the hosted DB (not applied yet)
docs/             ARCHITECTURE, GAME_DESIGN, ART_SPEC
e2e/              browser end-to-end scripts
```

## Server configuration (env)
| var | default | |
|---|---|---|
| `PORT` | 2567 | HTTP + WS port |
| `DATA_FILE` | `packages/server/.data/db.json` | local JSON database |
| `CORS_ORIGINS` | `*` | comma-separated origins |
| `GUESTS_PER_IP_PER_HOUR` | 30 | guest-account creation limit |
| `REPO` | `local` | `postgres` to use Postgres / Supabase |
| `DATABASE_URL` | – | Postgres connection string (Supabase: project settings → database) |
| `RUN_MIGRATIONS` | – | `1` to apply `supabase/migrations/*.sql` at start (idempotent) |
| `PROFANITY_LIST` | demo list | JSON array of words to mask in town chat |
| `SUPABASE_JWT_SECRET` | – | enables guest → real account linking via Supabase Auth (`/api/account/link`, `/api/account/login`) |

Client: `VITE_SERVER_URL` (default `ws(s)://<page host>:2567`).
