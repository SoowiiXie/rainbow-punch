# LINE Login 設定、行為與整合評估

已設定完成；換 Channel 或網址時才需要看設定步驟。程式在 `auth/line-login.js`，資料表 `account_line_logins`（`drizzle/0026`、`0027`）。

## 站主設定步驟（一次性）

1. 開啟 [LINE Developers Console](https://developers.line.biz/console/)，進入 **歐噴槳 Messaging API Channel 所在的同一個 Provider**。建立後 Channel 無法搬到其他 Provider，請先確認。
2. 在該 Provider 按 **Create a new channel** → **LINE Login**。Region 選 Taiwan；App types 勾 **Web app**；Channel name 例如「彩虹重擊登入」（名稱不能含「LINE」）；填說明與 Email。
3. 「LINE Login」分頁 → **Callback URL** 填：`https://rainbow-punch.e64009117.workers.dev/line/login/callback`
4. 「Basic settings」分頁取得 **Channel ID** 與 **Channel secret**（不是 Messaging API 那一組）。
5. Channel ID 非機密，寫在 `wrangler.jsonc` 的 `vars.LINE_LOGIN_CHANNEL_ID`（更換 Channel 時改這裡）；後台不要另建同名變數，否則部署會衝突。
6. [Cloudflare Dashboard](https://dash.cloudflare.com/) → Workers & Pages → `rainbow-punch` → Settings → Variables and Secrets → 新增 `LINE_LOGIN_CHANNEL_SECRET`，類型選 **Secret**，然後 **Deploy**。類型若選 Text，下次部署會被清掉。
7. Channel 頁面上方狀態由 **Developing** 改成 **Published**。未發布時只有 Channel 的 Admin／Tester 能登入；發布後無法改回。

Channel secret 不得寫入 GitHub。登入按鈕與綁定卡一律顯示；未設定或設定異常時，按下後提示改用帳號密碼，帳密登入照常。

## 加入歐噴槳好友

授權網址帶 `bot_prompt=normal`，在 LINE 授權畫面上提供加好友選項，不增加步驟。需站主在 LINE Login Channel →「Basic settings」→ **Linked LINE Official Account** → Edit，選擇歐噴槳後按 Update（[官方說明](https://developers.line.biz/en/docs/line-login/link-a-bot/)）。須為兩邊的管理員，且兩個 Channel 在同一 Provider。已是好友者不會再被詢問加入。

## 使用方式

- 綁定：帳密登入 → 右上帳號選單 →「密碼與 LINE 登入」→「綁定 LINE」。
- 登入：[隊務管理登入頁](https://rainbow-punch.e64009117.workers.dev/central) →「使用 LINE 登入」。
- 解除／重新綁定：同一頁按「解除 LINE 綁定」後再綁定。

## 行為

- 登入後的頁面：隊員到 `/home`，幹部到 `/central`；從其他頁面登入則回到原頁，只接受 `shared/return-path.js` 列出的站內路徑。
- 忘記密碼（`/reset-password` → `/line/login?mode=reset`）：以 `prompt=login`、`max_age` 要求重新登入 LINE，並核對 ID Token 的 `auth_time`；帳號由 LINE 身分決定，未綁定、停用或與目前登入帳號不符都會停止。成功後取得 10 分鐘的一次性授權，設定新密碼即失效，LINE 綁定保留。
- 隊員（member）帳號可綁定與登入，但不能自行解除綁定。
- 已綁定的 LINE 直接登入；未綁定的 LINE 在開放註冊時轉到 /register 註冊新隊員，或完成認領；個資告知尚未確認或不是受邀隊員時回到登入頁說明，不暫存身分（見 [auth](../auth/README.md)）。角色、權限、400 天 session（有在用就延長） 與帳密登入相同。
- 一個 LINE 對一個帳號，不覆蓋既有綁定。有多個職位帳號的人只能讓其中一個綁自己的 LINE。
- 待修改密碼的帳號須先改密碼才能綁定；停用帳號不能登入。
- **超級管理員重設某帳號密碼（含 MCP）會同時解除該帳號的 LINE 綁定**，供交接或收回帳號。只改登入名稱、職位或停用不會解除；交接時請重設密碼。
- 保存 LINE user ID（`sub`）、顯示名稱、頭像網址（僅 LINE 官方圖床）與綁定時間；不保存 LINE token 或 Email，不複製圖檔。名稱與頭像於每次 LINE 登入時更新。頭像預設顯示在本人的右上角，可在「我的資料」改選或關閉，見 [auth](../auth/README.md)。
- 超級管理員可在「帳號與權限」列表看到各帳號綁定的 LINE 名稱與頭像，供交接核對；不輸出 user ID。幹部隊員清單僅顯示 LINE 登入頭像供辨認（不含登入身分資訊）。解除綁定即整列刪除。
- 依官方流程使用 state、nonce、PKCE，並向 LINE 驗證 ID Token。
- Android 的 App 與安裝它的瀏覽器共用登入，但 LINE 認證後會跳回手機的預設瀏覽器。兩者不同時（例如用 Chrome 安裝、預設是 Samsung 瀏覽器）顯示「快好了，再按一下」，按了用原本的瀏覽器完成登入（`lineHandoff()`，支援 Chrome 與 Samsung 瀏覽器）。iOS 沒有對應做法，仍走下一項。
- 手機自動登入偶爾失敗（多見於 iOS 換了瀏覽器）時，畫面會請使用者再按一次；第二次改用 LINE 一般登入畫面。

## 站主驗收

1. 帳密登入仍正常。
2. 綁定 LINE → 登出 → 使用 LINE 登入，回到原帳號且權限相同。
3. 忘記密碼：登入頁 →「忘記密碼？」→ 用 LINE 驗證 → 設定新密碼；確認其他裝置已登出、LINE 仍可登入。
4. 解除綁定後用 LINE 登入，會進入註冊頁；已有帳號者不要註冊，改用帳密登入再綁定。
5. 建議各在手機 LINE 內建瀏覽器、Safari／Chrome 與電腦試一次。

## 與 LINE Bot 的整合

- Bot 以 webhook 的 user ID 對應 `account_line_logins.line_sub`，再到帳號與隊員主檔。用 LINE 註冊或綁定網站帳號後，Bot 直接認得，不需要另外綁定。
- 前提是兩個 Channel 在同一個 Provider：[同一 Provider 下兩者取得的 user ID 相同](https://developers.line.biz/en/docs/messaging-api/getting-user-ids/)，不同則無法對應。確認方式：LINE Developers Console 中兩個 Channel 列在同一個 Provider 下；或以已綁定的 LINE 私訊歐噴槳「我的綁定」，應顯示已完成。
- 在網站解除 LINE、停用帳號或改綁後，Bot 立即不再認得（隊內公告、點名權限）。
- 舊的 `line_bindings` 只核對過公開的編號與暱稱，不能當身分證明，已停用，migration 0059 刪除該表、舊專屬稽核與隊員後台入口；不動 account_line_logins 或聯絡 LINE ID。
- 指令與群組／私聊規則見 [LINE Bot](../modules/line/README.md)。
