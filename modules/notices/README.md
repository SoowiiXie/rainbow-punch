# 公告

- server.js：manageNotices 增改刪；fields.js / validation.js 欄位及日期、連結、可見性驗證。
- public.js：`visibleNotices(db, account)` 查詢有效、已發布且該身分看得到的公告；省略 account 即訪客。所有前台與 Bot 都用它，不要自行查詢。網站外面不顯示公告，「公開公告」只出現在隊員首頁與 LINE Bot。
- **自動下架**：`end_date` 是顯示到哪一天（含當天，臺北日期），到期後不再出現在隊員首頁與 LINE，改由 `pastNotices(db, account)` 列在隊員首頁的「歷史公告」（最近 50 則，沿用可見範圍）；置頂公告也一樣。空白代表不自動下架，0042 之前的公告都是空白。新公告未指定時為一個月（`dates.js`，後台、API、MCP 相同）；延長日期就會重新顯示。手動停用的公告不列入歷史公告。
- admin.js / admin-actions.js：後台表單及送出、編輯、刪除操作。
- **通知**：表單的「儲存後發送通知」新增時預設勾、編輯時預設不勾，「顯示公告」新增時也預設勾（阿水，2026/12/24）；勾選後由 `notifyNotice()` 通知看得到的人（隊員與幹部；幹部公告只通知幹部），點通知會開啟 `/home?notice=<id>`。還沒顯示、發布日未到或已到期的不通知，也不會到期自動補發；發布日到了再編輯勾選。API 帶 `notify: true`，回傳 `notified` 人數；未帶即不通知，MCP 不提供。
- 分類由幹部在「公告管理」新增、改名、停用（`notice_categories`，0034）。`notices.category` 存的就是分類名稱，沒有另外的分類編號；改名時同一交易更新使用中的公告。停用的分類不能再選，但既有公告可繼續編輯與顯示。
- 公告是純文字資訊，需要回覆或報名的事項請用 [活動](../activities/README.md)。
- 資料 notices（0000、0004、0030、0042）。`viewer_scope`：public 公開、member 隊內、staff 幹部，決定誰看得到，新增預設 member；`audience` 是已移除的競選主題欄位：新公告一律 `shared`，舊的 `campaign` 公告不再顯示，不要再使用。`visible` 為啟用開關，另有置頂與發布日期。
- LINE Bot 群組只給公開公告，私人聊天依網站帳號身分；站主 MCP 可管理全部。隊員可自行註冊，隊內公告勿放個資或欠費名單。
- API /api/notices、/api/admin/notices、/api/admin/notices/categories；MCP content_manage、site_query。測試 tests/portal.mjs、tests/site.mjs、tests/river.mjs。

## 翻譯（7-12）

公告表單的「儲存後產生翻譯」與編輯畫面的「翻譯」區塊由 [translation](../translation/README.md) 提供，本模組只呼叫。`visibleNotices()` 永遠回傳原文；網站畫面另以 `withTranslations()` 附上目前語言的譯文，可見範圍不變。LINE 與 MCP 不附譯文。改標題或內文後舊譯文自動失效，只改置頂、分類或日期不受影響。
