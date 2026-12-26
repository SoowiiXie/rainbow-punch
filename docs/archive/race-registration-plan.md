# 賽事報名｜分階段交接紀錄

> **已被取代（2026/12/26 標示）**：2026-12-23 的 2.0 定版重新加入送件標記，新增國籍、生理性別、居住地址與證件附件，全部送件或取消後依本人選擇清除賽務資料。現行規格見 [modules/races/README.md](../../modules/races/README.md) 與 [modules/members/README.md](../../modules/members/README.md)；下文是 12/20 簡化版的歷史紀錄，不要照下文開發。

> 2026/12/21 模組化後的程式位置見 [功能模組索引](../module-map.md)；下文既有階段進度／歷史紀錄保留原意。

**歷史規格：2026-12-20 站主簡化定版（已被 12/23 的 2.0 定版取代）；2026-12-20 GPT 以 main d21c0e7 查核。** 舊方案以 Git 歷史為準，不再作為開發需求。八階段程式已由 GPT、Antigravity、Muse 接續開發並推 main；不代表真人資料上線驗收已完成。

## 現行流程

1. 幹部建立賽事，以編號、綽號、姓名搜尋加入名單（含備取），而非讓隊員自行登記意願。
2. 固定七欄：姓名、身分證字號／居留證號碼（2026/12/22 新增）、聯絡電話、緊急聯絡人、緊急聯絡人電話、生日、參賽組別。組別由幹部設定，可自訂新增；隊員唯讀。
3. 隊員清單獨立於排船；一般資料與賽務資料分開。2026/12/22 起公開清單與公開編輯關閉，/members 改為登入後的本人資料頁。後台每頁 10 筆。
4. 賽事帶入隊員賽務資料，顯示資料不全、缺照片、半年／一年／兩年／三年未更新警告（取賽務資料及照片較新時間）；賽事與隊員頁賽事區塊以唯讀帶入為主。
5. 在隊員賽務資料編輯頁產生補件連結，預設 7 天、可撤銷／重發，只存 SHA-256 雜湊。2026/12/22 起須登入本人帳號才能補件，連結只作為導引入口。補件直接寫回姓名、聯絡與緊急聯絡資訊、生日；不由隊員修改船別。歷史賽事置於頁面底部，定版僅呈現賽事｜船別。
6. 個人照片一人一張、跨賽事共用、不保留每場歷史；選檔自動上傳取代，圖片縮圖可開原圖、PDF 只下載。JPG／PNG／PDF、5MB 上限固定，不做每場可調。
7. 賽務依實際主辦方格式核對、匯出 CSV、人工送件並留證。網站不管理意願、截止日、賽事備註、處理狀態或送件標記；不恢復已取消的欄位設定 UI。
8. 停用隊員即可，不提供清除賽務資料按鈕；正式保留／刪除政策待會議決定。

## 八階段進度及現行對應

| 階段 | 現況及接手位置 |
| --- | --- |
| 1 賽事管理 | `drizzle/0005_race_events.sql`、`modules/races/ 與 modules/members/`、`modules/races/admin.js、admin-actions.js`；保留建立、編輯賽事 |
| 2 欄位設定 | `drizzle/0006_race_fields.sql`；R3 後舊表僅保留歷史，不再參與正式讀寫；固定六欄 |
| 3 報名名單 | `drizzle/0007_race_entries.sql`；幹部搜尋選人，race_id＋member_id 唯一；舊意願與處理狀態保留相容 |
| 4 隊員賽務資料 | `member_profiles` 與既有 `dispatch_members.id` 一對一關聯，隊員清單獨立；緊急聯絡人拆欄與社群帳號見 migrations 0017、0018 |
| 5 限時連結 | `modules/races/ 與 modules/members/`、`modules/races/public.js`；隊員僅補自己的資料，更新隊員主檔 |
| 6 帶入與缺件 | `modules/races/ 與 modules/members/`；固定欄位、組別、缺件及更新時間警告 |
| 7 賽務授權與 CSV | `modules/races/ 與 modules/members/`、`modules/races/admin.js、admin-actions.js`；賽事指派、匯出、稽核；主辦方正式格式仍須人工核對 |
| 8 附件與上線 | `drizzle/0014`、`modules/races/ 與 modules/members/`、`wrangler.jsonc`；R2 已設定、站主回報上傳成功；跨場附件及安全收尾仍待驗收 |

## 資料相容與下一步

- 同一個 Cloudflare D1，沿用既有隊員 ID、報名唯一鍵及排船。未經同意，不刪除資料表、欄位或既有資料，也不回復已撤除之 UI。
- 舊欄位定義、截止日、報名處理狀態、送件、清除路由不能一概視為休眠：仍有可呼叫路徑及下游依賴。具體缺口、停用建議與驗收項目以 [上線清單](race-registration-launch-checklist.md) 為準。
- 下一個開發項目：先修正影響真人上線的相容／權限問題，再新增站主私人 MCP 的 `race_query`／`race_manage`。由 `mcp/schema.js`、`mcp/server.js`、`modules/races/ 與 modules/members/` 起手，並同步既有 Sites relay 的工具清單及授權；不要另外建立一套資料庫或繞過現有業務邏輯。
- 批次匯入賽務資料仍是待選方案，不擅自開發。可見範圍、個資告知、保留期限與送件備援見 [12/21 會議提案](race-registration-meeting-proposal.md)。

## 第二輪：定版收尾及 MCP（2026-12-20）

原八階段已完成程式交接；以下另編 R1–R5，不重做前八項。以 12/20 簡化定版為準，按序分批完成，遇到會議待決內容先保留，不擴大需求。

| 項次 | 工作及完成條件 | 主要接手位置 | 狀態 |
| --- | --- | --- | --- |
| R1 | 照片真正跨賽事共用：以隊員為穩定歸屬，沿用既有 R2 物件及授權；驗證跨場讀取、取代、移出名單不誤刪，並保留補件與後台預覽。若需 migration，先盤點相容性、不刪舊表及既有資料。 | modules/races/ 與 modules/members/、drizzle、相關附件路由 | 程式及合成資料 API 測試完成；正式 Worker 已發布 |
| R2 | 補件與主檔一致：伺服器限定隊員只改五項個人資料，組別唯讀；固定欄位與主檔讀取一致，舊補件值不能遮蔽最新個人資料，沿用必要驗證與稽核。 | modules/races/ 與 modules/members/、modules/races/public.js | 程式及合成資料 API 測試完成；正式 Worker 已發布 |
| R3 | 舊流程與 CSV 收尾：關閉不再需要的欄位設定／截止日／狀態／送件及清除寫入入口，保留相容資料結構；匯出與幹部選定名單及備取組別一致，清掉舊介面提示與多餘按鈕，避免誤刪。 | modules/races/ 與 modules/members/、worker/index.js、modules/races/admin.js、admin-actions.js、drizzle/0020 | 程式及合成資料 API 測試完成；正式 Worker 已發布 |
| R4 | MCP 賽事工具：新增 race_query、race_manage，先支援賽事、選人名單、組別與缺件摘要，沿用授權、版本與稽核，更新並驗證既有 Sites relay 帳號及工具清單；敏感資料能力等會議決議。 | mcp/schema.js、mcp/server.js、modules/races/ 與 modules/members/、Sites relay | Worker、Sites relay 已發布；新工具待新對話實際呼叫 |
| R5 | 會議決議及上線驗收：依決議處理個資告知、可見範圍、保留期限、個人幹部帳號及賽事授權、送件備援與備份；用合成資料跑必要受影響流程，站主實際操作驗收後再決定真人收件。 | docs/race-registration-launch-checklist.md、會議提案及受影響程式 | 上線清單與會議資料已同步；Worker、Sites 已發布，待站主驗收及會議決議 |

### 交接方式

- 每次開工以最新 main 及本文件為準，先比對實際程式與既有提交；已完成或無須修改的工作不重做。各階段可獨立提交，站主及受站主直接委託的 AI 可直接推 main，不強制依風險開分支或 PR；功能負責人及其 AI 依 2026/12/21 資訊組會議分工可直推自己負責的功能，詳見根目錄 AGENTS.md 與 [功能負責人與直推規範](../module-ownership.md)。
- 不需要每改一個檔案、每次測試或每個小步驟就重寫本文件。站主提醒額度不足、準備切換 AI、停止或完成本輪時，再集中更新實際已完成／進行中／待做項次、分支與 commit、未提交檔案、實際測試及下一個接手位置；必要時提早保全成果。
- 不主動使用瀏覽器逐頁驗收；交付功能頁連結，由站主自行查看。AI 仍做必要的程式化、資料及權限驗證，未重跑或未確認部署的項目如實標明。
- R1 已實作於工作分支 `gpt/r1-member-photo`（基準 main `13a9792`）：新增 `drizzle/0019_member_race_attachments.sql`，保留舊表、既有 R2 object key；同隊員多筆舊 active 紀錄只帶出最新一筆，舊物件不在 migration 刪除。新表以 member_id 歸屬，賽事授權須同時有指派權及該成員仍在名單，超級管理員隊員頁獨立讀／刪。清除本場補件不再刪照片。未移除其他舊清除 API（R3）。
- 本機以 repo 的 build script 組裝程式（未下載無關大型圖片素材），`npm run test:races` 通過；涵蓋 0019 舊資料搬移、跨場同一照片、替換、移出名單、未授權拒絕、清除賽事不刪共用照片、會員相片下載、既有排船／公開及匯出隔離。非瀏覽器、非正式 D1／R2 實測。
- 正式部署前確認 0019、0020 已依序套用（若部署自動套用 migration，確認順序先 migration 再部署；期間不要用舊 Worker 上傳照片）。目前無正式 D1 連線／migration 工具，不先推改用新表的 Worker 至 main，避免後台缺表失敗；不需 PR，確認 migration 後即可快轉 main。舊表與舊物件仍需保留至清理政策確認；回滾勿直接使用舊 Worker 寫照片。
- R2 於同一分支接續 R1 commit `3b0396b`：補件固定五欄使用明確的 profile_* 表單名稱，組別與舊賽事欄位不可由隊員提交。隊員姓名／賽務資料直接寫回 dispatch_members／member_profiles，與主檔共用驗證；同步檢查兩筆版本、限時 session 及仍在名單，批次寫入並稽核（不記個資值）。所有已設定 profile_source 的賽事欄位只讀主檔，舊補件值保留但不覆蓋最新資料（含主檔清空），賽事 values API 拒絕寫入主檔欄位；幹部仍可維護組別。R3 再處理舊欄位與匯出完整性。R2 不新增 migration。
- 本機 `npm run test:races` 通過，涵蓋實際 HTML 表單欄位名稱／兩個版本、偽造組別與其他欄位被拒、非法生日、跨站請求、舊版本拒絕、主檔姓名與四項賽務欄位儲存及備註保留、跨賽事帶入、舊補件值不遮蔽主檔、稽核及公開隔離；未使用瀏覽器或正式 D1/R2。
- R3 依站主確認簡化模型，接續 R2 commit `a937f25`。新增 `drizzle/0020_race_group_name.sql`：race_events.groups_json 存可選組別，race_entries.group_name 存單一隊員的組別；從舊參賽組別／組別／船別欄位及值搬移，優先定版名稱，保留舊表、原欄位及資料。所有賽事只讀 dispatch_members／member_profiles／member_race_attachments 共用資料；race_fields／race_field_values 不再參與正式讀寫。舊 fields GET 僅投影固定六欄，舊欄位寫入、values、截止、處理狀態、submission、兩種清除 API 已停止，移除相關介面及賽事頁產生連結入口（隊員頁入口保留；賽事頁仍能撤銷連結）。歷史賽事只顯示賽事｜船別。
- CSV 匯出全部已選名單（含備取、缺件與舊狀態，不漏列），缺值留白，固定六欄與公式注入防護，實際正式送件仍由賽務核對。組別更新走 entry PATCH，保留版本檢查。舊已選但未列在選項中的組別仍顯示，不擅自清空。
- R3 本機 `npm run test:races` 通過：0019/0020 legacy fixture 搬移及原資料保留、同人不同賽事組別及最新主檔、舊 API 禁止、完整 CSV（包括缺件、備取及舊 rejected；公式防護）、權限、R1/R2 回歸。未操作瀏覽器／正式 D1/R2。
- R4 接續 R3 commit `d3bac0d`：新增 `race_query`（races / entries；選名單、組別、版本、缺件名稱及有無照片；以隊員 ID、編號、綽號查詢）及 `race_manage`（建立、編輯名稱及組別選項、加入單一隊員、移出、設定組別）。以站主私人 MCP 授權、既有簽章轉接與賽事 API 執行，不新增資料表、不擴大隊員或幹部權限。姓名查找可用既有 site_query members；新工具不回傳姓名、聯絡電話、緊急聯絡資訊、生日、照片名稱、本體、連結或賽務備註，不新增敏感補件／匯出能力。
- 本機測試新增 MCP 工具清單、未授權拒絕、選人去重、分頁、組別及版本衝突、移出、稽核、欄位白名單、既有 site_query／site_export 隔離、合成 ECDSA 簽章的完整 Sites → Cloudflare 查詢及寫入與重送拒絕。非正式外掛／資料實測。
- Sites relay 正式站（彩虹重擊 Rainbow Punch，project appgprj_6b21ef81e77481918e5e0c262b0b1eb8，v36，保留現有公開網站與站主私人 MCP 驗權）已辨識。原始碼存取因 Git TLS 憑證鏈不受信任而停止，未變更或發布 Sites。待正式 Cloudflare 套用 0019、0020、發布同一 Worker 後，取得可信 Git 連線，在既有 Sites relay 同步 `mcp/schema.js` 的兩個工具宣告及必要版本資訊、保留原轉接和驗權、不接回 Sites D1；發布既有 Site、同步既有私人外掛工具清單，實際查詢並以合成資料驗證寫入。不另建新 Sites 或外掛。
- 正式發布仍待確認正式 D1 0019、0020 migrations 依序套用及部署；無正式 D1 工具，未推 main。先確認資料備份／遷移順序、部署與快取狀態，再同步 relay；站主自行瀏覽驗收，AI 不主動操作瀏覽器。

- R5 於 2026-12-20 整理 [正式部署／驗收清單](race-registration-launch-checklist.md) 與 [會議提案](race-registration-meeting-proposal.md)。確認 `wrangler.jsonc` 指向原 D1 且 migration 目錄正確；無正式 Cloudflare 管理能力，尚未確認實際部署指令及 D1 遷移狀態。沿用 R4 合成資料測試，不重跑未異動程式；正式部署及會議決議前不得宣稱完成上線驗收。下一個接手點為清單第 5 節，依序處理正式 D1、main 同步及 Worker、Sites relay。隊員繳款可先討論需求，不先開發。

## 第三輪：隊員繳費

依站主 2026-12-20 需求討論，另立 [隊員繳費開發與交接計畫](fee-management-plan.md)。先做 P1 伯洋槳角色與首頁入口（GPT 負責），後續可由各 AI 分階段接手；勿重做已完成的賽事功能。尚未建立繳費資料表或開放實際收件。

## 部署及驗收

正式部署分支 main；cloudflare-production 已退役。站主及受站主直接委託的 AI 可直接推 main；功能負責人及其 AI 依 2026/12/21 資訊組會議分工可直推自己負責的功能，規則見 [功能負責人與直推規範](../module-ownership.md)。Commit 格式「工具名稱：繁體中文」。部署／快取可能延遲。

`npm run test:races` 為合成資料 API 測試，並非瀏覽器表單測試；曾有 field_undefined 導致補件未儲存，但 API 測試未發現，後由 Muse 修正且站主實測成功。交接須區分程式碼查核、API 測試、站主實際操作結果。真人資料須等會議結論及上線驗收；不以八階段完成等同已可正式收件。

## 2026-12-20 正式部署指示

站主明確指示部署；整合原工作分支 R1–R5 與最新 main（保留 Gemini 協作及頁尾修改）。正式 Workers Builds 的 main 建置由 `scripts/build.sh` 成功產出後執行 `npx --yes wrangler d1 migrations apply DB --remote`，失敗即中止建置、保留原 Worker；本機與非 main 分支不操作遠端 D1。已用模擬 npx 驗證環境條件與失敗阻斷，Cloudflare GitHub check 已回報 success（版本 d4a5607d-ac5e-434f-996d-1e7cfaccabfb），正式部署成功；未直接查詢正式 D1 migration 紀錄。若建置 token 缺 D1 權限，須由站主於 Cloudflare 更新建置 token 或另行套用 migration；不可略過遷移硬部署。Sites relay v37（commit 21128cc）已發布成功，保留原公開範圍、站主驗權及簽章轉接；本機驗證 11 項工具與未授權拒絕、未設定 relay 不回寫 Sites D1。正式既有 site_query overview 呼叫成功。新 race_query／race_manage 尚未出現在當前對話工具清單，待新對話刷新後做唯讀及合成寫入驗證。會議決議及站主正式操作驗收仍待完成。

> 最新上線紀錄：`9332a28` 正式 Cloudflare 建置及部署成功；Sites v37 正式發布成功。上文敘述工作分支或待發布的段落為歷史交接紀錄。真人收件仍待會議及站主核准。
