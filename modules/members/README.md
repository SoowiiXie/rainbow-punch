# 隊員清單及永久資料

- master.js、validation.js：saveMember / memberData、流水號及一般資料；public.js：/members 公開列表和編輯。
- profiles.js：memberProfileApi、memberAttachmentsApi、歷史賽事及 LINE 解除綁定。attachments.js：私人 R2 共用照片上傳／下載／取代／刪除；賽事模組也使用。
- admin.js / admin-actions.js：隊員主檔、搜尋分頁、匯入、一般及賽務編輯、照片和補件連結操作。
- dispatch_members.id 是各場報名、繳費、LINE 綁定使用的隊員鍵；serial_no 是顯示流水號。member_profiles 及 member_race_attachments 以 member_id 關聯。每人一份共用資料／照片；一般公開資料與賽務資料分開，社群帳號不公開回讀。
- /api/admin/member-profiles/*、/api/admin/dispatch/member、/api/admin/dispatch/members/import。相依 races、dispatch、fees、line。
- 測試 npm run test:races、npm run test:dispatch、npm run test:line。正式個資的可見範圍及保留方式依站主會議決議。
- `dispatch_members` 是全站共用隊員主檔；可沒有登入帳號。2.0 起帳號以 `accounts.member_id` 對應（見 [auth](../../auth/README.md)），已連結帳號的主檔不可刪除。
