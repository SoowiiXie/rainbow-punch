# LINE Bot 歐噴槳

> Bot 只留公告、天氣、抽早餐、說明、我的綁定與群組點名。個人資料的查詢與修改都在網站（阿水 2026/12/27，圖文選單同日換好）。不做公告推播。

- server.js：Webhook 簽章、指令分派與 Flex 訊息；/line/webhook。attendance.js：群組點名與群組設定。只用 Reply API 被動回覆，不推播；群組一般聊天不插話。
- LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN 由 Cloudflare Secrets 提供，不放 GitHub。
- 圖文選單：圖檔 [open-paddle-rich-menu.jpg](../../docs/assets/open-paddle-rich-menu.jpg)，動作由阿水在 LINE 後台設定，由左至右、由上至下：

  | 格 | 類型 | 內容 |
  |---|---|---|
  | 公告 | 文字 | `公告` |
  | 排船 | 連結 | `https://rainbow-punch.e64009117.workers.dev/dispatch?openExternalBrowser=1` |
  | 天氣 | 文字 | `天氣` |
  | 隊員首頁 | 連結 | `https://rainbow-punch.e64009117.workers.dev/home?openExternalBrowser=1` |
  | 抽早餐 | 文字 | `抽早餐` |
  | 說明 | 文字 | `說明` |

## 身分（2.0 第五階段）

私人聊天的 LINE user ID（webhook 已驗簽）→ `account_line_logins.line_sub` → `accounts` → `accounts.member_id` → `dispatch_members.id`。

- `lineAccount()` 每次指令重新查詢；帳號停用、解除 LINE、改綁後立即失效。需 Login 與 Messaging API 在同一 Provider。
- 群組與多人聊天一律視為訪客，不查詢發話者身分。唯一例外是[群組點名](#群組點名)，只用來驗權。
- 「我的綁定」限私人聊天；未註冊、停用、待改密碼、未連結主檔各有提示（`lineAccountProblem()`）。
- 舊的 `line_bindings`（0024、0025）只留紀錄，Bot 不讀不寫，不得作為授權依據。「綁定 編號 暱稱」已停用，只回引導文字。

## 指令

| 指令 | 群組 | 私人聊天 |
|---|---|---|
| `公告` | 只有公開公告 | 依帳號身分：公開／隊內／幹部，規則同網站 `visibleNotices()` |
| 舊的個人指令：`我的資料`、`隊員`、`改體重`、`改槳側`、`改暱稱`、`排船`、`我的船次`、`我的繳費`、`我的賽事`、`我的補件`、`我的練習`、`我的活動`、`我的出席`、`我的行事曆`、`我的提醒`，含簡寫 | 不回應 | 只回「請到網站查看」與對應頁面（`lineMoved`），不查資料、不寫入 |
| `天氣`、`河道` | 天氣卡片與 /river | 同左 |
| `抽早餐`、`早餐吃什麼` | 抽一間今天有開的早餐店，可開地圖、傳給朋友（開 LINE 分享畫面，文字與網頁版相同）、再抽一次；不需連結帳號，整句相同才回，不記錄。名單見 [breakfast](../breakfast/README.md) | 同左 |
| `說明`、`測試` | 使用說明 | 同左 |
| `我的綁定` | 引導到私人聊天或網站 | LINE、網站帳號與主檔的連結狀態，不顯示 LINE user ID |
| `解除綁定`、`綁定 …` | 說明文字 | 說明文字；解除須聯絡超級管理員 |
| `阿水未到`、`阿水請假`、`阿水到了`、`阿水已到`、`阿水遞補` | 見[群組點名](#群組點名) | 提示到群組或網站 |
| `點名說明` | 用法；未啟用時只回超管 | 具訓練管理權限者看到用法 |

- 說明為四張 Flex 卡片：一般功能、帳號與 LINE 登入、個人隊務功能、幹部群組點名。已有網站帳號的人用原帳密登入後綁定 LINE，未有帳號者才使用註冊或認領連結；網站綁定後 Bot 直接識別，不另外綁定。改指令時同步更新 `lineHelpMessage()`。
- 選單與 Bot 回覆的網站連結都加 `openExternalBrowser=1`（`lineSite()`），跳出 LINE、用手機的瀏覽器開（阿水 2026/12/27 實機確認）。公告裡自訂的連結不改。
- 除了「我的綁定」的編號與暱稱，Bot 不顯示也不修改隊員資料。

## 群組點名

正常到場不用傳，只登記例外。寫入一律經過 training 的 `markAttendance()`，與網站共用驗證、版本與稽核（來源標 `line`）。

| 指令 | 結果 |
|---|---|
| `阿水未到`、`阿水請假` | 登記例外；不在當日名單時不寫入 |
| `阿水到了`、`阿水已到` | 更正先前的未到或請假；預設有到或已到時只確認，不在名單不會新增，原為不需出席者請到網站明確調整 |
| `阿水遞補`、`阿水補位` | 沒填參加、當天臨時來補位的人，加入名單並算有出席（與網站「臨時參加」相同，隊長的需求）；不改意願，也不產生練習費。已在名單上的人不寫入，不會覆蓋未到、請假或不需出席 |
| `#12 未到` | 用隊員編號指定；同名或純數字有歧義時需加 `#` |

- **啟用**：超管在該群組傳 `啟用點名`，停用傳 `停用點名`；Bot 收到離群事件會自動停用該群組並留下系統稽核；晚到的舊離群事件不會關閉其後重新啟用的設定。私訊可用 `停用全部點名`。設定為 `site_settings` 的 `line.attendance_group:<groupId>`，沒有資料就是停用；稽核只留識別末六碼。
- **AI 唯讀查詢**：超管可用 `site_query.settings` 查 `lineAttendance`（已啟用點名群組數、識別末六碼、台灣啟用時間，不代表 Bot 加入的全部群組）；`account_query` 以 `permission=training,status=active` 查有權限的帳號（含超管），再確認 `lineLinked=true,mustChange=false`。AI 不提供群組啟停或 LINE 識別原始值。
- **操作者**：LINE 已連結有效帳號（無待改密碼要求），具 `training` 或為超管。被點名隊員不必綁定 LINE 或加入該群組，仍須符合當日出席或遞補規則。沒有權限的人傳出對得上隊員的點名文字時，只回覆「沒有登記」；其他聊天不回應。
- **日期**：處理當下的台灣日期。沒有練習日、已取消都不寫入。已完成當日紀錄時視為正式更正。
- **辨識**：暱稱須完全相同且唯一（含停用隊員），不比對真實姓名，不列出候選人。
- **整句才算指令**：「阿水請假因為感冒」不會登記。收到「已登記」、「已更正」或「已確認」可確認狀態。LINE 回覆失敗不代表資料沒有寫入；沒收到回覆先看網站，無後續更正時可再傳相同指令確認，不重複寫入。
- **重複與重送**：狀態相同不寫入；LINE 標示為重送的事件不執行點名與設定，因為舊訊息可能晚於後來的更正。
- 回覆只有編號、暱稱、結果與日期，不含名單、備註、船位與其他個資。每個帳號每 10 分鐘最多 120 次。

## 相依

breakfast（`drawBreakfast()`、`breakfastDate()`）、notices（`visibleNotices()`）、river（`cameraList()`、`riverWeatherLocations`）、training（`markAttendance()`）、auth（`accountAccessFields`、`currentMember()`）。`lineAvatarUrl()` 供 LINE Login 使用。跨模組影響見 [模組索引的相依表](../../docs/module-map.md#跨模組相依)。

測試 npm run test:line、npm run test:line-training（合成簽章與事件，不連 LINE）。
