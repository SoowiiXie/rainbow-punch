# 1.0 私人完整備份與還原

更新：2026/12/23（7-11.5 重跑演練通過，涵蓋至 migration 0038 的全部資料表）。演練：`node scripts/backup/test-backup.mjs`（wrangler `--local`、合成資料）。已通過全部應用資料表的欄位、索引、外鍵、資料列、密碼雜湊與 R2 附件往返比對，以及缺檔、毀損、漏列、筆數不符、非空目標的攔截。**尚未對正式站執行；`--remote`（匯出、下載、匯入）未實測。**

## 1.0 封存實際備份（2026/12/22）

現有 D1 與 R2 均為阿水自行建立的**測試資料**，不是隊員正式提交的個資或繳費憑證。

| 項目 | 方式與結果 | 保存 |
|---|---|---|
| D1 | Claude 以 Cloudflare 官方連接器唯讀匯出 DDL＋DML，27 張表、220 筆；空白 SQLite 試匯入、逐表比對、外鍵與完整性檢查通過 | `rainbow-punch-d1-20261222.sql`，阿水的 Google Drive「ChatGPT」資料夾 |
| R2 `fee-proofs/8e99a9a9-…d5a.jpg` | 2,519,835 bytes，MD5 與 R2 ETag `d211b75f295ddf79f3a44c4dcb05e6eb` 一致；對應 `fee_entries.proof_key` | 阿水決定不另備份保存 |
| R2 `race-attachments/…/add834f9-…1aae1.jpg` | 2,230,965 bytes，MD5 與 R2 ETag `0ea68b938a1922dc3ce161e65a1f34bc` 一致；對應 `race_attachments` 唯一 `active` 列 | 阿水決定不另備份保存 |

資料庫內其他賽事附件列狀態為 `deleted`，R2 本來就沒有物件。備份檔不放 GitHub 或 Release：SQL 含密碼雜湊與 LINE 識別碼。secret 值無法由 Cloudflare 讀回，仍依下方清單由阿水自行保存。

以下工具與步驟供日後有正式資料時使用；`full-backup.mjs --remote` 本次未執行。

## 既有「完整業務資料匯出」不是完整備份

`modules/export/server.js`（`/api/admin/export`）只含公告、鏡頭、隊員一般資料、排船與快照、帳號基本欄位、操作紀錄、部分網站設定。
**不含**：賽務資料 `member_profiles`、全部 `race_*` 與 `member_race_attachments`、全部 `fee_*`、`line_bindings`、`account_line_logins`、密碼雜湊、繳費開放設定、任何 R2 檔案。

## 阿水操作步驟（自己的電腦）

需要 Git、Node.js 22.5 以上。下列指令在 macOS 終端機與 Windows PowerShell 相同（Windows 尚未實測）。
選流量低的時間：D1 匯出期間資料庫可能短暫無法服務；期間避免上傳附件。

```bash
git clone https://github.com/SoowiiXie/rainbow-punch
cd rainbow-punch
node --version
npx --yes wrangler@4 login          # 瀏覽器登入並允許
npx --yes wrangler@4 whoami         # 確認是正式站所在帳號

node scripts/backup/full-backup.mjs --remote --out "$HOME/rp-private-backup-1.0"
node scripts/backup/restore.mjs --from "$HOME/rp-private-backup-1.0"
```

第一個指令最後一行應是「非預期 0、大小不符 0」，第二個應是「備份檔驗證通過」。

再做一次**本機**試還原（不碰雲端），確認備份真的能匯入：

```bash
mkdir "$HOME/rp-restore-check"
cp "$HOME/rp-private-backup-1.0/wrangler.config.json" "$HOME/rp-restore-check/wrangler.json"
node scripts/backup/restore.mjs --from "$HOME/rp-private-backup-1.0" --config "$HOME/rp-restore-check/wrangler.json" --local --apply
```

出現「還原完成」後刪除 `rp-restore-check`（內含個資）。最後保存原始碼與登出：

```bash
git clone --mirror https://github.com/SoowiiXie/rainbow-punch "$HOME/rp-source-1.0.git"
npx --yes wrangler@4 logout
```

- 輸出目錄必須在 Repository 之外且是空的。內容含個資、密碼雜湊、LINE 識別碼與繳費資料。
- 只回報結果那幾行；**不要把備份檔、密鑰或登入權杖貼到對話或 GitHub**。

| 輸出 | 內容 |
|---|---|
| `d1.sql` | 全部資料表的結構與資料（含 `d1_migrations`） |
| `r2/00001…` | 資料庫所列的照片、舊賽事附件、繳費證明 |
| `manifest.json` | commit、各表筆數、物件鍵值與 SHA-256、缺少清單、secret **名稱** |
| `wrangler.config.json` | 當時的部署設定 |

`missing` 中 `expected: false`（資料庫說應存在但讀不到）或 `mismatched`（大小與資料庫紀錄不同）時結束碼為 1，封存前要查清楚。校驗碼只能發現備份後的變動，不是簽章。
工具只抓資料庫有紀錄的物件；刪除失敗或舊版重複留下的孤兒檔案不在內。若要整桶保存，另用 R2 的 S3 API（例如 rclone，需另建 R2 API token）同步一份。

## 另外手動保存（工具讀不到）

Cloudflare 無法讀回 secret 值，請從原始來源存進密碼管理器：

- [ ] `BOOTSTRAP_CODE`
- [ ] `GOOGLE_SHEETS_SERVICE_ACCOUNT`，及試算表對該服務帳號的分享
- [ ] `LINE_CHANNEL_SECRET`、`LINE_CHANNEL_ACCESS_TOKEN`
- [ ] `LINE_LOGIN_CHANNEL_SECRET`（Channel ID 在 `wrangler.jsonc`）
- `VAPID_PRIVATE_KEY`（背景推播）**不需備份**：遺失時重新產生，並清空 `push_subscriptions`，使用者重新啟用即可
- [ ] `RIVER_INITIAL_CAMERAS`、`RP_MCP_OWNER_EMAIL` 等有設定的其他變數
- [ ] MCP 轉送的 Sites 專案、`RP_MCP_RELAY_URL` 與 `RP_MCP_RELAY_PRIVATE_KEY`
- [ ] LINE Developers：Provider／Channel、Callback URL、Webhook URL、連結的官方帳號
- [ ] Cloudflare：Workers Builds 的 Git 連線與分支設定、D1／R2 名稱

將 `rp-private-backup-1.0` 與 `rp-source-1.0.git` 打包加密後離線保存（例如 7-Zip 設密碼、勾選加密檔名），密碼另存。不可提交到 GitHub 或放進展示版。

## 還原

只還原到**全新空白**的資源；工具拒絕寫入正式 D1／R2 與非空資料庫。

```bash
node scripts/backup/restore.mjs --from ~/rp-private-backup-1.0      # 只驗證：缺檔、校驗碼、筆數、附件是否齊全、外鍵
npx wrangler@4 d1 create rp-restore
npx wrangler@4 r2 bucket create rp-restore-attachments
# 複製 wrangler.jsonc 為 restore.json，改 database_name、database_id、bucket_name，name 改成新 Worker 名稱
node scripts/backup/restore.mjs --from ~/rp-private-backup-1.0 --config restore.json --remote --apply
```

之後設定 secrets、`npm run build`、`npx wrangler@4 deploy --config restore.json`。`restore.json` 放在 Repository 根目錄才能對到 `dist/`。
網域改變時，另需更新 LINE 的 Callback／Webhook URL、`publicSiteOrigin` 與 `RP_MCP_RELAY_ORIGIN`。
`wrangler.jsonc` 內的 Durable Object 設定（`REALTIME`）會隨部署自動建立，沒有資料需要還原。
備份含 `push_subscriptions`（裝置推播位址，請與其他個資同樣保密）。還原成另一個網站時請先清空這張表，且不要沿用正式站的推播金鑰，避免兩邊重複推播。還原成另一個網站時，也請刪除 `site_settings` 的 `schedule.notifications`，讓自動通知回到停用。
**賽務資料清除**：備份保留備份當下的內容，還原會讓之後才清除的賽務資料與檔案重新出現。還原後先比對備份時間之後的稽核 `member_race_data.purged`（正式站或較新的備份），把這些隊員重新清除，再開放使用；過期備份請照保留期限刪除。
登入階段與限流紀錄不帶回。還原中途失敗時，刪掉新資源重建再執行。
