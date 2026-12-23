# 賽事報名及補件

- roster.js：名單的**唯一寫入入口** `saveRaceRoster()`；後台單筆、批次、移除、MCP、測試賽事與活動管理都經過這裡。已連結活動的賽事改寫報名狀態再推導名單，見 [activities](../activities/README.md)；未連結的賽事行為不變。
- server.js：賽事組別、固定欄位、名單與缺件、授權、CSV 匯出。routes.js：raceApi 及賽事照片路由。
- supplement.js：限時補件連結、本人賽事與缺件 `GET /api/me/races`、首頁提醒；/race-entry 頁面在 modules/members/client.js，寫回沿用 `/api/me` 與 `/api/me/photo`。
- admin.js / admin-actions.js：賽事及名單畫面與增改操作。隊員個人資料、照片本體及 R2 共用工具在 modules/members/。
- /api/admin/races/*、/race-entry；race_events、race_entries、race_officers、race_links 與 member_profiles / member_race_attachments。
- 每場只保存名單與組別；共用賽務資料不複製。補件預設七天，可撤銷重發；照片共用、5MB。歷史截止日等欄位未刪表，勿誤啟用舊流程。
- 固定欄位含身分證字號／居留證號碼，列入缺件；名單顯示遮罩，CSV 為完整號碼（超管及被指派賽務可下載，請妥善保管）。
- 權限：race 可管理全部賽事；未具 race 者依 `race_officers` 處理單場；指派限超管。
- 補件連結只是導引入口：開啟後 token 移到短效 Cookie，登入帳號的隊員主檔與連結指定的隊員相同才算有效；過期、撤銷、帳號不符或未登入都拿不到該隊員資料。指定的隊員還沒有帳號時，先請他用認領連結註冊。
- 已連結活動的賽事可由隊員自行報名與取消；未連結的只能由賽務加入。隊員不能改組別、備註或狀態；隊員端缺件不列組別，證號依 `nationalIdRequested` 決定。`race_links.session_hash` 等欄位為免登入時期保留，不再使用。
- 新加入名單的隊員會收到站內通知（`notify()`，type `race.enrolled`）；重複儲存與設定組別不通知；移出名單只有已連結活動的賽事會通知本人。
- MCP race_query / race_manage 不回傳敏感個資或附件。測試 npm run test:races；實際表單由站主驗收。
- 業務規劃：[賽事規劃](../../docs/race-registration-plan.md)、[上線清單](../../docs/race-registration-launch-checklist.md)。

新賽事預填的船別（公開組、混合組、女子組）會存進資料庫，不隨介面語言翻譯（7-11）。
