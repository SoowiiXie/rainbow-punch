# 彩虹重擊｜功能分工

誰負責什麼、從哪裡改、改哪些要先找誰。只需要讀自己負責的那一段。提交、驗證與 migration 的規則在 [AGENTS.md](../AGENTS.md)。

| 負責人 | GitHub | 現有功能 | 未來功能 |
|---|---|---|---|
| [Tom](#tom繳費財務會計) | @chunyaocheng | 繳費 `modules/fees/` | 出納、財務、會計 |
| [陳龍](#陳龍訓練排船出席行事曆賽事) | @AlvinLiang0310 | 訓練與出席 `modules/training/`、排船 `modules/dispatch/`、賽事 `modules/races/`、行事曆 `modules/calendar/` | 固定船隊、比賽排船、賽季流程、主辦單位匯出格式 |
| [子賢](#子賢公告活動行政首頁前端設計) | @kyletseng9681-alt | 公告 `modules/notices/`、活動 `modules/activities/`、首頁 `modules/home/`、河道與天氣 `modules/river/`、操作紀錄 `modules/audit/`、業務匯出 `modules/export/`、網站美術與行政文件 | [裝備採購／團購](equipment-purchase-requirements.md)（協同 Tom）、招募、排房、會議紀錄 |
| [阿水](#阿水帳號隊員權限line通知與共用架構)（站主） | @SoowiiXie | 其餘全部：`auth/`、`mcp/`、`shared/`、`worker/`、`drizzle/`、`scripts/`、隊員、LINE Bot、通知、即時、翻譯機制、Grinder、抽早餐、友好店家（行政公關）、划船路線、意見信箱 | 跨模組整合 |

- 站主與站主直接授權的 AI（不限哪一家）保有全部功能的修改與直推權限。
- **GitHub 權限**：Tom、子賢有 Write；陳龍的邀請 2026/12/28 查詢仍未接受，在此之前他的部分由阿水代管。Write 是整庫權限，分工是協作約定；要確認陳龍是否已加入，看 GitHub 的 CODEOWNERS 檢查還有沒有把他列為 Unknown owner。
- `tzh1992` 可能協助前端，尚未指定負責模組。
- 未來功能名稱僅用於分工，不預建空資料夾或資料表。

## 直接改，還是先找人

**可以直接改並推 `main`**：自己的功能程式、測試、README 與規劃文件，以及自己功能所需的最小相依部分，例如：

- 在 `mcp/` 新增自己功能的工具。
- 新增自己功能的 API 路由，並在共用路由註冊。
- 在 `scripts/source-manifest.json` 登記自己功能的新檔案。

**先找相關負責人或站主**：

- 涉及其他功能的程式、資料或權限。
- 修改共用函式或既有介面契約（含既有 MCP 工具的參數與回傳），影響範圍依[相依表](module-map.md#跨模組相依)判斷。
- 影響全站權限、部署與建置程式。
- 需要新資料表：可以設計 SQL 並提出需求，編號與提交由站主或站主授權的 AI 處理。

共用畫面分兩種：樣式與文案（`shared/site.css`、頁尾與導覽的文字及圖示）子賢可直接改；函式、路由與參數（例如 `shared/page-shell.js` 的 `escapeHtml`）先協調。多語系的共用機制找阿水，各模組的 `i18n/<模組>.json` 由該模組負責人維護。

容易同時改到的檔案：`shared/admin-core.js`、`shared/admin-router.js`、`shared/page-shell.js`、`shared/site.css`、`scripts/source-manifest.json`。小批提交、推送前先同步，不要整檔重排格式。

## Tom：繳費、財務、會計

| 範圍 | 開發入口 | 資料表 | API |
|---|---|---|---|
| 隊員繳費與對帳 | [fees](../modules/fees/README.md) | `fee_items`、`fee_entries`、`fee_methods` | `/api/fees`、`/api/admin/fees/*` |
| 自動應收：活動方案、賽季練習費 | [fees「自動應收」](../modules/fees/README.md#自動應收7-100037) | `fee_activities`、`fee_activity_options`、`fee_seasons`、`fee_entry_changes` | `/api/admin/fees/seasons`、`/api/admin/activities/:id/fees`、`/charges` |
| 活動報名異動（讀取） | [activities「給財務」](../modules/activities/README.md) | `activity_registration_changes`（遞增 id 可當游標） | 伺服器函式 `activityRegistrationChanges()`、`activityRegistrationState()` |
| 出席計費（讀取） | [training](../modules/training/README.md) | `practice_attendance` | 伺服器函式 `trainingAttendanceForFinance()`，只回已完成的日期 |

- **共用函式**：`feeDue()`（唯一的待繳金額計算）、`feeSyncWrites()`（自動應收唯一寫入）、`seasonCharges()`（暫定公式）、`feeSummary()`（首頁）、`feeReminder()`（待辦）、`feeStatus()`（誰還沒繳，全體幹部可查）、`memberFees()`（網站與 AI）。
- **可直接修改**：`modules/fees/` 全部；新增 `treasury`、`finance`、`accounting` 模組；繳費截止提醒接 [排程通知](../modules/notifications/README.md#接入新的來源)。
- **先協調**：改 `feeDue()` 會同時影響首頁與 MCP；欠費時限制報名或填意願要改 activities／training（子賢、陳龍、阿水）；新資料表（阿水）；MCP `fee_*` 參數（阿水）。
- **已完成的基礎**：活動報名與練習意願自動建立應收，公式為 `min(參加意願日數 × 每日費率, 賽季上限)`。這是**暫定展示規則**，可以整套替換。
- **未完成**：正式費率、個別收費資格、退款、折抵、取消費、分次繳款、欠費限制、入帳確認、實際出席計費。未完成的當日出席不可作為計費依據。
- **裝備採購與團購**：第一版「採買」已完成，由子賢協同 Tom 決定應收、取消與退款，見 [需求](equipment-purchase-requirements.md)。
- **沿用的規則**：付款方式不設「現金」獨立選項，少見方式歸「其他」並填說明；本人更新證明時保留第一次的登記時間。
- **設計提醒**：不同賽季的隊員可能適用不同方案，建議用「隊員 × 賽季 × 收費方案」的關聯資料，不要寫進 `dispatch_members`，也不要和幹部權限混用。欠費限制須先與陳龍、子賢協調。

## 陳龍：訓練、排船、出席、行事曆、賽事

| 範圍 | 開發入口 | 資料表 | 隊員 API | 後台 API |
|---|---|---|---|---|
| 賽季、練習日、意願 | [training](../modules/training/README.md) | `seasons`、`practice_days`、`practice_intentions`、`practice_intention_exceptions` | `/api/me/training`、`/api/me/training/intentions` | `/api/admin/training/*` |
| 出席、出席率 | 同上（attendance.js、stats.js） | `practice_attendance`、`practice_days.attendance_*` | `/api/me/training/attendance`、`/stats` | `/api/admin/training/days/:id/attendance` |
| 排船與公布 | [dispatch](../modules/dispatch/README.md) | `dispatch_practices`、`dispatch_boats`、`dispatch_publications` | `/api/me/boats` | `/api/admin/dispatch/*` |
| 個人行事曆 | [calendar](../modules/calendar/README.md) | 無（即時彙整） | `/api/me/calendar` | — |
| 賽事名單、必要資料、送件狀態 | [races](../modules/races/README.md#報名前檢查與送件7-115) | `race_*` | `/api/me/races` | `/api/admin/races/*` |

- **參賽必要欄位與送件管理**歸這裡；隊員資料、登入與賽務個資的清除機制歸阿水。
- **成就系統**：可使用划船路線的里程，資料與找到船上隊員的方式見 [routes 的「給成就系統」](../modules/routes/README.md#給成就系統)。
- **共用函式**：`venueField()`（練習地點欄位，訓練與排船共用）、`practiceCandidates()`（排船候選）、`practiceBoatRoster()`（應到名單）、`markAttendance()`（網站與 LINE 點名共用寫入）、`memberTrainingDays()`、`memberPublications()`、`calendarProviders`、`saveRaceRoster()`（名單唯一寫入入口）。
- **可直接修改**：上列模組的畫面、文字、篩選、後台操作與測試；行事曆的顯示方式。
- **先協調**：`trainingAttendanceForFinance()` 的欄位與 `seasonFeeSync()` 的呼叫（Tom）；出席率公式與請假是否扣除（隊長）；同船可見範圍、`training`／`dispatch` 權限（阿水）；LINE 點名指令（阿水）；活動與賽事名單的連動（子賢、阿水）。
- **未完成**：賽季流程表、特殊計次課程、固定船隊（可先用[隊員標籤](../modules/members/README.md)標出同一船的人）、比賽排船與參賽資格、各賽事自訂必要文件與主辦單位格式匯出、中途入隊與請假扣除。沒有定案前不要寫成規則。

## 子賢：公告、活動、行政、首頁、前端設計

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
- **內容翻譯**：公告與活動的翻譯勾選、修正與隊員端顯示由子賢維護，見 [translation](../modules/translation/README.md)；模型、額度與資料表找阿水。
- **未完成**：Figma／正式視覺、招募、排房、會議紀錄。

## 阿水：帳號、隊員、權限、LINE、通知與共用架構

| 範圍 | 開發入口 | 資料表 | API |
|---|---|---|---|
| 登入、註冊、認領、權限 | [auth](../auth/README.md)、[權限](permissions.md) | `accounts`、`account_roles`、`sessions`、`account_line_logins`、`line_registrations`、`account_password_resets`、`login_limits` | `/api/session`、`/api/register`、`/api/admin/accounts/*` |
| 隊員主檔 | [members](../modules/members/README.md) | `dispatch_members`、`member_profiles`、`member_race_attachments`、`race_file_deletions`、`member_claim_links`、`member_tags`、`member_tag_links` | `/api/me`、`/api/me/race-data`、`/api/admin/member-profiles/*`、`/api/admin/member-tags` |
| LINE Bot | [line](../modules/line/README.md) | `site_settings` 的 `line.attendance_group:*` | `/line/webhook` |
| 通知、排程、推播、WebSocket | [notifications](../modules/notifications/README.md)、[realtime](../modules/realtime/README.md) | `notifications`、`push_subscriptions` | `/api/notifications`、`/api/push`、`/api/admin/schedule`、`/ws` |
| 隊內小工具 | [match](../modules/match/README.md)、[synastry](../modules/synastry/README.md)、[breakfast](../modules/breakfast/README.md)、[friendly-shops](../modules/friendly-shops/README.md)、[routes](../modules/routes/README.md)、[feedback](../modules/feedback/README.md) | `match_*`、`synastry_profiles`、`row_routes`、`feedback`、`site_settings` | `/api/match`、`/api/synastry`、`/api/breakfast`、`/api/routes`、`/api/feedback` |
| 共用、MCP、部署、備份 | [shared](../shared/README.md)、[mcp](../mcp/README.md)、[備份](backup-restore.md) | `site_settings`、`audit_log` | `/mcp`、`/connect` |

- **共用函式**：`requireMemberId()`、`requirePermission()`、`can()`、`commitChange()`、`notify()`、`realtimePublish()`、`scheduledNotices`、`reminderProviders`、`safeReturnPath()`。
- 其他人要新增權限代碼、資料表、排程來源以外的共用介面時由阿水協調；修改 `notify()`、session 或 `auth/access.js` 後一律跑 `npm test`。
- **未完成**：真實 LINE Login、Web Push 與群組點名的[實機驗收](phone-check.md)、正式網域、重複主檔合併。

## 其他檔案

| 檔案 | 負責 |
|---|---|
| `web/brand/` 隊徽與圖示及[說明](brand-assets.md)、`docs/images/` | 子賢；功能專屬圖片由該功能負責人 |
| `docs/assets/` | 依用途；LINE 圖文選單圖檔由阿水 |
| 根目錄 `README.md` | 子賢維護一般介紹；阿水統籌架構、授權與協作說明 |
