# LINE Bot 開發計畫與交接

最後更新：2026-12-21（Claude，第一階段）。接手 AI 請先讀本文件、`AGENTS.md` 及最新 commit，已定案需求不必重新討論。

## 架構（已採用）

- 整合在現有 Worker：`worker/line.js`，路由 `POST /line/webhook`（於 `worker/index.js` 分派，`scripts/build.sh` 已納入合併清單）。
- 沿用既有 D1／R2／API 與業務邏輯，不另建資料庫、不新增資料表。無額外固定費用，不使用付費 AI API。
- 未設定 Secrets 時 `/line/webhook` 回 404，不影響網站。
- 簽章：以 Channel Secret 對原始 body 做 HMAC-SHA256 並以 Base64 比對 `x-line-signature`（固定時間比較）。驗證請求（空 events）回 200。
- 指令入口：`worker/line.js` 的 `lineCommand()`；回傳 `null` 代表不回覆（群組不插話）。回覆使用 Reply API。
- Secrets：`LINE_CHANNEL_SECRET`、`LINE_CHANNEL_ACCESS_TOKEN`（Cloudflare Secrets，不進 Git）。
- 測試：`npm run build && npm run test:line`（合成簽章與事件，不連 LINE）。

## 已確認需求（摘要，完整內容見站主委託文）

1. 定位：私聊與群組皆可；被動觸發，群組一般聊天不插話；不強制綁定；不稱隊員為「會員」。
2. 隊員綁定：僅私聊；輸入隊員編號＋暱稱，兩者皆須符合主檔；LINE User ID 與隊員主鍵一對一永久關聯；不覆蓋既有綁定；可自行解綁、幹部可協助解除。編號與暱稱為公開資訊，綁定僅供辨識，不得藉此取得敏感個資、私人附件、補件授權或幹部權限。
3. 排船查詢（核心）：預設今天及未來已發布公開排船，依日期、時段、船次排序；完整座位圖（Flex 或動態圖片皆可）；多船分開；過多時分頁，不省略；附完整排船網站連結；支援指定日期、姓名／暱稱篩選（含無主檔的臨時參與者）、已綁定者查自己。參考 `worker/dispatch.js`、`web/dispatch*.js`、`GET /api/dispatch`。注意既有 API 筆數限制與公開範圍。
4. 天氣與河道：直接在 LINE 呈現練習地點天氣（沿用 `worker/river.js`、`web/river-weather.js`）；卡片可直接開啟外部攝影機網址，攝影機沿用既有管理設定。
5. 公告：直接顯示近期有效公告標題與內容，沿用 `GET /api/notices` 邏輯，不建 LINE 專用資料。
6. 隊員清單：一般功能查公開欄位；已綁定者可改自己的體重、槳側等一般資料，共用既有驗證，不擴大到賽務或幹部操作。
7. 公告推播（後續、低優先）：與網站發布獨立；幹部手動、僅限指定群組、可重複推播；沿用公告管理權限；記錄結果／時間／操作人；免費額度用盡須告知；預設免費方案；屆時再建表。

## 尚未定案（僅記錄，不開發）

賽事查詢與補件連結授權方式；繳費查詢與跳轉帶入編號；正式指令與別名；Rich Menu；Quick Reply／Flex 設計；其他通知提醒。

## Bot 吉祥物（2026-12-21，GPT）

- 角色名稱：歐噴槳。六色彩虹頭（紅、橙、黃、綠、藍、紫）、親切五官、龍舟槳握柄與揮手造型。
- 全身透明 WebP：`web/campaign/campaign-open-paddle.webp`（459×817）。
- LINE 官方帳號大頭照 PNG：`web/campaign/campaign-open-paddle-avatar.png`（768×768，134 KB，符合 3 MB 上傳限制）。
- 大頭照由站主在 LINE 官方帳號後台設定；本次只新增美術素材及交接，不變更 Bot 功能或首頁。

## 開發順序與完成條件

| 階段 | 內容 | 完成條件 | 狀態 |
| --- | --- | --- | --- |
| 1-01 | 頁尾加入 Claude 署名、README 更新 | 頁尾含 Claude 連結並部署 | 程式完成，待推送 |
| 1-02 | Webhook 骨架、簽章驗證、測試指令 | `npm run test:line` 通過 | 完成（合成測試） |
| 1-03 | LINE／Cloudflare 串接 | 站主在 LINE 傳「測試」收到回覆 | 待站主設定 |
| 2 | 公告、隊員查詢、天氣河道 | 各指令可用 | 未開始 |
| 3 | 排船查詢與座位圖、綁定 | 同上 | 未開始 |
| 4 | 隊員自助修改、公告推播 | 同上 | 未開始 |

## 串接步驟（站主）

1. [LINE Developers](https://developers.line.biz/console/) → 建立 Provider → 建立 **Messaging API** Channel（會同時建立 LINE 官方帳號）。
2. Channel「Basic settings」複製 **Channel secret**；「Messaging API」分頁發行 **Channel access token (long-lived)**。
3. Cloudflare → Workers & Pages → `rainbow-punch` → Settings → Variables and Secrets → 新增 Secret：`LINE_CHANNEL_SECRET`、`LINE_CHANNEL_ACCESS_TOKEN`，儲存並部署。
4. LINE「Messaging API」→ Webhook URL 填 `https://rainbow-punch.e64009117.workers.dev/line/webhook`，開啟 **Use webhook**，按 **Verify** 應顯示成功。
5. 同頁「LINE Official Account features」→ 點 Edit 進入 LINE Official Account Manager → 回應設定：**關閉**自動回應訊息，**允許加入群組**（Allow bot to join group chats）。
6. 用 Messaging API 分頁的 QR Code 加好友，傳「測試」，應回覆「彩虹重擊 Bot 運作中」；把 Bot 拉進群組傳「測試」同樣應回覆，閒聊則不回。

## 目前狀態與接手位置

- 推送：本次 Claude 環境無 GitHub 寫入權限，commit 已保留於本機並以 patch 交付，尚未進入 `main`，Cloudflare 未部署。
- 接手：套用 patch 並推送 `main` → 站主完成串接步驟 → 從 `lineCommand()` 開始加指令（建議先公告、再排船）。
