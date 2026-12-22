# 首頁、主題及吉祥物

- server.js：正式／競選首頁內容；services.js：隊務六張服務卡、LINE 入口。
- themes.js：首頁主題設定 API、版本與開關；admin.js / admin-actions.js：後台設定。
- 入口 /、/official、/campaign；共用導覽、角色名稱、連結配置在 shared/page-shell.js、shared/layout.js；樣式 shared/site.css，素材 web/campaign/。修改頁尾也在 shared/layout.js。
- 資料：site_settings、公告由 modules/notices/public.js 提供。開關競選頁不可改變公告可見範圍。
- MCP theme_manage；測試 node tests/themes.mjs。

## 隊員首頁與提醒

- /home 頁面在 modules/members/client.js 的 `showHome()`；staff.js 為幹部後台首頁。
- reminders.js：`GET /api/me/reminders`。每種提醒是一個 `(db, memberId) => 提醒或 null` 函式，寫在負責的模組並加入 `reminderProviders`，格式見檔案註解；不另存資料。只放本人資料，不得含證號或聯絡內容。單一來源失敗時其他照常顯示，並標示 `incomplete`。
- 測試 npm run test:portal。
