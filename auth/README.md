# 登入、帳號與權限

- validation.js：密碼雜湊、帳號及密碼驗證；session.js：Cookie、session 與資料庫讀回。
- login.js：限流、登入、初始化及改密碼；accounts.js / account-fields.js：職位帳號管理。
- admin.js / admin-actions.js：帳號表單及登入、密碼、登出操作；登入畫面與共用 session 位於 shared/admin-core.js。
- worker/index.js 中央 API 驗權；shared/actor.js、shared/write.js 維護寫入守衛；shared/manage-router.js 管理入口。
- accounts、sessions、login_limits；/api/setup、/api/session、/api/password、/api/logout、/api/admin/accounts/*。本次不改角色、Session 或權限規則。
- 測試 npm run test:river、node tests/themes.mjs，涉及賽事／繳費權限另跑對應測試。
