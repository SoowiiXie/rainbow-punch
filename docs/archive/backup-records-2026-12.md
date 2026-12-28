# 2026/12 備份紀錄

兩次正式備份的內容、校驗值與工具修復紀錄。操作步驟見[備份還原](../backup-restore.md)。

## 2026/12/23 正式備份（7-13）

| 項目 | 結果 |
|---|---|
| D1 大小 | 888,832 bytes；48 張資料表（含 `d1_migrations`）、782 列、30 個索引，至 0040 |
| 匯出方式 | Cloudflare 官方連接器唯讀查詢，一次讀完全部資料表，壓縮後分兩段取回，兩段的內容校驗碼相同 |
| 驗證 | 逐表筆數、逐列內容、結構與 repo 的 migration 一致；外鍵與完整性檢查通過 |
| 還原 | 以 wrangler 匯入本機空白 D1 成功；用還原後的資料啟動程式，頁面正常，執行一次排程後新增通知 0 則、對外請求 0 次 |
| 保存 | `rainbow-punch-d1-20261223.zip` 已以私人檔案交給阿水；內容為 `d1.sql` 與 `manifest.json`。**含密碼雜湊與 LINE 識別碼** |
| R2 | 2 個物件、共 4,750,800 bytes：繳費證明 1、選手證照片 1；大小、數量與資料庫引用一致。MD5 與 12/22 封存紀錄相同，也就是當時阿水決定不另備份的測試圖片 |

R2 檔案沒有交付的原因：開發環境的連接器每次只能帶出約 24,000 字元，4.75MB 需要約 270 次搬運，不適合當作備份方式。需要含 R2 的完整備份時，請用下方[「阿水操作步驟」](../backup-restore.md#阿水操作步驟自己的電腦)，約 5 分鐘。這份 D1 備份的 `manifest.json` 已記錄兩個檔案的 SHA-256，日後取得檔案時可以核對；因為缺少檔案，`restore.mjs` 會照設計回報「附件不在備份中」。

## 1.0 封存實際備份（2026/12/22）

現有 D1 與 R2 均為阿水自行建立的**測試資料**，不是隊員正式提交的個資或繳費憑證。

| 項目 | 方式與結果 | 保存 |
|---|---|---|
| D1 | Claude 以 Cloudflare 官方連接器唯讀匯出 DDL＋DML，27 張表、220 筆；空白 SQLite 試匯入、逐表比對、外鍵與完整性檢查通過 | `rainbow-punch-d1-20261222.sql`，阿水的 Google Drive「ChatGPT」資料夾 |
| R2 `fee-proofs/8e99a9a9-…d5a.jpg` | 2,519,835 bytes，MD5 與 R2 ETag `d211b75f295ddf79f3a44c4dcb05e6eb` 一致；對應 `fee_entries.proof_key` | 阿水決定不另備份保存 |
| R2 `race-attachments/…/add834f9-…1aae1.jpg` | 2,230,965 bytes，MD5 與 R2 ETag `0ea68b938a1922dc3ce161e65a1f34bc` 一致；對應 `race_attachments` 唯一 `active` 列 | 阿水決定不另備份保存 |

資料庫內其他賽事附件列狀態為 `deleted`，R2 本來就沒有物件。備份檔不放 GitHub 或 Release：SQL 含密碼雜湊與 LINE 識別碼。secret 值無法由 Cloudflare 讀回，仍依下方清單由阿水自行保存。

## 2026/12/26 備份修復

- `referencedObjects()` 只列仍有效且未進入 `race_file_deletions` 的附件；已刪除、解除綁定及待刪鍵即使仍在 R2 也不下載。manifest 的 `skipped` 列出略過鍵與原因，缺少有效附件仍視為失敗。D1 原樣保留刪除標記及佇列。
- 還原依 D1 重新核對有效附件；舊 manifest 即使收錄待刪附件也不寫回。
- 實際寫入前確認目標 D1 與 R2 都為空。Wrangler CLI 沒有物件 list 指令，工具透過既有 Wrangler 4 的 `getPlatformProxy()` 與 R2 `list({limit:1})` 查詢指定 bucket；本機沿用 Wrangler 的本機持久化路徑，遠端僅使用目標 bucket 的 remote binding。無法確認即拒絕還原，不增加專案依賴。
- 演練使用合成資料與隔離的本機 D1／R2，未操作正式 D1／R2。已驗證非空 bucket 拒絕且 D1 仍空白、三個略過鍵在還原端 R2 不存在、缺檔／毀損／清單漏列／筆數不符均拒絕。遠端完整備份與遠端還原仍待站主實際操作。
