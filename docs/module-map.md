# 彩虹重擊｜功能模組與 AI 接手索引

先讀 [系統架構與接手指南](v2-architecture.md) 了解整體，再由下表找到負責的模組。驗收狀態見 [驗收清單](v2-acceptance-checklist.md)。

> 第七階段（7-1～7-13）核心開發已完成（2026/12/23）。接手入口與四位負責人的交接見 [2.0 核心開發交接](v2-handoff.md)，完整資料表關聯見 [ER 圖](v2-er-diagram.md)。正式站合成幹部與展示帳號的啟停狀態以交接文件最新進度為準，不在此寫死；教練／舵手長可組合 training + dispatch，不自動取得 race。

## 從哪裡開始

| 功能 | 接手文件 | 網站／介面 | 測試 |
|---|---|---|---|
| 首頁 | [home](../modules/home/README.md) | /、/official、/home | tests/home.mjs、tests/site.mjs、tests/portal.mjs |
| 公告 | [notices](../modules/notices/README.md) | /home、/notices、/central | tests/portal.mjs、tests/home.mjs、tests/site.mjs、tests/river.mjs |
| 賽季、練習意願、出席與出席率 | [training](../modules/training/README.md) | /training、/attendance、/central | tests/training.mjs、tests/attendance.mjs、tests/attendance-stats.mjs |
| 個人行事曆 | [calendar](../modules/calendar/README.md) | /calendar | tests/calendar.mjs |
| 活動與報名 | [activities](../modules/activities/README.md) | /activities、/central | tests/activities.mjs |
| 排船 | [dispatch](../modules/dispatch/README.md) | /dispatch、/central | tests/dispatch.mjs、tests/lineup.mjs |
| 隊員主檔及照片 | [members](../modules/members/README.md) | /members、/register、/claim、/central | tests/members.mjs、tests/race-data.mjs、tests/races.mjs、tests/dispatch.mjs |
| 賽事及補件 | [races](../modules/races/README.md) | /central、/race-entry | tests/races.mjs、tests/race-data.mjs、tests/portal.mjs |
| 內容翻譯 | [translation](../modules/translation/README.md) | /central（公告、活動）、/official、/home、/activities | tests/translation.mjs |
| 財務／隊員繳費 | [fees](../modules/fees/README.md) | /fees、/central | tests/fees.mjs、tests/billing.mjs |
| 河道及天氣 | [river](../modules/river/README.md) | /river、/central | tests/river.mjs、tests/river-weather.mjs |
| LINE Bot | [line](../modules/line/README.md) | /line/webhook | tests/line.mjs、tests/line-training.mjs |
| 登入、帳號與權限 | [auth](../auth/README.md) | /central、/api/session、/line/login、/reset-password | tests/portal.mjs、tests/permissions.mjs、tests/accounts.mjs、tests/line-login.mjs、tests/river.mjs、tests/site.mjs |
| 站內通知、排程通知、背景推播與 PWA | [notifications](../modules/notifications/README.md) | 全站頁首鈴鐺、/api/notifications、/api/push、/sw.js、/manifest.webmanifest、/central（自動通知） | tests/notifications.mjs、tests/push.mjs、tests/schedule.mjs |
| 即時事件 WebSocket | [realtime](../modules/realtime/README.md) | /ws | tests/notifications.mjs |
| 稽核 | [audit](../modules/audit/README.md) | /central | tests/river.mjs |
| 配對 Grinder | [match](../modules/match/README.md) | /match、/api/match | tests/match.mjs |
| 划船路線 | [routes](../modules/routes/README.md) | /routes、/api/routes | tests/routes.mjs、tests/routes-view.mjs |
| 意見信箱 | [feedback](../modules/feedback/README.md) | /feedback、/api/feedback、/central | tests/feedback.mjs |
| 抽早餐 | [breakfast](../modules/breakfast/README.md) | /breakfast、個人選單、LINE「抽早餐」 | tests/breakfast.mjs、tests/line.mjs |
| 既有業務匯出 | [export](../modules/export/README.md) | /api/admin/export | tests/connect.mjs、tests/river.mjs、tests/races.mjs、tests/fees.mjs |
| MCP | [mcp](../mcp/README.md)（訓練與活動工具在 `mcp/schedule.js`） | /connect、/mcp | tests/connect.mjs、tests/river.mjs、tests/races.mjs、tests/fees.mjs |
| 共用 UI、導覽、路由與基礎工具 | [shared](../shared/README.md) | 全站 | npm run validate、tests/site.mjs、tests/beta-data.mjs |
| 多語系介面 | [i18n](i18n.md) | 全站、/language、/i18n/* | tests/i18n.mjs |
| 跨模組整合、併發與負載 | [7-13 審查](archive/v2-stage7-13-review.md) | — | tests/integration.mjs、tests/scale.mjs、tests/load.mjs；靜態檢查 tests/form-fields.mjs、tests/bundle-names.mjs |
| 資料表 ER 圖 | [ER 圖](v2-er-diagram.md)（由 `scripts/schema/er-diagram.mjs` 產生） | 指令列 | npm run test:schema |
| 完整備份及還原 | [備份文件](backup-restore.md) | 指令列 | node scripts/backup/test-backup.mjs（隔離本機 D1/R2） |
| 每週自動 JSON 備份 | [scripts/backup](../scripts/backup/README.md) | 獨立 Worker | tests/business-backup.mjs |
| 公測合成資料 | [scripts/synthetic](../scripts/synthetic/README.md) | 指令列 | tests/beta-data.mjs、tests/home-demo.mjs、tests/cleanup.mjs |

## 架構與分工

- 功能負責人、直接推送 main 及共用檔案協作，見 [功能負責人與直推規範](module-ownership.md)。

- 模組化單體：仍是單一 Cloudflare Worker、原有 D1、私人 R2。
- `modules/<功能>/` 集中伺服器、頁面、後台表單及操作；`auth/`、`mcp/` 和 `shared/` 是跨功能共用範圍。
- `worker/index.js` 仍是 HTTP、通用 MCP 與 Worker fetch 入口；`shared/page-router.js` 及 `shared/admin-router.js` 保留共用路由。新增介面時可能需協調這些檔。
- `scripts/source-manifest.json` 定義後端與前端組裝順序。維持現有串接式建置，並非各檔獨立 ES module；同一 bundle 的共用函式／常數不可重複命名。新增 JS 檔須放入相應 manifest 清單；不要直接修改生成的 dist。
- 正式部署：Workers Builds 先執行 `WORKERS_CI=0 npm test`，通過才執行遠端 migration 與部署；GitHub Actions 回報獨立，不限制直推。見 [系統架構](v2-architecture.md#migration-與部署)。
- `scripts/backup/` 為站主私人完整備份與還原工具，以及每週自動 JSON 的獨立 Worker（都不進建置結果），見 [備份工具](../scripts/backup/README.md)。展示版建置在分支 `demo/sites-port`，不併入 main。
- `web/app/` 為加入主畫面與系統通知用的中性圖示，不得放入隊名、彩虹或吉祥物。
- `web/brand/` 為隊徽與載入圖示，不在 MIT 授權範圍；只能放 PNG、SVG、WebP，建置會掃描整個資料夾，放入 README.md 等其他格式會使建置失敗，素材說明見 [brand-assets.md](brand-assets.md)。`shared/site.css` 為全站共用 CSS。公開靜態資源 URL 如 /admin.js、/fees.js、/site.css 不變。
- `drizzle/` 仍集中保存依序執行的 DDL；不得將已部署 migration 移入模組或改號。新增 migration 由站主統一處理，見 [功能負責人與直推規範](module-ownership.md)。資料表與 R2 跨功能關聯見各模組說明。

## 跨模組相依

只列跨模組使用的資料表、函式與 API，不列內部函式。新增或移除跨模組使用時更新此表。

| 修改的模組 | 被其他模組使用的部分 | 可能受影響 | 建議測試 |
|---|---|---|---|
| 隊員 members | `markRaceDataClear()`、`settleRaceData()`（送件與取消報名時由 races、activities 呼叫）、`runRaceDataClears()`（排程）；`dispatch_members`（各功能的隊員鍵，`accounts.member_id` 亦指向此表）、`member_profiles`、`member_race_attachments`、`modules/members/attachments.js`、`dispatchMemberColumns`、`selfView()`／`writeSelf()`（本人資料讀寫，網站與 LINE Bot 共用）、`memberPage()`／`memberViews`（`/home`、`/members`、`/race-entry`、`/register`、`/reset-password` 共用 client.js） | 排船、賽事、繳費（直接查詢 `dispatch_members`）、LINE、MCP | test:dispatch、test:races、test:fees、test:line |
| 繳費 fees | `fee_items`、`fee_entries`、`fee_methods`；自動應收 `activityFeeSync()`（活動、賽事名單）、`seasonFeeSync()`（練習意願、練習日取消）、`activityFeeChoice()`、`activityFeeColumn`、`memberSeasonFees()`；`memberFees()`、`feeOwed()` 供隊員首頁與 LINE Bot，MCP `fee_query`／`fee_manage`；`feeReminder()`、`feeSummary()` 供隊員首頁 | 活動、賽事、訓練、LINE、MCP、首頁提醒 | test:billing、test:fees、test:line、test:river、test:portal |
| 排船 dispatch | `dispatch_practices`、`dispatch_boats`、發布快照；`practiceBoatRoster()` 另供划船路線對應船次；`memberPublications()`（LINE）、`memberBoatEvents()`（行事曆）、`publishedBoatMembers()`（練習取消通知）、`practiceBoatRoster()`（7-5）、前端 `window.rpBoats.mount()`；使用 training 的 `practiceCandidates()` | LINE、MCP、匯出、行事曆、訓練、7-5 出席、隊員首頁 | test:lineup、test:dispatch、test:line、test:river |
| 訓練 training | `seasons`、`practice_days`、`practice_intentions`；`currentAttendanceSeason()`、`attendanceSeasons()` 供划船路線的本季公里數；`trainingReminder()` 供待辦提醒；`memberTrainingDays()` 供行事曆；`practiceCandidates()` 供排船板；出席 `practice_attendance` 與 `attendanceRecords()`、出席率 `memberSeasonAttendance()` 與前端 `window.rpAttendance.mount()`（7-7）、`trainingAttendanceForFinance()`（財務）、`markAttendance()`（7-8）；使用 dispatch 的 `practiceBoatRoster()`；有意願紀錄的隊員主檔不能刪除（檢查在 dispatch 的刪除動作） | 首頁提醒、LINE「我的提醒」、隊員刪除 | test:training、test:attendance、test:attendance-stats、test:portal、test:beta-data |
| 活動 activities | `activities`、`activity_registrations`；`saveRegistrations()`、`activityRow()`（賽事名單使用）；`activityRegistrationChanges()`、`activityRegistrationState()`（財務）供財務對帳；報名時呼叫 fees 的 `activityFeeSync()`；`memberActivityEvents()` 供行事曆；使用 races 的 `saveRaceRoster()`、`memberRaceFields()` | 賽事、隊員刪除、MCP race_manage | test:activities、test:races、test:notifications |
| 個人行事曆 calendar | `calendarProviders`（新增來源）、`calendarExport()`（活動詳情使用）、前端 `window.rpCalendar.mount()`；沒有資料表。使用 training 的 `memberTrainingDays()` 與意願 API、activities 的 `memberActivityEvents()` | 活動、排船、隊員首頁 | test:calendar、test:activities |
| LINE Bot line | `lineAvatarUrl()`（LINE Login 使用）；`line_bindings` 為停用的舊紀錄，僅隊員後台可檢視與移除。Bot 依賴各模組的共用函式：7-8 起另使用 home `nextPractice()`、training `memberTrainingDays()`／`memberSeasonAttendance()`／`markAttendance()`、activities `memberActivities()`、calendar `calendarEntries()`；群組點名設定在 `site_settings` 的 `line.attendance_group:*` | 登入、訓練 | test:line、test:line-training、test:line-login |
| 賽事 races | `requireRaceReady()`、`raceReadyMembers`（參賽必要資料，activities 報名時使用）、`hasPendingRace()`（待送件，members 清除時使用）；`race_events`、`race_entries`、`race_officers`、`race_links`；名單只能用 `saveRaceRoster()` 寫入；`ownRaces()`／`raceReminder()` 供隊員首頁與 LINE Bot；`raceLinkOf()` 供註冊流程 | 活動、隊員、MCP、首頁提醒、登入、LINE | test:races、test:activities、test:portal、test:line |
| 內容翻譯 translation | `withTranslations()`（公告、活動、首頁的網站讀取）、`translationCard()`／`generateTranslations()`（後台）、`window.rpTranslation`（前台）、`runTranslations()`（排程）；使用 activities 的 `activityRow()`、`requireActivityAccess()`；wrangler.jsonc 的 `AI` 綁定 | 公告、活動、隊員首頁、公開首頁 | test:translation |
| 公告 notices | `notices`、`notice_categories`、`visibleNotices(db, account)`（`modules/notices/public.js`；省略 account 即只回公開公告） | 首頁、隊員首頁、LINE、MCP、匯出 | test:portal、test:river、test:site、test:line |
| 多語系 `i18n/`、`shared/i18n*.js` | `t()`、`msg()`、`msgDate()`、`translator()`、`punct`、`i18nDate()` 等；`errorResponse()`（錯誤的 `error`、`code`、`message`）；`i18n/common.json` | 全部模組、LINE 與 MCP 的錯誤文字（須維持繁體中文） | test:i18n，改共用函式時 `npm test` |
| 隊員首頁 home | `selfReminders()`、`reminderProviders`（`modules/home/reminders.js`）；`homeSummary()` 使用 fees `feeSummary()`、activities `memberActivities()` 與 `rpActivityCards`、training `memberTrainingDays()`、dispatch `memberPublications()`、notices `visibleNotices()`、river `riverForecastPlace()`，以及三個前端元件 | 訓練、繳費、賽事、LINE Bot「我的提醒」 | test:home、test:portal、test:line |
| 河道 river | `river_cameras`、`cameraList()`、`riverWeatherLocations`、`riverWeatherConditions`、`riverForecastPlace()`、`riverDayForecast()` | LINE（天氣）、隊員首頁、MCP、匯出 | test:river、test:river-weather、test:line、test:home |
| 站內通知 notifications | `notify(env, …)`、`notifyMany()`（同一次操作有多則不同內容，目前由排船使用）（目前由賽事、繳費、訓練、活動、排船呼叫）、`permissionAccounts()`、`staffAccounts()`、`activeMemberAccounts()`、`scheduledNotices`（排程來源，目前有訓練與活動）、`pushToAccount()`（由 realtime 呼叫）、`pushRemoveSession()`（登出）、`notifications` 與 `push_subscriptions` 資料表 | 賽事、繳費、即時事件、登出、全站頁首 | test:notifications、test:push、test:schedule、test:load |
| 即時事件 realtime | `realtimePublish()`、`realtimeRecheck()`、`background()`；前端事件 `rp:realtime`、`rp:session`；wrangler.jsonc 的 `REALTIME` 綁定 | 通知、登入（登出、改密碼、帳號管理）、日後排船與公告 | test:notifications |
| 登入與權限 auth | `auth/access.js` 身分與功能權限判斷（全部後台 API，見 [權限說明](permissions.md)）、`auth/registration.js`（使用 members 的 self.js、claims.js）、`accounts.member_id`、`account_roles`、`accounts`、`sessions`、`account_line_logins`、`shared/actor.js`、`worker/index.js` 驗權 | 全部後台功能、MCP | `npm test` |
| 共用介面 shared | `shared/time.js`（台灣日期時間）、`shared/query-budget.js` 的 `meteredDb()` 與前端 `apiBatch()`（批次不超過免費方案查詢上限，排船、隊員匯入與 MCP 使用）、`shared/categories.js` 與 `category-admin.js`（公告、活動分類）、`shared/return-path.js`（登入返回頁白名單，新增可返回的頁面時更新）、`shared/page-shell.js`（`routes` 導覽與卡片、`viewerOf()`、`viewerAttribute()`）、`layout.js`、`navigation.js`（`rp:viewer`）、`site.css`、`admin-router.js` | 全站 | 樣式與文案：build、validate；函式或介面：`npm test` |
| 配對 match | `match_profiles`、`match_swipes`、`match_pairs`、`match_photos` 等資料表；使用 members 的隊員主檔（暱稱、槳側、體重）、notifications 的 `notify()`、`flushMatchPhotos()`（排程）；個資告知版本與註冊模式連動（wrangler.jsonc） | 隊員、通知、註冊 | test:match、test:notifications |
| 划船路線 routes | `row_routes`；使用 dispatch 的 `practiceBoatRoster()` 對應船次、training 的 `currentAttendanceSeason()` 算本季公里數；取代同趟軌跡的規則見 routes README | 排船、訓練 | test:routes、test:routes-view、test:dispatch、test:training |
| 意見信箱 feedback | `feedback` 資料表；使用 notifications 的 `notify()` 與 `permissionAccounts()` 即時通知具 `feedback` 權限者；匿名設計與 `invocation_logs: false` 連動，改通知或記錄設定前先讀 feedback README | 通知、權限 | test:feedback、test:notifications |
| 抽早餐 breakfast | `places.js` 的 `drawBreakfast()` 供 LINE Bot「抽早餐」共用；不查資料庫、不記錄 | LINE | test:breakfast、test:line |
| Migration drizzle | 所有引用相關資料表的功能 | 見上表 | `npm test` |

此表由站主統籌（`module-map.md` 屬站主管理）。功能負責人發現相依變更時，通知站主更新，或經站主授權後與功能程式同批修改。此表依各模組 README 與程式引用整理，若發現遺漏請回報。

## AI 修改流程

先讀 AGENTS.md、同步 main，再讀此索引與對應 README。只改負責模組及必要共用點，涉及其他模組、MCP、資料庫或頁面路由時先查相依。測試會載入 dist，須先執行 npm run build；npm run validate 會檢查生成 Worker 與前端 JS 語法；`npm test` 一次建置、驗證並執行全部測試。推送前驗證依修改類型分級，見 AGENTS.md。瀏覽器驗收由站主操作。會議結論與待辦仍以現行 docs/ 中的業務規劃及站主指示為準。

舊規劃、會議紀錄、歷史 commit 若提到 worker/races.js 等舊路徑，請以本索引與各模組 README 的新位置為準。授權與分支策略依 AGENTS.md 及 module-ownership.md；資料夾分工不是 GitHub 技術層級的寫入限制。
