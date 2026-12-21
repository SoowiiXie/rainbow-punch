# LINE Bot 歐噴槳

- server.js：Webhook 簽章、指令分派、Flex 訊息、帳號綁定及資料查詢；/line/webhook。
- LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN 由 Cloudflare Secrets 提供，不放 GitHub。
- D1 line_bindings（0024、0025），按 dispatch_members.id 與 LINE 使用者關聯；一般聊天不插話，個人查詢需先綁定。
- 六格選單：公告、排船、天氣、隊員、我的繳費、說明；個人資料編輯與解除綁定沿用原設計。不要開放其他人的繳費證明或賽務資料。
- 圖文選單圖檔 docs/assets/open-paddle-rich-menu.jpg；LINE 後台設定不因重構而改變。
- 測試 npm run test:line；[LINE Bot 規劃](../../docs/line-bot-plan.md)。
