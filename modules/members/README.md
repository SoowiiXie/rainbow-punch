# 隊員清單及永久資料

- master.js、validation.js：saveMember / memberData、流水號及一般資料；public.js：隊員頁面外框（/home、/members、/race-entry、/register、/reset-password）。
- profiles.js：memberProfileApi、memberAttachmentsApi、歷史賽事及 LINE 解除綁定。attachments.js：私人 R2 共用照片上傳／下載／取代／刪除；賽事模組也使用。
- admin.js / admin-actions.js：隊員主檔、搜尋分頁、匯入、一般及賽務編輯、照片和補件連結操作。
- dispatch_members.id 是各場報名、繳費、LINE 綁定使用的隊員鍵；serial_no 是顯示流水號。member_profiles 及 member_race_attachments 以 member_id 關聯。每人一份共用資料／照片；一般資料與賽務資料分開。
- /api/admin/member-profiles/*、/api/admin/dispatch/member、/api/admin/dispatch/members/import。相依 races、dispatch、fees、line。
- 測試 npm run test:races、npm run test:dispatch、npm run test:line、npm run test:portal。正式個資的可見範圍及保留方式依站主會議決議。
- `dispatch_members` 是全站共用隊員主檔；可沒有登入帳號。2.0 起帳號以 `accounts.member_id` 對應（見 [auth](../../auth/README.md)），已連結帳號的主檔不可刪除。
- self.js：本人資料 `GET/PATCH /api/me`、`/api/me/photo`。隊員主鍵一律取自 session；只寫有送出的欄位，版本衝突回 409；稽核 `member.self_updated` 只記欄位名稱。讀寫為 `selfView()`、`writeSelf()`，LINE Bot 也用同一份。client.js 為上述頁面的前端（輸出 /members.js），一律登入後才向 API 取資料。
- privacy.js：`nationalIdRequested`，個資告知定案前為 false，隊員端不催填證號；定案後改為 true。
- claims.js：`POST/DELETE /api/admin/member-profiles/:id/claim`（僅超管）與 /claim/<token>。連結預設 7 天、一次性、只存雜湊；開啟不消耗，完成註冊才標記使用。
- 社群帳號：`line_contact_id`（好友搜尋 ID，與登入用的 `line_sub` 無關）與 `instagram_account`。舊 `social_type`／`social_account` 保留 0029 移轉當下內容，程式不再讀寫；API 仍接受舊格式輸入，只更新對應的一種。LINE 官方沒有開啟個人好友頁的連結，後台採複製 ID 並開啟加好友畫面。
- 證號 `member_profiles.national_id`：身分證與新舊式居留證共用，只檢查 10 碼格式，不驗檢查碼。完整號碼只出現在本人頁、超管單一隊員賽務資料與賽事 CSV；賽事名單遮罩、隊員清單只有有無、提醒只列欄位名稱，不進 MCP、業務匯出與稽核。
- 查詢主檔給排船等一般幹部功能時用 `dispatchMemberColumns`，不要用 `SELECT *`，避免帶出社群帳號。
- 權限：清單 `GET /api/admin/member-profiles` 供 member_management、race、dispatch，欄位依權限不同（`memberListFields`）；單筆賽務資料、照片、歷史賽事需 race；認領連結與 Bot 解除綁定限超管。
- `GET /api/me/home` 由 self.js 分派，內容在 [home](../home/README.md)；首頁畫面也在該模組。
