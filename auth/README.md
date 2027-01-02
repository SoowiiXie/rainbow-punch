# 登入、帳號與權限

- 後台帳號與權限：啟用幹部預設展開，一般隊員與停用帳號預設收合且各自分頁；個別帳號預設收合，幹部摘要以職稱及暱稱（姓名）同列，必要異常狀態另行顯示；一般隊員或無職稱的幹部直接用隊員名稱，缺少名稱才以登入帳號辨識。登入帳號及帳號等級另於展開後顯示，搜尋支援姓名。搜尋會展開符合的分類；全隊註冊連結設定收合，產生新連結時會展開供複製。

- validation.js：密碼雜湊、帳號及密碼驗證；session.js：Cookie、session 與資料庫讀回。密碼最低 8 字元（2026/12/26 阿水決定，舊密碼不強制更換）；登入維持 400 天（瀏覽器上限，2026/12/26 阿水決定不改），有在用就由 `renewedSession()` 每天延長，等於不會過期；登出、改密碼、重設密碼與停用帳號仍立即失效。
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
- 註冊以「同一次 LINE 驗證」限流（10 分鐘 20 次），不用 IP。帳密登入每個帳號 10 分鐘 8 次、每個 IP 10 分鐘 300 次（2026/12/27 由 40 放寬，讓全隊在同一個 Wi-Fi 也能登入）。
- accounts.js `manageAccountLinks()`（僅超管）：`PUT/DELETE /api/admin/accounts/:id/member` 連結／取消主檔，`DELETE /api/admin/accounts/:id/line` 解除 LINE 並登出該帳號（自己的除外）；只有確實解除存在的綁定才會撤銷登入與推播，失敗不變動。隊員帳號不可取消主檔。
- 註冊完成時通知超級管理員（`member.registered`），點通知直接打開那個帳號加權限（阿水 12/28）。
- line-messages.js：LINE 導回訊息，後台與隊員頁面共用。
- 狀態：`accounts.active=0` 禁止登入並使 session 失效；`dispatch_members.active=0` 仍可登入及維護本人資料，活動資格由各業務模組日後判斷。
- 測試 `npm run test:members`。

## 全隊註冊連結（0050）

registration-link.js、join-client.js。超管在「帳號與權限」最上面產生一條全隊共用的連結，貼到 LINE 群組；`RP_REGISTRATION=invite` 時，持有效的註冊連結或個人認領連結才能註冊。

- `GET／POST／DELETE /api/admin/registration-link`（僅超管）。POST `{ days }` 1～30 天，預設 30；產生新的會同批停用舊的，同時只有一條有效。
- **資料庫只存雜湊，完整網址只在產生當下顯示一次**，忘了只能換新。產生與停用寫操作紀錄（`registration_link.created`／`.revoked`），紀錄裡沒有連結。
- `/join/<token>`：可重複使用，開啟或被 LINE 預覽都不消耗，也不轉址，貼到群組才有預覽。已登入直接回 `/home`；從 LINE 點進來時瀏覽器不帶 Strict 的登入 Cookie，由 join-client.js 再確認一次。無效、到期、停用一律 404，請對方向隊長或幹部索取。
- 資格存在 Cookie `__Host-rp_invite`（1 天），同時放進 LINE 授權的 `state`（前 32 碼為原本的 state，後 40 碼為連結；LINE 只允許英數字）。iOS 登入時換了瀏覽器，暫存 Cookie 不在，會帶回 `/join/<token>?retry=1` 再按一次；連結 Cookie 被清掉也能從 state 找回。
- 通過 LINE 驗證後記在 `line_registrations.invite_id`。填表期間連結被停用或到期就不能完成，寫入主檔的那一句 SQL 會再檢查一次。表單逾時只要重新驗證 LINE，不必再點連結。
- 已有帳號的 LINE 點連結：登入後回 `/home`（幹部也是），不建立資料。同時有認領連結時以認領連結為準，才會接上原本的主檔。
- 先建好主檔、還沒有帳號的人用全隊連結註冊會多出一筆主檔，請給他認領連結。
- 測試在 `npm run test:members`。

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

`modules/members/privacy-notice.js`：版本 `privacyVersion`、`registrationAllowed(env, claim)`、`GET/POST /api/me/privacy`。`RP_PRIVACY_NOTICE` 與版本相同才開放註冊，`RP_REGISTRATION=invite`（2026/12/25 起的正式設定）時只接受有效的[全隊註冊連結](#全隊註冊連結0050)或認領連結。不開放時 callback 直接導回，不寫 `line_registrations`。註冊必須送出相同的 `privacy_version`，與帳號在同一批次寫入 `privacy_acknowledgements`。改告知文字一定要換版本，流程見 [個資告知](../docs/privacy-notice-draft.md#之後要改內容時)。測試 `npm run test:members`。

## 右上角的本人照片（0044）

avatar.js。本人在「我的資料」選擇：LINE 照片（預設）、選手證照片、名字第一個字；存在 `accounts.avatar`。**右上角的選擇只有本人看得到**，排船與其他人的頁首不使用；幹部隊員清單獨立顯示 LINE 登入頭像，不使用此選擇。

- 只存選擇，不複製照片，所以賽後自動清除、手動清除與刪除照片都不受影響。
- 選手證照片沒上傳、是 PDF 或已刪除：改用 LINE 照片；選擇保留，重新上傳就恢復。證件正反面不能選。
- 沒綁定 LINE、LINE 沒放照片、不是 LINE 圖床網址：顯示第一個字。
- 舊網址失效、連不到或太慢：由 `shared/navigation.js` 維持第一個字，載入成功才換上；其他畫面的 LINE 頭像失效時隱藏，不留破圖。
- 選手證照片原檔可達 5 MB，瀏覽器只在該分頁的 sessionStorage 留一張小縮圖；改選、刪除、換照片或登出就移除。
- 呈現：直式照片偏上裁切（縮圖與 `site.css` 用同一比例）、外圈細白邊、約 0.15 秒淡入（尊重減少動態）。「我的資料」的「目前的樣子」（`data-avatar-preview`）由 navigation.js 跟著頁首更新。
- API：`GET`／`PUT /api/me/avatar { choice }`；`GET /api/notifications/count` 的 `picture` 為目前要顯示的網址，沒有就不帶。測試在 `tests/race-data.mjs`。
