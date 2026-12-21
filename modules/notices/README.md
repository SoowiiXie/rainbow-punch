# 公告

- server.js：manageNotices 增改刪；fields.js / validation.js 欄位及日期、連結、可見性驗證。
- public.js：publicNotices 查詢有效、已發布的公告；markup.js：首頁公告呈現。
- admin.js / admin-actions.js：後台表單及送出、編輯、刪除操作。
- 資料 notices（0000、0004），共用／正式／競選 audience、置頂、發布日期與可見性；LINE、MCP 也讀取公告。
- API /api/notices、/api/admin/notices；MCP content_manage、site_query。測試 tests/themes.mjs、tests/river.mjs。
