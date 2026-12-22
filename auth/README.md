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
- `/api` 權限：登入、session、登出、改密碼之後由 `requireStaff` 統一擋下 member（含自行解除 LINE 綁定）。隊員本人 API（`/api/me`）在閘門之前，以 session 帳號的 member_id 為準。
- member 登入後使用 /members；進入 /central 會自動轉過去。超管不可把幹部改成 member。
- 測試 `npm run test:accounts`；合成資料見 [scripts/synthetic](../scripts/synthetic/README.md)。

## 註冊、認領與帳號連結（0029）

- registration.js：未綁定的 LINE 經 callback 驗證後，身分存 `line_registrations`（30 分鐘，Cookie 只有隨機 token），轉到 /register；`GET/POST /api/register`。前端送 role、member_id、LINE ID 等欄位一律 400。
- 建立主檔、帳號、LINE 綁定、賽務資料、標記認領與稽核在同一個 D1 batch；任何唯一鍵衝突整批回復，暫存身分保留，可改帳號名稱重試。
- 註冊以「同一次 LINE 驗證」限流（10 分鐘 20 次），不用 IP。帳密登入仍有每 IP 10 分鐘 40 次限制，隊員大會同一網路請多用 LINE 登入。
- accounts.js `manageAccountLinks()`（僅超管）：`PUT/DELETE /api/admin/accounts/:id/member` 連結／取消主檔，`DELETE /api/admin/accounts/:id/line` 解除 LINE 並登出該帳號（自己的除外）。隊員帳號不可取消主檔。
- line-messages.js：LINE 導回訊息，後台與 /members 共用。
- 狀態：`accounts.active=0` 禁止登入並使 session 失效；`dispatch_members.active=0` 仍可登入及維護本人資料，活動資格由各業務模組日後判斷。
- 測試 `npm run test:members`。
