# Wordmoor（字原鎮）進度

> 資料夾代號：lingo-duel（暫不改名）。最後更新：2026-11-27 02:46
> 遊戲網址改為 http://localhost:5273（5173 已被 BioVerse 佔用，避免開錯專案）

## 目前階段
M1–M5 完成並以瀏覽器 E2E 驗證；M3 的 Postgres/Supabase 儲存庫已完成（用 PGlite 跑真的 SQL 測過），只差小黑建立 Supabase 專案；防作弊與 PWA 也已完成。

## 里程碑
- [x] M1 專案骨架、共用規則與測試、字庫 schema + 種子資料 + 驗證、client 離線對戰 AI、5 種介面語言（2026-11-27）
- [x] M2 Colyseus 伺服器、真人配對 + 機器人補位、ELO、訪客帳號 + 本機存檔、金幣獎勵、client 連線（2026-11-27）
- [x] 美術後處理工具（風格 A）+ 文件（README、ARCHITECTURE、GAME_DESIGN、ART_SPEC）+ Supabase migration 草稿（2026-11-27）
- [x] M3 Postgres/Supabase 儲存庫（REPO=postgres＋DATABASE_URL）、排行榜與賽季（軟重置）、防作弊（快答、速度＋正確率模式、待審帳號不上榜）（2026-11-27）
- [x] M4 商店、房屋等級、家具格子擺放（2026-11-27）
- [x] M5 社交小鎮（共用地圖、走動、拜訪房屋、好友、按讚、邀請對戰、聊天泡泡、表情、預設句）（2026-11-27）
- [x] M6 設定、音效掛點、字庫擴充、完整 E2E、PWA（圖示、離線快取：斷網後仍可開遊戲打怪）（2026-11-27）

## 已驗證（實際跑過）
- 共用規則單元測試 + 字庫測試：`npm test` 全數通過
- 型別檢查：shared / content / client 通過
- 字庫驗證：`npm run validate:content` 0 錯誤 0 警告（英 218 含 B2、日/西/中 各 121）
- client 正式版建置：`npm run build` 成功
- 離線 E2E：`node e2e/offline.mjs`（headless Chromium）— 語言選擇、即時切換日文、程度測驗、離線對戰 10 回合、結果頁、複習清單、手機直式版面，全部通過
- 伺服器整合測試（真的開 server、用 WebSocket 打完整場）：真人對真人（母語不同、同一題、各自語言選項）、機器人補位、錯回合/重複/非法答案被拒、主動離開判負、斷線重連續打
- 線上 E2E：`node e2e/online.mjs` — 兩個瀏覽器（繁中、西文）真的被配對、打完一場、金幣與積分正確寫入資料檔；單人 10 秒後配到機器人且怪物名稱依觀看者語言顯示
- 美術工具：合成圖測試（去背、偵測像素格 3/5/6/8 倍、量化到 32 色、裁切置中、輸出 PNG）
- 商店/房屋 E2E（`npm run e2e:shop`）：買家具扣金幣、擺放、重疊被伺服器拒絕、伺服器存檔位置正確
- 小鎮 E2E（`npm run e2e:town`）：兩個瀏覽器（繁中、日文）互相看見、走路同步、聊天過濾（stupid → ******）、預設句依觀看者語言顯示、加好友、邀請友誼賽並雙方進入對戰、拜訪房子按讚
- 伺服器測試另含：商店併發購買不會超扣、賽季軟重置、聊天被 3 人檢舉自動禁言、封鎖後收不到訊息
- 儲存庫：同一套合約測試同時跑本機 JSON 與 Postgres（PGlite 真 SQL），另有一條 Postgres 上的完整 HTTP 流程
- PWA：E2E 中先載入一次、切斷網路、重新整理 → 仍進到主選單並能開始離線對戰
- 手機直式：畫面依手機長寬比滿版（390×844 → 虛擬 540×1169），對戰/小鎮/商店/房子截圖檢查過
- 真實輸入：E2E 用真的滑鼠點擊選語言、開始測驗，用鍵盤 2 作答
- 帳號：訪客可連結 Supabase 登入（伺服器驗證 Supabase 的 JWT），換裝置登入拿到同一個帳號；用本機簽的測試 token 在 JSON 與 Postgres 兩種儲存都測過（**沒有連過真的 Supabase**）
- 程度測驗重做：伺服器 7 天內只接受一次新程度（防止故意降級刷勝），客戶端以伺服器為準
- 全部（最後一次約 02:45 跑）：`npm run check` 通過（115 個測試）；4 組瀏覽器 E2E 共 45 項檢查全過（offline 16、online 11、shop 8、town 10）

## 尚未驗證 / 已知限制
- 伺服器預設存在本機 JSON 檔（單一程序）；Postgres 版本已完成並用 PGlite 測過，但**沒有連過真的 Supabase**（需要小黑建專案）
- 小鎮在線名單、邀請、配對佇列都在單一伺服器記憶體裡，多台伺服器要另外做（見 ARCHITECTURE）
- 依賴套件安全性：Colyseus 0.16 內含的 nanoid 有 1 個 high 等級通報（只影響自訂長度 0/負數的用法，Colyseus 沒這樣用），升級到 Colyseus 0.18 可解；其餘為 moderate
- 髒話過濾清單只是示範用的輕微字詞，正式上線前要換成審核過的清單
- 線上對戰只在本機測過，尚未部署到網路
- 字庫為 AI 草擬的原創內容，**需要母語者審核**後才能商用
- 美術為程式產生的暫代圖；正式圖（風格 A：16-bit 粗黑框，戰鬥圖約 64×64，32 色）之後替換

## 下一步
1. 升級 Colyseus 0.16 → 0.18（解決 nanoid 通報；0.18 改了斷線/重連的 API，需要移植對戰房重連邏輯，筆記在 docs/ARCHITECTURE.md）
1-1. 客戶端的 Supabase 登入畫面（等你決定登入方式：Email、Google…）
2. 小黑確認後：接上真的 Supabase、部署測試環境
3. 正式美術（風格 A）進來後用 `npm run art` 轉檔替換
4. 字庫請母語者審核（docs/CONTENT_REVIEW.md）

## 怎麼跑
- `npm install` → `npm run dev`（同時開伺服器和遊戲）→ 瀏覽器開 http://localhost:5273
- 線上對戰／小鎮：兩個分頁分別開 `http://localhost:5273/?profile=a`、`?profile=b`，都按「線上對決」
- 全部檢查：`npm run check`；瀏覽器端到端：`npm run e2e`

## 需要小黑處理
- **Supabase**（要上線時）：建立 Supabase 專案，把資料庫連線字串給伺服器（`REPO=postgres DATABASE_URL=... RUN_MIGRATIONS=1`）；帳號由訪客升級為正式登入（Email/Google 等）需要你決定登入方式
- **部署／網域／商店帳號**：都還沒做，需要你決定平台與帳號
- **字庫審核**：找母語者看 docs/CONTENT_REVIEW.md 列的項目
- **GitHub push**：遠端已設定為 github.com/wangzheqi95-rgb/Wordmoor，但這台 Mac 的 Claude Code 權限模式擋下 `git push`（不是 GitHub 登入問題）。請在專案的 Claude Code 設定加入允許 `Bash(git push:*)`，或自己在 lingo-duel 資料夾執行 `git push -u origin main`。
