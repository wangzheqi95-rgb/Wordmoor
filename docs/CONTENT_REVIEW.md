# Word bank — items for native-speaker review

The whole seed bank is AI-drafted original content (`BANK_META.reviewStatus = "needs-human-review"`).
Everything needs review before commercial release; these items were flagged as most uncertain.

## Japanese (`ja.ts`)
- 空っぽ, 勇敢 entered as na-adjectives without な.
- 軽い glossed "light (weight)".
- だから ("so") and けれども ("although") vs. existing でも ("but") — check they are not perceived as synonyms in options.
- 寒い → 寒冷 in both Chinese columns (冷 may be more natural).
- 珍しい → Spanish "poco común".
- 暑い (hot weather → caluroso) vs. en/zh "hot" = hot to the touch (熱い / caliente).
- Prepositions rendered as の下に / の後ろに / 後ろに are the clunkiest.

## Spanish (`es.ts`)
- viaje (noun, journey) and viajar (verb, travel) share a root.
- limpio → Japanese 清潔な.
- "car" = automóvil, "weather" = clima (chosen to avoid clashes with tiempo).

## Mandarin (`zh.ts`)
- Pinyin: 眼睛 yǎnjing, 有时候 yǒushíhou, 骄傲 jiāo'ào, 两 liǎng.
- 突然 tagged adverb; 看 (look) and 找 (look for) both present; 古老 → "ancient" / 古代の.

## English (`en.ts`)
- 志工 / 志愿者 (volunteer) Taiwan/Mainland pair.
- 疲倦 for "tired" in both Chinese columns (Mainland may prefer 累).
- magical → 神奇 is close to mysterious → 神秘.
- Japanese for among (〜の間で), unless (〜でない限り), throughout (〜の間ずっと).
- invisible is identical in Spanish (cognate makes the answer obvious).
- advice/opinion and skill/experience are close but distinct.

## How to fix an entry
Edit the row in `packages/content/src/data/<lang>.ts`, run `npm run validate:content` and `npm test`.
The validator rejects duplicate senses within a column and entries that cannot get 3 safe distractors.
