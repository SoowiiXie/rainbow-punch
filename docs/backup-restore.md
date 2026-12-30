# 私人完整備份與還原

更新：2026/12/29。平常不用做任何事；要做時照[阿水操作步驟](#阿水操作步驟自己的電腦)，要救資料看[還原](#還原)。

| 項目 | 狀態 |
|---|---|
| 工具演練（本機、合成資料） | 通過，涵蓋至 migration 0055：`node scripts/backup/test-backup.mjs` |
| 正式 D1 | 2026/12/23 完整匯出並驗證還原，檔案在阿水手上，見[紀錄](archive/backup-records-2026-12.md) |
| 正式 R2（照片、證件、繳費證明） | **還沒有備份過檔案本體**，要由阿水在自己的電腦執行 |
| `full-backup.mjs --remote` | 尚未對正式站執行過；1/17 導入真實資料前要做一次 |

## 定期備份（沿用現況）

阿水 2026/12/26 決定：沿用現有工具，不加排程、人工清理或分級保留，也不承諾固定保留天數。

| 方式 | 頻率 | 用途 |
|---|---|---|
| D1 Time Travel | 自動，免費方案 7 天 | 剛發生的誤刪。會**覆蓋整個資料庫**，不能取代備份檔 |
| 自動 JSON | 每週一上午 6～7 點，Google Apps Script 自動匯出 | 受限的業務資料，不是完整備份：不含真實姓名、賽務、意見與任何檔案。來源是獨立的 Worker `rainbow-punch-business-backup`，程式與部署見 [scripts/backup](../scripts/backup/README.md)，**與網站的 `/api/admin/export` 無關**。決定見[下方](#自動備份的決定2026-12-27) |
| 完整備份（D1＋R2） | 需要時由阿水在自己的電腦執行，見下方步驟 | 導入真實資料前至少一次；修改或刪除既有資料的 migration 前建議再做一次 |

### 自動備份的決定（2026-12-27）

2026/12/27 已完成並正式驗收。阿水的決定：

- 加入 `fee_items`、`fee_entries` 的完整文字資料，**包含匯款末五碼與備註**；只排除繳費證明等圖片附件（`proof_*`）。
- 改為每週一次，內容相同不重複存，保留最新 3 份不同內容。移除的舊檔在 Google 垃圾桶還會留 30 天。
- 阿水的私人雲端不定期備份證件照、繳費證明等圖片。之後若有隊伍的官方雲端空間，頻率、份數與圖片另外決定。
- 完整 D1／R2 備份工具保留，需要時才執行。迷阿論命自願記錄的出生資料（`synastry_profiles`）不進每週業務 JSON，僅隨完整 D1 備份。
- 這份 JSON **不能直接還原網站**：沒有真實姓名、賽務、密碼、LINE 綁定、活動、訓練與任何檔案。用途是查對與補登；要還原整站用完整備份。
- 三種備份互不相干：Apps Script 每週備份營運資料、ChatGPT 每月 25 日確認狀態並更新 3.X 公開 UAT 的原始碼（僅合成資料，非正式業務資料備份）、完整 D1／R2 備份。

3.X UAT 與正式站完全隔離：Sites 自有 D1／R2，不接正式 LINE、MCP OAuth、AI 翻譯、推播與 Google 備份。Sites 原生私人 MCP 沿用 23 項工具，僅站主 ChatGPT 身分可操作 UAT，含忘記密碼時重設 uatadmin；保留 Sites 的 UAT_MCP_OWNER_EMAIL 環境變數。更新時以 GitHub main 為來源，保留 Sites 的 `scripts/uat/`（建置、隔離、合成資料初始化與驗證）及 `.openai/hosting.json`，執行 `npm run build && node scripts/uat/build.mjs && npm run validate && node scripts/uat/test.mjs` 後發布；原有 UAT 帳號和資料保留，不再次執行初始化。

完整備份含證件與繳費證明：檔案加密後再放私人雲端，不分享，用完刪除電腦上未加密的資料夾。

**隊員清除過的賽務資料**：清除只作用於正式站，備份仍保有備份當下的內容。因此：

- 個資告知已寫明：從網站清除後，先前的備份檔仍可能留有清除前的資料。
- 還原後、開放使用前，必須先重新執行備份時間點之後的清除（步驟見[還原](#還原)），不得直接恢復給一般使用。
- Time Travel 回復也一樣，會讓 7 天內清除的資料重新出現。

## 既有「完整業務資料匯出」不是完整備份

`modules/export/server.js`（`/api/admin/export`）只含公告、鏡頭、隊員一般資料、排船與快照、帳號基本欄位、操作紀錄、部分網站設定。
**不含**：賽務資料 `member_profiles`、全部 `race_*` 與 `member_race_attachments`、全部 `fee_*`、`line_bindings`、`account_line_logins`、密碼雜湊、繳費開放設定、任何 R2 檔案。

## 阿水操作步驟（自己的電腦）

需要 Git、Node.js 22.16 以上。下列指令在 macOS 終端機與 Windows PowerShell 相同（Windows 尚未實測）。
選流量低的時間：D1 匯出期間資料庫可能短暫無法服務；期間避免上傳附件。

```bash
git clone https://github.com/SoowiiXie/rainbow-punch
cd rainbow-punch
node --version
npx --yes wrangler@4 login          # 瀏覽器登入並允許
npx --yes wrangler@4 whoami         # 確認是正式站所在帳號

node scripts/backup/full-backup.mjs --remote --out "$HOME/rp-private-backup"
node scripts/backup/restore.mjs --from "$HOME/rp-private-backup"
```

第一個指令最後一行應是「非預期 0、大小不符 0」，第二個應是「備份檔驗證通過」。

再做一次**本機**試還原（不碰雲端），確認備份真的能匯入：

```bash
mkdir "$HOME/rp-restore-check"
cp "$HOME/rp-private-backup/wrangler.config.json" "$HOME/rp-restore-check/wrangler.json"
node scripts/backup/restore.mjs --from "$HOME/rp-private-backup" --config "$HOME/rp-restore-check/wrangler.json" --local --apply
```

出現「還原完成」後刪除 `rp-restore-check`（內含個資）。最後保存原始碼與登出：

```bash
git clone --mirror https://github.com/SoowiiXie/rainbow-punch "$HOME/rp-source.git"
npx --yes wrangler@4 logout
```

- 輸出目錄必須在 Repository 之外且是空的。內容含個資、密碼雜湊、LINE 識別碼與繳費資料。
- 只回報結果那幾行；**不要把備份檔、密鑰或登入權杖貼到對話或 GitHub**。

| 輸出 | 內容 |
|---|---|
| `d1.sql` | 全部資料表的結構與資料（含 `d1_migrations`） |
| `r2/00001…` | 資料庫所列仍有效且非待刪除的照片、舊賽事附件、繳費證明 |
| `manifest.json` | commit、各表筆數、物件鍵值與 SHA-256、缺少清單、略過已刪／待刪物件 `skipped`、secret **名稱** |
| `wrangler.config.json` | 當時的部署設定 |

`missing` 中 `expected: false`（資料庫說應存在但讀不到）或 `mismatched`（大小與資料庫紀錄不同）時結束碼為 1，封存前要查清楚。校驗碼只能發現備份後的變動，不是簽章。
工具只抓資料庫仍有效且未待刪除的物件；刪除失敗、已刪除或舊版重複留下的孤兒檔案不在內。若要整桶保存，另用 R2 的 S3 API（例如 rclone，需另建 R2 API token）同步一份。

## 另外手動保存（工具讀不到）

Cloudflare 無法讀回 secret 值，請從原始來源存進密碼管理器：

- [ ] `BOOTSTRAP_CODE`
- [ ] `GOOGLE_SHEETS_SERVICE_ACCOUNT`，及試算表對該服務帳號的分享
- [ ] `LINE_CHANNEL_SECRET`、`LINE_CHANNEL_ACCESS_TOKEN`
- [ ] `LINE_LOGIN_CHANNEL_SECRET`（Channel ID 在 `wrangler.jsonc`）
- `VAPID_PRIVATE_KEY`（背景推播）**不需備份**：遺失時重新產生，並清空 `push_subscriptions`，使用者重新啟用即可
- [ ] `RIVER_INITIAL_CAMERAS` 等有設定的其他變數
- [ ] LINE Developers：Provider／Channel、Callback URL、Webhook URL、連結的官方帳號
- [ ] Cloudflare：Workers Builds 的 Git 連線與分支設定、D1／R2 名稱

將 `rp-private-backup` 與 `rp-source.git` 打包加密後離線保存（例如 7-Zip 設密碼、勾選加密檔名），密碼另存。不可提交到 GitHub 或放進展示版。

## 還原

只還原到**全新空白**的資源；工具拒絕寫入正式 D1／R2、非空資料庫或非空 bucket，查詢失敗也拒絕。已刪除或待刪除的附件不會備份也不會還原（`manifest.json` 的 `skipped`）。還原期間不得有其他程序寫入目標資源。

```bash
node scripts/backup/restore.mjs --from ~/rp-private-backup      # 只驗證：缺檔、校驗碼、筆數、附件是否齊全、外鍵
npx wrangler@4 d1 create rp-restore
npx wrangler@4 r2 bucket create rp-restore-attachments
# 複製 wrangler.jsonc 為 restore.json，改 database_name、database_id、bucket_name，name 改成新 Worker 名稱
node scripts/backup/restore.mjs --from ~/rp-private-backup --config restore.json --remote --apply
```

之後設定 secrets、`npm run build`、`npx wrangler@4 deploy --config restore.json`。`restore.json` 放在 Repository 根目錄才能對到 `dist/`。
網域改變時，另需更新 LINE 的 Callback／Webhook URL 及 `publicSiteOrigin`；通用 MCP 須以新網址重新連接。
`wrangler.jsonc` 內的 Durable Object 設定（`REALTIME`）會隨部署自動建立，沒有資料需要還原。
備份含 `push_subscriptions`（裝置推播位址，請與其他個資同樣保密）。還原成另一個網站時請先清空這張表，且不要沿用正式站的推播金鑰，避免兩邊重複推播。還原成另一個網站時，也請刪除 `site_settings` 的 `schedule.notifications`，讓自動通知回到停用。
**賽務資料清除**：備份保留備份當下的內容，還原會讓之後才清除的賽務資料與檔案重新出現。還原後先比對備份時間之後的稽核 `member_race_data.purged`（正式站或較新的備份），把這些隊員重新清除，再開放使用；過期備份請照保留期限刪除。
登入階段與限流紀錄不帶回。還原中途失敗時，刪掉新資源重建再執行。
