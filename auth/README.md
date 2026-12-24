# 登入、帳號與權限

- validation.js：密碼雜湊、帳號及密碼驗證；session.js：Cookie、session 與資料庫讀回。
- login.js：限流、登入、初始化及改密碼；accounts.js / account-fields.js：職位帳號管理。
- admin.js / admin-actions.js：帳號表單及登入、密碼、登出操作；登入畫面與共用 session 位於 shared/admin-core.js。
- worker/index.js 中央 API 驗權；shared/actor.js、shared/write.js 維護寫入守衛；shared/manage-router.js 管理入口。
- line-login.js：LINE Login 授權、callback、綁定與解除；/line/login、/line/login/callback、/api/line-login、/api/line-login/unlink。需 `LINE_LOGIN_CHANNEL_ID`（wrangler.jsonc vars）與 Secret `LINE_LOGIN_CHANNEL_SECRET`；設定與行為見 [LINE Login](../docs/line-login.md)。重設密碼會解除該帳號綁定。
- accounts、sessions、login_limits、account_line_logins（0026、0027）；頭像網址檢查沿用 modules/line/server.js 的 lineAvatarUrl()；/api/setup、/api/session、/api/password、/api/logout、/api/admin/accounts/*。LINE 登入沿用相同角色、Session 與權限規則。
- 測試 npm run test:line-login、npm run test:river、npm run test:site，涉及賽事／繳費權限另跑對應測試。

## 2.0 帳號架構（0028）

- 一人一帳號：`accounts.member_id`（可空、唯一，外鍵 `dispatch_members.id`，RESTRICT）。既有帳號未對應主檔仍可使用。
- 基礎角色 `accounts.role`：super／admin／member。`account_roles(account_id, role_code)` 記一般幹部的功能權限，見 [帳號等級與功能權限](../docs/permissions.md)；`position` 為選填職稱，只供顯示。
- access.js：`isStaff`／`requireStaff`（幹部）、`requireMemberId`／`currentMember`（本人隊員身分）；本人功能一律用這個編號查詢，不接受前端指定。
- `/api` 權限：登入、session、登出、改密碼之後由 `requireStaff` 統一擋下 member（含自行解除 LINE 綁定）。隊員本人 API（`/api/me`）在閘門之前，以 session 帳號的 member_id 為準。
- member 登入後使用 /home；進入 /central 會自動轉過去。超管可在「帳號與權限」調整等級；改為 member 前須已連結主檔。
- 測試 `npm run test:accounts`；合成資料見 [scripts/synthetic](../scripts/synthetic/README.md)。

## 註冊、認領與帳號連結（0029）

- registration.js：未綁定的 LINE 經 callback 驗證後，身分存 `line_registrations`（30 分鐘，Cookie 只有隨機 token），轉到 /register；`GET/POST /api/register`。前端送 role、member_id、LINE ID 等欄位一律 400。
- 建立主檔、帳號、LINE 綁定、賽務資料、標記認領與稽核在同一個 D1 batch；任何唯一鍵衝突整批回復，暫存身分保留，可改帳號名稱重試。
- 註冊以「同一次 LINE 驗證」限流（10 分鐘 20 次），不用 IP。帳密登入仍有每 IP 10 分鐘 40 次限制，隊員大會同一網路請多用 LINE 登入。
- accounts.js `manageAccountLinks()`（僅超管）：`PUT/DELETE /api/admin/accounts/:id/member` 連結／取消主檔，`DELETE /api/admin/accounts/:id/line` 解除 LINE 並登出該帳號（自己的除外）。隊員帳號不可取消主檔。
- line-messages.js：LINE 導回訊息，後台與隊員頁面共用。
- 狀態：`accounts.active=0` 禁止登入並使 session 失效；`dispatch_members.active=0` 仍可登入及維護本人資料，活動資格由各業務模組日後判斷。
- 測試 `npm run test:members`。

## 功能權限（第三階段，無 migration）

- access.js：`permissionNames`、`can()`、`requirePermission()`；`accountAccessFields` 是讀取帳號時一併帶出權限的欄位，驗權用的帳號列都要用它。
- accounts.js：`PATCH /api/admin/accounts/:id` 接受 `role`、`permissions`（完整清單）、`position`、`active`；與稽核、收回賽事指派在同一批次完成。
- 測試 `npm run test:permissions`。

## 即時連線

登出、改密碼、重設密碼與後台修改帳號後呼叫 `realtimeRecheck()` 關閉失效連線；新增會使登入失效的流程時也請呼叫。漏接不會洩漏資料，送出事件前仍會重新驗證，見 [realtime](../modules/realtime/README.md)。

## 返回路徑與忘記密碼（第四階段，0030）

- 登入返回頁：`/line/login?next=` 與 `/home?next=`，只接受 `shared/return-path.js` 的站內頁面；寫入與讀出暫存 Cookie 時各檢查一次。
- password-reset.js：`/line/login?mode=reset` 重新驗證 LINE 後，在 `account_password_resets` 建立 10 分鐘一次性授權（只存雜湊，綁定當時的 LINE 與 auth_version）；`GET/POST /api/password-reset`。只收 `password`；成功後 auth_version+1、舊 session 失效並直接登入，稽核 `account.password_reset_line`。
- LINE 與密碼都遺失：確認本人後，超管在「帳號與權限」重設密碼（會同時解除 LINE），本人登入後改密碼並綁定新 LINE。
- 測試 `npm run test:portal`。

## 註冊必填欄位（7-11.5）

`registerRequired` 定義註冊必填：聯絡電話、證件姓名、國籍、生理性別、生日（另有暱稱、體重、槳側）。缺少時一次列出（`auth.registration_missing_fields`）。認領時 `GET /api/register` 的 `claim.on_file` 只回報主檔已有的欄位名稱。LINE ID 自 2026/12/23 起為選填，與 LINE Login 綁定無關。規則見 [members](../modules/members/README.md#註冊欄位賽務資料保留與清除7-1150038)。

## 全新資料庫的首次設定

設定一次性 Secret `BOOTSTRAP_CODE` 後部署，持有設定碼者開啟 `/central?setup=1` 建立第一位超級管理員；只在帳號表沒有任何帳號時開放。完成後移除該 Secret。

## 個資告知與註冊限制（RC1，0041）

`modules/members/privacy-notice.js`：版本 `privacyVersion`、`registrationAllowed(env, claim)`、`GET/POST /api/me/privacy`。`RP_PRIVACY_NOTICE` 與版本相同才開放註冊，`RP_REGISTRATION=invite` 時只接受有效的認領連結。不開放時 callback 直接導回，不寫 `line_registrations`。註冊必須送出相同的 `privacy_version`，與帳號在同一批次寫入 `privacy_acknowledgements`。改告知文字一定要換版本，流程見 [草案文件](../docs/privacy-notice-draft.md)。測試 `npm run test:members`。

## 右上角的本人照片（0044）

avatar.js。本人在「我的資料」選擇：LINE 照片（預設）、選手證照片、名字第一個字；存在 `accounts.avatar`。**只有本人看得到**，名單、排船與其他人的畫面都不使用。

- 只存選擇，不複製照片，所以賽後自動清除、手動清除與刪除照片都不受影響。
- 選手證照片沒上傳、是 PDF 或已刪除：改用 LINE 照片；選擇保留，重新上傳就恢復。證件正反面不能選。
- 沒綁定 LINE、LINE 沒放照片、不是 LINE 圖床網址：顯示第一個字。
- 舊網址失效、連不到或太慢：由 `shared/navigation.js` 維持第一個字，載入成功才換上；其他畫面的 LINE 頭像失效時隱藏，不留破圖。
- 選手證照片原檔可達 5 MB，瀏覽器只在該分頁的 sessionStorage 留一張小縮圖；改選、刪除、換照片或登出就移除。
- 呈現：直式照片偏上裁切（縮圖與 `site.css` 用同一比例）、外圈細白邊、約 0.15 秒淡入（尊重減少動態）。「我的資料」的「目前的樣子」（`data-avatar-preview`）由 navigation.js 跟著頁首更新。
- API：`GET`／`PUT /api/me/avatar { choice }`；`GET /api/notifications/count` 的 `picture` 為目前要顯示的網址，沒有就不帶。測試在 `tests/race-data.mjs`。
