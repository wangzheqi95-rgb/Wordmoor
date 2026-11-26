# Wordmoor（字原鎮）進度

> 資料夾代號：lingo-duel（暫不改名）。最後更新：2026-11-27

## 目前階段
M1、M2 完成；M4 商店/房屋、M5 社交小鎮、排行榜/賽季、設定、音效掛點也已完成並以瀏覽器 E2E 驗證。剩 Postgres/Supabase 儲存庫、防作弊強化、PWA 打磨。

## 里程碑
- [x] M1 專案骨架、共用規則與測試、字庫 schema + 種子資料 + 驗證、client 離線對戰 AI、5 種介面語言（2026-11-27）
- [x] M2 Colyseus 伺服器、真人配對 + 機器人補位、ELO、訪客帳號 + 本機存檔、金幣獎勵、client 連線（2026-11-27）
- [x] 美術後處理工具（風格 A）+ 文件（README、ARCHITECTURE、GAME_DESIGN、ART_SPEC）+ Supabase migration 草稿（2026-11-27）
- [ ] M3 Supabase 帳號與資料庫（介面與 SQL 已有，實作中）、[x] 排行榜與賽季（軟重置）、[~] 防作弊（快答標記、移動速度、聊天限速已做）
- [x] M4 商店、房屋等級、家具格子擺放（2026-11-27）
- [x] M5 社交小鎮（共用地圖、走動、拜訪房屋、好友、按讚、邀請對戰、聊天泡泡、表情、預設句）（2026-11-27）
- [~] M6 設定 ✓、音效掛點 ✓、字庫擴充 ✓、完整 E2E ✓、PWA 打磨（進行中）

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
- 全部：`npm run check` 通過（96 個測試）

## 尚未驗證 / 已知限制
- 伺服器資料目前存在本機 JSON 檔（單一程序）；Supabase 版本只有 SQL 草稿與介面，尚未接上
- 線上對戰只在本機測過，尚未部署到網路
- 字庫為 AI 草擬的原創內容，**需要母語者審核**後才能商用
- 美術為程式產生的暫代圖；正式圖（風格 A：16-bit 粗黑框，戰鬥圖約 64×64，32 色）之後替換

## 下一步
1. Postgres 儲存庫（用 PGlite 實測 SQL），Supabase 只差連線設定
2. 防作弊強化（答題模式異常、帳號建立濫用）
3. PWA 圖示 PNG、離線快取
4. 小鎮：好友上線通知以外的私訊等（未規劃，待小黑決定）

## 怎麼跑
- `npm install` → `npm run dev`（只開遊戲，離線打怪可玩）→ 瀏覽器開 http://localhost:5173
- 線上對戰：`npm run dev:all`，兩個分頁分別開 `http://localhost:5173/?profile=a`、`?profile=b`，都按「線上對決」
- 全部檢查：`npm run check`；瀏覽器端到端：`npm run e2e`

## 需要小黑處理
- **GitHub push**：遠端已設定為 github.com/wangzheqi95-rgb/Wordmoor，但這台 Mac 的 Claude Code 權限模式擋下 `git push`（不是 GitHub 登入問題）。請在專案的 Claude Code 設定加入允許 `Bash(git push:*)`，或自己在 lingo-duel 資料夾執行 `git push -u origin main`。
