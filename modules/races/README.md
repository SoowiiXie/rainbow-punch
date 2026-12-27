# 賽事報名及補件

- requirements.js：參賽必要資料與待送件判斷（全部入口共用）；submission.js：送件狀態。
- roster.js：名單的**唯一寫入入口** `saveRaceRoster()`；後台單筆、批次、移除、MCP、測試賽事與活動管理都經過這裡。已連結活動的賽事改寫報名狀態再推導名單，見 [activities](../activities/README.md)；未連結的賽事行為不變。
- server.js：賽事組別、固定欄位、名單與缺件、授權、CSV 匯出。routes.js：raceApi 及賽事照片路由。
- supplement.js：限時補件連結、本人賽事與缺件 `GET /api/me/races`、首頁提醒；/race-entry 頁面在 modules/members/client.js，寫回沿用 `/api/me` 與 `/api/me/photo`。
- admin.js / admin-actions.js：賽事及名單畫面與增改操作。隊員個人資料、照片本體及 R2 共用工具在 modules/members/。
- /api/admin/races/*、/race-entry；race_events、race_entries、race_officers、race_links 與 member_profiles / member_race_attachments。
- 後台名單每人先列送件狀態、缺件與組別；完整資料、照片與移出名單在「資料、證件與移出名單」。已有名單時，選人區收在「新增或移出隊員」。
- 每場只保存名單與組別；共用賽務資料不複製。補件預設七天，可撤銷重發；照片共用、5MB、原檔保存不清 EXIF（阿水 2026/12/26 決定：隊員自願上傳，不另處理）。歷史截止日等欄位未刪表，勿誤啟用舊流程。
- 固定欄位含身分證字號／居留證號碼；報名賽事必填（見下方報名前檢查），名單顯示遮罩、CSV 為完整號碼（超管、`race` 權限與被指派的單場賽務可下載該場 CSV，請妥善保管）。
- 權限：race 可管理全部賽事；未具 race 者依 `race_officers` 處理單場；指派限超管。
- 補件連結只是導引入口：開啟後 token 移到短效 Cookie，登入帳號的隊員主檔與連結指定的隊員相同才算有效；過期、撤銷、帳號不符或未登入都拿不到該隊員資料。指定的隊員還沒有帳號時，先請他用認領連結註冊。
- 已連結活動的賽事可由隊員自行報名與取消；未連結的只能由賽務加入。隊員不能改組別、備註或狀態；隊員端缺件不列組別，證號、地址與證件依 `raceCollects` 決定。`race_links.session_hash` 等欄位為免登入時期保留，不再使用。
- 新加入名單的隊員會收到站內通知（`notify()`，type `race.enrolled`）；重複儲存與設定組別不通知；移出名單只有已連結活動的賽事會通知本人。
- MCP race_query / race_manage 不回傳敏感個資或附件：這是照個資告知的刻意決定（阿水 2026/12/27），不要接上，見 [MCP](../../mcp/README.md)。測試 npm run test:races；實際表單由站主驗收。
- 業務規劃：[賽事規劃](../../docs/archive/race-registration-plan.md)、[上線清單](../../docs/archive/race-registration-launch-checklist.md)。

新賽事預填的船別（公開組、混合組、女子組）會存進資料庫，不隨介面語言翻譯（7-11）。

## 報名前檢查與送件（7-11.5）

維護：陳龍（必要欄位、送件管理、主辦單位報名規則）；清除機制在 [members](../members/README.md#註冊欄位賽務資料保留與清除7-1150038)，由阿水維護。

**報名前檢查**

- 必要資料：姓名、國籍、生理性別、生日、聯絡電話、緊急聯絡人姓名與電話、選手證照片，以及證號、地址、證件正反面（隊長的規則：要參加比賽，個人資料要全部填完才能送出；2026/12/27 起開啟，開關在 `raceCollects`）。沒有台灣身分證的人填居留證號碼。緊急聯絡人在註冊時選填，但沿用原本的參賽規則，報名前仍要有。
- 要增減必要項目，改 requirements.js 的 `raceDataColumns`／`raceFileKinds` 與 server.js 的 `fixedRaceFields`；JS 的缺件清單與寫入當下的 SQL 條件由同一份產生。
- **所有入口都檢查**：本人報名、活動管理登記、賽事名單單筆與批次、站主 MCP。資料不齊時整批不成立，也不產生應收。唯一例外是後台「範例賽事」的合成隊員（`sample`）。
- 7-11.5 之前已在名單上的缺件者保留，仍會提醒補件。因為缺件者不能先加入名單，後台「補件限時連結」改為任何隊員都能產生，補齊後再加入。
- `race_entries` 只能經 `saveRaceRoster()`／`saveRegistrations()` 增加；直接寫入會略過檢查。

**送件狀態**

- 沿用 `race_entries.processing_status`：`pending` 未送件、`confirmed` 已送件，時間在 `confirmed_at`。每位隊員各自記錄，後台可多選批次標記。
- `PUT /api/admin/races/:id/submissions`，內容 `{ submitted, entries: [{ id, version }] }`；`race` 或該場指派的賽務可用。任何一筆版本或狀態不符，整批不寫入。
- **下載 CSV 不算送件**。確認送件會讓選擇清除的隊員立即清除，畫面會先提示人數；請先保存送件檔案。改回未送件不會恢復已清除的資料。因此不提供給 AI，只能在這一頁操作（阿水 2026/12/28，見 [mcp](../../mcp/README.md)）。
- 已送件的賽事不再列缺件，也不再提醒補件。取消後重新報名是新的未送件紀錄。
- 賽事辦完但沒有標記送件，會一直視為待送件，隊員因此不能清除資料；賽務請記得標記。

**可見範圍**：下列為賽事頁面與 CSV 的範圍；全體幹部另可在隊員清單查看單一隊員的賽務資料（唯讀，見 [權限](../../docs/permissions.md#賽務個資與附件7-115)）。`race` 權限看得到全部賽務資料；單場指派者看得到該場名單上的人的全部參賽資料，含地址與證件附件。CSV 新增國籍、生理性別、居住地址三欄，固定用中文；單場指派者的 CSV 含完整證號與地址。

還沒做：各賽事自訂必要文件、主辦單位格式的匯出、送件附件打包。
