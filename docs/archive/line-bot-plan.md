# LINE Bot 開發計畫與交接

> 2026/12/21 模組化後的程式位置見 [功能模組索引](../module-map.md)；下文既有階段進度／歷史紀錄保留原意。

> 2026/12/22 起：身分改用網站帳號，「綁定 編號 暱稱」停用，私聊公告依身分顯示。現行指令與規則以 [modules/line/README.md](../../modules/line/README.md) 為準，以下為歷史紀錄。

最後更新：2026-12-21（Claude，階段 1 至 4-03 已完成，待站主驗收）。接手 AI 請先讀本文件、`AGENTS.md` 及最新 commit，已定案需求不必重新討論。

## 架構（已採用）

- 整合在現有 Worker：`modules/line/server.js`，路由 `POST /line/webhook`（於 `worker/index.js` 分派，`scripts/source-manifest.json` 已納入合併清單）。
- 沿用既有 D1／R2／API 與業務邏輯，不另建資料庫。僅為綁定新增 `line_bindings`（`drizzle/0024`、`0025`），其餘功能不新增資料表。無額外固定費用，不使用付費 AI API。
- 未設定 Secrets 時 `/line/webhook` 回 404，不影響網站。
- 簽章：以 Channel Secret 對原始 body 做 HMAC-SHA256 並以 Base64 比對 `x-line-signature`（固定時間比較）。驗證請求（空 events）回 200。
- 指令入口：`modules/line/server.js` 的 `lineCommand()`；回傳 `null` 代表不回覆（群組不插話）。回覆使用 Reply API。
- Secrets：`LINE_CHANNEL_SECRET`、`LINE_CHANNEL_ACCESS_TOKEN`（Cloudflare Secrets，不進 Git）。
- 測試：`npm run build && npm run test:line`（合成簽章與事件，不連 LINE）。

## 已確認需求（摘要，完整內容見站主委託文）

1. 定位：私聊與群組皆可；被動觸發，群組一般聊天不插話；不強制綁定；不稱隊員為「會員」。
2. 隊員綁定：僅私聊；輸入隊員編號＋暱稱，兩者皆須符合主檔；LINE User ID 與隊員主鍵一對一永久關聯；不覆蓋既有綁定；可自行解綁、幹部可協助解除。編號與暱稱為公開資訊，綁定僅供辨識，不得藉此取得敏感個資、私人附件、補件授權或幹部權限。
3. 排船查詢（核心）：預設今天及未來已發布公開排船，依日期、時段、船次排序；完整座位圖（Flex 或動態圖片皆可）；多船分開；過多時分頁，不省略；附完整排船網站連結；支援指定日期、姓名／暱稱篩選（含無主檔的臨時參與者）、已綁定者查自己。參考 `modules/dispatch/`、`GET /api/dispatch`。注意既有 API 筆數限制與公開範圍。
4. 天氣與河道：直接在 LINE 呈現練習地點天氣（沿用 `modules/river/server.js`、`modules/river/weather.js`）；卡片可直接開啟外部攝影機網址，攝影機沿用既有管理設定。
5. 公告：直接顯示近期有效公告標題與內容，沿用 `GET /api/notices` 邏輯，不建 LINE 專用資料。
6. 隊員清單：一般功能查公開欄位；已綁定者可改自己的體重、槳側等一般資料，共用既有驗證，不擴大到賽務或幹部操作。
7. 公告推播（後續、低優先；此處的「推播」與費用都指 LINE Bot，不是 2.0 的免費 Web Push，見 [notifications](../../modules/notifications/README.md)）：與網站發布獨立；幹部手動、僅限指定群組、可重複推播；沿用公告管理權限；記錄結果／時間／操作人；免費額度用盡須告知；預設免費方案；屆時再建表。

## 尚未定案（僅記錄，不開發）

賽事查詢與補件連結授權方式；正式指令與別名；其他通知提醒。（繳費查詢已於 2026-12-21 由站主確認為正式需求，見階段 4-03。）

## Bot 吉祥物（2026-12-21，GPT）

- 歐噴槳：六色彩虹拳隊徽瀏海、實心黑圓眼、短槳柄、彩重隊徽及揮手造型。
- 共用全身透明 WebP：原檔 `web/campaign/campaign-open-paddle.webp`（800×1200），現保留於 `v1.0.0` Tag，2.0 不再使用；不另製作大頭照。
- 首頁隊務服務已新增歐噴槳卡片，位於槳晚安下方，台詞「比起彩虹，我更喜歡你🌈」。LINE Bot 籌備中，卡片暫無連結。

## LINE 圖文選單素材（2026-12-21，GPT）

- 最新上傳素材：[歐噴槳圖文選單](../assets/open-paddle-rich-menu.jpg)，JPEG，2500×1686 px，752,518 bytes（小於 1 MB）。
- 2 排 3 欄，由左至右、由上至下：公告、排船、天氣、隊員、我的繳費、說明。排船沿用先前「我的排船」插畫；隊員為歐噴槳持識別證；我的繳費為歐噴槳持錢包及收據。
- 站主已於 2026-12-21 在 LINE Official Account app 換成此新圖並重設六格「傳送文字」動作，依序為 `公告`、`排船`、`天氣`、`隊員`、`我的繳費`、`說明`，私聊實測可用。`排船 自己` 指令仍保留，只是選單不再放。圖文選單只能在 LINE 後台編輯，與 Worker 程式無關；改指令名稱時需同步改選單動作文字。
- 待站主確認：圖文選單是否不會出現在群組（官方文件未明確說明，預期僅顯示於一對一聊天室）。

## 開發順序與完成條件

| 階段 | 內容 | 完成條件 | 狀態 |
| --- | --- | --- | --- |
| 1-01 | 頁尾加入 Claude 署名、README 更新 | 頁尾含 Claude 連結並部署 | 完成 |
| 1-02 | Webhook 骨架、簽章驗證、測試指令 | `npm run test:line` 通過 | 完成（合成測試） |
| 1-03 | LINE／Cloudflare 串接 | 站主在 LINE 傳「測試」收到回覆 | 完成（2026-12-21 私聊及群組測試通過） |
| 2-01 | 公告查詢（指令：公告／最新公告／公告查詢） | 回覆有效公告，遵守發布日期、顯示狀態與 `shared`／`official` 範圍；最多 4 則，其餘附網站連結 | 完成（合成測試），待站主實機驗收 |
| 2-02 | 隊員公開查詢（指令：`隊員 編號或暱稱`、`查隊員 …`） | 只回公開欄位（編號、暱稱、體重、槳側），僅啟用隊員，最多 10 筆；純聊天不觸發 | 完成（合成測試），待站主實機驗收 |
| 2-03 | 天氣河道（指令：`天氣`、`練習天氣`、`河道`、`河道天氣`） | Flex 輪播卡片，每個練習地點一張；點卡片或按鈕直接開外部攝影機網址；氣象沿用 Open-Meteo 與網站座標，失敗時仍可開攝影機 | 完成（合成測試），待站主實機驗收 |
| 3-01 | 排船查詢（指令：`排船`、`排船 12/25`、`排船 姓名`、`排船 … 第2頁`） | Flex 輪播，每船一張完整座位圖（左右槳、排、體重、槳側、他船、舵手、教練熱身、重量統計）；預設今天起；每頁 5 艘，下一頁以 Quick Reply 續查；姓名篩選命中座位標色；名單未公開時不顯示座位與姓名查詢 | 完成（合成測試），待站主實機驗收 |
| 3-02 | 隊員綁定（`綁定 編號 暱稱`、`解除綁定`、`我的綁定`）與 `排船 自己` | 僅私聊綁定；編號與暱稱皆須符合啟用中隊員；一帳號對一隊員、一隊員對一帳號，不覆蓋既有綁定；`排船 自己` 以暱稱及真名比對座位名字 | 完成（合成測試；新增 `drizzle/0024_line_bindings.sql`，隨 main 建置自動套用），待站主實機驗收。幹部協助解除綁定尚未做 |
| 4-01 | 隊員自助修改（`改體重 65`、`改體重 清除`、`改槳側 左`、`改暱稱 新暱稱`） | 僅私聊、已綁定本人；驗證與版本檢查沿用網站公開編輯的 `memberData()`；稽核紀錄 actor 為 `line`；不碰賽務資料與社群帳號 | 完成（合成測試），待站主實機驗收 |
| 4-02a | 後台解除 LINE 綁定；綁定時記錄 LINE 名稱與頭像網址 | 後台「隊員清單」每列顯示「LINE 已綁定：名稱＋頭像」與「解除 LINE 綁定」按鈕；僅超級管理員；稽核 `line_binding.removed`；`line_user_id` 不出現在任何後台輸出 | 完成（合成測試；新增 `drizzle/0025_line_binding_profile.sql`），待站主驗收 |
| 4-03 | 我的繳費（指令：`我的繳費`、`繳費狀態`，私聊也可只說 `繳費`） | 僅私人聊天（群組提示改私聊）；已綁定且啟用隊員查自己的啟用收費項目，Flex 單張卡片列項目名稱、必繳／自願、應繳金額（含個人覆寫）、已繳／未繳；未繳項目與「開啟繳費網頁」按鈕帶入 `/fees?member=編號&fee=項目`；登記未開放（`fee_registration_enabled`）時不放任何連結並顯示「尚未開放繳費登記」；未綁定者提示綁定方式並附 `/fees`；最多顯示 10 項，摘要統計全部啟用項目，其餘請至網頁；不顯示實繳金額、繳款方式、後五碼、備註、證明；沿用 `fee_entries`／`fee_items`，不新增資料表、不改 `/api/fees`；不加 Quick Reply | 完成（合成測試），待站主驗收 |
| 4-02b | 公告推播到群組 | 同上 | 未開始（優先度低） |

## 目前指令（暫定，正式指令與別名尚未定案）

`說明`、`測試`、`公告`、`天氣`、`隊員 編號或暱稱`、`排船［日期｜姓名｜自己］［第N頁］`、`綁定 編號 暱稱`、`解除綁定`、`我的綁定`、`改體重`、`改槳側`、`改暱稱`、`我的繳費`。

- 「說明」為 Flex 輪播三張卡片（一般功能／隊員身分綁定／隊員專屬功能），第 1 張底部有「彩重官網」「Instagram」按鈕，只列主要操作、不列別名與空格規則；內容在 `lineHelpMessage()`，改指令時要同步更新。
- 解析在 `lineCommand()`（NFKC 正規化，全形可用）。參數形式明確（日期、編號、數字、槳側用語）時可省略空格；姓名、暱稱類參數必須空格，避免群組閒聊誤觸發。
- 群組內看不懂的話一律不回；私人聊天看不懂時提示「傳說明」。

## 串接步驟（站主）

1. [LINE Developers](https://developers.line.biz/console/) → 建立 Provider → 建立 **Messaging API** Channel（會同時建立 LINE 官方帳號）。
2. Channel「Basic settings」複製 **Channel secret**；「Messaging API」分頁發行 **Channel access token (long-lived)**。
3. Cloudflare → Workers & Pages → `rainbow-punch` → Settings → Variables and Secrets → 新增 Secret：`LINE_CHANNEL_SECRET`、`LINE_CHANNEL_ACCESS_TOKEN`，儲存並部署。
4. LINE「Messaging API」→ Webhook URL 填 `https://rainbow-punch.e64009117.workers.dev/line/webhook`，開啟 **Use webhook**，按 **Verify** 應顯示成功。
5. 同頁「LINE Official Account features」→ 點 Edit 進入 LINE Official Account Manager → 回應設定：**關閉**自動回應訊息，**允許加入群組**（Allow bot to join group chats）。
6. 用 Messaging API 分頁的 QR Code 加好友，傳「測試」，應回覆「彩虹重擊 Bot 運作中」；把 Bot 拉進群組傳「測試」同樣應回覆，閒聊則不回。

## 目前狀態與接手位置

- 已推送 `main` 並部署。LINE 官方帳號「歐噴槳」（`@838rusyp`，好友連結 `https://line.me/R/ti/p/@838rusyp`）已串接，Secrets 已設定，Webhook Verify 成功，私聊與群組皆回覆「測試」，群組閒聊不回覆。首頁「歐噴槳：LINE Bot」卡片連到好友連結（角色圖由站主另請 GPT 設計，完成後再替換）。
- 綁定資料表 `line_bindings(line_user_id, member_id UNIQUE, bound_at)`。綁定只用於辨識，不授予任何額外權限；失敗訊息一律不透露編號是否存在。
- 注意：排船沿用 `publicDispatch()`，其 SQL 上限為 60 艘（未來場次優先）。姓名篩選只比對座位上公開的名字，不查隊員主檔，以免洩漏暱稱與真名的對應。
- 幹部解除綁定（2026-12-21 站主決定，已完成）：做在後台隊員清單。`GET /api/admin/member-profiles` 以 LEFT JOIN 帶出 `line_bound_at`、`line_name`、`line_picture`（`line_user_id` 不輸出）；`DELETE /api/admin/member-profiles/:id/line-binding` 解除，僅 super 可用。
- 後台聯絡輔助（2026-12-22）：隊員「編輯一般資料」中，點 LINE 名稱會複製（供幹部到 LINE 搜尋）；已填社群帳號者另有「開啟 LINE／Instagram」按鈕（`https://line.me/ti/p/~ID`、`https://www.instagram.com/帳號/`）。LINE 的 userId 無法用來開啟一對一聊天；對方關閉 ID 搜尋時 LINE 連結是否可用尚待實測。
- LINE 個資：綁定成功時呼叫 Profile API，只存顯示名稱（最多 100 字）與頭像網址（僅接受 LINE 官方圖床 `*.line-scdn.net`（https），後台頁 CSP 只開放此網域），不存狀態訊息、不複製圖檔。取不到不影響綁定。「我的綁定」會順便更新（補舊綁定、名稱變更）。解除綁定（隊員自己或幹部）即整列刪除。綁定成功訊息已告知會記錄名稱與頭像。名稱可被本人隨時改，只供核對，不作為身分依據。
- 接手：下一階段為公告推播；尚未定案項目見上方清單。
