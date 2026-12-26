# 抽早餐

練習後不知道吃什麼時，從固定名單隨機抽一間。頁面 `/breakfast`，登入的隊員都能用。入口只有個人選單「小工具」裡「LINE Bot」下面那一行（`shared/layout.js`），首頁和手機底部選單不放。不用資料庫，也沒有 API。

## 檔案

- `places.js`：名單、公休與抽籤。網頁和 Worker 共用，不碰畫面、資料庫與翻譯。
- `page.js`：頁面外框；訪客只看到登入連結，登入後回到 `/breakfast`。
- `client.js`、`breakfast.css`：畫面與動畫，只在這一頁載入。文字在 `i18n/breakfast.json`，店名與地址維持中文。

## 改名單

只改 `places.js` 的 `breakfastPlaces`。`opensAt` 是幾點後才開，沒有就 `null`；`closedDays` 是公休日（0＝週日～6＝週六），可以多天；`note` 是一句備註，留空不顯示。

## 給其他功能使用（LINE Bot）

| 函式 | 說明 |
|---|---|
| `drawBreakfast(date, previous)` | 抽一間當天有開的店，每間機會相同，回傳 `{ name, address, map, opensAt, closedDays, note }`。`date` 是台灣日期 `YYYY-MM-DD`；`previous` 是上一間（店家物件或店名），不會連續抽到，第一次不用給。當天都沒開時回傳 `null` |
| `breakfastDate()` | 現在的台灣日期，可以直接給上面使用 |
| `openBreakfasts(date)` | 當天有開的店 |

`opensAt` 有值時請在結果標明「幾點後才開」。抽籤不看現在幾點，還沒開的店也可能抽到。

## 畫面

- 動畫 1.7 秒：`client.js` 的 `rowing` 與 `breakfast.css` 的 `.55s × 3` 要一起改。結果在動畫前就抽好；手機設定「減少動態效果」時直接顯示結果。
- 重抽次數只算這次開啟頁面，重新整理就歸零。
- 「傳給朋友」用 `navigator.share`，不支援時開 LINE 分享。

測試：`npm run test:breakfast`。
