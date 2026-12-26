# 私人完整備份與還原

更新：2026/12/26。

| 項目 | 狀態 |
|---|---|
| 工具演練（本機、合成資料） | 通過，涵蓋至 migration 0053：`node scripts/backup/test-backup.mjs`（12/26 [GitHub Actions 隔離演練](https://github.com/SoowiiXie/rainbow-punch/actions/runs/51950853703)，以本機 D1／R2 執行：64 表、6 有效附件比對一致、3 待刪／已刪附件未還原） |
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

## 定期備份規劃（尚未啟用）

以下是完整 D1／R2 災難復原備份的建議，**尚未建立該類排程**，由阿水決定後再執行。另有已於 12/26 驗證的每月 25 日 Google Apps Script 自動 JSON 備份，彩虹重擊使用獨立唯讀 Worker 匯出受限業務資料；它不是完整 D1／R2 備份，兩者獨立、不重建或覆蓋。

| 方式 | 頻率 | 保留 | 說明 |
|---|---|---|---|
| D1 Time Travel | 自動，不需設定 | 免費方案 7 天 | 可回到任一分鐘，但會**覆蓋整個資料庫**；適合剛發生的誤刪，不能取代備份檔 |
| D1 完整匯出 | 每週一次 | 4 份（約 30 天） | 目前不到 1MB，幾秒完成；匯出期間資料庫可能短暫無法服務，選清晨 |
| R2 | 每週增量 | 與正式站同步；刪除的檔案最多再留 30 天 | 只下載新檔案；不能只增不刪，否則已清除的證件會一直留著 |
| 重大 migration 前 | 每次 | 14 天 | 修改或刪除既有資料的 migration 才需要；只加欄位或索引時用 Time Travel 即可 |
| 正式版（導入真實資料前、正式上線前） | 各一次 | 上線穩定後 90 天刪除 | 用完整工具，含 R2 |

**空間與成本**（估計）：D1 百人一年約 5～10MB。R2 以每人 3 個賽務檔案、每年 8 筆繳費證明、平均 2.5MB 計算，一年約 2～3GB；R2 免費額度為每月 10GB 儲存、1,000 萬次讀取，下載不收流量費，每週備份只用數百次讀取。Google Drive 免費空間 15GB 與 Gmail 共用，因此 R2 只留一份增量，不要每週各存一份完整的。

**存放在阿水的私人 Google Drive**：

1. 建立「彩虹重擊備份」資料夾，共用設定維持「限制」，不分享給任何人或共用雲端硬碟。
2. 在自己的電腦執行備份工具，將輸出資料夾用 7-Zip 或 macOS 磁碟工具**加密**後再上傳；密碼存在密碼管理器，不放在同一個 Drive。
3. 檔名用日期，例如 `rp-20261227.7z`；上傳後刪除電腦上未加密的資料夾。
4. 依上表刪除過期檔案，並清空 Drive 垃圾桶（垃圾桶另外保留 30 天）。

每次約 5～10 分鐘人工時間。先人工執行一兩個月，確認習慣後再評估自動化；自動化需要另外保管 Cloudflare 與 Google 的存取權杖，會增加外洩風險，目前不建議。

**隊員清除過的賽務資料**：清除只作用於正式站，備份仍保有備份當下的內容。因此：

- 對隊員說明時應寫「正式站立即清除，備份最多保留 30 天」。實際文字由阿水與幹部在個資告知中定案。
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
- [ ] `RIVER_INITIAL_CAMERAS`、`RP_MCP_OWNER_EMAIL` 等有設定的其他變數
- [ ] MCP 轉送的 Sites 專案、`RP_MCP_RELAY_URL` 與 `RP_MCP_RELAY_PRIVATE_KEY`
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
網域改變時，另需更新 LINE 的 Callback／Webhook URL、`publicSiteOrigin` 與 `RP_MCP_RELAY_ORIGIN`。
`wrangler.jsonc` 內的 Durable Object 設定（`REALTIME`）會隨部署自動建立，沒有資料需要還原。
備份含 `push_subscriptions`（裝置推播位址，請與其他個資同樣保密）。還原成另一個網站時請先清空這張表，且不要沿用正式站的推播金鑰，避免兩邊重複推播。還原成另一個網站時，也請刪除 `site_settings` 的 `schedule.notifications`，讓自動通知回到停用。
**賽務資料清除**：備份保留備份當下的內容，還原會讓之後才清除的賽務資料與檔案重新出現。還原後先比對備份時間之後的稽核 `member_race_data.purged`（正式站或較新的備份），把這些隊員重新清除，再開放使用；過期備份請照保留期限刪除。
登入階段與限流紀錄不帶回。還原中途失敗時，刪掉新資源重建再執行。
