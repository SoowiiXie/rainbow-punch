# 個資告知

版本代號：`2026-12-28c`（正式版）。依阿水確認的原則整理：**賽務資料、誰還沒繳費，全體幹部看得到、一般隊員看不到；船次只看自己那艘，意願與出席只看自己的。** 不需要另外開會或逐條研究法規，之後規則有變再更新。內容參考《個人資料保護法》第 8 條的告知項目，沒有經過法律專業審查。

## 已決定（阿水，2026/12/26–27）

- 聯絡窗口是意見信箱，不另設申訴流程。
- 負責意見信箱的幹部可以用自己的 AI 查看與標記，告知已寫明內容會傳給該 AI 公司（阿水 2026/12/28）。
- 改版不勞師動眾（阿水 2026/12/28）：錯字、說法這類小修改只換版本，確認過的人自動算看過；真的影響隊員的，在 `privacy-notice.js` 的 `privacyUpdates` 加一筆寫明改了什麼，系統會在確認過舊版的人首頁待辦提醒，點了直接到告知那一段，不必另外通知。
- 未續約保留帳號、主檔與歷史紀錄；賽務資料由本人自行清除，或選擇送件後自動清除。
- 備份沿用現有工具，不承諾固定天數。
- 證號、地址、證件正反面註冊時選填，報名賽事時必填。外籍隊員填居留證號碼。
- 既有隊員在「我的資料」看得到確認按鈕，不強制、不擋登入。
- 本隊只收成年人，不另外處理未成年人的同意（阿水 2026/12/27）。

## 告知全文

正本只有一份：`i18n/privacy.json`（五個語言），段落順序在 `modules/members/privacy-notice.js`。隊員在註冊頁與「我的資料」看到的就是它，這裡不再抄錄。

## 告知與系統行為的對照

| 主題 | 目前系統 | 位置 |
|---|---|---|
| 註冊必填與選填 | 後端檢查 | `auth/registration.js` 的 `registerRequired` |
| 誰看得到 | 依功能權限 | [權限說明](permissions.md) |
| 體重 | 全隊隊員可見（排船公布快照、Grinder 基本卡）；幹部依職務另可查看 | `modules/dispatch/published.js`、`modules/match/server.js` |
| 緊急聯絡人、電話、生日、證號、地址、照片與證件 | 全體幹部可查看；修改限賽務與超管 | `modules/members/profiles.js` |
| 誰還沒繳費 | 全體幹部唯讀；繳款方式、末五碼與證明限財務 | `modules/fees/server.js` 的 `feeStatus()` |
| 附件 | 私人 R2，沒有公開網址，下載前驗權 | `modules/members/attachments.js` |
| 清除 | 本人選擇、送件後清除或立即清除；不含已交付主辦單位、已下載的檔案與備份 | [members](../modules/members/README.md#註冊欄位賽務資料保留與清除7-1150038) |
| 備份 | D1 Time Travel 7 天；另有自動 JSON，存放在站主的 Google 雲端硬碟，不含賽務資料與圖片附件（之後改放隊伍雲端時，告知要一起改） | [備份還原](backup-restore.md) |
| LINE | 只存識別碼、名稱、頭像；不存訊息內容 | `auth/line-login.js`、`modules/line/` |
| AI 翻譯 | 只送幹部勾選的公告與活動文字；含證號、電話等樣式時拒絕 | [translation](../modules/translation/README.md) |

## 之後要改內容時

1. 把決定寫進 `i18n/privacy.json`（五種語言）。
2. `modules/members/privacy-notice.js` 換成新的版本代號（用日期）。
3. `wrangler.jsonc` 的 `RP_PRIVACY_NOTICE` 填入相同代號，並加進 `modules/match/server.js` 的 `matchPrivacyVersions`（漏了 Grinder 會退回指定帳號）。`RP_REGISTRATION` 選擇 `invite`（只限持有效註冊連結或認領連結者，目前設定）或 `open`（所有人）；推送後自動部署。
4. 指定隊員：超管先建立主檔，再到隊員資料產生**認領連結**私下傳給本人。`invite` 時沒有連結的人無法註冊；認領連結會接上既有主檔，全隊註冊連結則新增主檔。
5. 用全隊註冊連結（或 `open`）時，每次註冊都會新增一筆隊員主檔；已先建好主檔的人請用認領連結，避免重複。

改內容一定要換版本代號，第 2、3 步要在同一個 commit，否則新註冊會關閉。本文件最上面、[交接](v2-handoff.md)與 [match](../modules/match/README.md) 寫的代號一起更新（`npm run test:members` 會檢查本文件）。舊版確認紀錄保留在 `privacy_acknowledgements`（帳號、版本、語言、時間）。
