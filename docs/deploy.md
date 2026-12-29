# 部署（內測：Render 免費版＋Cloudflare Pages＋Supabase）

2026-12-29 定：內測先用免費方案，公開上線前再評估付費。帳號註冊、付款、密碼與金鑰都由小黑本人在各家網站操作，金鑰不貼進對話、不提交到 repo。

| 部分 | 放哪裡 | 費用 |
| --- | --- | --- |
| 遊戲伺服器（API＋對戰＋主城） | Render 免費 web service（`render.yaml`、`Dockerfile`） | 免費 |
| 網頁（遊戲本體） | Cloudflare Pages | 免費 |
| 玩家資料、登入 | Supabase | 免費版 |

## Render 免費版的限制與對策

- 15 分鐘沒有流量會休眠，下一個玩家要等約 1 分鐘：網頁顯示「伺服器喚醒中…（約 1 分鐘）」，醒了自動繼續（`packages/client/src/net/wake.ts`，網頁建置時要設 `VITE_SERVER_SLEEPS=1`）。
- 隨時可能重開：主城自動重新連線回原位（`TownScene`）；對戰進行中遇到重開，那一場會中斷。
- 沒有永久磁碟：資料一律存 Supabase。`NODE_ENV=production` 沒設 `REPO=postgres` 時伺服器拒絕啟動。
- 資料庫結構更新（`supabase/migrations`）在 `RUN_MIGRATIONS=1` 時自動套用，每個檔只套一次（記在 `schema_migrations` 表），重開不會重跑。
- 換主機：`Dockerfile` 在任何能跑容器的主機都能用（Fly.io、Railway、VPS），環境變數照搬即可。

## 步驟

### 1. Supabase（小黑）

1. 建專案，區域選 Singapore（和 Render 同區）。
2. 「Connect」→ 複製 **Session pooler** 連線字串（Render 只能連 IPv4，直接連線是 IPv6），把 `[YOUR-PASSWORD]` 換成資料庫密碼。這串就是 `DATABASE_URL`。
3. 「Database settings」→ SSL 下載憑證，整份內容就是 `DATABASE_CA`。
4. 專案網址（`https://<專案>.supabase.co`）就是 `SUPABASE_URL`（伺服器用它驗證登入）；舊專案若還用 JWT secret，也可以填 `SUPABASE_JWT_SECRET`。
5. 網頁建置要的公開值：`VITE_SUPABASE_URL`（同上）、`VITE_SUPABASE_ANON_KEY`（Project settings → API keys 的 anon / publishable key，這把是公開的，不是 service role）。

### 登入設定（小黑在 Supabase 後台）

- Authentication → URL Configuration：Site URL 和 Redirect URLs 填 Cloudflare Pages 的網址（內測期也加 `http://127.0.0.1:5280`）。
- Google 登入：在 Google Cloud Console 建一個 OAuth 用戶端（網頁應用程式，免費），授權的重新導向 URI 填 Supabase 給的 callback（`https://<專案>.supabase.co/auth/v1/callback`），再把用戶端 ID 和密鑰貼到 Supabase → Authentication → Providers → Google。
- Email 登入連結：Supabase 內建寄信只寄給專案成員、每小時很少封，給真正玩家用要接自己的寄信服務（Authentication → SMTP Settings，例如 Resend 免費方案每月 3,000 封）。內測只有親友可以先只開 Google。
- 遊戲不存 Supabase 的登入狀態，只把一次性的 access token 交給伺服器換成遊戲帳號；未滿 13 歲不顯示登入。

### 2. Render（小黑註冊，主線協助）

1. 用 GitHub 登入 Render，授權讀取 `Wordmoor` repo。
2. New → Blueprint → 選這個 repo，Render 會讀 `render.yaml` 建立 `wordmoor-server`。
3. 依提示填 `DATABASE_URL`、`DATABASE_CA`、`CORS_ORIGINS`（先填 Cloudflare Pages 給的網址），`SUPABASE_JWT_SECRET` 可先空著。
4. 部署完成後開 `https://wordmoor-server.onrender.com/api/health`（實際網址以 Render 顯示為準），看到 `{"ok":true}` 就好了。

### 3. Cloudflare Pages（小黑在 Cloudflare 連 GitHub，主線協助）

- Build command：`npm ci && npm run build`
- Build output directory：`packages/client/dist`
- 環境變數：`NODE_VERSION=22`、`VITE_SERVER_URL=wss://<Render 網址主機名>`、`VITE_SERVER_SLEEPS=1`
- 部署後把 Pages 網址填回 Render 的 `CORS_ORIGINS`。

## 營運頁與錯誤回報

- 營運頁：`https://<Render 網址>/admin`。小黑在 Render 的環境變數設 `ADMIN_TOKEN`（24 個字以上的隨機長字串，只有小黑知道），沒設這頁就不存在。可以用名字或 ID 查玩家、看近 7 天被檢舉的那句話、禁言、停權（停權期間該帳號不能上線）、清除作弊嫌疑；每次處理都記在該玩家的處理紀錄。打錯密碼 10 次會鎖 15 分鐘。
- 錯誤回報：正式版遊戲遇到沒接住的錯誤，會把錯誤訊息、發生的畫面和瀏覽器名稱送回伺服器（不含存檔和帳號），寫進 Render 的 Logs，營運頁也看得到最近 200 種。不需要另外付費的錯誤服務。

## 刪除帳號

- 玩家在「設定」按兩次「刪除帳號」：伺服器刪掉帳號與遊戲資料，裝置存檔清空後重新開始。
- 若要連 Supabase 上的登入紀錄（Email）一起刪，小黑在 Render 環境變數設 `SUPABASE_SERVICE_ROLE_KEY`（Supabase 專案 Settings → API 的 service_role key，**只放伺服器，不可放進 Cloudflare Pages**）。沒設的話，Render Logs 會出現 `account-delete-login-kept`，要到 Supabase 的 Authentication → Users 手動刪。

## 備份與還原

Supabase 免費版**沒有可下載的備份**，所以要自己備份（檔案裡有全部玩家資料，請放在只有小黑能看的地方，不要放進 repo）：

```bash
DATABASE_URL='（Supabase 的 Session pooler 連線字串）' scripts/backup-db.sh backups
```

還原只能還原到**空的**資料庫（新的 Supabase 專案），腳本會拒絕蓋掉已經有資料的資料庫：

```bash
DATABASE_URL='（新專案的連線字串）' scripts/restore-db.sh backups/wordmoor-….dump
```

還原後把 Render 的 `DATABASE_URL` 改成新專案的即可。演練：`bash e2e/backup-drill.sh`（本機開一個暫時的 Postgres：玩一下 → 備份 → 還原到空資料庫 → 同一個玩家登入、進度相同；12/29 通過）。

## 負載測試（12/29）

`npx tsx e2e/load-town.mjs 50 45`：50 人同一線在主城**一直走**（每人每秒約 5 步，比真人多很多）、偶爾發表情，45 秒。

| 項目 | 結果 |
|---|---|
| 移動送到別人畫面 | 中位數 1 ms，99% 在 2 ms 內，最慢 26 ms（同一台機器，不含網路） |
| 伺服器 CPU | 平均約 0.14 核，最高 0.22 核 |
| 記憶體 | 約 180 MB |
| 被拒絕的移動 | 0 |

結論：Render 免費版只有 0.1 核、512 MB，記憶體夠；CPU 在「50 人全部一直走」的極端情況會不夠，封測幾個人沒問題。公開上線換付費方案（0.5 核以上）即可撐一線 50 人；若要再省，可以把移動訊息改成每 0.1 秒合併送一次。

## 檢查

- `npm run e2e:delete`：設定頁按兩次刪除帳號，伺服器與裝置都清掉。
- `npm run e2e:admin`：營運頁登入、查玩家、禁言、看錯誤回報。
- `npm run e2e:login`：用模擬的 Supabase 跑 Google 登入、Email 連結、第二台裝置登入同一帳號。
- `npm run e2e:wake`：伺服器睡著時顯示喚醒中、醒來自動進主城、伺服器重開後自動回主城。
- `packages/server/.env.example`：所有環境變數的說明。
