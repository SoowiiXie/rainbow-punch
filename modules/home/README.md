# 首頁

- **進站畫面**（`officialHome()` 的 `.landing`）：手機佔滿第一個畫面，入口在下方，寬螢幕在右下。背景 `web/brand/landing.svg`、`web/brand/landing-night.svg` 是自製日夜示意圖；2027 年 1 月改用加了煙火與水面倒影的 `landing-2027.svg`、`landing-night-2027.svg`（原圖不動，撤下時把 `shared/site.css`、`shared/dark-fixes.css`、`shared/navigation.js` 的檔名改回，改龍舟本體要兩套一起改）；2027 元旦使用共用單排透明煙火數字 `web/brand/new-year-2027-firework-single.webp`（`.landing-seasonal`，在標題右側），節慶結束可移除圖層並讓 `.landing-title` 恢復單欄；換成船隊照片時改 `shared/site.css` 的 `.landing` 兩處檔名，深色漸層要保留，字才看得清楚。沒登入只有一個主要入口，「幹部後台」登入後才出現；登入後不需要每次選身分。
- **隊員固定選單**（`shared/layout.js` 的 `memberBar()`）：總覽、繳費、活動、船次、行事曆（2026/12/26 阿水決定，照總覽由上到下）。第一格就是 `/home`，叫「總覽」以免和公開首頁混淆（2026/12/27）。固定選單有的頁面不放「回總覽」；頁首的「隊員專區／幹部後台」切換只有幹部看得到。手機在下方，寬螢幕在頁首下；後台沒有。貼在畫面底部的元件要用 `var(--bar,0px)` 避開。個人選單不重複列固定選單已有的頁面（所有寬度，後台沒有固定選單時仍列出）；語言在個人選單下方、登出之前；首頁不再放「其他功能」區，入口都在個人選單（2026/12/26）。非隊務功能（河道監控、LINE Bot、Ginder、抽早餐、划船路線）收在個人選單「小工具」，隊長沒提的功能不要放回首頁；未來成就系統也放小工具、排划船路線下方（2026/12/26）。
- **配色**（`shared/site.css` 最上方）：前後台共用深藍；前台暖白配黃，後台淡紫灰配紫。狀態色兩邊相同。
- public.js：公開首頁 `officialHome()`，**只有進站畫面**：不放公告與隊務服務（2026/12/24 隊長與阿水決定，避免隊員誤以為公告都在外面）。外面只留登入、河道監控、語言與 Instagram。「公開公告」仍會出現在隊員首頁與 LINE Bot。LINE Bot 入口在登入後的個人選單。之後要招募，在 `.landing-entry` 加一顆按鈕。
- 入口 /、/official、/home；共用導覽、連結配置在 shared/page-shell.js、shared/layout.js；樣式 shared/site.css，素材 web/brand/（[說明](../../docs/brand-assets.md)）。修改頁尾也在 shared/layout.js。
- 公告由 modules/notices/ 提供，依登入身分篩選；小視窗是 view.js 的 `rpNotices.open()`。
- 競選主題（`/campaign`、首頁切換、後台「首頁主題」、MCP `theme_manage`）已於 7-9 移除，`/campaign` 回 404。資料庫的 `site_settings.home_theme` 與 `notices.audience` 只保留歷史資料，程式不再依它切換畫面。
- 測試 npm run test:site、npm run test:portal。

## 隊員首頁 `/home`

- 摘要卡下方可顯示未開啟推播的精簡提醒，由通知模組確認本裝置狀態，提供開啟及不再提醒；詳見 [notifications](../notifications/README.md)。

登入後的隊員入口。登入、註冊畫面由 `modules/members/client.js` 處理，登入後呼叫 `window.rpHome.mount(元素)`。

| 區塊 | 資料來源 | 規則 |
|---|---|---|
| 下一次練習 | `nextPractice()` | 已公布的本人船次與填「參加」的練習日取較早者；有船顯示時間，否則「時間待公布」；都沒有時提示可填幾日。不計草稿、已取消、當天已結束的船 |
| 天氣與河道監控入口 | [river](../river/README.md) 的 `riverPlaces()`、`riverDayForecast()` | 日期在預報範圍（含今天共 16 天）且地點對得上監控地點才顯示；有船看練習時段，否則看全天。首頁不載入攝影機。只顯示天氣、溫度與降雨，右側「現場」按鈕進河道監控，並開下一次練習地點的分頁（不限 16 天；沒有下一次練習或地點對不上時開第一頁）。Open-Meteo 授權要求在天氣旁附來源連結，**不能拿掉** |
| 待確認賽事 | `memberActivities()` | 開放報名中且本人未回覆。已報名但缺資料屬於待辦提醒，兩者分開 |
| 未繳費用 | fees 的 `feeSummary()` | 使用 `feeDue()`，含活動與練習費的自動應收，首頁不自行計算；點擊進入 `/fees` 明細 |
| 待辦提醒 | reminders.js 的 `selfReminders()` | 每種一行，沒有待辦就不顯示。未繳費用已在摘要小卡，不重複列。點「練習意願待填」以月曆的小視窗逐日填（`rp:answer` 事件），不換頁 |
| 活動與繳費（圖卡） | `memberActivities()`、fees 的 `memberDues()` | 要參加或要繳的都在這裡，最多八張：幹部指定而本人未登記的應繳款項（例如隊費）與活動交錯顯示，活動內仍優先還沒回覆的項目，避免待繳占滿八張。活動與練習費的自動應收不另做圖卡。已取消的活動只有報名過才顯示 |
| 隊內公告 | notices 的 `homeNotices()` | 只要知道的事。置頂在前的五則，點開是小視窗；API 只回五則與總數，其餘與已結束的在 [/notices](../notices/README.md)，總數大於 0 就顯示「查看全部公告」（阿水 2026/12/26 決定） |
| 本週船次、行事曆、本季出席率 | `rpBoats`、`rpCalendar`、`rpAttendance` 的 `mount()` | 各元件自行取資料與處理空狀態；首頁船次摘要保留，座位表及重量明細預設收合；出席率維持連結小卡 |

- summary.js：`GET /api/me/home`，登入即可，只含本人資料。單一來源失敗時該欄為 `null`，其他照常。沒有連結隊員主檔的帳號沒有個人摘要，但首頁區塊與入口相同，由各元件顯示空狀態；行事曆仍列出公開的練習日。
- 在月曆改意願後，元件送出 `rp:intention`，首頁重新取一次摘要；沒有定時輪詢。
- reminders.js：`GET /api/me/reminders`。每種提醒是一個 `(db, memberId) => 提醒或 null` 函式，寫在負責的模組並加入 `reminderProviders`，格式見檔案註解；不另存資料。只放本人資料，不得含證號或聯絡內容。單一來源失敗時其他照常顯示，並標示 `incomplete`。
- staff.js 為幹部後台首頁。「今天要處理」來自 `GET /api/admin/today`（summary.js 的 `staffToday()`）：還沒完成點名的練習、還沒公布的船、繳款後金額有變的筆數。只有件數與日期，依功能權限回傳，不含姓名與金額；首頁不列功能清單與常用頁面，入口都在上方「功能」選單（含「連接 AI」），待辦放最前；共用跑馬燈及編輯在下方，自己的職稱及權限收合（沒有權限時預設展開提醒）。
- 幹部首頁待辦無項目時與標題並排、減少空白；有待辦維持直接連到有權限的管理功能。跑馬燈編輯與帳號權限資訊收合，無權限者仍預設展開權限說明。
- 幹部首頁跑馬燈（`staffMarquee()`，summary.js）：`GET /api/admin/marquee` 回 `{ items: ["第一則", …] }`，`PUT { text }` 儲存；全體幹部都能看、都能改，像共用備忘錄（阿水 2026/12/27 決定），後存的蓋掉前面的，所以展開編輯時會先取最新內容；一行一則、總長 500 字、空白就是關閉，回傳格式同 GET。存在 `site_settings` 的 `staff.marquee`。畫面是 staff.js 的 `renderStaffTicker()`：龍舟拖著布條划過水面，一則一面布條，每秒約 55 像素（`tickerSpeed`）。點一下或滑鼠移上去暫停；手機設定「減少動態效果」時不移動、全部直接列出（`data-still`）。沒有內容時整條不顯示，只留「編輯跑馬燈」。龍舟是自製圖，寫在 `tickerBoat`；顏色與大小在 site.css「幹部首頁跑馬燈」。隊員頁不放。日後若要自動帶出未繳名單，資料來源用 fees 的 `feeStatus()`。
- 後台各頁的大標題就是目前的功能（`shared/admin-core.js` 的 `showShell()`），手機上與「功能」選單同一行；頁內第一張卡片不要再重複同樣的標題。「＋新增」用 `adminAdd()`，自成一張卡片放在清單卡片**前面**，收起時 site.css 會把它貼到清單標題右邊。一區最多一顆深藍主按鈕，清單裡每一列的按鈕用 `subtle`。登出在右上角個人選單，密碼與 LINE 登入在功能選單最後一項。
- 測試 npm run test:home、npm run test:portal。

## 修改首頁介面（子賢）

後端與介面分開，改版面不需要動 API、資料庫或權限。

| 想改 | 檔案 |
|---|---|
| 首頁的區塊順序、標題、文字、按鈕 | `modules/home/member-home.js` 的 `mount()` 與各區塊函式 |
| 首頁的顏色、間距、手機／桌面欄位 | `shared/site.css` 的「隊員首頁」段落 |
| 活動與繳費圖卡、公告列 | `member-home.js` 的 `events()`、`activityCard()`、`dueCard()`、`notices()`；site.css「活動與繳費圖卡」 |
| 摘要的背景照片 | `web/brand/home-hero.svg` 是暫代插畫。把船隊照片（WebP）放進 `web/brand/`，再改 site.css `.home-hero` 的檔名；深色漸層要保留。放在這裡的圖片不用登入就能開啟，照片須先取得入鏡者同意 |
| 活動頁的卡片 | `modules/activities/cards.js`、site.css「活動卡片與封面」 |
| 頁首、個人選單、頁尾（只在進站畫面） | `shared/layout.js`；樣式在 site.css「登入後的頁首」段落 |
| 頁首要直接顯示哪些入口 | `shared/page-shell.js` 的 `routes`：有 `bar: true` 的在頁首，其餘在個人選單 |
| 船次、月曆、出席率的內容 | `modules/dispatch/member-boats.js`、`modules/calendar/component.js`、`modules/training/stats-client.js`；獨立頁面也使用，改動兩邊都要看 |

1. 同步 `main`，修改上列檔案；不要改 `dist/`。
2. `npm run build && npm run validate && npm run test:home && npm run test:site`。改到頁首再跑 `npm run test:beta-data`。
3. 用手機寬度（約 390px）與桌面各看一次，不固定高度；確認沒有橫向捲動。
4. 顯示使用者輸入的文字一律經過 `esc()`。需要新資料欄位時，請負責該資料的模組提供，不要在畫面計算費用或權限。

請保留 Logo、AI 協作署名（進站畫面的頁尾），以及主畫面 App 的中性名稱與圖示。
