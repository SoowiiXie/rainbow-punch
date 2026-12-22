# 賽事報名及補件

- server.js：賽事組別、固定欄位、名單與缺件、授權、CSV 匯出。routes.js：raceApi 及賽事照片路由。
- supplement.js：限時補件連結、雜湊與交換 session、補件頁及主檔寫回；public.js：補件頁前端。
- admin.js / admin-actions.js：賽事及名單畫面與增改操作。隊員個人資料、照片本體及 R2 共用工具在 modules/members/。
- /api/admin/races/*、/race-entry；race_events、race_entries、race_officers、race_links 與 member_profiles / member_race_attachments。
- 每場只保存名單與組別；共用賽務資料不複製。補件預設七天，可撤銷重發；照片共用、5MB。歷史截止日等欄位未刪表，勿誤啟用舊流程。
- 固定欄位含身分證字號／居留證號碼，列入缺件；名單顯示遮罩，CSV 為完整號碼（超管及被指派賽務可下載，請妥善保管）。
- 權限：race 可管理全部賽事；未具 race 者依 `race_officers` 處理單場；指派限超管。
- 補件連結未經登入，不回顯既有內容、不能填證號、不能讀取或刪除照片；留空不變更。證號請隊員登入「我的資料」填寫。
- MCP race_query / race_manage 不回傳敏感個資或附件。測試 npm run test:races；實際表單由站主驗收。
- 業務規劃：[賽事規劃](../../docs/race-registration-plan.md)、[上線清單](../../docs/race-registration-launch-checklist.md)。
