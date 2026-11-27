# 背景音樂需求單（若用 Google Flow 產生時的做法，2026-11-28）

> **音樂來源尚未決定**（小黑的決策卡還開著）。這份是「如果用 Google Flow 產生」時的交檔方式與提示詞，提示詞本身也適用於其他工具或委託作曲；匯入工具 `npm run art:music` 吃一般音檔與影片檔，跟來源無關。
> 規格與場景對應：企劃書 §15.5。

## 1. 怎麼交檔
1. 每首在 Flow 產生後下載（影片 .mp4 也可以，我只取聲音）。
2. 檔名改成曲目名稱：`title.mp4`、`menu.mp4`、`town.mp4`、`house.mp4`、`battle.mp4`、`boss.mp4`、`victory.mp4`、`defeat.mp4`。
3. 放進 `lingo-duel/art-source/music/`（這個資料夾不會推到 GitHub），跟我說一聲。
4. 我跑 `npm run art:music`：
   - 取出聲音、統一音量、頭尾加短淡入淡出；
   - 轉成所有瀏覽器都能播的 M4A；
   - 自動打開該曲目，進遊戲就聽得到。
5. 太短、太大或沒有聲音，工具會列出來，我再回報。

## 2. 共同要求（每首提示詞後面都加這段）
> Instrumental only, no vocals, no lyrics, no speech, no sound effects. Cute bright pixel-art fantasy game soundtrack, chiptune mixed with soft acoustic instruments, clear melody, gentle mix, loopable (end flows back into the start). Video can be a plain static shot; only the music matters.

- **不要人聲**：會蓋過單字發音。
- 對戰曲中間不要突然變大聲。

## 3. 每首提示詞
| 曲目 | 長度目標 | 提示詞（英文直接貼） |
|---|---|---|
| title | 60–90 秒 | Warm, hopeful title theme for a cozy word-adventure game, music box and soft strings with a light chiptune lead, moderate tempo, sense of a journey beginning. |
| menu | 60–90 秒 | Calm, light background loop for menus and shops, plucked guitar and soft marimba, relaxed, unobtrusive, low energy. |
| town | 2–3 分鐘 | Bright, carefree village theme on a sunny day, flute and ukulele with a bouncy chiptune bass, pastoral and cheerful, medium tempo. |
| house | 2–3 分鐘 | Quiet, homely theme for a small cozy cottage, gentle piano and nylon guitar, slow, warm and peaceful, like a rainy afternoon indoors. |
| battle | 90–120 秒 | Upbeat quiz-battle theme, driving but friendly, chiptune lead with light drums, steady energy without sudden loud parts, leaves room for spoken words on top. |
| boss | 90–120 秒 | Tense boss-battle theme, one step more intense than a normal battle, minor key, faster drums and low synth bass, still cute and not scary. |
| victory | 3–5 秒 | Short happy victory fanfare jingle, bright chiptune arpeggio ending on a major chord, no loop. |
| defeat | 3–5 秒 | Short gentle "try again" jingle, soft descending melody that ends on a hopeful note, not sad, no loop. |

## 4. 如果 Flow 一次只能產很短的片段
- **victory、defeat**：短片段剛好。
- **循環曲**：
  - 先用 Flow 的延長功能接長（同一段提示詞接著產），越接近目標長度越好。
  - 真的只有短片段也可以先交；遊戲會循環播放，只是重複感比較重。工具會提醒，之後再換長版。

## 5. 授權
- 正式上線前，請小黑確認 Google Flow 產出內容可以用在商業遊戲（以 Google 當時的服務條款為準），並保留產生紀錄（日期、帳號、提示詞），以備日後查證。
