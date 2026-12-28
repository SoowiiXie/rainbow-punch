# 抽早餐

練習後不知道吃什麼時，從固定名單隨機抽一間。頁面 `/breakfast`，登入的隊員都能用。入口只有個人選單「小工具」裡「LINE Bot」下面那一行（`shared/layout.js`），首頁和手機底部選單不放。

## 檔案

- `places.js`：預設名單、公休與抽籤。網頁和 Worker 共用，不碰畫面、資料庫與翻譯。
- `server.js`：`/api/breakfast`，讀取與編輯名單。
- `page.js`：頁面外框；訪客只看到登入連結，登入後回到 `/breakfast`。
- `client.js`、`breakfast.css`：畫面與動畫，只在這一頁載入。文字在 `i18n/breakfast.json`，店名與地址維持中文。

## 碼頭篩選

網頁預設「全部」，可手動選三腳渡、百齡碼頭或大佳，不連動練習地點。每店只存一筆，能同時勾多碼頭；全部時不展開分類，所以不會加倍機率。既有 11 間依地址初步分類，供幹部調整，不代表實測路程。自訂舊店沒有分類時只會出現在全部；預設店在舊資料中同名同址時自動補上預設分類，不需 migration。LINE 仍預設全部。

## 改名單

全體幹部都能改：抽早餐頁最下面「編輯早餐店（幹部）」，可新增、修改、刪除，網頁和 LINE Bot 立刻用新的（阿水 12/27）。隊員只看得到抽籤。

表單在原地打開：新增在清單最上面，修改在那一間的位置；儲存失敗的原因寫在表單按鈕上方，成功的訊息寫在剛改的那一間下面。當天全部公休時不顯示「抽早餐」。

整份存在 `site_settings` 的 `breakfast.places`；還沒改過時用 `places.js` 的 `breakfastPlaces`，改過後以資料庫為準，再改程式裡的名單不會生效。店名不可重複。幹部可複選碼頭（`piers`：`sanjiaodu`、`bailing`、`dajia`）；空陣列只出現在全部。有操作紀錄。AI 用 `shared_manage` 的 `fields.piers` 修改分類、`site_query` 的 `breakfast` 查詢。

`opensAt` 是幾點後才開，沒有就 `null`；`closedDays` 是公休日（0＝週日～6＝週六），可以多天；`note` 是一句備註，留空不顯示。

## 給其他功能使用（LINE Bot）

| 函式 | 說明 |
|---|---|
| `await breakfastList(db)` | 目前的名單，傳給下面兩個函式的 `places` |
| `drawBreakfast(date, previous, places, pier)` | 抽一間當天有開的店，每間機會相同，回傳 `{ name, address, map, opensAt, closedDays, note, piers }`。`date` 是台灣日期 `YYYY-MM-DD`；`previous` 是上一間（店家物件或店名），不會連續抽到，第一次不用給。當天都沒開時回傳 `null` |
| `breakfastDate()` | 現在的台灣日期，可以直接給上面使用 |
| `openBreakfasts(date, places, pier)` | 當天有開的店；可選碼頭，預設全部 |

`opensAt` 有值時請在結果標明「幾點後才開」。抽籤不看現在幾點，還沒開的店也可能抽到。

## 畫面

- 動畫 1.7 秒：`client.js` 的 `rowing` 與 `breakfast.css` 的 `.55s × 3` 要一起改。結果在動畫前就抽好；手機設定「減少動態效果」時直接顯示結果。
- 重抽次數只算這次開啟頁面，重新整理就歸零。
- 「傳給朋友」用 `navigator.share`，不支援時開 LINE 分享。

測試：`npm run test:breakfast`、`npm run test:connect`、`npm run test:line`。
