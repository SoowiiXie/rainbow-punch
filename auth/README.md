# 登入、帳號與權限

- validation.js：密碼雜湊、帳號及密碼驗證；session.js：Cookie、session 與資料庫讀回。
- login.js：限流、登入、初始化及改密碼；accounts.js / account-fields.js：職位帳號管理。
- admin.js / admin-actions.js：帳號表單及登入、密碼、登出操作；登入畫面與共用 session 位於 shared/admin-core.js。
- worker/index.js 中央 API 驗權；shared/actor.js、shared/write.js 維護寫入守衛；shared/manage-router.js 管理入口。
- line-login.js：LINE Login 授權、callback、綁定與解除；/line/login、/line/login/callback、/api/line-login、/api/line-login/unlink。需 `LINE_LOGIN_CHANNEL_ID`（wrangler.jsonc vars）與 Secret `LINE_LOGIN_CHANNEL_SECRET`；設定與行為見 [LINE Login](../docs/line-login.md)。重設密碼會解除該帳號綁定。
- accounts、sessions、login_limits、account_line_logins（0026、0027）；頭像網址檢查沿用 modules/line/server.js 的 lineAvatarUrl()；/api/setup、/api/session、/api/password、/api/logout、/api/admin/accounts/*。LINE 登入沿用相同角色、Session 與權限規則。
- 測試 npm run test:line-login、npm run test:river、node tests/themes.mjs，涉及賽事／繳費權限另跑對應測試。

## 2.0 帳號架構（0028）

- 一人一帳號：`accounts.member_id`（可空、唯一，外鍵 `dispatch_members.id`，RESTRICT）。既有帳號未對應主檔仍可使用。
- 基礎角色 `accounts.role`：super／admin／member。`account_roles(account_id, role_code)` 記多個職務，目前尚無資料、不影響權限；`position` 暫留供顯示。
- access.js：`isStaff`／`requireStaff`（幹部）、`requireMemberId`／`currentMember`（本人隊員身分）、`requireOwnMember`（本人資料）。
- `/api` 權限：登入、session、登出、改密碼之後由 `requireStaff` 統一擋下 member（含解除 LINE 綁定）。日後開放隊員本人 API 時放在閘門之前，並以 `requireOwnMember` 檢查。
- member 可用帳密或已綁定的 LINE 登入，/central 只顯示密碼與 LINE 登入。尚無建立 member 帳號的 API 或註冊流程；超管不可把幹部改成 member。
- 測試 `npm run test:accounts`；合成資料見 [scripts/synthetic](../scripts/synthetic/README.md)。
