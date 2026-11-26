# Architecture

TypeScript everywhere, npm-workspaces monorepo. Workspace packages are consumed as
TypeScript source (`main: src/index.ts`); Vite (client), tsx (server) and vitest compile on the fly.

## Packages
- **@lingo/shared** — pure, deterministic code shared by server and client:
  `battle.ts` (damage/timeout/winner rules), `localBattle.ts` (`BattleSession`: rounds, timers,
  question generation, bot answers; clock/timers/transport injected), `quiz.ts` (prompt + distractor
  selection), `elo.ts`, `rewards.ts` (coins + anti-farming), `progression.ts` (XP/account level),
  `economy.ts` (houses, furniture, shop rotation), `placement.ts`, `srs.ts`, `cefr.ts`,
  `chat.ts` (town chat protocol + validators), `protocol.ts` (messages), `i18n.ts` (5 dictionaries).
- **@lingo/content** — word-bank schema (`WordEntry`), seed data in a compact pipe format
  (`src/data/<lang>.ts`), parser, validator (`npm run validate:content`), JSON export for DB import.
- **@lingo/server** — Node HTTP (express) + Colyseus 0.16 on one port.
- **@lingo/client** — Vite + Phaser 3.

## Authority model
The server owns every decision that matters for fairness and economy:
- question choice and the correct index (never sent before a round resolves),
- timing: the server stamps when a round is sent and when an answer arrives;
  `effectiveElapsed = received − sent − min(oneWayLatency, 250ms)`; one-way latency is an
  EMA of ping/pong RTT/2, capped so lag can't be claimed to gain time,
- damage, HP, winner, coins, rating, XP (`settle.ts`).
The client only renders messages and sends `{round, choice}`. Offline mode runs the same
`BattleSession` locally but is marked *practice* and grants nothing.

## Online flow
1. `POST /api/guest` → `{userId, token}` (token stored hashed server-side; client keeps it in localStorage).
2. Client joins the `queue` room with `{token, learning, native, band}`; `onAuth` resolves the user.
3. `QueueRoom` runs the pure `MatchQueue` every 250 ms:
   same learning language, CEFR band same/adjacent, |Δrating| ≤ both players' windows
   (100 + 40/s waited, max 600); closest rating wins; after 10 s → bot.
4. Server creates a `battle` room and reserves a seat per player (`matched` message);
   clients consume the reservation. Clients can't create battle rooms themselves.
5. `BattleRoom` runs `BattleSession`; questions are generated for both natives at once
   (distractors must not overlap the answer in *either* language).
6. Disconnect: opponent is notified; 20 s reconnection grace (`allowReconnection`) with resync
   (`matchStart.resume` + open round); otherwise forfeit. Consented leave = immediate forfeit.
7. `settleBattle` applies rewards/ELO/XP and records the match; `battleEnd` per player.

## Accounts
Players start as guests (random token, stored hashed). With `SUPABASE_JWT_SECRET` set, a guest can link a
Supabase Auth login: the client signs in with Supabase and sends the access token to `/api/account/link`
(HS256 signature, expiry and `aud=authenticated` are verified server-side, no extra dependency). On a new
device `/api/account/login` returns a fresh game token for the linked account (the previous device's token
is revoked). A login can be linked to only one game account. The client UI for Supabase sign-in is not built
yet (needs the owner's choice of login providers).

## Persistence
`Repository` interface (`packages/server/src/repo/types.ts`):
- `LocalJsonRepository` — in-memory + atomic JSON file. Single process only. Default.
- `PostgresRepository` — Postgres/Supabase (`REPO=postgres DATABASE_URL=...`, optional `RUN_MIGRATIONS=1`).
  Schema in `supabase/migrations/*.sql`. Tested against real Postgres SQL via PGlite (in-process WASM
  Postgres): the same contract tests run on both implementations, plus a full HTTP flow on Postgres.
All read-modify-write of a user goes through `withUserLock` (per-user async mutex) in this process;
for several server processes, move to `SELECT … FOR UPDATE` inside the repository transaction.
Client-side: settings, CEFR bands, review list (SRS) in localStorage (`?profile=` for separate profiles).

## Assets
`packages/client/public/assets/manifest.json` lists every sprite key with its file and frame size.
Entries with `"provided": true` load the PNG; everything else (or a failed load) is generated
procedurally from palette pixel-maps. Scenes size sprites with `fitSprite()` (integer scaling to a
target box), so 32/64/96 px art all work without code changes. See ART_SPEC.md.

## Testing
- vitest unit tests (shared, content, matchmaking) and server integration tests that boot a real
  server and play complete battles over WebSockets (human vs human, bot fallback, invalid answers,
  forfeit, reconnection).
- `e2e/*.mjs` drive the real client in headless Chromium (offline flow; two browser contexts
  with different UI languages matched online; bot fallback).

## Scaling notes (later)
Single process today. For multiple nodes (town presence, invites and the queue are in-memory): Colyseus Redis presence/driver, move the queue to a
shared store, Postgres repository, sticky WebSocket routing.

## Colyseus 0.16 → 0.18 upgrade notes (planned)
Tried on a throwaway branch: 0.18 replaces `onLeave(client, consented)` with `onDrop(client, code)` (non-consented,
call `allowReconnection` there), `onReconnect(client)` and `onLeave(client, code)`; the client SDK moves to
`@colyseus/sdk`. BattleRoom's reconnection/forfeit logic and the client drivers need porting, then the
integration tests (reconnect, forfeit) re-run. Motivation: the nanoid advisory bundled with @colyseus/core 0.16.
