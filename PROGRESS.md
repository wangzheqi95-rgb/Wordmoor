# Wordmoor（字原鎮）進度

> 資料夾代號：lingo-duel（暫不改名）。最後更新：2026-11-27

## 目前階段
Milestone 1 完成（離線可玩）；Milestone 2（伺服器、線上對戰）進行中。

## 里程碑
- [x] M1 專案骨架、共用規則與測試、字庫 schema + 種子資料 + 驗證、client 離線對戰 AI、5 種介面語言（2026-11-27）
- [ ] M2 Colyseus 伺服器、真人配對 + 機器人補位、ELO、訪客帳號 + 本機存檔、金幣獎勵、client 連線
- [ ] M3 Supabase 帳號與資料庫、排行榜與賽季、防作弊檢查
- [ ] M4 商店、房屋等級、家具格子擺放
- [ ] M5 社交小鎮（共用地圖、走動、拜訪房屋、好友、按讚、邀請對戰、聊天泡泡、表情、預設句）
- [ ] M6 設定、音效掛點、PWA 打磨、字庫擴充、完整 E2E

## 已驗證（實際跑過）
- 共用規則單元測試 + 字庫測試：`npm test` 全數通過
- 型別檢查：shared / content / client 通過
- 字庫驗證：`npm run validate:content` 0 錯誤（英 158、日/西/中 各 46）
- client 正式版建置：`npm run build` 成功
- 離線 E2E：`node e2e/offline.mjs`（headless Chromium）— 語言選擇、即時切換日文、程度測驗、離線對戰 10 回合、結果頁、複習清單、手機直式版面，全部通過

## 尚未驗證 / 已知限制
- 線上對戰尚未完成
- 字庫為 AI 草擬的原創內容，**需要母語者審核**後才能商用
- 美術為程式產生的暫代圖；正式圖（風格 A：16-bit 粗黑框，戰鬥圖約 64×64，32 色）之後替換

## 下一步
1. 完成 Colyseus 伺服器（配對、對戰房、獎勵、存檔）與整合測試
2. client 連上伺服器，兩個分頁實測真人對戰
3. 美術後處理腳本 + docs/ART_SPEC.md
4. 文件：README、docs/ARCHITECTURE.md、docs/GAME_DESIGN.md

## 需要小黑處理
- **GitHub push**：遠端已設定為 github.com/wangzheqi95-rgb/Wordmoor，但這台 Mac 的 Claude Code 權限模式擋下 `git push`（不是 GitHub 登入問題）。請在專案的 Claude Code 設定加入允許 `Bash(git push:*)`，或自己在 lingo-duel 資料夾執行 `git push -u origin main`。
