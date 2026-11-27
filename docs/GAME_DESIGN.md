# Game design — numbers & rules

All numbers are constants in `packages/shared/src` (tunable in one place) and covered by tests.

## Battle (`battle.ts`, design doc §4 "v3", since 2026-11-28)
| constant | value |
|---|---|
| HP | 120 each |
| rounds | 10 (or until HP 0) |
| answer window | 7 s per round (+ up to 250 ms latency forgiveness) |
| correct | damage `round((10 + 3 × speed) × mult)` to the opponent; speed = 1 − t/7000 |
| combo multiplier | `mult = 1 + 0.1 × consecutive correct before this one`, bonus max +0.4, so the highest multiplier is ×1.4 (the ×1.5 cap is a safety limit never reached) |
| wrong answer | **you** lose `round(6 × mult)` HP (`round(10 × mult)` if answered under 1.2 s), combo reset |
| "I don't know" | you lose 1 HP, combo reset, the word goes to the review list |
| timeout | you lose `round(6 × mult)` HP, combo reset |
| question types | rounds 1-3 "see the word, pick the meaning" (7 s); then a mix of 2-3 types: listening (8 s, word hidden and spoken) and sentence fill (10 s, A2+, the word's meaning shown as a hint so only one option fits). Speed and timeouts use the type's limit |
| comeback (逆境追擊) | decided after round 8: 20+ HP behind, 4+ correct and accuracy no more than 15 points below the rival (v3.6) → +6 damage on later correct answers |

Both answers in a round resolve simultaneously. Winner: the side above 0 HP; else higher HP; then
more correct answers; then lower total time on correct answers; else draw. The simulator
(`battleV3.ts`, run with `npx tsx packages/tools/src/battleSim.ts`) uses the same rules; a test checks both agree on 300 random games.
Bots sometimes answer "I don't know" when unsure. Cards (shield, strike, remove) are not in the game yet.

## Questions (`quiz.ts`)
Prompt: a word in the learning language, from the CEFR levels allowed for the match (see below),
weighted up for words in the player's review list. 3 distractors: same language, same part of speech,
CEFR ±1 first, then widening; any candidate whose meaning overlaps the answer (or another option)
in **any participating native language** is rejected, so there is always exactly one correct option.

## Matchmaking (`server/src/matchmaking.ts`)
- Primary key: per-learning-language battle rating (ELO).
- Gate: CEFR band same or adjacent. Questions come from the overlap (A1+A2 → A1 and A2).
- Rating window 100, +40 per second waited, max 600; both players' windows must accept.
- Account level (XP) is **not** used for matching (only unlocks). Win rate is not used directly.
- No human after 10 s → bot. Native language is irrelevant for matching.

## Placement (`placement.ts`)
10 adaptive questions: correct → next question one level up, wrong → one down (capped at the
highest level the bank has). Result = highest level with ≥ 2 correct answers among the last 6
(else A1). Stored client-side and once on the server per language.

## Rating (`elo.ts`)
Standard Elo, start 1000, floor 100. K = 40 for the first 10 rated games per language, then 24.
Bot games use K = 8 vs the bot's rating. Repeated matches vs the same human (> 3 in 24 h) are unrated.

## Bots (`bot.ts`)
t = clamp((playerRating − 800) / 1000, 0, 1): accuracy 55 % → 92 %, mean answer time 4.2 s → 1.8 s,
3 % chance per round to freeze (timeout). Bot rating ≈ player rating ± 25.

## Economy (`rewards.ts`, `economy.ts`, `progression.ts`)
| | coins |
|---|---|
| human win / draw / loss | 50 / 25 / 15 |
| vs bot | × 0.5, max **150/day** from bots |
| first human win of the day | +100 |
| all battles daily cap | 800 |
| offline practice | 0 (not authoritative) |

Houses (also gated by account level; bigger interior grid):
| tier | price | level | grid (16 px tiles) |
|---|---|---|---|
| hut | free | 1 | 8 × 6 |
| wooden house | 2,000 | 5 | 12 × 8 |
| stone house | 8,000 | 12 | 16 × 10 |
| manor | 25,000 | 25 | 22 × 14 |

Furniture 100–3,000 coins, rarities common / rare / limited; permanent catalogue + a daily rotating
selection of 3 (deterministic per UTC day). Sell-back 30 %. **No trading, no gifting.**

XP: win 30, draw 20, loss 12 (bot × 0.5); level n needs 50(n−1)² + 100(n−1) total XP.

## Anti-farming / anti-cheat
- Fewer than 3 answered rounds → 0 coins, 0 XP (idle/AFK).
- Opponent forfeits before round 3 → winner only gets the loss payout (join-and-quit collusion).
- > 3 matches vs the same opponent in 24 h → 20 % coins, unrated.
- Bot coin cap per day; overall daily cap.
- Answers with effective time < 350 ms are counted per user (`flags.fastAnswers`) for review.
- Guest creation rate-limited per IP; tokens stored as SHA-256 hashes.
- Server ignores answers for the wrong round, duplicates, invalid indexes, and late answers.

## Spaced repetition (`srs.ts`)
Missed word → box 0, due now. Correct when due → next box (0, 4 h, 1 d, 3 d, 7 d, 21 d); after the
last box the word graduates. Due words get prompt weight 4 + lapses (max 8), not-due 1.5.

## Town chat (protocol only, `chat.ts`)
Speech bubbles above characters, ≤ 40 characters, visible to players within 12 tiles, shown 6 s.
Server checks: rate limit (token bucket, burst 3, +1 per 3 s), URL / handle rejection (incl.
"example . com" obfuscation), multilingual profanity masking (word list must be supplied from config),
report (3 distinct reports in 24 h → auto-mute pending review) and block lists. Players can turn
free text off (emotes and preset phrases still show). Emotes are ids; preset phrases are i18n keys
shown in each viewer's own language.
