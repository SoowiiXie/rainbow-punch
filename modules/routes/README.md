# 划船路線

每艘船由一個人上傳手錶匯出的軌跡，全隊看當天路線。檔案由前端在手機上解析，伺服器只收路線點，不收原始檔、心率與槳頻。

- `server.js`：`rowRouteApi()`（`/api/routes`）、檢查、計算與本季公里數。`shared/page-shell.js` 已有導覽用的 `routes`，這裡的函式與常數一律用 `rowRoute` 開頭。
- 文字在 `i18n/routes.json`。資料表 `row_routes`（0048），點位存在 `points_json`，不用 R2。
- 測試 `npm run test:routes`，軌跡全部由程式產生。**真實軌跡含個人位置，不得放進本 Repository。**

## API

登入且未停用的隊員都能看和上傳；沒有連結隊員的帳號也可以，上傳者顯示為 null。

| 方法與路徑 | 內容 |
|---|---|
| GET `/api/routes` | `{ season: { name, distance_m }, routes: [{ id, date, label, distance_m, duration_s, best_500_s, uploader, mine }] }`，新的在前；沒有進行中賽季時 `season` 為 null |
| GET `/api/routes/:id` | 同上單筆，加 `points` |
| POST `/api/routes` | `{ date, label, started_at, points }` → 201，回單筆（不含 `points`） |
| DELETE `/api/routes/:id` | 上傳者本人，或有 `training` 權限的幹部（含超管）→ `{ ok: true }` |

`points` 每點為 `[緯度, 經度, 距開始秒數]`。秒數可以有小數；距離為公尺，時間為秒，都是整數。`uploader` 是上傳者目前的暱稱。

## 規則

- `started_at` 為含時區的 ISO 時間，不能晚於現在；`date` 必須等於它的台灣日期。那天沒有練習日也可以上傳。
- `label` 船名 1～20 字，前後空白與換行會整理；同一天同船名（不分大小寫）只能有一條。
- 10～2,000 點，座標在台灣範圍（緯度 21.5～26.5、經度 118～122.5），存檔縮成 5 位小數；第一點為 0 秒，之後每點都要比前一點大（同一秒的重複點由前端先去掉）；總長 6 小時內。內容上限 150,000 字元，每個帳號 10 分鐘 20 次。
- 距離、時間、最快 500 公尺由伺服器計算。兩點間超過時速 40 公里視為 GPS 跳動，那一段不計距離、時間照算。最快 500 公尺是任意連續一段，不滿 500 公尺為 null。
- 本季公里數：進行中賽季（與出席率相同，用 `currentAttendanceSeason()`）裡沒有取消的練習日，每天只取最長的一條相加，兩艘船同一趟不重複。
- 帳號刪除時路線保留，上傳者變成空。
- 上傳與刪除寫操作紀錄，只記日期與船名。**座標不得寫進操作紀錄、錯誤訊息或錯誤紀錄。**

## 錯誤代碼

| 狀態 | code |
|---|---|
| 400 | `routes.date_must_match`、`routes.in_future`、`routes.label_length`、`routes.point_count`、`routes.outside_taiwan`、`routes.times_must_increase`、`routes.too_long`、`common.check_label`（日期不存在）、`common.invalid_data_format` |
| 403 | `routes.only_uploader_can_delete`、`routes.member_inactive` |
| 404 | `routes.not_found` |
| 409 | `routes.already_uploaded` |
| 413 | `common.content_too_long` |
| 429 | `auth.too_many_attempts_try_again_in` |
