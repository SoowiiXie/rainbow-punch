# 開發護欄（Harness）

目的：四人志工共同開發前，用既有 Node.js／SQLite／CI 發現容易漏掉的問題；無新增套件、付費服務或 AI 呼叫。GitHub Actions 和 Cloudflare 既有 `npm test` 都會跑新檢查；不加瀏覽器 E2E、覆蓋率或錯誤監控告警。既有選用的截圖／預覽工具保留，不在 CI 執行。

| 防線 | 指令／入口 | 失敗時 |
|---|---|---|
| 來源登記 | `npm run test:manifest`（build 自動執行） | 新增 auth、mcp、modules、shared、worker、web 下的 JS／MJS／CJS 必須登記；i18n runtime 也在 manifest。scripts、tests 非打包來源。 |
| API／MCP | `npm run test:contracts`（先 build） | 以隔離合成站的真實回應比較 `tests/contracts/interfaces.json`：所有 MCP 工具 input schema、代表性 API/MCP 回傳結構、核心清單樣本、版本與 limit。忽略 Schema 文案與排序，不存資料值；協調好的變更執行 `npm run contract:update` 並檢查 diff。 |
| Migration | `npm run test:migrations` | 驗證 0061 前的檔案 hash；0062 起逐筆 SQLite 套用、檢查連號、舊表／view、欄位、必填、唯一鍵、外鍵及完整性。GitHub CI 比對目標分支，不能改／刪已存在的 migration。 |
| 一鍵開發 | `npm run dev`（可傳 `-- --no-build`） | 只監聽 loopback，記憶體合成資料，終端提供帳號。Ctrl+C 停止，重啟清空。 |
| 部署識別 | `GET /api/version` | build 將實際 checkout 的完整 Git SHA 寫入產物；回應不快取、不含憑證或業務資料。比較正式回傳與 GitHub 目標 commit；不是讀當前 main 來假裝已部署。 |

## Migration 例外

預設相容演進（先新增可省略欄位、部署新 Worker，再清理退役結構）。若站主確認不相容變更及部署時序，於 `tests/contracts/migrations.json` 的 `exceptions` 以新 migration 檔名登記 `{"reason":"具體理由與部署時序","changes":["測試列出的確切差異"]}`。不得改舊檔或整份基準來消除錯誤。既有 0061 前的清理是已部署歷史，不重判。

## 邊界

契約測試不是完整 API 規格生成器：未列入的參數、陣列內容及實際業務行為由各模組現有測試驗證。Migration 不是歷代 Worker 的全量重跑：防線可檢出常見 schema 不相容，無法證明舊程式所有 SQL、CHECK、trigger、資料轉換語義都相容；有此類異動須補針對性回歸測試。合成站不模擬外部 LINE／AI、R2 寫入或 Durable Object，必要時沿用完整本機環境。刻意不增加維護成本高的瀏覽器 E2E。

## 接手位置

2027/01/02：五項護欄及協作摘要已完成，本機 `npm test` 50 組通過；漏登 JS、MCP 參數變化、刪除舊表三個負例均拒絕，`npm run dev` 實際啟動與版本 API 200 已驗證。入口是 `CONTRIBUTING.md`、`npm test`；實作見上表。正式部署版本須待自動部署後查 `/api/version`。MCP 功能與工具定義未改，不需重新整理外掛。
