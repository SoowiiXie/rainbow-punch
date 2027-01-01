# 公告

- server.js：manageNotices 增改刪；fields.js / validation.js 欄位及日期、連結、可見性驗證。
- public.js：`visibleNotices(db, account)` 查詢有效、已發布且該身分看得到的公告；省略 account 即訪客。前台與 Bot 都從這個檔案取，不要自行查詢。網站外面不顯示公告，「公開公告」只出現在登入後的頁面與 LINE Bot。
- **隊員首頁**：`homeNotices()` 只查置頂在前的五則（置頂算在內）與總數；總數含已結束的。只要總數大於 0，下面就出現「查看全部公告（共 N 則）」（12/26 決定）。
- **全部公告 `/notices`**（page.js、client.js、notices.css）：登入才能看。只有打開這一頁才呼叫 `GET /api/me/notices` 一次載入全部，搜尋與分類都在手機上篩選全部資料；畫面分顯示中及已結束（歷史預設收合，搜尋或只有歷史結果時展開），各組每頁 10 則；現行公告維持置頂在前、其餘日期新到舊。清單摘要保留標題、分類、日期與置頂，搜尋時另顯示命中摘要；點選公告開啟全文。LINE Bot 的「完整公告」連到這裡；從 LINE 點進來不帶登入 Cookie，所以外框一律送出，由 API 檢查登入。
- **搜尋**（view.js）：找標題、內文、分類與目前語言的譯文；多個詞用空格分開、全部要符合，可以在不同欄位；不分大小寫與全形半形。符合的字以 `<mark>` 標示，摘要從找到的地方開始。
- view.js 的 `rpNotices.open()` 是首頁與 `/notices` 共用的小視窗。
- **自動下架**：`end_date` 是顯示到哪一天（含當天，臺北日期），隔天起不再出現在隊員首頁與 LINE，在 `/notices` 標「已結束」；置頂公告也一樣。空白代表不自動下架，**新增未指定時就是空白**（阿水 12/25 決定，後台、API、MCP 相同；在此之前新增的公告維持原本的日期）。延長日期就會重新顯示。手動停用的公告哪裡都不列。
- admin.js / admin-actions.js：後台表單及送出、編輯、刪除操作。公告依顯示中、預定發布、已結束、隱藏分組；顯示中預設展開，其餘及各則公告預設收合，各組獨立每頁 10 則，超過才顯示分頁、刪除後修正頁碼；摘要保留置頂、對象、分類及日期。
- **通知**：表單的「儲存後發送通知」新增時預設勾、編輯時預設不勾，「顯示公告」新增時也預設勾（阿水，2026/12/24）；勾選後由 `notifyNotice()` 通知看得到的人（隊員與幹部；幹部公告只通知幹部），點通知會開啟 `/home?notice=<id>` 並打開那一則；不在首頁五則內的（較舊或已結束）以 `GET /api/me/notices/:id` 只取那一則，已刪除、停用或沒有權限看的停在首頁。還沒顯示、發布日未到或已到期的不通知，也不會到期自動補發；發布日到了再編輯勾選。API 帶 `notify: true`，回傳 `notified` 人數；未帶即不通知；AI（`content_manage`）顯示或修改公告時一定要指定。
- 分類由幹部在「公告管理」新增、改名、停用（`notice_categories`，0034）。`notices.category` 存的就是分類名稱，沒有另外的分類編號；改名時同一交易更新使用中的公告。停用的分類不能再選，但既有公告可繼續編輯與顯示。
- 公告是純文字資訊，需要回覆或報名的事項請用 [活動](../activities/README.md)。
- 資料 notices（0000、0004、0030、0042）。`viewer_scope`：public 公開、member 隊內、staff 幹部，決定誰看得到，新增預設 member；`audience` 是已移除的競選主題欄位：新公告一律 `shared`，舊的 `campaign` 公告不再顯示，不要再使用。`visible` 為啟用開關，另有置頂與發布日期。
- LINE Bot 群組只給公開公告，私人聊天依網站帳號身分；站主 MCP 可管理全部。隊員可自行註冊，隊內公告勿放個資或欠費名單。
- API /api/notices、/api/me/notices、/api/admin/notices、/api/admin/notices/categories；MCP content_manage、site_query。測試 tests/portal.mjs、tests/home.mjs（搜尋與標示）、tests/site.mjs、tests/river.mjs。

## 翻譯（7-12）

公告表單預設勾選的「儲存後產生翻譯」（含隊員個資請取消）與編輯畫面的「翻譯」區塊由 [translation](../translation/README.md) 提供，網站及 MCP 的新增／原文修改均由伺服器預設排入翻譯，含個資明確傳 translate=false。`visibleNotices()` 永遠回傳原文；網站畫面另以 `withTranslations()` 附上目前語言的譯文，可見範圍不變。LINE 與 MCP 不附譯文。改標題或內文後舊譯文自動失效，只改置頂、分類或日期不受影響。

- MCP 查詢另附 `state`（active／scheduled／ended／hidden）與 ended，依臺北日期判斷；visible 仍是原始啟用設定。
