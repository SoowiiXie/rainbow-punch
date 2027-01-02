# 隊員清單及永久資料

- master.js、validation.js：saveMember / memberData、流水號及一般資料；public.js：隊員頁面外框（/home、/members、/race-entry、/register、/reset-password）。
- profiles.js：memberProfileApi、memberAttachmentsApi、歷史賽事及 LINE 解除綁定。attachments.js：私人 R2 共用照片上傳／下載／取代／刪除；賽事模組也使用。
- admin.js / admin-actions.js：隊員主檔、搜尋分頁、匯入、一般及賽務編輯、照片操作。隊員清單每人預設收合，摘要保留流水號、姓名、體重、槳側、狀態、標籤及缺件提示；收合列姓名左側固定 36px 的 LINE 登入頭像（未綁定或圖床失效用低彩度預設人像）；詳細缺件展開後顯示（已填齊不重複）；編輯與 LINE／IG 聯絡按鈕最多兩列，選手證縮圖在右側跨列，未填 LINE／IG 時，有隊員管理權限的人顯示「＋ LINE／＋ IG」直達一般資料的對應社群欄位，其他幹部不顯示無效按鈕；社群仍選填、隊員可自行清空，不催填，既有搜尋、標籤與分頁不變。「隊員資料」入口已整合至隊員清單；有隊員管理權限才顯示清單上方預設收合的批次貼上隊員，原有新增、編輯與認領權限不變。舊網址 `/central?admin=members` 與 `/central?tab=members` 仍導向隊員清單。批次匯入、社群／帳號設定、賽務身分資料、聯絡資料、備註、附件與歷史賽事預設收合；姓名與常用基本欄位、儲存和取消仍直接顯示；沒選隊員不顯示空白賽務面板。
- **隊員標籤**（tags.js，`member_tags`、`member_tag_links`）：幹部自由取名與選色，例如「2027 公開 A」，一人可以有好幾個，用來在排船與隊員清單找人。只是找人用，不綁權限、報名或排船規則。全體幹部都能看、能改，**隊員看不到**，之後要不要開放由幹部決定（阿水 2026/12/28）。過季封存（`active=false`），名單留著，不刪除。
  - `GET /api/admin/member-tags` 回 `{ tags: [{ id, name, color, active, version, member_ids }], colors }`；`POST` 新增 `{ name, color }`；`PATCH /:id` 改名、換色、封存，帶 `version`；`PUT /:id/members` 送 `{ add, remove }`，只填有變動的隊員，兩人同時改不同的人不會互相蓋掉。寫入後都回最新清單。
  - 排船名單 `GET /api/admin/dispatch/candidates` 附使用中的 `tags`，每位隊員有 `tags`（標籤 id）。`color` 是固定代碼，畫面自己對應顏色（site.css 的 `.member-tag[data-tag-color]`，深色由建置時算出）；小標一定寫出名稱，不能只靠顏色。
  - 畫面在 tags-admin.js（只在後台的程式裡，**不要讓隊員頁面載入**，`tests/permissions.mjs` 會檢查）。隊員清單有標籤篩選與「貼標籤」：選一個標籤後連續點人，畫面立刻反應，0.5 秒內的變動合併成一次送出、只送有變動的人；沒存到會改回來並說明，點完馬上離開頁面也會送出。同一處可新增、改名、換色、封存、恢復。隊員的基本資料與賽務資料編輯區都有 `memberTagPanel()`，全體幹部都能直接改。
- dispatch_members.id 是各場報名、繳費、LINE 綁定使用的隊員鍵；serial_no 是顯示流水號。member_profiles 及 member_race_attachments 以 member_id 關聯。每人一份共用資料／照片；一般資料與賽務資料分開。
- /api/admin/member-profiles/*、/api/admin/dispatch/member、/api/admin/dispatch/members/import。相依 races、dispatch、fees、line。
- 測試 npm run test:members、npm run test:race-data、npm run test:races、npm run test:dispatch、npm run test:portal、npm run test:permissions（標籤）。可見範圍見 [權限說明](../../docs/permissions.md#賽務個資與附件7-115)。
- `dispatch_members` 是全站共用隊員主檔；可沒有登入帳號。2.0 起帳號以 `accounts.member_id` 對應（見 [auth](../../auth/README.md)），已連結帳號的主檔不可刪除。
- self.js：本人資料 `GET/PATCH /api/me`、`/api/me/photo`。隊員主鍵一律取自 session；只寫有送出的欄位，版本衝突回 409；稽核 `member.self_updated` 只記欄位名稱。讀寫為 `selfView()`、`writeSelf()`。client.js 為上述頁面的前端（輸出 /members.js），一律登入後才向 API 取資料。
- privacy.js：`raceCollects`，證號、地址、證件正反面是否為參賽必填，目前都是 true。見[下方](#註冊欄位賽務資料保留與清除7-1150038)。
- privacy-notice.js：個資告知版本、確認紀錄與註冊限制，見 [auth](../../auth/README.md#個資告知與註冊限制rc10041)；文字在 `i18n/privacy.json`。
- claims.js：`POST/DELETE /api/admin/member-profiles/:id/claim`（僅超管）與 /claim/<token>。連結預設 7 天、一次性、只存雜湊；開啟不消耗，完成註冊才標記使用。
- **新增隊員全體幹部都可以**（阿水 2026/12/28）：偶爾來、不想註冊的人也要能排船、報活動、收費與算出席。`POST /api/admin/dispatch/member` 不帶 `id` 即為新增，只收姓名、暱稱、體重、槳側、LINE ID、Instagram；修改、停用、匯入、刪除仍要 `member_management`。相同或很像的暱稱，畫面與 AI 都先提示。之後本人要註冊，請用認領連結，用全隊註冊連結會變成兩筆。
- 社群帳號（全體幹部都看得到，隊員看不到，AI 查詢不附帳號值，只提供 has_line／has_instagram 完整度）：`line_contact_id`（好友搜尋 ID，與登入用的 `line_sub` 無關）與 `instagram_account`。舊 `social_type`／`social_account` 欄位已於 0053 刪除；0061 同步移除舊格式輸入，僅接受現行兩欄，未傳送不變更。賽務備註只存 `member_profiles.notes`，0061 移除冗餘主檔備註欄位。社群按鈕並排；LINE 點擊複製 ID，同時以原生連結開啟官方加好友入口，不假定能從個人 ID 生成好友分享連結。
- 證號 `member_profiles.national_id`：身分證與新舊式居留證共用，只檢查 10 碼格式，不驗檢查碼。完整號碼只出現在本人頁、隊員清單點開的單一隊員賽務資料（全體幹部，唯讀）與賽事 CSV；賽事名單遮罩、隊員清單只有有無、提醒只列欄位名稱，不進 MCP、業務匯出與稽核。
- 查詢主檔給排船等一般幹部功能時用 `dispatchMemberColumns`，不要用 `SELECT *`，避免帶出社群帳號。
- 賽務資料更新（`PUT /api/admin/member-profiles/:id`）只寫有送出的欄位，未送不變更，明確送空字串或 null 才清空。姓名只能在此編輯（帶 member_version 與待送件保護）；一般資料與匯入更新既有隊員時姓名不同會被拒絕，備註與主檔同批寫入並守衛版本。
- 權限：清單 `GET /api/admin/member-profiles` 供所有啟用中的幹部查看編號、姓名、暱稱與啟用狀態，LINE 頭像只取目前 LINE 登入綁定的合規圖床網址，非綁定姓名或識別碼；其他欄位依權限加上（`memberListFields`，見 [權限說明](../../docs/permissions.md#基本隊員清單)）；能查看不代表能修改。單一隊員的賽務資料與照片全體幹部都能看，修改與刪除需 race；認領連結及後台替他人解除網站 LINE 登入綁定限超管。
- 「我的賽事」（`/race-entry`）用同一套分段；有賽事缺件時（`raceMode`），緊急聯絡人、證號、地址與證件算必要欄位，不標「選填」，缺的段落自動展開。賽事依未送件、已送件分組（各每頁 10 筆），待補件排優先；未送件展開、已送件收合，儲存補件時保留分組與頁數。
- 「我的資料」（`/members`）分段收合（client.js 的 `showMe()`、`partState`）：沒填完的段落和未確認的個資告知自動展開，其餘收起；儲存後狀態文字跟著更新。是否填完只看畫面上的必要欄位，不影響報名或儲存。報名頁與強制改密碼不收合；註冊頁只把選填的緊急聯絡人、證件與照片收起來。
- 後台隊員清單照編號排，停用的放最後；每人列出賽務資料還缺哪些欄位（admin.js 的 `memberGaps()`），只標停用與未註冊；沒有賽務權限的幹部看不到這一行。
- `GET /api/me/home` 由 self.js 分派，內容在 [home](../home/README.md)；首頁畫面也在該模組。

## 暱稱規則

只能用中文、英文字母（A–Z）、數字與中間的空格，而且至少一個中文或英文字，教練點名時才打得出來（阿水 2026/12/25）。表情符號、注音、泰文、韓文、日文假名與標點都不行。

- 檢查只有一個：validation.js 的 `nicknameOf()`。註冊、我的資料、後台新增與修改、匯入、LINE「改暱稱」與 MCP 都經過它；新增會寫入暱稱的地方也要用。
- 和原本相同就不檢查，所以既有暱稱不受影響，下次改暱稱時才套用。
- 後台仍可只填姓名、暱稱留空。
- 提示與錯誤訊息共用 `members.nickname_rule`。

## 註冊欄位、賽務資料保留與清除（7-11.5，`0038`）

維護：阿水（隊員資料、登入、清除機制）。哪些資料是參賽必要、送件管理由賽事模組決定，見 [races](../races/README.md#報名前檢查與送件7-115)。

**註冊**

| 分類 | 必填 | 選填 |
|---|---|---|
| 基本與聯絡 | 暱稱、大約體重、槳側、個人聯絡電話 | LINE ID、Instagram、緊急聯絡人姓名與電話 |
| 賽務 | 證件姓名、國籍、生理性別、生日 | 證號、居住地址、證件正反面、選手證照片 |

- 後端檢查在 `auth/registration.js` 的 `registerRequired`。認領既有主檔時，主檔已有的欄位可留空沿用；畫面只顯示「已有哪些欄位」，不顯示內容。
- 照片在帳號建立後才上傳，失敗不影響註冊，會請本人到「我的資料」重傳。
- 既有隊員缺少新欄位時照常登入與使用；聯絡電話填過後不能改成空白，沒填過的不強迫補。
- **LINE ID 為選填**（2026/12/23 隊長 Travis 確認，取代 7-11.5 的必填）：LINE 不提供好友搜尋 ID，登入只會得到 `line_sub`，兩者不能互相替代，也不自動產生。已填寫的內容保留；認領時留空會沿用主檔原值，本人可自行清空。後台「複製 LINE ID」只在有填寫時顯示。
- 國籍存 ISO 3166-1 兩碼（nationality.js），名稱由瀏覽器依語言顯示，不另存翻譯。性別存 `male`、`female`，資料庫沒有寫死選項，日後可在程式增加。
- 證號只接受 10 碼的身分證／居留證格式；外籍隊員填居留證號碼（阿水 2026/12/27）。

**附件**：`member_race_attachments.kind` 為 `athlete`（選手證照片，即原參賽照片）、`id_front`、`id_back`，每種保留一份。本人上傳 `POST /api/me/photo?kind=`；幹部只能代傳選手證照片。

**證號、地址、證件正反面**：註冊時選填，報名賽事時必填（隊長的規則，2026/12/27 起）。開關是 privacy.js 的 `raceCollects`，改成 `false` 就不催收也不擋報名；報名檢查、提醒、缺件、頁面說明與單場賽務的可見範圍會一起變。這是全站設定，若各賽事要求不同須另行規劃。證件正反面本人隨時可以刪除，刪了會列為缺件；選手證照片在送件前不能刪，只能換。

**保留選擇**：`PUT /api/me/race-data`，存 `member_profiles.race_data_retention`。

| 值 | 意思 |
|---|---|
| 空白 | 還沒選擇，視同保留 |
| `keep` | 持續保留 |
| `files` | 送件後清除選手證照片與證件正反面 |
| `all` | 送件後清除國籍、生理性別、生日、證號、地址與全部附件（不含證件姓名） |

**清除規則**（retention.js）

1. 觸發：賽務確認送件、本人或幹部取消報名、移出名單、整場取消。只回覆「不參加」不算取消。
2. 條件：該隊員**沒有任何**「名單上、尚未送件、活動未取消」的賽事，而且選擇 `files` 或 `all`。選擇本身不會立即清除，也不會在沒有觸發時定時清除。
3. 觸發的操作與「待清除」標記（`race_data_clear_due_at`）寫在同一個交易，隨後立即執行；中斷時由每 15 分鐘的排程接手。執行前再確認一次，期間又報名就取消這次清除。
4. 選擇會持續有效：重新填寫、下一次全部送件後會再清除一次。
5. 本人可隨時按「立即清除」（`POST /api/me/race-data/clear`）。還有待送件賽事時拒絕並列出賽事，請本人先取消報名或聯絡賽務。
6. 待送件期間，必要欄位與選手證照片可以更正或換檔，不能改成空白或刪除；幹部修改也相同。

**證件姓名不清除、也不能清空**（阿水 2026/12/28）：財務對帳要用，比緊急聯絡人更嚴。註冊必填，之後本人（`PATCH /api/me`）與幹部（賽務資料）都只能更正，清空回 400；原本就沒填的舊資料不受影響。

保留的內容：帳號、LINE 登入、編號、暱稱、證件姓名、LINE ID、Instagram、體重、槳側、聯絡電話、緊急聯絡人、賽務備註，以及參賽、出席、排船、繳費與稽核紀錄。清除不刪除 `member_profiles` 整筆。舊欄位複本（0017 前的合併 `emergency_contact`、0029 前的 `social_type`／`social_account`）已於 0053 刪除（2026/12/26）。

**檔案刪除**：附件標記刪除時，物件名稱同時寫入 `race_file_deletions`；R2 真的刪除成功才移除該列。失敗會累計 `attempts` 並由排程重試，畫面顯示「還有幾個檔案尚未刪除」，不會顯示已全部清除。查詢未完成的項目：`SELECT count(*), max(attempts) FROM race_file_deletions`。檔名也會移除。0060 已將舊賽事附件中沒有現行有效引用的物件排入此佇列，並刪除舊表。

**清除不到的範圍**：已交付主辦單位的資料、幹部下載的 CSV 與照片、尚未到期的備份與 D1 Time Travel。從備份還原後，要重新處理備份之後的清除，見 [備份還原](../../docs/backup-restore.md)。

稽核：`member_race_data.retention_updated`、`member_race_data.clear_requested`、`member_race_data.purged`，只記隊員 ID 與範圍。測試 `npm run test:race-data`。
