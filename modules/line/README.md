# LINE Bot 歐噴槳

- server.js：Webhook 簽章、指令分派、Flex 訊息與查詢；/line/webhook。只用 Reply API 被動回覆，不推播；群組一般聊天不插話。
- LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN 由 Cloudflare Secrets 提供，不放 GitHub。
- 圖文選單六格：公告、排船、天氣、隊員、我的繳費、說明；圖檔 docs/assets/open-paddle-rich-menu.jpg，動作文字在 LINE 後台設定，現有指令全部相容。

## 身分（2.0 第五階段）

私人聊天的 LINE user ID（webhook 已驗簽）→ `account_line_logins.line_sub` → `accounts` → `accounts.member_id` → `dispatch_members.id`。

- `lineAccount()` 每次指令重新查詢；帳號停用、解除 LINE、改綁後立即失效。需 Login 與 Messaging API 在同一 Provider。
- 群組與多人聊天一律視為訪客，不查詢發話者身分。
- 個人功能都經 `lineSelf()`：限私人聊天，未註冊、停用、待改密碼、未連結主檔各有提示。新增個人功能時也要用它。
- 舊的 `line_bindings`（0024、0025）只留紀錄，Bot 不讀不寫，不得作為授權依據。「綁定 編號 暱稱」已停用，只回引導文字。

## 指令

| 指令 | 群組 | 私人聊天 |
|---|---|---|
| `公告` | 只有公開公告 | 依帳號身分：公開／隊內／幹部，規則同網站 `visibleNotices()` |
| `排船`、`排船 12/25`、`排船 第2頁` | 場次與船型 | 同左 |
| `排船 自己`、`排船 姓名`、`我的排船` | 尚未開放（第七階段） | 同左 |
| `天氣`、`河道` | 天氣卡片與 /river | 同左 |
| `說明`、`測試` | 使用說明 | 同左 |
| `我的資料`、`隊員` | 引導到私人聊天或網站 | 本人編號、暱稱、體重、槳側；後面加別人的名字也只回本人 |
| `改體重 65`、`改槳側 左`、`改暱稱 新暱稱` | 同上 | 修改本人資料 |
| `我的繳費`（私聊可說 `繳費`） | 同上 | 本人項目與狀態，登記仍在 /fees |
| `我的賽事`、`我的補件`（私聊可說 `賽事`、`補件`、`缺件`） | 同上 | 本人賽事與缺件名稱，連到 /race-entry |
| `我的提醒`（私聊可說 `提醒`、`待辦`） | 同上 | 與隊員首頁相同的提醒 |
| `我的綁定` | 同上 | LINE、網站帳號與主檔的連結狀態，不顯示 LINE user ID |
| `解除綁定`、`綁定 …` | 說明文字 | 說明文字；解除須聯絡超級管理員 |

- 改指令時同步更新 `lineHelpMessage()`。
- 修改資料與網站共用 `writeSelf()`：體重必填，不能清除；停用隊員與網站相同，可查看及更新自己的資料。稽核 `member.self_updated` 記本人帳號，來源標 `line`。
- 不經 Bot 顯示或修改證號、聯絡電話、緊急聯絡人、照片與繳費證明。

## 相依

notices（`visibleNotices()`）、dispatch（`publicDispatch()`）、river（`cameraList()`、`riverWeatherLocations`）、fees（`memberFees()`、`feeOwed()`、`feeRegistrationEnabled()`）、races（`ownRaces()`）、home（`selfReminders()`）、members（`selfView()`、`writeSelf()`）、auth（`accountAccessFields`、`currentMember()`）。`lineAvatarUrl()` 供 LINE Login 使用。跨模組影響見 [模組索引的相依表](../../docs/module-map.md#跨模組相依)。

測試 npm run test:line（合成簽章與事件，不連 LINE）；歷史規劃見 [LINE Bot 規劃](../../docs/line-bot-plan.md)。
