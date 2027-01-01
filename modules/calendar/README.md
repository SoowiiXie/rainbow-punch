# 個人行事曆

阿水維護共用契約；各來源由負責的模組維護。規則以本頁為準。

即時合併各模組的資料，**沒有自己的資料表、不複製業務資料**，來源改了行事曆就跟著變。沒有 migration。

- server.js：`calendarProviders` 來源清單、`calendarEntries()` 合併、`/api/me/calendar`。
- export.js：Google 日曆連結與 ICS 檔。
- component.js：可重用的月曆元件；page.js：`/calendar` 頁的外框。手機在月曆上左右滑可換月份（與 ‹ › 相同）。點日期以 `<dialog>` 小視窗顯示當天事項，可修改意願時由按鈕選取狀態表示目前回覆，不重複列標籤，未填及唯讀時仍顯示目前意願；按「參加／尚未確定／不參加」立即送出；備註另外儲存。`?date=` 會直接打開那一天。送出後若還有未填的練習日，會出現「下一個未填」按鈕；對元件送出 `rp:answer` 事件則從第一個未填的日期開始。
- 送出意願後，`PUT /api/me/training/intentions` 回傳的 `owed`（財務的 `feeSummary()`）大於 0 時，視窗內提醒本人未繳合計。只是提醒，不阻擋送出；行事曆事件本身仍不含欠費。
- `shared/calendar-links.js`：「加入行事曆」彈窗，行事曆與活動詳情共用；提供 Google 日曆與 Apple／Outlook（ICS），標題旁提示單次加入、不會同步。行事曆日期詳情有地點時與地圖並排。
- 測試 `npm run test:calendar`。

## 顯示範圍（已定案）

2026/12/23 阿水與隊長 Travis 確認：**一般活動與賽事只有確認參加後才顯示**，未報名、不參加的都不列，避免手機月曆過度擁擠。練習日全部顯示並依意願狀態區分；船次只顯示本人所在且已公布的。現有程式即為此行為。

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

- 練習另有 `attendance`：幹部完成確認後的本人出席結果（`present`／`no_show`／`excused`／`not_expected`），尚未確認為 null，不由意願推算。月曆上過去的練習日優先顯示它；沒有結果也沒填過意願時只寫「練習」。
- 來源只回傳本人的事件，不得含其他隊員、體重、證號與欠費。`key` 必須固定且唯一，ICS 的 UID 由它產生。
- 沒有日期的活動、未連結活動的舊賽事、未報名或已取消報名的活動都不出現。整場取消的活動仍顯示為已取消。
- 單一來源失敗時其他照常顯示，並標示 `incomplete`。

## 已公布船次（7-4 已接入）

來源為 dispatch 的 `memberBoatEvents()`：本人所在的每艘已公布船一筆，`key` 為 `boat:<船次 id>`，同日二刷顯示兩筆。當天有有效船次時，練習不再顯示「時間待公布」、改由各船次分別匯出，意願仍可在期限內修改。練習取消時船次一併顯示已取消。教練與舵手須先對應隊員主檔才會出現。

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

匯出到外部行事曆的標題與說明依介面語言產生（7-11），仍只寫「練習」或「活動」的中性名稱。
