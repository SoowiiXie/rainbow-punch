# 彩虹重擊｜核心開發交接

更新：2026/12/27。這一頁只寫**現況、有效的決定與還沒做的事**，不需要先前的聊天紀錄。規則細節在各模組 README；以前的進度、階段紀錄與規劃在 [archive](archive/README.md)，平常不用讀。

## 從哪裡開始

1. [AGENTS.md](../AGENTS.md)：開工步驟、提交格式、驗證分級。
2. 本頁的「現況」「有效的決定」「待辦」，以及自己的[負責範圍](#負責人交接)。
3. 要改的模組 README（從[模組索引](module-map.md)找）。
4. 需要時再查：[系統架構](v2-architecture.md)、[ER 圖](v2-er-diagram.md)、[權限](permissions.md)、[備份還原](backup-restore.md)、[驗收清單](v2-acceptance-checklist.md)。

## 現況

| 項目 | 目前 |
|---|---|
| 版本 | 3.0.0＝幹部可以用 AI 操作隊務（阿水 12/27）；公告、排船、繳費、活動已在正式站用 AI 改成功。`v3.0.0` 已發布（12/27），之後的修改都在 `main`；2.X 以 `v2.5.0` 封存 |
| 三個站 | 正式站：Cloudflare，目前 3.0。1.0 展示站：公開，任何人可試。2.X ChatGPT Sites：私人備份，日後可能當測試站（UAT），不公開、不對外介紹 |
| 資料庫 | migration 到 0055，下一號 0056 |
| 部署 | 推 `main` 自動部署。Cloudflare 先跑 `npm test`，不過就不套 migration、不部署；GitHub Actions 只回報 |
| 註冊 | `invite`：要有全隊註冊連結或個人認領連結 |
| 個資告知 | `2026-12-28c`（正式版；12/28 加上意見信箱可由負責的幹部用 AI 查看、證件姓名持續保留、LINE ID 與 Instagram 全體幹部可看） |
| Grinder | 全隊開放。換告知版本時要同時加進 `matchPrivacyVersions`，否則自動退回指定帳號 |
| 正式站資料 | 仍以【模擬】資料為主，12/27 起真人陸續註冊；合成幹部（含四個展示帳號）12/27 已全部停用，合成隊員帳號仍啟用 |
| 自動通知 | 停用中，測試模式驗收後再決定 |

**時程**：1/5 前行政組首次會議（子賢出席，阿水可能缺席）→ 1/10 公測 → 1/17 發表會、導入真實資料 → 2 月中隊員大會。

**分工**：阿水是站主與最終決策者；功能負責人見下方。AI 不固定由哪一個負責，誰接手都從本頁開始。ChatGPT Sites、私人外掛與 ChatGPT 平台的工作只有 GPT 能做，其他 AI 遇到就記在待辦、先做別的。

## 有效的決定

已由阿水（或隊長）決定，不要重新詢問，也不要自行改變。

**原則**
- 志工維護的非營利隊務工具：不加付費服務、依賴、人工維護與企業級流程；不為架構重構正常的程式。
- 不自行加限制、次數、確認步驟，或讓模擬與真實資料表現不同的特例。
- 沒有明確指示，不執行 `cleanup`、`home-demo-clear`，不操作阿海（001）帳號。

**帳號與個資**
- **資訊原則（阿水）：賽務資料全體幹部看得到，一般隊員看不到；其他隊務資訊以公開為原則。** 例外已決定：船次只看自己那艘（隊長）、意願與出席只看自己的；誰還沒繳費全體幹部都有權限讀，但只有財務有介面，隊員完全看不到。有權限不代表要做介面：用不到的功能不必放進別人的選單，遇到適合展示的地方再大方展示。 賽務資料是證件姓名、證號、證件、照片、生日、電話、緊急聯絡人等；修改、刪除、匯出仍依權限。
- **證件與賽務個資不給 AI（阿水 12/27）**：證號、生日、電話、地址、緊急聯絡人、證件與選手證照片，個資告知寫明不傳給 AI 公司，避免被保存或拿去訓練。這是刻意的，不是還沒做；AI 會這樣回答幹部。只管「網站交給 AI」這個方向：幹部自己拿表格或截圖給 AI 讀、再請它填進網站（例如財務的繳費表）是可以的（阿水 12/28）。不要自行接上，要改先問阿水、改告知，並請已註冊的人重新確認。
- 個資告知的小修改不通知任何人；影響隊員的才在 `privacyUpdates` 加一筆，由首頁待辦說明改了什麼並直接連過去（阿水 12/28，做法見[個資告知](privacy-notice-draft.md)）。
- **證件姓名不會被清掉（阿水 12/28）**：財務對帳要用，本人與幹部都只能更正、不能清空，也不隨賽務資料清除；退隊要求刪除時另外處理。
- LINE Pay、銀行明細的「王*明」可以直接搜尋：繳費名單的搜尋框，或 AI 用 `site_query` 的 `members` 帶 `names` 一次比對整份表。只查詢，不登記繳款。
- 有人註冊時通知超級管理員，點通知直接打開那個帳號加權限（阿水 12/28）。
- 有疑問直接問阿水，不要列「待隊長確認」；他答不上來才會去問隊長。
- 註冊必填依隊長提供的清單：證件姓名、暱稱、國籍、生理性別、生日、聯絡電話；證號、地址、證件正反面註冊時選填、**報名賽事時必填**，外籍填居留證號碼；證件照片本人隨時可刪（LINE ID 後來由隊長改為選填）。
- 本隊只收成年人。
- 暱稱、槳側、體重全隊看得到。暱稱限中文、英文、數字與中間空格。
- 未續約保留帳號、主檔與歷史紀錄；賽務資料由本人選擇清除。通知與意見保留 365 天，測試通知 7 天。
- 意見信箱是唯一反映窗口，可匿名，由獨立權限 `feedback` 決定誰看，有權限的人也能用 AI 查看與標記（阿水 12/28）。為了匿名，`invocation_logs` 不要再打開。
- 密碼至少 8 字元，舊密碼不強制更換。登入維持 400 天，有在用就延長。
- 超管只留阿水，另有一個備用超管；舊的 `tom`、`kyle` 已停用，改用本人自己註冊的帳號（阿水 12/27）。網站搬到隊上的 Cloudflare，等以後負責整個系統的人想換再說，見[阿水不在時怎麼接手](takeover.md)。
- 幹部先自己註冊，再由阿水加權限（隊長已於 12/27 設為 `admin`＋全部 8 項）；AI 不建立或猜測帳號。賽務照片保留原檔。

**功能**
- 練習意願截止為練習前的週四中午 12:00（隊長）。
- LINE 點名在全隊公告群使用，只有教練（`training`）與超管的帳號能點；結果會顯示在群組，個資告知已寫明。
- 臨時補位：群組傳「阿水遞補」就算有出席，網站用「臨時參加」；不改意願，也還不收練習費（要不要收由 Tom 決定）。
- 幹部首頁跑馬燈：已完成，全體幹部都能編輯；日後財務需要再加「列出未繳名單」的勾選。
- 新增隊員放進共用，全體幹部都可以：偶爾來的人不註冊也能排船、報活動、收費；停用、匯入、刪除仍要隊員管理。LINE ID 與 Instagram 全體幹部可看（阿水 12/28）。
- 隊員標籤：幹部自由取名（例如今年同一船的人），只用來找人，不綁規則；全體幹部都能改，隊員看不到（阿水 12/28）。
- 出席：填參加或排上船就先算會到，未到、請假才扣；練習隔天中午自動完成；不用於參賽資格。
- 「季」只是一段日期，不連結比賽，沒有草稿狀態。隊員畫面寫「本季」，後台寫「賽季」。
- 收費活動報名就產生應收；改成免費或待定會清掉，改回收費依當時金額恢復。模擬活動對真人一樣計費。
- 公告：首頁五則、其餘在 `/notices`；新增時預設顯示並通知、不自動下架。
- 划船路線：不串 Strava、不限河道範圍，同一趟任何隊員都能取代。真實軌跡檔不得放進 Repository。
- 抽早餐名單寫在程式，不存資料庫。Grinder 限 18 歲以上，重看與退出不限次數。
- LINE Bot 已縮小範圍（阿水 12/27）：個人查詢與修改改到網站，群組點名一律保留，見 [line](../modules/line/README.md)。

**介面**
- 非隊務功能都在個人選單「小工具」，不放首頁或固定選單；日後的成就系統排在划船路線下面。
- 固定選單：總覽、繳費、活動、船次、行事曆；一般隊員的頁首不放「隊員專區」。語言標題寫死「語言 · Language」。
- 網站外面只有進站畫面。頁尾九個協作名稱同一行。App 名稱「Punch」，推播只寫類別，不上架商店。

**工程**
- 直推 `main`，不用分支保護與人工審核；不新增依賴、不鎖 Wrangler 版本。
- 備份沿用現有工具，不加例行維護，不承諾固定保留天數。自動 JSON 改為每週、含繳費文字資料、留 3 份（阿水 12/27）。
- README 版本表每個大階段一列，小版號就地更新；已發布的 Tag 不移動。

## 待辦

### 1/5 前

阿水已於 12/27 把全隊註冊連結與「連接 AI」說明發給幹部，幹部可以開始試用；註冊後由阿水加權限。真人資料會陸續進來，操作正式站前先確認對象是不是真人。

照[實機驗收單](phone-check.md)做，只有人能做，AI 不能代勞。

- 阿水：手機驗收、確認子賢帳號與權限。
- Tom：用註冊連結註冊自己的帳號，再由阿水加財務權限。子賢已註冊並加上行政、活動權限（12/27）。
- 阿水：備用超管第一次登入設定新密碼，封存後交給保管人。
- 子賢：會議用網站既有功能展示即可，要帶回的決定見驗收單最後一節。

### 1/10 公測前

- 指派真實幹部權限：屬於哪一組就給那一組的全部權限，意見信箱另外指定（阿水 12/27，[對照表](permissions.md#第-11-屆指派方式阿水-1227)）；意見信箱目前給隊長，另由子賢與公關暫代（阿水 12/27）；正式負責人加入後，兩人的一起拿掉。
- 用測試模式驗收自動通知，再決定是否啟用。
- 確認公測名單。
- 訓練與賽事的 AI 修改還沒在正式站試過（合成測試已通過），負責的幹部第一次用時順手確認結果。
- 陳龍接受 GitHub 邀請（12/27 仍未接受，訓練與賽事由阿水代管）。

### 1/17 導入真實資料前

- 備份、清除、導入照 [1/17 當天步驟](../scripts/synthetic/README.md#117-當天清除模擬資料--導入真實資料)做（12/27 已在本機預演）。只貼全隊註冊連結，不匯入名單（阿水 12/27 決定）。
- 阿水的主檔若仍有暫填值，報名真實賽事前先更新。
- 全隊註冊連結有效到 2027/1/26，不要按「換新」，舊連結會失效。

### 等人決定

| 事項 | 誰 |
|---|---|
| 發表版的做法（規劃建議）：1/15 起只修問題不加功能，1/16 全部測試通過後由阿水發布 `v3.1.0`，README 的 3.0 那一列就地更新連結，`v3.0.0` 不移動 | 阿水 |
| 財務用 AI 代登記繳款時，可不可以不附付款證明（AI 不能上傳檔案；目前 AI 不能登記繳款） | 由財務自己訂（阿水 12/27） |
| 隊徽英文字版、船隊照片、是否自動提醒未繳費 | 隊長 |
| 採買的混購、上限、取消與退款 | 子賢、Tom |
| 正式費率、退款、折抵、分次、欠費限制、是否改用實際出席計費 | Tom、隊長 |
| 賽季流程表、特殊計次、固定船隊、比賽排船與資格、請假是否扣除 | 陳龍、隊長 |
| 招募、排房、會議紀錄、正式視覺 | 子賢 |

### 可延後

母語校對；中性網域（會影響 LINE 登入、MCP 連接、已安裝的 App 與推播）；重複主檔合併；清理 `line_bindings`、`notices.audience`、`home_theme` 與舊賽事欄位表。

## 多語系（所有負責人）

網站介面已支援五個語言，之後新增的介面文字都要一起提供五個語言，做法見 [i18n.md](i18n.md)。語系選單與樣式由子賢維護，共用機制找阿水；英、日、泰、韓尚待母語者校對。

## 負責人交接

「可直接修改」指自己推 `main` 即可；「先協調」指先找右欄的人或阿水。共用規則見 [功能分工](module-ownership.md)。

### 陳龍：訓練、排船、出席、行事曆（以及賽事）

GitHub 帳號 `AlvinLiang0310`，阿水已發出邀請，2026/12/23 查證尚未取得 Write；在此之前由阿水代管。

| 範圍 | 開發入口 | 資料表 | 隊員 API | 後台 API |
|---|---|---|---|---|
| 賽季、練習日、意願 | [training](../modules/training/README.md) | `seasons`、`practice_days`、`practice_intentions`、`practice_intention_exceptions` | `/api/me/training`、`/api/me/training/intentions` | `/api/admin/training/*` |
| 出席、出席率 | 同上（attendance.js、stats.js） | `practice_attendance`、`practice_days.attendance_*` | `/api/me/training/attendance`、`/stats` | `/api/admin/training/days/:id/attendance` |
| 排船與公布 | [dispatch](../modules/dispatch/README.md) | `dispatch_practices`、`dispatch_boats`、`dispatch_publications` | `/api/me/boats` | `/api/admin/dispatch/*` |
| 個人行事曆 | [calendar](../modules/calendar/README.md) | 無（即時彙整） | `/api/me/calendar` | — |
| 賽事名單、必要資料、送件狀態 | [races](../modules/races/README.md#報名前檢查與送件7-115) | `race_*` | `/api/me/races` | `/api/admin/races/*` |

- **成就系統**：可使用划船路線的里程，資料與找到船上隊員的方式見 [routes 的「給成就系統」](../modules/routes/README.md#給成就系統)。
- **共用函式**：`practiceCandidates()`（排船候選）、`practiceBoatRoster()`（應到名單）、`markAttendance()`（網站與 LINE 點名共用寫入）、`memberTrainingDays()`、`memberPublications()`、`calendarProviders`、`saveRaceRoster()`（名單唯一寫入入口）。
- **可直接修改**：上列模組的畫面、文字、篩選、後台操作與測試；行事曆的顯示方式。
- **先協調**：`trainingAttendanceForFinance()` 的欄位與 `seasonFeeSync()` 的呼叫（Tom）；出席率公式與請假是否扣除（隊長）；同船可見範圍、`training`／`dispatch` 權限（阿水）；LINE 點名指令（阿水）；活動與賽事名單的連動（子賢、阿水）。
- **未完成**：賽季流程表、特殊計次課程、固定船隊、比賽排船與參賽資格、各賽事自訂必要文件與主辦單位格式匯出、中途入隊與請假扣除。沒有定案前不要寫成規則。

### Tom：繳費、財務、會計

| 範圍 | 開發入口 | 資料表 | API |
|---|---|---|---|
| 隊員繳費與對帳 | [fees](../modules/fees/README.md) | `fee_items`、`fee_entries`、`fee_methods` | `/api/fees`、`/api/admin/fees/*` |
| 自動應收：活動方案、賽季練習費 | [fees「自動應收」](../modules/fees/README.md#自動應收7-100037) | `fee_activities`、`fee_activity_options`、`fee_seasons`、`fee_entry_changes` | `/api/admin/fees/seasons`、`/api/admin/activities/:id/fees`、`/charges` |
| 活動報名異動（讀取） | [activities「給財務」](../modules/activities/README.md) | `activity_registration_changes`（遞增 id 可當游標） | 伺服器函式 `activityRegistrationChanges()`、`activityRegistrationState()` |
| 出席計費（讀取） | [training](../modules/training/README.md) | `practice_attendance` | 伺服器函式 `trainingAttendanceForFinance()`，只回已完成的日期 |

- **共用函式**：`feeDue()`（唯一的待繳金額計算）、`feeSyncWrites()`（自動應收唯一寫入）、`seasonCharges()`（暫定公式）、`feeSummary()`（首頁）、`feeReminder()`（待辦）、`memberFees()`（網站與 LINE）。
- **可直接修改**：`modules/fees/` 全部；新增 `treasury`、`finance`、`accounting` 模組；繳費截止提醒接 [排程通知](../modules/notifications/README.md#接入新的來源)。
- **先協調**：改 `feeDue()` 會同時影響首頁、LINE 與 MCP；欠費時限制報名或填意願要改 activities／training（子賢、陳龍、阿水）；新資料表（阿水）；MCP `fee_*` 參數（阿水、GPT）。
- **7-10 已完成的基礎**：活動報名與練習意願自動建立應收，公式為 `min(參加意願日數 × 每日費率, 賽季上限)`。這是**暫定展示規則**，可以整套替換。
- **未完成**：正式費率、個別收費資格、退款、折抵、取消費、分次繳款、欠費限制、入帳確認、實際出席計費。未完成的當日出席不可作為計費依據。
- **裝備採購與團購**：第一版「採買」已完成，由子賢協同 Tom 決定應收、取消與退款，見 [需求](equipment-purchase-requirements.md)。
- **沿用的規則**：付款方式不設「現金」獨立選項，少見方式歸「其他」並填說明；本人更新證明時保留第一次的登記時間。
- **設計提醒**：不同賽季的隊員可能適用不同方案，建議用「隊員 × 賽季 × 收費方案」的關聯資料，不要寫進 `dispatch_members`，也不要和幹部權限混用。欠費限制須先與陳龍、子賢協調。

### 子賢：公告、活動、行政、首頁、招募、前端設計

| 範圍 | 開發入口 | 資料表 | API |
|---|---|---|---|
| 公告與分類 | [notices](../modules/notices/README.md) | `notices`、`notice_categories` | `/api/notices`、`/api/admin/notices` |
| 一般活動 | [activities](../modules/activities/README.md) | `activities`、`activity_categories`、`activity_registrations`、`activity_registration_changes` | `/api/activities`、`/api/me/activities/:id/registration`、`/api/admin/activities/*` |
| 公開首頁、隊員首頁 | [home](../modules/home/README.md)（含「修改首頁介面」對照表） | 無 | `/api/me/home`、`/api/me/reminders` |
| 河道與天氣、操作紀錄、匯出 | [river](../modules/river/README.md)、[audit](../modules/audit/README.md)、[export](../modules/export/README.md) | `river_cameras`、`audit_log` | `/api/river`、`/api/admin/river`、`/api/admin/audit`、`/api/admin/export` |
| 樣式與導覽 | [shared](../shared/README.md) | — | — |

- **共用函式**：`visibleNotices(db, account)`（所有前台讀公告都用它）、`officialHome()`、`rpActivityCards`、`rpBoats`／`rpCalendar`／`rpAttendance` 的 `mount()`、`routes`（導覽與首頁卡片）。
- **可直接修改**：`shared/site.css`、`shared/layout.js` 的頁首與頁尾文字、首頁區塊順序與版面、活動卡片、公告畫面、`web/brand/`；套用新設計不需要動 API。
- **先協調**：`shared/page-shell.js` 的函式與 `viewer` 身分、`shared/navigation.js` 的登入切換、`escapeHtml`／`esc` 等共用函式（阿水）；收費方案與應收（Tom）；月曆、船次、出席率元件（陳龍）；活動報名狀態與賽事連動（陳龍、Tom）。
- **裝備採購與團購**：第一版已完成，暫定規則待確認，見 [需求](equipment-purchase-requirements.md)。
- **必須保留**：隊徽、AI 協作署名（頁尾，12/24 起只在進站畫面）、主畫面 App 的中性名稱與圖示。
- **內容翻譯**（7-12）：公告與活動的翻譯勾選、修正與隊員端顯示由子賢維護，見 [translation](../modules/translation/README.md)；模型、額度與資料表找阿水。
- **未完成**：Figma／正式視覺、招募、排房、會議紀錄。

### 阿水：帳號、隊員、權限、LINE、通知與共用架構

| 範圍 | 開發入口 | 資料表 | API |
|---|---|---|---|
| 登入、註冊、認領、權限 | [auth](../auth/README.md)、[權限](permissions.md) | `accounts`、`account_roles`、`sessions`、`account_line_logins`、`line_registrations`、`account_password_resets`、`login_limits` | `/api/session`、`/api/register`、`/api/admin/accounts/*` |
| 隊員主檔 | [members](../modules/members/README.md) | `dispatch_members`、`member_profiles`、`member_race_attachments`、`race_file_deletions`、`member_claim_links` | `/api/me`、`/api/me/race-data`、`/api/admin/member-profiles/*` |
| LINE Bot | [line](../modules/line/README.md) | `site_settings` 的 `line.attendance_group:*` | `/line/webhook` |
| 通知、排程、推播、WebSocket | [notifications](../modules/notifications/README.md)、[realtime](../modules/realtime/README.md) | `notifications`、`push_subscriptions` | `/api/notifications`、`/api/push`、`/api/admin/schedule`、`/ws` |
| 共用、MCP、部署、備份 | [shared](../shared/README.md)、[mcp](../mcp/README.md)、[備份](backup-restore.md) | `site_settings`、`audit_log` | `/mcp`、`/connect` |

- **共用函式**：`requireMemberId()`、`requirePermission()`、`can()`、`commitChange()`、`notify()`、`realtimePublish()`、`scheduledNotices`、`reminderProviders`、`safeReturnPath()`。
- 其他人要新增權限代碼、資料表、排程來源以外的共用介面時由阿水協調；修改 `notify()`、session 或 `auth/access.js` 後一律跑 `npm test`。
- **未完成**：真實 LINE Login／Web Push／群組驗收、個資告知定稿、證號保留期限、正式網域、重複主檔合併。

### 同時會改到的檔案

`shared/admin-core.js`、`shared/admin-router.js`、`shared/page-shell.js`、`shared/site.css`、`scripts/source-manifest.json`。小批提交、推送前先同步 `main`，不要整檔重排格式。

## MCP 與外掛契約

工具以 `mcp/schema.js` 為準。幹部與站主使用本人帳號走通用入口 `/mcp`，依本人權限（[說明](../mcp/README.md)）。2026/12/27 GPT 已確認 ChatGPT 幹部版唯讀查詢並解除舊外掛安裝；正式 Sites 轉接路徑已移除，2.X Sites 原始碼備份與 Google JSON 備份保留。工具參數直接由通用 MCP 提供，不需另同步 Sites 轉接。站主確認保留第 12 項 `account_manage`，僅限超管，沿用後台帳號管理驗權。

外掛說明要保留的注意事項：

- 隊員每次 15 位、船次每次 8 艘以內；回傳 `unprocessed: true` 的項目再送一次即可。
- 姓名不會自動對應隊員；`unlinked` 列出的人要先和站主確認再填 id。
- `fee_query` 中來源為活動或賽季的項目由系統計算，不能用 `fee_manage` 改。
- `add_member` 會檢查賽務資料是否齊全；多種收費方案時要帶 `fee_option_id`。
- 後台做得到的，AI 原則上都做得到（12/27 逐項對照補齊；註冊與認領連結、自動通知開關限超管，阿水 12/28 決定開放）。還不給 AI 的（證件與賽務個資、標記送件是阿水的決定，不要接上，要改先問；其餘是規劃建議）：標記送件（會永久清除個資，且要先在網站下載報名資料）、證件與賽務個資、清除資料、試算表來源（設定一次就好）。收款設定、繳款登記與套用練習費率由財務自己決定要不要加。完整清單與原因在 `tests/connect.mjs` 的 `excluded`。

與 1.0 的逐項差異見 [舊交接](archive/v2-handoff-2026-12.md#sitesmcp外掛待同步gpt)。
