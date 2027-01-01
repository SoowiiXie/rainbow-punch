# 划船路線

每艘船由一個人上傳手錶匯出的軌跡，全隊看當天路線。檔案由前端在手機上解析，伺服器只收路線點，不收原始檔、心率與槳頻。

- `server.js`：`rowRouteApi()`（`/api/routes`）、檢查、計算、全隊與個人公里數。`shared/page-shell.js` 已有導覽用的 `routes`，這裡的函式與常數一律用 `rowRoute` 開頭。
- `page.js`、`client.js`、`track.js`、`routes.css`：頁面 `/routes`，見下方「畫面」。
- 文字在 `i18n/routes.json`。資料表 `row_routes`（0048、0049），點位存在 `points_json`，不用 R2。
- 測試 `npm run test:routes`，軌跡全部由程式產生。**真實軌跡含個人位置，不得放進本 Repository。**

## 畫面

- 路線紀錄按日期排列、每頁 10 趟；同日同名多趟仍以開始時間區分，上方公里數統計及上傳區不隨分頁重繪。

頁面 `/routes`，單條路線是 `/routes?id=…`。登入才看得到，訪客只看到登入連結。入口在個人選單「小工具」裡「抽早餐」下面（`shared/layout.js`）。

- `track.js`：解析 GPX、TCX，自動修剪、減點、地圖換算；純計算，不碰畫面。只讀座標與時間，心率、槳頻等一律不讀。測試 `npm run test:routes-view`。
- 自動修剪：先找出持續 30 秒以上超過 20 km/h 的路段，再留下其中移動最遠的那一段慢速路段。不能只從最後面往前找，因為騎車會停紅綠燈，到家後手錶也可能還在跑。使用者可以再拉回來；剪掉的部分不會送出。
- 瞬間移動超過每秒 40 公尺的點視為 GPS 跳點，解析時略過。
- 選檔案的欄位不要加 `accept`：手機不認得 .gpx、.tcx，加了反而選不到。
- 地圖沒有用套件：國土測繪中心電子地圖（EMAP）的圖磚與路線放在同一個 SVG，`page-router.js` 只在這一頁的 CSP 開放 `wmts.nlsc.gov.tw`。必須標明圖資來源。圖磚載不到時仍會畫出路線。
- 橘色的最快 500 公尺位置由前端找出，只供標示；數字以伺服器為準。
- 重播約 18 秒；手機設定「減少動態效果」時不自動移動，改用拉桿看。
- 收到 409 `routes.already_uploaded` 且附 `existing` 時，問要不要取代；取消時檔案與修剪都保留。同意過的 id 累積成陣列一起送，新軌跡跨到兩筆時才不會來回一直問。
- 船名是選單（`GET /api/routes/boats`）：預選自己的船，沒有就選時間重疊最久的，都沒重疊則停在「其他」。選船時只送 `boat_id`；選「其他」或當天沒有船才出現文字欄位、送 `label`。清單讀不到時也退回文字欄位。
- 走路的速度和划船接近，不會自動剪掉，所以修剪那裡有一句提醒，請上傳的人自己把頭尾拉進來。
- 假軌跡：`node scripts/synthetic/track.mjs 2026-12-20 --ride --tcx > /tmp/track.tcx`。

**不做網頁即時錄路線**：手機鎖定螢幕或切到別的 App 後，網頁就拿不到定位，一趟會斷掉；所以只收手錶匯出的檔案。

## API

登入且未停用的隊員都能看和上傳；沒有連結隊員的帳號也可以，上傳者顯示為 null。

| 方法與路徑 | 內容 |
|---|---|
| GET `/api/routes` | `{ season: { name, distance_m }, total: { distance_m, count }, own: { season_m, total_m }, routes: [{ id, date, started_at, label, distance_m, duration_s, best_500_s, uploader, uploaded_at, mine }] }`，新的在前；沒有進行中賽季時 `season` 為 null；`count` 為路線筆數；`own` 是本人的公里數，沒有連結隊員時為 null，沒有進行中賽季時 `season_m` 為 null |
| GET `/api/routes/:id` | 同上單筆，加 `points` |
| GET `/api/routes/boats?date=YYYY-MM-DD` | `{ boats: [{ id, name, starts, ends, mine }] }`，當天已公布的船，依時間排列；`starts`、`ends` 為 `HH:mm`，`mine` 是自己在這艘船上（含舵手與教練）。不含名單；練習取消或沒有船時為空陣列 |
| POST `/api/routes` | `{ date, label, boat_id?, started_at, points, replace? }` → 201，回單筆（不含 `points`）。同一趟已有人傳過時回 409，附 `existing: { id, uploader, distance_m, duration_s }` |
| DELETE `/api/routes/:id` | 上傳者本人，或有 `training` 權限的幹部（含超管）→ `{ ok: true }` |

`points` 每點為 `[緯度, 經度, 距開始秒數]`。秒數可以有小數；距離為公尺，時間為秒，都是整數。`uploader` 是上傳者目前的暱稱，`uploaded_at` 是上傳時間（取自 `created_at`）；被取代後兩者都是新的那一筆。

## 規則

- `started_at` 為含時區的 ISO 時間，不能晚於現在；`date` 必須等於它的台灣日期。那天沒有練習日也可以上傳。
- `label` 船名 1～20 字，前後空白與換行會整理。有帶 `boat_id` 時不看 `label`，由伺服器帶船名，超過 20 字只留前 20 字。
- 10～2,000 點，座標在台灣範圍（緯度 21.5～26.5、經度 118～122.5），存檔縮成 5 位小數；第一點為 0 秒，之後每點都要比前一點大（同一秒的重複點由前端先去掉）；總長 6 小時內。內容上限 150,000 字元，每個帳號 10 分鐘 20 次。
- 距離、時間、最快 500 公尺由伺服器計算。兩點間超過時速 40 公里視為 GPS 跳動，那一段不計距離、時間照算。最快 500 公尺是任意連續一段，不滿 500 公尺為 null。
- **同一趟**：同一天、同一艘船、時間重疊。兩邊都有 `boat_id` 時比 `boat_id`，否則比船名（不分大小寫）；前後相接不算。沒有重疊就是另一趟（二刷），直接新增。資料庫沒有唯一限制，由寫入的那一句 SQL 檢查，同時上傳也只會留一筆。
- **取代**：POST 帶 `replace: <id>`，任何隊員都可以。確認是同一趟才在同一交易刪舊存新；那一筆已經不在或被別人換掉時重新檢查，仍重疊就再回 409。新軌跡同時跨到兩筆時，只給一個 id 會再回 409（`existing` 是還沒列入的那筆），兩筆都不會動；把兩個 id 放進陣列 `replace: [<id>, <id>]` 才一起取代（最多 10 個）。
- **全隊公里數**（`season`、`total`）：所有船的各趟已上傳路線距離加總（阿水 2026/12/28 決定）；同船同趟取代後只計新路線，多艘船同時划與二刷都分別計入。本季只算進行中賽季（與出席率相同，用 `currentAttendanceSeason()`）的開始日到結束日之間（含頭尾），以 `started_at` 的台灣日期為準，不看當天是不是練習日：比賽、加練、練習取消後自行下水都算。累計不限賽季。
- **個人公里數**（`own`，阿水 2026/12/28）：本人在已公布的船上（槳手、舵手、教練都算），那艘船有連到船次的路線，就加整趟的距離；二刷兩趟都加。被標未到、請假、不需出席，或練習取消的不算；出席還沒完成時先算。**同一時間只算一趟**，取較長的：教練同時是槳手、或同時帶兩艘都只算一次。每次即時計算、不另存，所以以前的路線與之後的出席更正都會反映。只有本人看得到自己的，沒有排行。
- **船次** `boat_id`：可以由前端指定，必須是當天已公布的船，否則回 400 `routes.boat_not_available`。沒帶時自動對應：船名與當天已公布的船名完全相同就連上；同名多艘取時間重疊最久的那艘；對不到留空。船次在路線上傳之後才公布或改名，不會回頭補對應。
- 前端限制（伺服器端沒有）：路線短於 100 公尺拒絕（阿水 2026/12/27 同意保留）；檔案大於 40,000,000 bytes（約 40 MB）拒絕（AI 自行加上，正常的手錶檔遠小於此，用來擋選錯檔案）。
- 帳號刪除時路線保留，上傳者變成空。
- 上傳、取代與刪除寫操作紀錄，只記日期與船名；取代另記原上傳者與距離。**座標不得寫進操作紀錄、錯誤訊息或錯誤紀錄。**

## AI 查詢

全體幹部可以用 `site_query.routes` 查全隊本季、累計、指定日期範圍里程與分頁各趟距離、時間及最快 500 公尺；`my_query.mileage` 只查本人的本季、累計與指定日期範圍里程，沿用既有網站計算，不提供 GPS 點、他人的個人里程或上傳／刪除。一般隊員仍未開放 AI。

## 給成就系統

個人里程已經有了：`rowRouteOwn()`，規則見上方「個人公里數」。要做其他成就時可用的資料：

- `row_routes`：`route_date`、`started_at`、`ended_at`、`distance_m`、`duration_s`、`best_500_s`、`boat_id`。不要讀 `points_json`，那是位置資料。
- 船上有誰：由 `boat_id` 對應已公布的船次。`uploaded_by_account_id` 只是上傳的人，不代表其他人沒划，也不要拿來算里程。

```js
// 某一天某條路線實際到場的隊員
const { practice_day_id, boats } = await practiceBoatRoster(db, route.route_date);          // 排船：取消的練習回空名單
const onBoat = boats.find(boat => boat.boat_id === route.boat_id)?.members ?? [];           // [{ role: 'paddler'|'helm'|'coach', member_id }]
// 再排除沒到的人：practice_attendance 以 practice_day_id＋member_id 查，status 為 no_show、excused、not_expected 的不算
```

- 出席完成前是 `pending`，隔天中午才自動完成（`practice_days.attendance_finalized_at`）；要不要等完成再算，由成就系統決定。
- `boat_id` 為空的路線沒有名單，算不到個人。
- **軌跡檔可以造假**（例如用 AI 產生），現在只檢查格式、範圍與速度，分不出真假。里程目前只是給自己看的數字，所以不處理；拿來發成就時要不要防、怎麼防，由陳龍決定（阿水 2026/12/28）。

## 錯誤代碼

| 狀態 | code |
|---|---|
| 400 | `routes.date_must_match`、`routes.in_future`、`routes.label_length`、`routes.boat_not_available`、`routes.point_count`、`routes.outside_taiwan`、`routes.times_must_increase`、`routes.too_long`、`common.check_label`（日期不存在）、`common.invalid_data_format` |
| 403 | `routes.only_uploader_can_delete`、`routes.member_inactive` |
| 404 | `routes.not_found` |
| 409 | `routes.already_uploaded`（附 `existing`） |
| 413 | `common.content_too_long` |
| 429 | `auth.too_many_attempts_try_again_in` |
