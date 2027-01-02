# 版本發布（GitHub Release）

- 站主要求「壓版號」時，先同步最新目標分支，核對既有 Tag、實際變更及部署結果；依專案慣例更新根目錄 README（中、英文）、交接文件版本與必要說明，推送並確認測試及部署。公開展示／UAT 的版本以實際發布版本為準，不隨正式站版號直接更改。
- **預設由站主親自發布 Release**。AI 準備版本 Tag（如 `v3.4.0`）、目標提交、標題及發布說明，提供可直接點開、已正確 URL 編碼的 GitHub Release 預填連結（`https://github.com/SoowiiXie/rainbow-punch/releases/new?tag=...&target=...&title=...&body=...`）。不要求站主再手動複製整份內容，不因工具無法建立 Tag 而停止準備；不自行開瀏覽器、建立 Tag 或發布 Release，除非站主當次明確授權。若預填有平台限制，說明原因並提供最省事的替代方式。
- MCP 有獨立功能版本（`mcp/schema.js` 的 `mcpServerVersion`），工具結構、新功能或有影響的行為修正時同步更新 MCP 文件及測試；相容新增升 minor、相容修正升 patch，不相容升 major。外掛以 MCP 版號命名，不隨網站版本或協定日期升版，不另建立網站 Tag。
- 已發布的 Tag 與 Release 不自行移動、覆寫或重新發布。單純補正文件不額外壓版；一般 commit、push 及正式站自動部署仍照「提交與部署」執行。
