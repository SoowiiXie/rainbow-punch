# LINE Bot 歐噴槳

> 查詢縮減進行中（阿水 2026/12/27 同意）：個人查詢與修改改到網站，群組點名保留。第一批已完成：說明卡片不再列這些指令，但指令仍可用。**阿水通知圖文選單已換好後**，才做第二批：刪掉「我的資料、改體重／槳側／暱稱、排船、我的船次／繳費／賽事／補件／練習／活動／出席／行事曆／提醒」，私訊傳舊指令只回「請到網站查看」與連結，群組不回應。不做公告推播。

- server.js：Webhook 簽章、指令分派、Flex 訊息與查詢；/line/webhook。personal.js：練習、活動、出席、行事曆的私訊摘要；attendance.js：群組點名與群組設定。只用 Reply API 被動回覆，不推播；群組一般聊天不插話。
- LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN 由 Cloudflare Secrets 提供，不放 GitHub。
- 圖文選單：圖檔 [open-paddle-rich-menu.jpg](../../docs/assets/open-paddle-rich-menu.jpg)，動作由阿水在 LINE 後台設定，由左至右、由上至下：

  | 格 | 類型 | 內容 |
  |---|---|---|
  | 公告 | 文字 | `公告` |
  | 排船 | 連結 | `https://rainbow-punch.e64009117.workers.dev/dispatch` |
  | 天氣 | 文字 | `天氣` |
  | 隊員首頁 | 連結 | `https://rainbow-punch.e64009117.workers.dev/home` |
  | 抽早餐 | 文字 | `抽早餐` |
  | 說明 | 文字 | `說明` |

## 身分（2.0 第五階段）

私人聊天的 LINE user ID（webhook 已驗簽）→ `account_line_logins.line_sub` → `accounts` → `accounts.member_id` → `dispatch_members.id`。

- `lineAccount()` 每次指令重新查詢；帳號停用、解除 LINE、改綁後立即失效。需 Login 與 Messaging API 在同一 Provider。
- 群組與多人聊天一律視為訪客，不查詢發話者身分。唯一例外是[群組點名](#群組點名)，只用來驗權，不會讓個人功能在群組開放。
- 個人功能都經 `lineSelf()`：限私人聊天，未註冊、停用、待改密碼、未連結主檔各有提示。新增個人功能時也要用它。
- 舊的 `line_bindings`（0024、0025）只留紀錄，Bot 不讀不寫，不得作為授權依據。「綁定 編號 暱稱」已停用，只回引導文字。

## 指令

| 指令 | 群組 | 私人聊天 |
|---|---|---|
| `公告` | 只有公開公告 | 依帳號身分：公開／隊內／幹部，規則同網站 `visibleNotices()` |
| `排船`、`我的船次`、`我的排船`、`排船 12/25` | 只引導到私訊或網站 | 本人已公布的船次、時段、地點與自己的座位；不含同船名單與體重 |
| `天氣`、`河道` | 天氣卡片與 /river | 同左 |
| `抽早餐`、`早餐吃什麼` | 抽一間今天有開的早餐店，可開地圖、傳給朋友（開 LINE 分享畫面，文字與網頁版相同）、再抽一次；不需連結帳號，整句相同才回，不記錄。名單見 [breakfast](../breakfast/README.md) | 同左 |
| `說明`、`測試` | 使用說明 | 同左 |
| `我的資料`、`隊員` | 引導到私人聊天或網站 | 本人編號、暱稱、體重、槳側；後面加別人的名字也只回本人 |
| `改體重 65`、`改槳側 左`、`改暱稱 新暱稱` | 同上 | 修改本人資料 |
| `我的繳費`（私聊可說 `繳費`） | 同上 | 本人項目與狀態，登記仍在 /fees |
| `我的賽事`、`我的補件`（私聊可說 `賽事`、`補件`、`缺件`） | 同上 | 本人賽事與缺件名稱，連到 /race-entry |
| `我的練習`、`我的活動`、`我的出席`、`我的行事曆`（私聊可省略「我的」） | 同上 | 本人摘要與前往網站的按鈕；修改意願、報名仍在網站 |
| `我的提醒`（私聊可說 `提醒`、`待辦`） | 同上 | 與隊員首頁相同的提醒 |
| `我的綁定` | 同上 | LINE、網站帳號與主檔的連結狀態，不顯示 LINE user ID |
| `解除綁定`、`綁定 …` | 說明文字 | 說明文字；解除須聯絡超級管理員 |
| `阿水未到`、`阿水請假`、`阿水到了`、`阿水已到`、`阿水遞補` | 見[群組點名](#群組點名) | 提示到群組或網站 |
| `點名說明` | 用法；未啟用時只回超管 | 具訓練管理權限者看到用法 |

- 改指令時同步更新 `lineHelpMessage()`。
- 修改資料與網站共用 `writeSelf()`：體重必填，不能清除；暱稱規則見 [members](../members/README.md#暱稱規則)；停用隊員與網站相同，可查看及更新自己的資料。稽核 `member.self_updated` 記本人帳號，來源標 `line`。
- 不經 Bot 顯示或修改證號、聯絡電話、緊急聯絡人、照片與繳費證明。

## 群組點名

正常到場不用傳，只登記例外。寫入一律經過 training 的 `markAttendance()`，與網站共用驗證、版本與稽核（來源標 `line`）。

| 指令 | 結果 |
|---|---|
| `阿水未到`、`阿水請假` | 登記例外；不在當日名單時不寫入 |
| `阿水到了`、`阿水已到` | 更正先前的未到或請假；沒有例外時不寫入，不在名單時也不會新增 |
| `阿水遞補`、`阿水補位` | 沒填參加、當天臨時來補位的人，加入名單並算有出席（與網站「臨時參加」相同，隊長的需求）；不改意願，也不產生練習費。已在名單上的人不寫入 |
| `#12 未到` | 用隊員編號指定；同名或純數字有歧義時需加 `#` |

- **啟用**：超管在該群組傳 `啟用點名`，停用傳 `停用點名`；離開群組後可私訊 `停用全部點名`。設定為 `site_settings` 的 `line.attendance_group:<groupId>`，沒有資料就是停用；稽核只留識別末六碼。
- **操作者**：LINE 已連結有效帳號，具 `training` 或為超管。沒有權限的人傳出對得上隊員的點名文字時，只回覆「沒有登記」；其他聊天不回應。
- **日期**：處理當下的台灣日期。沒有練習日、已取消都不寫入。已完成當日紀錄時視為正式更正。
- **辨識**：暱稱須完全相同且唯一（含停用隊員），不比對真實姓名，不列出候選人。
- **整句才算指令**：「阿水請假因為感冒」不會登記。沒收到「已登記」或「已更正」就是沒有寫入。
- **重複與重送**：狀態相同不寫入；LINE 標示為重送的事件不執行點名與設定，因為舊訊息可能晚於後來的更正。
- 回覆只有編號、暱稱、結果與日期，不含名單、備註、船位與其他個資。每個帳號每 10 分鐘最多 120 次。

## 相依

breakfast（`drawBreakfast()`、`breakfastDate()`）、notices（`visibleNotices()`）、dispatch（`memberPublications()`）、river（`cameraList()`、`riverWeatherLocations`）、fees（`memberFees()`、`feeOwed()`、`feeRegistrationEnabled()`）、races（`ownRaces()`）、home（`selfReminders()`、`nextPractice()`）、training（`memberTrainingDays()`、`memberSeasonAttendance()`、`markAttendance()`）、activities（`memberActivities()`）、calendar（`calendarEntries()`）、members（`selfView()`、`writeSelf()`）、auth（`accountAccessFields`、`currentMember()`）。`lineAvatarUrl()` 供 LINE Login 使用。跨模組影響見 [模組索引的相依表](../../docs/module-map.md#跨模組相依)。

測試 npm run test:line、npm run test:line-training（合成簽章與事件，不連 LINE）；歷史規劃見 [LINE Bot 規劃](../../docs/archive/line-bot-plan.md)。
