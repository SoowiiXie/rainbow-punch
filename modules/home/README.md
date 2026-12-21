# 首頁、主題及吉祥物

- server.js：正式／競選首頁內容；services.js：隊務六張服務卡、LINE 入口。
- themes.js：首頁主題設定 API、版本與開關；admin.js / admin-actions.js：後台設定。
- 入口 /、/official、/campaign；共用導覽、角色名稱、連結配置在 shared/page-shell.js、shared/layout.js；樣式 shared/site.css，素材 web/campaign/。修改頁尾也在 shared/layout.js。
- 資料：site_settings、公告由 modules/notices/public.js 提供。開關競選頁不可改變公告可見範圍。
- MCP theme_manage；測試 node tests/themes.mjs。
