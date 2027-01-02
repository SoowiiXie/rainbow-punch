# MCP

目前 **MCP 2.0.0**，獨立於網站版本與 MCP 協定日期。版本唯一來源為 `schema.js` 的 `mcpServerVersion`，`initialize`、`server/discover`、`site_query.overview`、`/connect` 與其連線 API 共用。建議外掛命名「彩重 MCP 2.0.0」。工具結構、新功能或有影響的行為修正須同步更新此版本與測試：相容新增升 minor、相容修正升 patch、不相容改動升 major；不必為此發布網站 Tag。2.0.0 清除舊站主轉接及特權合成 actor，本機測試走與正式站相同的 OAuth 驗權；維持 23 項工具，清除重複查詢與未使用參數。1.8.0 新增 training_manage.mark_attendance 的 undo_substitute：僅撤銷誤加的手動臨時出席，結案前移除、結案後保留更正為不需出席，不接受 expected 或 note；維持 23 項工具。1.7.0 新增超管 LINE 群組查詢、啟停及合格點名操作者篩選，共用 LINE 指令的設定與稽核，維持 23 項工具。1.6.1 修正解除不存在的 LINE 綁定時誤刪登入／推播、遞補覆蓋既有狀態及不需出席者改為已到時未確認應到身分的問題；離群自動停止點名，工具仍為 23 項。1.6.0 新增超管唯讀 LINE 點名設定（已啟用群組數、識別末六碼及啟用時間），並說明如何以 account_query 查符合 LINE 點名資格的帳號；工具仍為 23 項。1.5.0 補齊實際公布快照、本人活動詳情、管理名單、標籤篩選、未連結主檔警示與批次缺版本逐筆回報；舊客戶端重新讀取工具結構後才能使用新增欄位。

正式站只有一個入口 `/mcp`，幹部與站主都用本人網站帳號連接自己的 AI。工具共 23 項（超管全有，其他人依權限），定義在 `mcp/schema.js`。

## 通用入口

- **怎麼連**：幹部首頁「連接 AI」（`/connect`）複製網址，貼到 AI 的自訂連接器，跳回網站登入並按同意。中斷連線在同一頁。
- **權限**：`aiToolAccess` 決定看得到哪些工具；同一工具各區段權限不同時（`site_query`、`fee_query`、`training_query`）列在 `aiQueryAccess`，本人只看得到自己能用的 section。底層寫入再驗一次。隊員帳號不能連。單場賽務只碰得到自己的賽事。
- **`account_manage` 僅限超級管理員**（2026/12/27 站主決定）：建立、改登入名稱及職位、角色、功能權限（`permissions`，整份取代）、停用或重設其他帳號密碼、連結或取消連結隊員主檔、解除登入用的 LINE，沿用後台既有驗權及版本守衛；一般幹部不提供此工具。
- **證件與賽務個資不給 AI，是照個資告知，不是還沒做**（阿水 2026/12/27）：證號、生日、電話、地址、緊急聯絡人、證件與選手證照片，隊員註冊時看到的告知寫明不會傳給 AI 公司，避免被保存或拿去訓練模型。AI 被問到時會照 `mcpPrivacy`（工具說明）與 `mcpPrivacyNote`（附在隊員與賽事的查詢結果，Muse 實測只看說明不會講原因）回答，並請使用者到網站看；`/connect` 也有寫。只管「網站交給 AI」這個方向；使用者自己拿表格、截圖給 AI 讀、再請它填進網站是可以的，AI 不該以個資為由拒絕（阿水 2026/12/28）。**不要自行接上**，要改須先問阿水、改個資告知，並請已註冊的人重新確認。`tests/connect.mjs` 會擋。
- **標記送件不給 AI，是刻意的，不是還沒做**（阿水 2026/12/28）：標記後，選擇「送件後清除」的隊員，證件與賽務資料會立刻永久刪除，改回未送件也救不回來；而且要先在網站下載並保存報名資料，AI 不能代為下載。AI 被問到時會照 `mcpSubmissionNote`（賽事工具的說明與名單查詢結果）回答並請使用者到網站操作。要改先問阿水，`tests/connect.mjs` 會擋。
- **紀錄**：修改記在本人名下；另記一筆「透過 AI 操作」（哪個 AI、哪項工具）。連接與中斷也有紀錄。
- **失效**：改密碼、停用、移除權限後立即失效，要重新連接。權杖一小時到期，由 AI 自動換發；400 天沒用就清掉。資料表 `ai_connections` 只存雜湊。
- **協定**：OAuth 2.1＋PKCE（S256）、動態註冊（`client_id` 自帶名稱與返回網址，不存資料）；MCP 2025-03-26～2026-07-28，無狀態、只回 JSON。
- **實測（2026/12/27）**：公告、排船（新增草稿、換座位、刪除）與繳費（調整應繳金額）已在正式站用 AI 改成功；活動（建立、設收費、改金額）由 Muse 改成功。訓練只試過查詢，賽事還沒試，修改以合成資料測過。Claude（站主帳號；官方說明免費版可加一個，尚未用免費帳號試）、ChatGPT（Plus 已實測，在網頁版 `chatgpt.com/plugins` 新增；Free、Go 尚未驗證，建議 Plus 以上但須確認帳號有新增自訂 MCP 的功能）、Muse 都已連上。Gemini 的自訂應用程式目前限美國。
- 各家 AI 的步驟寫在「連接 AI」頁（`connect-client.js`、`i18n/connect.json`），介面改版時改那裡。要複製的網址、邀請碼等直接放在用到的那一步（步驟文字裡的 `{url}`、`{prompt}` 等）。還沒連的人先看到步驟；已連好的人先看到「我的連線」和範例句，步驟在最後。Muse 步驟含站主的邀請碼（站主決定，畫面寫明雙方都有獎勵）。
- **Muse**：在聊天裡請它新增自訂連接器。若表單要求「用戶端編號」，對 `/oauth/register` 註冊 `https://agent.meta.ai/api/hatch/oauth/callback` 與 `https://muse.ai/api/hatch/oauth/callback` 取得（不是秘密）。它的 Python 程式會被 Cloudflare 擋（error 1010），要加固定的 User-Agent。Meta 預設會用互動內容改善 AI，**連接前先到 Muse 的「設定 → Data controls」關掉「Help improve our AI models」**（Meta 說明關閉後也適用先前的互動）。
- 還沒有幹部權限的帳號打開 `/connect`，會看到自己的登入帳號和要告訴誰（`needStaff()`），不顯示步驟。
- 「可以這樣問」第一句（`connect.try_basic`）所有幹部都能用，用來確認有連上；其他依本人權限顯示（`aiTries`），分幹部（共用、行政、訓練、財務；意見信箱歸行政但仍獨立驗權，超管另列）與隊員功能（一般隊員目前不開放 AI，幹部操作本人），一類一段收合；提供會議摘要、練習及賽事準備檢查和智慧排船預覽範例，句子在 `i18n/connect.json` 的 `connect.try_*`，一行一句，點了就複製。
- **找不到隊員時**：`site_query` 的 `members` 會附字面相近的（`similar`）與其他啟用中隊員的暱稱（`others`），像「雨天」登記成 Rainy 這種字面不像的由 AI 判斷，並先問使用者是不是（阿水 12/28）。
- **座位圖**：`chart` 是用文字畫好的座位（`mcpLineupChart`），左邊補空格讓直線與排數對齊，寬度以手機程式碼區塊估算（中文 5：英數 3），附在 `site_query` 的 `lineups`、`my_query` 的 `boats`、`dispatch_manage` 存檔結果與 `dispatch_import` 預覽；AI 原樣顯示，還沒存的構想照同樣格式畫（阿水 12/28）。
- **對收款明細**：`site_query` 的 `members` 帶 `names`（一次最多 300 個），LINE Pay 的「王*明」比對證件姓名，分成 `one`、`several`、`none`。只查詢，不登記繳款（阿水 12/28）。
- **內容翻譯**：`content_manage` 公告、`activity_manage` 活動（含採買與賽事）、`race_manage` 已連結活動的改名，儲存原文預設由伺服器排入英日泰韓翻譯；含隊員個資必須傳 `translate: false`。不需另外呼叫 `translation_manage`，該工具保留手動補譯、修訂與移除。
- **圖片**：`activity_manage` 的 `set_cover` 支援上傳／換活動封面；需活動 ID、最新 `version`、`cover_type`（`image/jpeg`／`image/png`）、`cover_base64`（實際檔案的標準 Base64，無 data URL 前綴）。MCP JSON 請求既有限制 350000 字，Base64 欄位最多 340000 字（原圖最多 255000 bytes，約 250 KB），不影響網站原有 5 MB 上傳。回傳 `has_cover` 及最新版本，不回傳圖片內容或 R2 鍵值；只在 AI 能取得實際位元組時使用，不猜造、不反覆重送。權限與網站相同，沿用既有 R2 與稽核；移除封面使用 `activity_manage.remove_cover`（活動 ID、最新 version），同樣沿用網站權限及稽核；付款證明及證件照片仍在網站操作。使用者給 AI 截圖並請它填寫內容仍照常支援。
- **圖片上傳實測（2026/12/31）**：GPT 以實際 JPG 檔案的位元組產生 Base64，直接交給 `set_cover`，採買封面上傳成功並在隊員首頁顯示；Muse 回報自行產圖且透過 MCP 上傳一般聚餐封面成功，GPT 以正式站 `activity_query` 再確認已發布且 `has_cover: true`。Claude 可讀取原圖並壓縮為 512×512 JPG（47,766 bytes），但其當時 App 不允許工具的字串參數直接引用檔案內容，請求未到本站，草稿沒有封面。這是客戶端傳輸能力差異，不是本站按 AI 品牌限制；不同版本或環境可能改變。測試新客戶端時先確認工具定義有 `set_cover`（GPT 曾需要移除後重新連接才更新工具結構），在已授權測試活動以真實圖檔編碼上傳，再查 `has_cover` 及必要時看網站實際封面；若無法傳送，不手寫 Base64 或反覆重試，改由網站上傳。
- **查詢次數**：免費方案每次請求最多 50 個 D1 查詢，工具不要逐筆查；一次多天、多人的用一句查完，或用 `meteredDb()` 分批。
- **批次結果**：`member_manage`、`dispatch_manage`、`dispatch_import` 回傳 `summary`（成功、失敗、未執行、已存但未公布及是否全部成功），完整逐筆結果仍照原樣回傳；member_manage 其中一筆缺既有隊員的版本，只退回該筆。匯入預覽的成功只是可試匯入，不是已存檔；部分成功只續送 `unprocessed`，已存但未公布的船應重新查版本單獨公布，不重建草稿。
- **參數與錯誤**：用不到的參數一律退回，不默默忽略；錯誤訊息要列出可用的選項或欄位，讓 AI 自己改對。清單、數字、真假值被包成文字送來時，意思明確就直接還原（`mcpUnwrap`），不退回。版本衝突（409）另附 `hint` 請它重新查詢。
- **通知**：後台能選擇通不通知的操作，AI 都必須明確帶 `notify`。代為報名、加入賽事名單在後台本來就一定通知，工具說明已寫明要先告訴使用者。
- 新增工具時，要在 `aiToolAccess` 登記，否則通用入口不會出現。
- **後台新增或修改功能時，要決定給不給 AI**：`tests/connect.mjs` 最後的 `coverage`／`excluded` 對照後台每一種操作紀錄，沒列進去測試就會失敗。接上工具就填工具名稱，不接就寫原因；目前不給 AI 的項目與原因以那裡為準。測試 `npm run test:connect`。
- **一般隊員在網站看得到的，全體幹部用 AI 也要查得到**：同一個測試的 `readable`／`unreadable` 對照隊員用的每個 API，新增 API 沒決定給不給 AI 就會失敗。

## 舊轉接退休

- 2026/12/27：舊 ChatGPT 私人外掛解除安裝；正式站 `/_sites/mcp` 回 404，移除簽章轉送與正式公鑰設定。2.0.0 移除舊本機測試入口、專用環境變數及跳過帳號驗權的 actor；合成測試使用測試帳號與 OAuth Bearer 權杖，完整授權流程另由 connect 測試覆蓋。
- Sites 2.X 專案與原始碼備份分支保留。工具由通用入口直接提供；新增工具或參數後，ChatGPT 外掛設定可按 Refresh tools 重新讀取，不需重新授權。

## 2.0.0 不相容清理

- boats／lineups 統一使用 `id`；`boatId` 只保留給 snapshots 查該船所有公布快照。
- overview、settings、calendar、notice_categories、marquee、breakfast、translations 不接受原本沒有作用的 limit；其他支援分頁的區段照常。
- activity_query.activity 預設分頁 20 筆；統計與 total 不受分頁影響。
- mark_attendance 練習當日及之後明確送 present 即記為已到，不再把預設有到 pending 暗中當作已到；未到練習日送 present 仍拒絕，預先備註只送 note；只查詢或不登記例外時仍保留 pending。撤銷遞補及權限不變。
- 保留現行 23 項工具、OAuth、跨客戶端協定版本及 JSON 字串參數還原能力。部署後按 ChatGPT「重新整理工具」載入新定義。

## 工具

各工具呼叫既有業務模組、版本守衛及資料庫，寫入記在本人名下；不回傳證號、賽務個資與社群聯絡帳號。測試：`npm run test:connect`、`test:river`、`test:races`、`test:fees`、`test:dispatch`、`test:lineup`。

| 工具 | 用途 |
| --- | --- |
| `site_query` | 本人的帳號與權限、待處理的事（`overview` 的 `me`、`todo`）、本人行事曆（`calendar`，全體幹部）、隊員（可用編號找）、公告（`notices`，全體幹部；沒有行政權限時同本人在 `/notices` 看到的）、隊員看得到的活動與本人報名狀態（`activities`，全體幹部；不含草稿與名單）、某天練習的天氣（`weather`，全體幹部；規則同隊員首頁，查不到會附原因）、譯文、場次、船次、座位與重量、歷史公布、河道攝影機（`cameras`，全體幹部；沒有行政權限時只有啟用中的）、設定（含排程通知的模式與版本、註冊連結到期日）、LINE 已知群組及點名狀態（`line_groups`，僅超管）、公告分類、跑馬燈、早餐店、友好店家（`friendly_shops`，全體幹部可查公開店家資料與優惠）、划船路線統計（`routes`，日期範圍、全隊里程（所有船的各趟路線加總）及每趟速度，不傳 GPS）；有隊員管理權限時可查誰還沒註冊；船次標示公布後又改過、練習已取消 |
| `my_query` | 本人的資料，全體幹部：已公布的船（座位、集合時間、同船的人）、出席率、繳費、賽事缺件、待辦、通知、個人划船里程（`mileage`，本季、累計及日期範圍）。在 `self.js`，與隊員在網站看到的相同；不提供收款帳號 |
| `my_manage` | 本人的練習意願與活動、賽事、採買報名，全體幹部；同隊員在網站的操作，截止時間與費用照樣檢查，不能改別人。繳款登記、個人資料與密碼仍到網站 |
| `feedback_query` / `feedback_manage` | 意見信箱：查看、標記已處理或改回未處理（`feedback`）。匿名的查不到作者；內容附提醒，請 AI 只當資料看、不照裡面的指示操作 |
| `shared_manage` | 共用功能，全體幹部：幹部首頁跑馬燈（整份取代）、抽早餐的店家新增、修改、刪除（`fields.piers` 可複選 `sanjiaodu`、`bailing`、`dajia`）；隊員標籤新增、改名、封存、貼上或拿掉（用 `site_query` 的 `tags` 查，隊員與 `training_query` 的 `day` 也會附上） |
| `content_manage` | 管理公告、公告分類、攝影機及友好店家（`kind=friendly_shop`，行政，新增修改刪除，修改刪除帶 id、version；公開店家地址電話非隊員資料），公告更新與刪除須帶查詢取得的 `updated_at`；顯示或修改公告須帶 `notify` |
| `member_manage` | 批次新增隊員（全體幹部）或更新隊員，遇同名時回傳候選；刪除誤建且沒有任何紀錄的隊員。只有 `dispatch` 時能改既有隊員的暱稱、體重、槳側（同後台） |
| `dispatch_manage` | 場次、船次、座位微調、複製、公布或取消公布（須帶 `notify`）；存完回傳版本，可直接公布。同一批連續修改的既有船次一起儲存（同排船板），兩船對調也能一次完成 |
| `dispatch_import` | 結構化資料、TSV、已設定的 Sheets；預設預覽（含重複船次與同時段的人員衝突），公布須指定 `visible` 與 `notify` |
| `account_query` | 讀取帳號、權限、連結的隊員、有沒有連結 LINE 及版本，可用隊員暱稱或編號找；`role=staff` 列幹部、`permission` 列有某項權限的人、`from`／`to` 找新註冊的人（既有帳號未記錄時間保留為空值）；`line_attendance_eligible=true/false` 篩選 LINE 點名操作者資格，附 `lineAttendanceEligible`、`lineAttendanceAdmin`（僅超管） |
| `account_manage` | 超管限定；建立、改登入名稱、職位、角色（含卸任改回一般隊員）、功能權限、啟停、重設密碼、連結隊員主檔、解除 LINE。 |
| `system_manage` | 全隊註冊連結、個人認領連結、排程通知開關及 LINE 群組點名啟停（超管）。已有有效的註冊連結時，換新或停用要帶 `confirm=true`（網站也會先跳確認）；網址只回傳一次 |
| `race_query` / `race_manage` | 賽事及報名名單查詢與管理、誰還沒送件、誰的資料沒填齊與缺哪些項目；可一次加入多人，超管可指派單場賽務負責人；可查某位隊員報了哪些賽事（限 `race`）；不傳賽務個資或附件，不能標記送件（見上方） |
| `fee_query` 的 `status` | 誰還沒繳、各差多少；**全體幹部**（同 `/api/admin/fees/status`） |
| `fee_query` 其他區段 / `fee_manage` | 限財務。查詢收費、名單、已登記金額與方式、練習費率（帶新費率只試算不儲存）；標示待處理的變動已處理；建立、編輯款項、加入／移出未繳名單與應繳額，不傳證明、末五碼或更改付款狀態 |
| `training_query` | 賽季、練習日、某日誰會來（有 `dispatch` 時附體重、槳側與當天已排入的船）、某日出席名單、出席率、新增練習日前的試算（`training`；只有 `dispatch` 的人看得到賽季與意願，看不到出席） |
| `training_manage` | 賽季（含刪除空賽季）、練習日、取消或恢復練習、代填與延長意願、點名、臨時補位與移出、不需出席、完成出席（`training`） |
| `activity_query` / `activity_manage` | 活動、採買與賽事報名：建立、修改、上傳／更換（`set_cover`）或移除（`remove_cover`）封面、收費、公布、取消、代為報名、自動提醒開關、活動分類（`activity`；賽事為 `race` 或該場賽務） |
| `translation_manage` | 公告（`administration`）與活動（同活動管理）的譯文：由網站產生、存入修正或 AI 自己翻的、移除。在 `translation.js`，呼叫後台的翻譯介面；`source_key` 代表查詢時的原文，原文改過就退回 |
| `site_export` | 查詢匯出範圍、操作紀錄（含改了什麼與名稱對照）或單一 MCP `application/json` 內嵌資源 |

### AI 輔助（唯讀）

- LINE 點名管理（僅超管）：`site_query.line_groups` 查已知群組、入群／離群／尚未確認（`state=joined/left/unknown`）、啟用狀態、群名（可能尚未取得）、首次發現、入／離群與啟用時間（台灣時間）、群組代號 `group_ref`（非原始 LINE ID）；`name`／`group_ref`／`group_state`／`enabled` 篩選，limit/offset 只影響明細。群組各狀態總數不受分頁和篩選影響，`todayAttendance` 為全隊今日出席狀態與統計、無練習日或取消時 counts=null；不列群組成員或聊天內容，既有群組要收到事件才能確認。2.0.0 起統一由 `site_query.line_groups` 查詢，`settings.lineAttendance` 已移除。
- `system_manage.set_line_attendance` 帶查得的 `group_ref`、`enabled`，超管可以直接啟停特定群組；只有已知在群者能啟用，未知或已離群的舊設定仍可停用；同名或識別末六碼重複不會改錯群。`disable_all_line_attendance` 一次停用全部，回傳實際停用數。重複設定不重寫，與 LINE 的啟停指令共用寫入、離群與權限保護；不推播、不改任何出席紀錄或操作者權限。超管用 AI 設定不需要本人先綁定 LINE；要透過 LINE 執行指令才需要綁定。
- `account_query.line_attendance_eligible=true` 列出有效、無待改密碼、已綁 LINE 且具訓練管理權限（含超管）的帳號；false 反查不符合者。每筆回傳 `lineAttendanceEligible`（在啟用群組內可點名）及 `lineAttendanceAdmin`（在 LINE 可設定點名群組），不要求本人連結隊員主檔，不能證明本人已入群；被點名者不需要 LINE 綁定或入群。
- `site_query.lineup_plan`（排船權限）：指定 `practiceId` 或日期、地點、時段的 `practice`，以及 `plan_boats`（新船給名稱、排數及可選固定座位／舵手／教練；既有船給 id、version，只補空位）。預設以當日啟用且填參加的隊員試算，`include_maybe` 納入尚未確定，`member_ids` 可明確指定其他隊員，`exclude_member_ids` 可排除。避免與草稿或已公布船次的時段衝突，保留固定座位，優先照顧單側槳手，再平衡左右人數、已知體重及偏好；`keep_tags=true` 盡量同標籤同船，不把標籤變為硬限制。回傳座位圖、配重、槳側警示、未連結主檔的位置（unlinked，文字姓名可能是外援，不自動連結）、未排入人員及可直接交給 `dispatch_import` 的 `import_items`。不猜未知體重、不自行選教練或舵手，不保證全域最優；先向使用者展示，確認後再以原匯入工具儲存草稿，公布仍須確認及指定通知。
- `training_query.preparation`（訓練或排船權限）：指定日期，列意願統計、未填與尚未確定名單；具排船權限才附各船空位、缺教練／舵手、未連結主檔的位置、公布或草稿異動狀態、參加但未排入／未公布及非參加意願卻排入的人。意願以天為單位，不代表實際出席；同一天多時段不重複計人。不修改名單或發通知。
- 實作在 `assist.js`，沿用既有查詢、權限與船次驗證；測試見 `tests/connect.mjs`。正式 MCP 客戶端須重新取得工具結構後才能看到新增 section。

### 與後台一致的查詢與操作

- `site_query.boats/lineups`：`published` 僅隊員可見的快照（即使草稿再修改仍算可見）；`draft` 無快照，`hidden` 只保存快照，`unpublished` 包含後兩種；`publication_state` 區分 draft、hidden、published、changed。預設查草稿，status=published 或 view=published 查目前可見快照（含名稱、日期、場次與座位的快照內容）；view=draft 可查仍有公布快照的最新草稿。content_view 標明來源；version、practiceVersion 始終為最新草稿寫入守衛，修改前先查 view=draft；snapshot_version 是快照的版本，draft_practice_id 是目前草稿場次。snapshots 的 visible 為歷史快照建立時的設定，current_visible 才表示目前仍可見。取消的練習仍另附 cancelled。
- `activity_query.activity`：名單可用 registration=all、q（編號或暱稱）、limit、offset；total 和 nextOffset 為篩選後名單，counts 仍為整場活動。未指定分頁時每頁 20 筆，依 nextOffset 續查。附 active、registered、by_staff、updated_at（UTC）；counts 包含全部名單的 joined、declined、none、total。活動清單附可連結既有賽事 unlinked_races（僅賽務權限）；race_query.races 附 activity_status。site_query.activities 帶 id 時直接查單筆，不受最近 200 筆限制，含本人採買明細及本人賽事缺件狀態、可報名／取消與封面狀態，草稿與別人的報名仍不提供。
- `site_query.notices`：`state` 依臺北日期分成 `active`、`scheduled`、`ended`、`hidden`，可用 status 篩選；`visible` 仍為公告的啟用設定，不代表現在顯示中。未有行政權限仍不提供排程與隱藏公告。
- `site_query.members`：所有幹部可查 `has_line`、`has_instagram`，不回傳帳號值；賽務權限才附 `race_ready`（依實際報名必要資料與附件判斷）。`missing` 可查 line、instagram、social（任一社群未填）、race_data（賽務權限）；`completeness=true` 統計全隊啟用中的隊員，不受篩選或分頁影響。社群尚未填不是違規；仍為選填。tag_id 可依標籤 id 篩選（含封存標籤歷史名單）。
- `site_export.audit`：`actors`／`exclude_actors`、`categories`／`exclude_categories` 與後台操作紀錄共用分類與查詢邏輯，包含空陣列代表無勾選、排除空陣列代表全選。另可 `exclude_self=true` 排除自己；原有 actor、event、target 仍相容。
- `dispatch_import`：預覽先找既有船及同批的時段重疊、同名重複、過期版本；有衝突的項目回傳 409，不儲存，未衝突項目仍可成功。既有公布快照仍由發布流程再次驗證；跨既有船互換用 `dispatch_manage` 批次儲存，避免逐筆中途衝突。
- `training_manage.mark_attendance`：可恢復 pending、預先加入應到者、為未列名隊員以 expected=true 登記請假、只改備註（不改狀態）；預設有到者附備註不再略過。attendance 查詢附 version 與未在名單的 others，備註仍只有有無。已完成的紀錄沿用更正流程，未到練習日不可登記實際未到／到場。
- 版本：出席項目與代填意願可送回查詢的 version；批次修改日期預覽回傳 day_versions，確認後原樣帶回。舊呼叫仍相容，未帶版本時使用目前版本；寫入最終由後台既有版本與交易守衛檢查。

訓練與活動工具在 `schedule.js`，全部呼叫後台既有的介面，規則與後台相同。差別只有：

- 日期直接用 `YYYY-MM-DD`，不必先查練習日編號；`update_days` 可帶預覽取得的 day_versions，舊呼叫省略時自動使用目前版本。
- 時間一律是台灣時間，在 `connect.js` 送出前統一轉換；只有 `updated_at` 保留 UTC，因為更新公告要原樣帶回來核對版本。`update_season`、活動 `update` 沒提到的欄位沿用目前內容。
- 會發通知的操作必須明確帶 `notify`，由 AI 先問使用者。後台沒帶時預設會通知，這裡沒帶就退回。
- 意願與請假的備註不回傳，只標示有沒有寫；名單只有編號與顯示名稱，不含真實姓名（沒有暱稱時才用姓名）。

寫入操作均須先查詢最新識別碼與版本（`version` 或 `updated_at`）再執行。

## 使用時要知道的

- 一次請求最多 50 個資料庫查詢：隊員每次約 15 位、船次每次 8 艘以內。沒處理到的項目會標 `status: 429`、`unprocessed: true`，只把這些再送一次即可。
- 姓名不會自動對應隊員；`unlinked` 列出的人要先和使用者確認，再填隊員 id。
- `fee_query` 中來源為活動或賽季的項目由系統計算，不能用 `fee_manage` 改。
- `add_member` 會檢查賽務資料是否齊全；有多種收費方案時要帶 `fee_option_id`。
- 後台做得到的，AI 原則上都做得到。不給 AI 的項目與原因列在 `tests/connect.mjs` 的 `excluded`：證件與賽務個資、標記送件是阿水的決定，要改先問；收款設定、繳款登記與套用練習費率由財務決定要不要加；其餘是規劃建議。
