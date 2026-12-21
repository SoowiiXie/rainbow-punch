# 共用層

- runtime.js、text.js、request.js：HTTP 錯誤、回應、SQL wrapper、日期、請求、雜湊與共用基礎工具。
- actor.js、write.js：actorGuard / actorBindings、稽核與樂觀鎖寫入；manage-router.js：公告、帳號與稽核 API 的共用入口。
- page-shell.js：首頁服務路由設定、主題網址與 escapeHtml；layout.js：導航、頁尾、通用 HTML shell；page-router.js：頁面及資源 URL 分派。
- admin-core.js：後台共用登入畫面、session、通知、API helper、導覽；admin-router.js：各功能畫面與 submit/click 分派、共用 input/change 事件及初始化。新增管理功能應將業務操作寫在模組 admin-actions.js，再於共用路由註冊。
- navigation.js、site.css：全站導覽及樣式；dispatch-helpers.js：排船與隊員共用驗證。
- scripts/source-manifest.json 決定組裝順序，同一 bundle 共用作用域，不直接在 dist 改程式。公開 URL 不變。
- 共用改動影響多項功能，至少 npm run build && npm run validate，並依影響範圍執行既有測試。
