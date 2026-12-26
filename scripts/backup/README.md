# 備份工具

| 檔案 | 用途 |
|---|---|
| `full-backup.mjs`、`restore.mjs`、`common.mjs`、`r2-empty.mjs`、`test-backup.mjs` | 完整 D1／R2 備份、還原與演練，需要時由阿水執行，步驟見[備份還原](../../docs/backup-restore.md) |
| `business-worker.mjs`、`business-worker.jsonc` | 每週自動 JSON 的來源：獨立 Worker `rainbow-punch-business-backup` |

## 每週自動 JSON

```mermaid
flowchart LR
  T["Google Apps Script<br/>runRainbowBackup()"] -->|"x-rainbow-backup-key"| W["rainbow-punch-business-backup<br/>/api/service-backup-v2.json"]
  W -->|"只讀"| D[("正式 D1")]
  T --> G["阿水的 Google Drive<br/>最新 3 份不同內容"]
```

- 內容是 `business-worker.mjs` 的 `tables`（現為 11 張表），取捨見[決定](../../docs/backup-restore.md#自動備份的決定2026-12-27)。繳費含末五碼與備註，不含 `proof_*`。
- 每個欄位都要明列。`npm run test:business-backup`（含在 `npm test`）會核對所有 migration：新增資料表或欄位卻沒有決定要不要備份，測試就會失敗並說明加在哪裡。
- `/api/service-backup.json` 是舊格式（9 張表），只為了讓更新前的 Apps Script 不中斷。Apps Script 改用 v2 並成功執行後，刪掉 `routes` 裡那一項與對應測試，再部署一次。
- Apps Script 以 Worker 回傳的清單為準，加表時不用改 Apps Script。

**部署**：不隨 `main` 自動部署，改了 `business-worker.mjs` 才需要，由站主或站主授權的 AI 執行：

```bash
npm run test:business-backup
npx wrangler deploy -c scripts/backup/business-worker.jsonc
```

金鑰雜湊 `BACKUP_KEY_HASH` 是 Cloudflare 的加密設定，重新部署會保留。不要寫進 GitHub。
