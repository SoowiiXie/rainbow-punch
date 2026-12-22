# LINE Bot 歐噴槳

- server.js：Webhook 簽章、指令分派、Flex 訊息、帳號綁定及資料查詢；/line/webhook。
- LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN 由 Cloudflare Secrets 提供，不放 GitHub。
- D1 line_bindings（0024、0025），按 dispatch_members.id 與 LINE 使用者關聯；一般聊天不插話，個人查詢需先綁定。
- 六格選單：公告、排船、天氣、隊員、我的繳費、說明；個人資料編輯與解除綁定沿用原設計。不要開放其他人的繳費證明或賽務資料。
- 圖文選單圖檔 docs/assets/open-paddle-rich-menu.jpg；LINE 後台設定不因重構而改變。
- 「綁定 編號 暱稱」只核對公開資訊，可看自己的排船與繳費狀態，**不能修改資料**；改暱稱、體重、槳側須 LINE 已綁定啟用中的網站帳號（`account_line_logins`，需與 Login 同 Provider）。「隊員」查詢只回編號與暱稱。
- 測試 npm run test:line；[LINE Bot 規劃](../../docs/line-bot-plan.md)。
- 相依：直接讀取 notices（`publicNotices()`）、dispatch（`publicDispatch()`）、river（`cameraList()`、`riverWeatherLocations`）及 fees（`fee_items`、`fee_entries`）；寫入 `line_bindings` 與 `dispatch_members`（改暱稱、體重、槳側）並寫稽核。members 後台列表與解除綁定使用 `line_bindings`。跨模組影響見 [模組索引的相依表](../../docs/module-map.md#跨模組相依)。
