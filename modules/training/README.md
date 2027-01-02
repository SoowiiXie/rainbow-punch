# 訓練：賽季、練習日、練習意願與出席

由陳龍維護（加入前由阿水代管）。規則以本頁為準。

**意願、排船結果、實際出席是三種不同的資料。** 意願與出席在這裡、排船在 dispatch。正式紀錄互不覆寫；但填「參加」的人預設列入出席名單，隊員看到的[即時出席率](#即時出席率)也先算會到（阿水，2026/12/24）。意願以日期為單位，不是船次或時段；沒有列＝未填寫，不代表參加或不參加；修改意願不會更動任何排船。

- schedule.js：日期產生、補班日資料、截止規則、開放狀態判斷。
- self.js：本人 API、意願寫入 `saveTrainingIntentions()`、`memberTrainingDays()`、待辦提醒 `trainingReminder()`。
- server.js：幹部 API、`practiceCandidates()`、通知。
- attendance.js、attendance-admin.js：出席（見下方「出席」）。
- stats.js：出席率統計；stats-view.js 共用畫面片段；stats-client.js 本人元件與 `/attendance` 頁；live-rate.js 即時出席率的畫面與動畫；stats-admin.js 後台統計（見下方「出席率」）。
- page.js、client.js：隊員頁 `/training`，依已送出的回覆分組：待填寫預設展開，已填寫可修改、待開放、已截止／取消、過去及僅供查看收合，各組內按月份顯示。未送出草稿不移組，批次模式打開可填寫組，已填過的日子仍能展開備註及清除；三個選項維持同一排、可直接改；admin.js、admin-actions.js：後台「訓練管理」。只有一個進行中的賽季時直接打開（按「全部賽季」才回列表）；「加入練習日期」在最上面、平常收合，接著是待完成的出席紀錄與練習日；練習日依今天起 14 天內、較晚、過往分組（首個非空區塊展開，各組每頁 10 日），日期摘要保留意願及出席狀態，各日收合、批次勾選跨頁保留；意願及出席名單、名單外補登搜尋結果、全隊出席統計及個人歷史每頁 10 筆。現場點名的例外按鈕直接操作，已完成出席紀錄的更正表單與名單外補登預設收合；統計保留全期間計算與排序。批次修改預設收合，標題一直顯示已選天數，勾選不自動展開，零筆時不能預覽套用；賽季設定收合。 地點用共用的 `venueField()`（[shared](../../shared/README.md)），批次修改與「備註」是不同欄位；要清空地點選「不填」。
- 測試 `npm run test:training`、`npm run test:attendance`、`npm run test:attendance-stats`（固定時鐘，全部合成資料）。

## 資料表（0033）

| 表 | 內容 |
|---|---|
| `seasons` | 名稱、起訖、狀態 active／closed（無草稿，建賽季直接進行中，阿水 2026/12/26 決定）、預設開放時間、截止規則 JSON、備註（只有幹部看得到） |
| `practice_days` | 日期全站唯一，只屬一個賽季；地點、備註（隊員看得到）、scheduled／cancelled、`registration_mode` auto／closed、`opens_at`（空＝啟用即開放）、`closes_at` |
| `practice_intentions` | 主鍵（練習日、隊員）；yes／no／maybe、備註、版本、最後修改帳號 |
| `practice_intention_exceptions` | 對單一隊員限時開放；撤銷即刪除，歷程在 audit_log |

- 隊員與練習日的外鍵為 RESTRICT：有意願紀錄的練習日與隊員主檔不能刪除，請改用取消或停用。
- 開放與截止在建立當下就換算成確切時間存入。之後修改賽季規則**不會**影響既有日期，須在後台選取日期後「套用賽季截止規則」；已截止與過去的日期會略過。

## 規則

- **能否自行填寫**由 `trainingDayState()` 判斷：賽季進行中、練習未取消，且在開放期間內，或有尚未到期的個別開放。寫入時 `trainingOpenSql` 在同一交易內再檢查一次；**兩者是同一規則，須一起修改**。
- **預設截止是練習前的週四中午 12:00**（隊長決定，阿水 2026/12/27 轉達），每個賽季可改。截止規則兩種：練習日前 N 天；練習日之前（不含當天）最近的星期幾。週六日配週四即同一週的週四，加開在週一、週二的練習則是前一週的週四。截止與個別開放最晚到練習當天 23:59。
- 「立即開放」＝清除 `opens_at`；「重新開放」＝給新的截止時間；「關閉填寫」＝`registration_mode='closed'`。個別開放可越過截止與關閉，不能越過取消或賽季結束。
- 補班日：`trainingMakeupWorkdays` 只列已依行政院人事行政總處辦公日曆表核對的年度（目前 2026、2027，皆無補班日）。其他年度介面會標示尚未核對，由幹部手動排除。每年公布新日曆後加一行即可，不需要外部服務。
- 本人與幹部代填共用 `saveTrainingIntentions()`：整批一起成功或失敗，版本不符回 409。每次修改寫入稽核（日期與前後狀態，不含備註）。
- 停用隊員可查看，不能填寫，幹部也不能代填；未註冊者只能由幹部代填。

- 當日意願名單每頁 10 人，狀態與搜尋並排；同一列保留意願、槳側、體重（依權限）及代填／個別開放入口，點一下展開表單、再點可收合，唯讀者不出現編輯按鈕。

## API

| API | 權限 |
|---|---|
| `GET /api/me/training?from=&to=` | 本人；預設本月起 400 天 |
| `PUT /api/me/training/intentions` `{ items: [{ day_id, response, note, version }] }` | 本人；1–100 日，`response: null` 為清除，未填過的 `version` 為 0 |
| `GET /api/admin/training/seasons`、`/seasons/:id`、`/days/:id` | `training` 或 `dispatch` |
| `POST /seasons`、`PATCH`／`DELETE /seasons/:id`、`POST /seasons/:id/status` | `training` |
| `POST /seasons/:id/preview`、`POST`／`PATCH /seasons/:id/days`、`DELETE /days/:id` | `training`；`PATCH` 帶 `preview: true` 只試算 |
| `PUT /days/:id/intentions`、`PUT`／`DELETE /days/:id/exceptions` | `training` |

後四列省略 `/api/admin/training` 前綴。體重只給有 `dispatch` 的人，個別開放只給 `training`；有暱稱者不提供真實姓名（與排船相同）。

## 給其他模組

```js
// 排船板候選（dispatch 的 `GET candidates` 使用）：全部啟用隊員與當日意願；response 為 null 即未填寫。呼叫前先驗 training 或 dispatch
const members = await practiceCandidates(db, practiceDayId);
// 行事曆（7-3 已接入，見 modules/calendar）：只含本人；state、closes_at 已算好
const days = await memberTrainingDays(db, memberId, '2027-01-01', '2027-01-31');
```

- 不得把候選名單回傳給一般隊員、LINE 群組或公開頁。
- 不要自行用意願推算出席，請用下方的名單與即時出席率；財務也不應以意願計費，正式出席見下方「出席」。
- 當日已有排船場次時，`DELETE /days/:id` 會拒絕，請改為取消練習；取消會一併通知當日已公布船次的成員。

## 出席（7-5，migration 0035）

以練習日計，一人一天最多一筆，同日二刷只算一次。**填參加或排在已公布船次上的人預設有到，教練只標例外**（鼓手、旗手沒有船位，所以不以船次為準）；完成當日出席紀錄（結案）後才列入出席率。幹部可以自己按完成，否則**隔天中午自動完成**（阿水，2026/12/24）。

| 資料 | 內容 |
|---|---|
| `practice_attendance` | 主鍵（練習日、隊員）；`expected` 是否應到、`status`、備註、`source` roster／manual、版本、最後修改帳號 |
| `practice_days` 新增欄位 | `attendance_finalized_at`、`attendance_finalized_by`、`attendance_version`（每次登記、結案、更正都遞增） |

| `expected` | `status` | 意義 |
|---|---|---|
| 1 | `pending` | 應到，畫面顯示「預設有到」；只存在於結案前 |
| 1 | `present`／`no_show`／`excused` | 已出席／未到／請假 |
| 0 | `present` | 臨時出席 |
| 0 | `not_expected` | 原在名單上，確認不需出席 |

- **結案前的名單**＝填「參加」的啟用隊員＋`practiceBoatRoster()` 的隊員（即時計算，槳手、舵手、教練都預設應到）＋已儲存的例外與手動加入者。沒有船位的人 `places` 為空陣列。改船重新公布後名單自動更新；已登記的例外不會被覆蓋，人已不在船上時會標示。資料表在結案前只存例外與手動加入者。
- **自動完成**：`autoFinalizeAttendance()` 由 worker 的 Cron 每 15 分鐘檢查，練習隔天 12:00（台灣時間）起執行，與排程通知的開關無關、不發通知。已取消、名單是空的與超過 14 天的日期不處理，留給幹部；臨時停練不用操作，填參加的人照樣算有到（阿水，2026/12/24）；按「取消練習」則整天不計。操作者記為 `system`，畫面顯示「系統自動」；同時有人登記或改船時不寫入，下次再做。
- **結案**：預設有到者轉為已出席，整份名單、完成時間、操作者與版本在同一交易寫入。須帶畫面上看到的 `version` 與 `roster_key`，名單或船次有變就拒絕。未來、已取消與空名單不能結案；每天只能結案一次；整日重新開啟暫不提供（阿水、GPT 2026/12/23 確認）。
- **結案後**只看儲存的紀錄，改船、取消公布、改體重、停用隊員都不影響。修改一律走更正：須帶 `correction: true`，版本遞增並寫稽核（前後狀態，不含備註）。不能改回待確認或刪除，誤加的人改為「不需出席」。
- **取消已結案的練習日**須帶 `confirm_finalized: true`。紀錄保留但退出統計，恢復後還原。
- 停用隊員不能新加入，已在名單上的可以繼續登記與更正。只有文字姓名的人不列入，後台會提示核對。
- 備註可能是請假理由，只給有 `training` 的人與超管，不開放本人查看（已確認）；本人頁、財務契約與稽核都不含。
- 出席不發通知。

| API | 權限 |
|---|---|
| `GET /api/admin/training/days/:id/attendance` | `training`（`dispatch` 不能讀也不能寫） |
| `PUT …/attendance` `{ items: [{ member_id, status, expected?, note?, version }], correction? }` | `training`；整批成功或不變。`status: null` 移出名單、`pending` 恢復預設，都只限結案前 |
| `POST …/attendance/finalize` `{ version, roster_key }` | `training` |
| `GET /api/me/training/attendance?from=&to=` | 本人；到今天為止的練習日，未結案只回尚未確認 |

### 給統計、財務與 LINE Bot（7-8）

以下為內部函式，沒有對外 API，由呼叫端先驗權。

```js
// 統計（stats.js 已使用）。seasonId 為單季，seasonIds 可合併多季。days 含未結案與取消的日期；分母只用 countable（已結案且未取消）。records 只有已結案日期的紀錄
const { days, records } = await attendanceRecords(db, { seasonId, from, to, memberId });

// 財務：每人每日一列，只有已結案日期
const rows = await trainingAttendanceForFinance(db, { seasonId, from, to, changedSince: '2027-01-09T00:00:00.000Z' });
// { practice_day_id, season_id, practice_date, member_id, expected, status, finalized, finalized_at, cancelled, countable, corrected, version, day_version, updated_at }
```

- 財務以 `(practice_day_id, member_id)` 為鍵，`version` 或 `day_version` 變大就重新計算；`corrected` 為結案後曾更正。`changedSince` 會回傳該時間（含）之後結案、更正或取消的列，可能重複，請以版本去重。
- `countable: false` 表示那一天後來被取消。未結案的日期不會出現，不可自行推算。這裡不決定費率、請假是否收費或退費，也不寫入繳費資料。7-10 的練習費依**意願**計算，還沒有使用這個函式；保留給 Tom 日後改為實際出席計費。

```js
// 7-8「阿水未到」「阿水請假」「阿水到了」：status 為 no_show、excused、present
await markAttendance(db, account, { date: '2027-01-09', memberId, status: 'no_show' });   // 回傳 { practice_day_id, practice_date, finalized, changed }
```

- 會檢查 `training` 權限、日期、取消與名單，限制與網站相同；已結案時視為更正。重複傳送回 `changed: false`。
- `present` 只更正名單上既有的例外：不在名單回 409，不會新增人員；仍是預設狀態時回 `changed: false, pending: true`，不寫入。
- `markAttendanceBatch()`：LINE 批次最多 100 位，共用一次工作名單及寫入交易，逐筆檢驗並回報；群組停用及權限異動也會在寫入時檢查。MCP 與 LINE 共用 `attendanceUndoSubstitute()`，結案前移除誤加的臨時出席，結案後更正為不需出席。
- 姓名轉成隊員 id、同名提示、群組授權與回覆文字由 [LINE 模組](../line/README.md#群組點名) 處理；不要在群組回覆名單或備註。

## 出席率（7-6，沒有 migration）

由 `attendanceRecords()` 即時計算，沒有另存結果，更正、補登、取消與恢復會立即反映。

| 指標 | 分子 | 分母 |
|---|---|---|
| 賽季出席率（後台畫面寫「已完成練習的出席率」，避免和隊員的「本季出席率」混淆） | 本人實際出席日數（含臨時出席） | 期間內已完成確認且未取消的練習日數 |
| 應到出席率 | 應到且實際出席日數（不含臨時出席） | 本人應到日數（請假留在分母） |

- **暫定口徑，只供訓練參考，不得用於參賽資格。** 新隊員原則上在每年兩個賽季開始前集中加入，因此**不需要個人出席率起算日欄位，維持現有公式**（阿水，2026/12/23）。特殊中途入隊與請假扣除由隊長、陳龍後續決定。程式不做推定；畫面與 API（`provisional: true`）都有標示。
- 未來、尚未確認與已取消的日期都不算；尚未確認的天數另外列出。日期全站唯一，一人一天一筆，因此二刷、期間重疊的賽季與重複指定都不會重複計算。
- 分母為零時 `percent` 為 `null`，顯示「—」。有練習日但沒有出席才是 0%。百分比四捨五入到小數一位，同時附分子與分母。
- 「不需出席」不算應到；沒有任何紀錄的日期顯示「未安排」，不算缺席，但仍在賽季出席率的分母內。

| API | 權限 |
|---|---|
| `GET /api/me/training/stats` | 本人統計與歷史 |
| `GET /api/admin/training/stats` | `training` 與超管；全隊。啟用隊員全列，停用隊員只在期間內有紀錄時列出 |
| `GET /api/admin/training/stats/members/:id` | `training` 與超管；單一隊員統計與歷史，不含備註 |

三者的期間參數相同：`season`（可重複，最多 12 個）、`from` 與 `to`（須同時帶，最長 800 天）；同時指定時取交集。都沒帶時為進行中的賽季（已啟用且今天在期間內，重疊時取較晚開始的）；沒有的話 `period`、`stats` 為 `null`，畫面請使用者自行選擇。

### 即時出席率

隊員看到的數字：按「參加」馬上算，練習前後、有沒有船位都同一套，教練改了才扣。`memberLiveAttendance()` 每次即時計算，只讀取，不把意願寫成出席紀錄；財務與後台「出席統計」仍只用正式紀錄。

| 那一天 | 分子 | 分母 |
|---|---|---|
| 已完成：已出席（含臨時） | ✓ | ✓ |
| 已完成：其他，含沒有紀錄 | — | ✓ |
| 未完成：教練標未到、請假 | — | ✓ |
| 未完成：教練標不需出席 | — | — |
| 未完成：填參加、在已公布船次上，或教練手動加入 | ✓ | ✓ |
| 未完成：填不參加，且不在船上 | — | ✓ |
| 未完成：沒填、尚未確定，且不在船上 | — | — |

```js
// GET /api/me/training/stats → live（依所選期間）；GET /api/me/training 與 PUT /api/me/training/intentions → attendance（目前賽季，儲存後的新數字，可直接用來播放動畫）
{ count: 8, days: 10, percent: 80, present: 5, planned: 3 } // present 已出席＋planned 會到＝count；分母為零時 percent 為 null；沒有進行中的賽季或未連結主檔時整個為 null
```

畫面與動畫在 `live-rate.js`（`rpLiveRate`），首頁小卡、行事曆小視窗、`/training`、`/attendance` 共用同一份狀態：

- `markup()` 產生圓環、數字與組成；`seed(資料, mark)` 是載入時直接顯示，不跑動畫；`update(資料)` 在儲存成功後呼叫，約 0.6 秒滾動並短暫顯示差距，畫面上每一處一起變。
- 連續更新以最後一次為準；載入前先取 `mark()`，較舊的載入結果不會蓋掉剛儲存的。儲存失敗時不呼叫 `update()`，數字不動。
- 支援 `prefers-reduced-motion`；讀屏只唸最後結果。測試 `npm run test:live-rate-view`。
- `/attendance` 上方是所選期間的 `live`，下方「正式出席紀錄」只列已完成練習的天數；兩種正式百分比留在後台「出席統計」。本人歷史紀錄每頁 10 筆，切換期間從第一頁開始，統計仍涵蓋完整期間。

前端不要自己計算。模擬阿海：起始 80%（8／10）→ 1/17 參加 81.8% → 1/23 參加 83.3% → 1/24 參加 84.6%；1/24 改不參加 76.9%。測試在 `tests/home-demo.mjs` 與 `tests/attendance-stats.mjs`。

### 7-7 隊員首頁重用

```js
// 前端：另外載入 /attendance.js，把摘要放進指定元素。只顯示進行中賽季的即時出席率與 /attendance 連結
void window.rpAttendance?.mount(root.querySelector('[data-home-attendance]'), { compact: true });
// 或在 HTML 寫 <div data-my-attendance="compact"></div>，載入後自動顯示
```

- 元件自己取資料、處理未登入與空狀態，不接受指定隊員；完整頁為 `/attendance`，目前由「練習意願」頁進入，導覽留 7-7 整理。

## 通知

一次操作對同一群人只通知一則，在寫入成功後送出；API 帶 `notify: false`（後台取消勾選「通知隊員」）即不通知。

| type | 時機 | 對象 |
|---|---|---|
| `practice.signup_opened` | 啟用賽季、進行中賽季新增日期 | 全體啟用隊員 |
| `practice.signup_reopened` | 由不可填變成可填；個別開放 | 全體啟用隊員；個別開放只通知本人 |
| `practice.deadline_changed`、`practice.restored` | 開放中的截止時間改變、恢復已取消的練習 | 全體啟用隊員 |
| `practice.cancelled`、`practice.changed` | 取消、地點異動 | 當日填參加或尚未確定者 |
| `practice.opening`（排程） | 到達預設開放時間，同時開放的日期合併一則 | 全體啟用隊員 |
| `practice.closing`（排程） | 截止前 24 小時，同一天截止的日期合併一則 | 未填寫或尚未確定者 |

排程通知在 scheduled.js，機制見 [notifications](../notifications/README.md#排程通知)，由超管在後台「排程通知」啟用。`practice_days.auto_notify_from`（0036）記錄幹部的選擇：啟用賽季、新增日期、恢復練習、修改開放或截止時間時，取消勾選「通知隊員」就不會自動通知（列表顯示「不自動通知」）；也可用「開啟／關閉自動通知」單獨調整。

## 練習費（7-10，暫定）

費率、公式與應收都在財務模組，見 [fees](../fees/README.md#自動應收7-100037)。本模組只在 `saveTrainingIntentions()` 與取消、恢復練習日的同一交易最後呼叫 `seasonFeeSync()`；沒有設定練習費的賽季不受影響。`GET /api/me/training` 附 `fees`（本人目前日數與應繳），只供顯示。**新增會改變意願或練習狀態的寫入時，也要呼叫 `seasonFeeSync()`。**

- MCP 沿用出席登記及更正流程（`saveAttendance`），可先加應到者、恢復預設及只改備註；2.0.0 起練習當日及之後明確送 present 即登記已到（不再保持 pending），未到練習日不得登記已到，預先備註只送 note。查詢只回傳備註有無與版本。代填意願、出席、練習日批次修改可傳查詢或預覽取得的版本，避免覆蓋其他幹部剛改的紀錄。

- MCP 的 `training_query.preparation` 為指定日期的唯讀準備檢查，統計意願及待回覆名單；有排船權限才附船次、空位與公布狀態。不計作出席、不修改意願、不通知。見 [MCP](../../mcp/README.md#ai-輔助唯讀)。
