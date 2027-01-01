# 意見信箱

隊員寫意見給幹部，可匿名或具名。隊長提出、阿水 2026/12/25 決定。

- `server.js`：`feedbackApi()`（送出）、`feedbackAdminApi()`（幹部查看與標記）。
- `page.js`、`client.js`、`feedback.css`：頁面 `/feedback`，入口在個人選單「登出」上面，登入的人都能用。
- `admin.js`：後台「意見信箱」分頁（`/central?admin=feedback`）。
- 文字在 `i18n/feedback.json`，資料表 `feedback`（0051），測試 `npm run test:feedback`。

## 匿名要真的匿名

連站主直接查資料庫也對不回本人。改這個模組、通知或記錄設定之前，先確認下面每一項仍成立：

- 資料表只有隨機編號、內容、暱稱（匿名為空）、日期與是否處理。沒有帳號、隊員編號、時刻，也沒有 rowid，看不出同一天的先後。
- 送出時不寫操作紀錄，也不用 `rateLimit()`（它會存下帳號或 IP）。
- 通知的識別另外隨機產生，存下的時間只到整點，和意見沒有關聯。送出的人自己有權限時照樣會收到通知，否則「誰沒收到」就會露餡。
- 錯誤紀錄只有錯誤名稱與訊息，不印內容或身分。
- `wrangler.jsonc` 的 `invocation_logs` 必須是 `false`：Cloudflare 的每次請求紀錄有 IP、裝置與毫秒時間。測試會檢查。
- 前端不存草稿。

表單上寫明負責的幹部可能用 AI 整理、請勿寫個人資料。這句要跟著 AI 工具走：AI 還看得到意見時不要拿掉，個資告知有寫不代表寫意見的當下看得到。

做不到的：內容寫到只有本人知道的事，仍可能被認出來。這句已寫在個資告知。匿名意見也因此無法替本人查詢或刪除。

保留 365 天到期自動刪除（阿水 2026/12/26），由 notifications 的 retention 排程以 `feedback_date` 執行，刪除後無法復原。

具名只存送出當下的暱稱；沒有暱稱時用姓名，沒連結隊員的帳號用帳號名稱。

## API

| 方法與路徑 | 內容 |
|---|---|
| `POST /api/feedback` | `{ text, anonymous }`，2,000 字內。`anonymous` 必填，沒有預設值。回 201 `{ ok }`，不回編號 |
| `GET /api/admin/feedback?status=open&page=1` | 需要 `feedback` 權限。`status=all` 看全部；網站清單每頁 10 則（帶 `page_size=10`），預設 API 與 MCP 仍每頁 30 則，日期新的在前；個別意見預設收合、顯示兩行摘要，展開可閱讀全文與標記 |
| `PATCH /api/admin/feedback/:id` | `{ handled }` |

新意見用 `notify()` 通知具 `feedback` 權限的幹部與超級管理員，只寫「收到一則新意見」，站內與推播點了都直接打開後台分頁。即時通知是阿水 2026/12/26 的決定：審查曾建議改延遲彙總（防灌爆推播與時間相關性推測），阿水選擇維持即時，不要自行改成彙總。

有 `feedback` 權限的人可以用 AI 查看與標記（`feedback_query`、`feedback_manage`，阿水 2026/12/28），呼叫同一個 `feedbackAdminApi()`，拿到的內容和後台相同；操作紀錄只記是哪位幹部用了 AI，不含意見內容。個資告知已說明。不進 LINE Bot 與完整資料匯出；D1 備份是整個資料庫，會包含。
