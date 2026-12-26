# 私人完整備份與還原

更新：2026/12/27。

| 項目 | 狀態 |
|---|---|
| 工具演練（本機、合成資料） | 通過，涵蓋至 migration 0054：`node scripts/backup/test-backup.mjs`（2026/12/27，本機 D1／R2：65 表、6 個有效附件往返一致，待刪與已刪附件未還原） |
| 正式 D1 | **2026/12/23 已完整匯出並驗證還原** |
| 正式 R2 | 已核對清單與校驗碼；**檔案本體尚未備份**，需由阿水在自己的電腦執行（見下） |
| `full-backup.mjs --remote` | 尚未對正式站執行過 |

## 2026/12/26 備份修復

- `referencedObjects()` 只列仍有效且未進入 `race_file_deletions` 的附件；已刪除、解除綁定及待刪鍵即使仍在 R2 也不下載。manifest 的 `skipped` 列出略過鍵與原因，缺少有效附件仍視為失敗。D1 原樣保留刪除標記及佇列。
- 還原依 D1 重新核對有效附件；舊 manifest 即使收錄待刪附件也不寫回。
- 實際寫入前確認目標 D1 與 R2 都為空。Wrangler CLI 沒有物件 list 指令，工具透過既有 Wrangler 4 的 `getPlatformProxy()` 與 R2 `list({limit:1})` 查詢指定 bucket；本機沿用 Wrangler 的本機持久化路徑，遠端僅使用目標 bucket 的 remote binding。無法確認即拒絕還原，不增加專案依賴。
- 演練使用合成資料與隔離的本機 D1／R2，未操作正式 D1／R2。已驗證非空 bucket 拒絕且 D1 仍空白、三個略過鍵在還原端 R2 不存在、缺檔／毀損／清單漏列／筆數不符均拒絕。遠端完整備份與遠端還原仍待站主實際操作。

## 2026/12/23 正式備份（7-13）

| 項目 | 結果 |
|---|---|
| D1 大小 | 888,832 bytes；48 張資料表（含 `d1_migrations`）、782 列、30 個索引，至 0040 |
| 匯出方式 | Cloudflare 官方連接器唯讀查詢，一次讀完全部資料表，壓縮後分兩段取回，兩段的內容校驗碼相同 |
| 驗證 | 逐表筆數、逐列內容、結構與 repo 的 migration 一致；外鍵與完整性檢查通過 |
| 還原 | 以 wrangler 匯入本機空白 D1 成功；用還原後的資料啟動程式，頁面正常，執行一次排程後新增通知 0 則、對外請求 0 次 |
| 保存 | `rainbow-punch-d1-20261223.zip` 已以私人檔案交給阿水；內容為 `d1.sql` 與 `manifest.json`。**含密碼雜湊與 LINE 識別碼** |
| R2 | 2 個物件、共 4,750,800 bytes：繳費證明 1、選手證照片 1；大小、數量與資料庫引用一致。MD5 與 12/22 封存紀錄相同，也就是當時阿水決定不另備份的測試圖片 |

R2 檔案沒有交付的原因：開發環境的連接器每次只能帶出約 24,000 字元，4.75MB 需要約 270 次搬運，不適合當作備份方式。需要含 R2 的完整備份時，請用下方「阿水操作步驟」，約 5 分鐘。這份 D1 備份的 `manifest.json` 已記錄兩個檔案的 SHA-256，日後取得檔案時可以核對；因為缺少檔案，`restore.mjs` 會照設計回報「附件不在備份中」。

## 定期備份（沿用現況）

阿水 2026/12/26 決定：沿用現有工具，不加排程、人工清理或分級保留，也不承諾固定保留天數。

| 方式 | 頻率 | 用途 |
|---|---|---|
| D1 Time Travel | 自動，免費方案 7 天 | 剛發生的誤刪。會**覆蓋整個資料庫**，不能取代備份檔 |
| 自動 JSON | 每週，Google Apps Script 自動匯出（觸發器改好前仍是每月 25 日，見[待辦](v2-handoff.md#待-gpt)） | 受限的業務資料，不是完整備份：不含真實姓名、賽務、意見與任何檔案。來源是獨立的 Worker `rainbow-punch-business-backup`，程式與部署見 [scripts/backup](../scripts/backup/README.md)，**與網站的 `/api/admin/export` 無關**。決定見[下方](#自動備份的決定2026-12-27) |
| 完整備份（D1＋R2） | 需要時由阿水在自己的電腦執行，見下方步驟 | 導入真實資料前至少一次；修改或刪除既有資料的 migration 前建議再做一次 |

### 自動備份的決定（2026-12-27）

Worker 已於 12/27 上線並同時提供新舊格式；Apps Script 與每週觸發器待更新（[待辦](v2-handoff.md#待-gpt)）。阿水的決定：

- 加入 `fee_items`、`fee_entries` 的完整文字資料，**包含匯款末五碼與備註**；只排除繳費證明等圖片附件（`proof_*`）。
- 改為每週一次，內容相同不重複存，保留最新 3 份不同內容。移除的舊檔在 Google 垃圾桶還會留 30 天。
- 阿水的私人雲端不定期備份證件照、繳費證明等圖片。之後若有隊伍的官方雲端空間，頻率、份數與圖片另外決定。
- 完整 D1／R2 備份工具保留，需要時才執行。
- 這份 JSON **不能直接還原網站**：沒有真實姓名、賽務、密碼、LINE 綁定、活動、訓練與任何檔案。用途是查對與補登；要還原整站用完整備份。
- 三種備份互不相干：Apps Script 每週備份營運資料、ChatGPT 每月 25 日確認狀態並備份原始碼、完整 D1／R2 備份。

完整備份含證件與繳費證明：檔案加密後再放私人雲端，不分享，用完刪除電腦上未加密的資料夾。

**隊員清除過的賽務資料**：清除只作用於正式站，備份仍保有備份當下的內容。因此：

- 個資告知已寫明：從網站清除後，先前的備份檔仍可能留有清除前的資料。
- 還原後、開放使用前，必須先重新執行備份時間點之後的清除（步驟見[還原](#還原)），不得直接恢復給一般使用。
- Time Travel 回復也一樣，會讓 7 天內清除的資料重新出現。

## 1.0 封存實際備份（2026/12/22）

現有 D1 與 R2 均為阿水自行建立的**測試資料**，不是隊員正式提交的個資或繳費憑證。

| 項目 | 方式與結果 | 保存 |
|---|---|---|
| D1 | Claude 以 Cloudflare 官方連接器唯讀匯出 DDL＋DML，27 張表、220 筆；空白 SQLite 試匯入、逐表比對、外鍵與完整性檢查通過 | `rainbow-punch-d1-20261222.sql`，阿水的 Google Drive「ChatGPT」資料夾 |
| R2 `fee-proofs/8e99a9a9-…d5a.jpg` | 2,519,835 bytes，MD5 與 R2 ETag `d211b75f295ddf79f3a44c4dcb05e6eb` 一致；對應 `fee_entries.proof_key` | 阿水決定不另備份保存 |
| R2 `race-attachments/…/add834f9-…1aae1.jpg` | 2,230,965 bytes，MD5 與 R2 ETag `0ea68b938a1922dc3ce161e65a1f34bc` 一致；對應 `race_attachments` 唯一 `active` 列 | 阿水決定不另備份保存 |

資料庫內其他賽事附件列狀態為 `deleted`，R2 本來就沒有物件。備份檔不放 GitHub 或 Release：SQL 含密碼雜湊與 LINE 識別碼。secret 值無法由 Cloudflare 讀回，仍依下方清單由阿水自行保存。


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
- ChatGPT Sites 2.X 原始碼備份分支與獨立唯讀 Worker 的 Google JSON 備份不依賴 MCP；舊轉接及其金鑰無須還原。
- [ ] LINE Developers：Provider／Channel、Callback URL、Webhook URL、連結的官方帳號
- [ ] Cloudflare：Workers Builds 的 Git 連線與分支設定、D1／R2 名稱

將 `rp-private-backup` 與 `rp-source.git` 打包加密後離線保存（例如 7-Zip 設密碼、勾選加密檔名），密碼另存。不可提交到 GitHub 或放進展示版。

## 還原

只還原到**全新空白**的資源；工具拒絕寫入正式 D1／R2、非空資料庫或非空 bucket。若查詢失敗也拒絕寫入。還原期間不得有其他程序寫入目標資源。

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
