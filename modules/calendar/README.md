# 個人行事曆

第七階段 7-3（2026/12/23）。阿水維護共用契約；各來源由負責的模組維護。業務規則見 [需求規格](../../docs/v2-stage7-requirements.md) 第 5 節。

即時合併各模組的資料，**沒有自己的資料表、不複製業務資料**，來源改了行事曆就跟著變。沒有 migration。

- server.js：`calendarProviders` 來源清單、`calendarEntries()` 合併、`/api/me/calendar`。
- export.js：Google 日曆連結與 ICS 檔。
- component.js：可重用的月曆元件；page.js：`/calendar` 頁的外框。
- `shared/calendar-links.js`：「加入自己的行事曆」按鈕，行事曆與活動詳情共用。
- 測試 `npm run test:calendar`。

## API（只有本人，隊員取自 session）

| API | 說明 |
|---|---|
| `GET /api/me/calendar?from=&to=` | 台灣日期，含首尾，最多 100 天。回傳 `{ today, member: { active }, entries, incomplete }` |
| `GET /api/me/calendar/event.ics?key=&date=` | 單一事件的 ICS；只能取自己的事件 |

修改意願走 7-1 的 `PUT /api/me/training/intentions`，這裡沒有另一套寫入。活動與賽事只能查看，修改報名到活動頁。

## 事件格式

```js
{ key: 'activity:<id>', source: 'practice' | 'boat' | 'activity' | 'race',
  date, endDate,                    // 台灣日期；跨日活動 endDate 較晚
  startsAt: '18:00' | null, endsAt, allDay,
  timePending,                      // 時段尚未公布，畫面與匯出都標示「時間待公布」
  title, location, status,          // status 為 'cancelled' 時顯示已取消
  canEdit, detailUrl,
  export: { google, ics } | null,   // 由 calendarEntries() 補上，來源不用提供
  intention }                       // 只有練習有：day_id、response、note、version、state、opens_at、closes_at…
```

- 來源只回傳本人的事件，不得含其他隊員、體重、證號與欠費。`key` 必須固定且唯一，ICS 的 UID 由它產生。
- 沒有日期的活動、未連結活動的舊賽事、未報名或已取消報名的活動都不出現。整場取消的活動仍顯示為已取消。
- 單一來源失敗時其他照常顯示，並標示 `incomplete`。

## 7-4 接入已公布船次

1. 在 `modules/dispatch/` 寫一個來源函式：

   ```js
   // 本人所在、目前已公布的船；資料取自發布快照，以座位的 memberId 比對，不用姓名。
   async function memberBoatEvents(db, memberId, from, to) {
     // 每艘船一筆；同日二刷就回傳兩筆
     return boats.map(({ boat, practice }) => ({ key: 'boat:' + boat.id, source: 'boat', date: practice.date, endDate: practice.date,
       startsAt: practice.starts, endsAt: practice.ends, allDay: false, timePending: false, title: boat.name, location: practice.venue,
       status: 'published', canEdit: false, detailUrl: '/dispatch?date=' + practice.date }));
   }
   ```

2. 加進 server.js 的 `calendarProviders`。
3. 完成。元件已有「船次」的顏色與文字；當天有船次時，練習自動不再顯示「時間待公布」、改由各船次分別匯出，意願仍可在期限內修改。`tests/calendar.mjs` 已用模擬來源驗證這些行為。

圖例目前不列船次，接入時在 component.js 的圖例陣列加上 `'boat'`。教練、舵手若沒有 `memberId`，不會出現在他的行事曆，須在 7-4 先處理對應。

## 7-7 在隊員首頁重用月曆

```js
// page-router.js：/home 的 script 另外載入 /calendar.js
// client.js：內容產生後，把月曆放進指定元素
root.innerHTML = `…<div data-home-calendar></div>…`;
void window.rpCalendar?.mount(root.querySelector('[data-home-calendar]'));   // 可選 { date: '2027-01-09' }
```

- 頁面載入時已存在的 `[data-calendar]` 會自動顯示；登入後才產生的內容用 `mount()`。
- 元件自己取資料、處理未登入與錯誤，不需要傳入帳號或隊員。樣式在 `shared/site.css` 的 `.calendar-*`，窄螢幕顯示短字、760px 以上顯示標題。
- 同一頁可同時載入 `/activities.js` 與 `/calendar.js`。

## 加入外部行事曆

- 使用者主動按、單次匯出。不用 Google API、OAuth 或背景同步；日後異動不會更新，畫面與事件說明都有註明。
- **標題固定為「練習」或「活動」**，不帶活動名稱、隊名、名單、意願備註與本站網址。會帶日期、時間與**地點**，所以幹部填地點時不要寫隊名或聯絡資料。
- 時段未公布的練習為全天事件，標題加「（時間待公布）」。只有開始時間就不補結束時間；跨日但沒有結束時間改為全天，開始時間寫在說明。
- 已取消、已結束、本人選「不參加」的練習不提供。
- ICS 使用 `TZID=Asia/Taipei`、固定 UID、CRLF、75 位元組折行。重複下載同一事件時，多數行事曆會更新原事件；各程式行為不同，仍以實機為準。
- 伺服器以 `inline` 回傳 ICS，讓 iPhone 直接顯示加入畫面，其他裝置會下載。主畫面 App 與 LINE 內建瀏覽器的行為待實機確認。
