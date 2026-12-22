# 彩虹重擊 2.0｜公測驗收清單

更新：2026/12/23（第七階段 7-7）。整合第一至第六階段與 7-1～7-7 的全部待驗收項目，以本文件為準，不再看各次開發回報。

## 怎麼看

| 欄位 | 意思 |
|---|---|
| 自動 | 已由 `npm test` 以合成資料驗證 |
| 本機 | 已在本機 Workers／D1（wrangler）實際執行過 |
| 部署 | 本表所列功能**都已部署到正式站**，不另列欄位 |
| 實機 | 由阿水在真實裝置或帳號確認。「待驗」表示**尚未確認**，自動測試通過不等於實機通過 |

- 驗收後請把「待驗」改成「✓ 日期 驗收者」；不符合預期時寫「✗ 日期：現象」並開發修正。
- 帳號欄的三位數字是合成測試帳號 `syn-member-NNN`，用途見 [scripts/synthetic](../scripts/synthetic/README.md)，已於 2026/12/22 建立在正式站；密碼向阿水取得。
- 合成帳號的 LINE 身分是假的，**不能用來測試 LINE 登入與 LINE Bot**，那些項目需要真實 LINE。


## 帳號與登入

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 1 | [LINE 首次註冊](https://rainbow-punch.e64009117.workers.dev/home) | 用未註冊過的 LINE 登入，設定帳密與基本資料 | 一個沒綁定過的真實 LINE；LINE Login Channel 為 Published | 進入隊員首頁；之後 LINE、帳密都能登入 | 真實新隊員 | ✓ | ✓ | 待驗 |
| 2 | [帳密登入與登出](https://rainbow-punch.e64009117.workers.dev/home) | 登入後再登出 | 測試帳號密碼 | 登入後頁首改為隊員專區、鈴鐺與個人選單；登出（在個人選單）後恢復訪客導覽 | 001 | ✓ | ✓ | 待驗 |
| 3 | [認領既有主檔](https://rainbow-punch.e64009117.workers.dev/central?admin=member-list) | 超管在隊員清單對 081–100 任一人產生認領連結，用另一個 LINE 開啟並註冊 | 超管；一個未註冊的真實 LINE | 保留原編號與暱稱。注意：認領後該合成隊員與真實帳號相連，清除工具會保留它 | 081–100 | ✓ | ✓ | 待驗 |
| 4 | [幹部帳號連結主檔](https://rainbow-punch.e64009117.workers.dev/central?admin=accounts) | 「帳號與權限」對自己的帳號選擇隊員主檔 | 超管 | 帳號、密碼、LINE 不變，隊員首頁出現個人資料 | 阿水 | ✓ | ✓ | 待驗 |
| 5 | [LINE 綁定](https://rainbow-punch.e64009117.workers.dev/members) | 帳密登入 → 我的資料 → 綁定 LINE | 未綁定的帳號 | 之後可用 LINE 登入同一帳號 | 真實帳號 | ✓ | — | ✓ 2026/12/22 阿水（1.0 期間） |
| 6 | [解除與重新綁定 LINE](https://rainbow-punch.e64009117.workers.dev/central?admin=accounts) | 超管解除某帳號的 LINE，本人帳密登入後重新綁定 | 超管 | 解除後該帳號登出，Bot 個人功能失效；重綁後恢復 | 真實帳號 | ✓ | — | 待驗 |
| 7 | [忘記密碼](https://rainbow-punch.e64009117.workers.dev/reset-password) | 登入頁「忘記密碼？」→ LINE 驗證 → 設新密碼 | 已綁定 LINE | LINE 要求重新登入；設定後其他裝置登出 | 真實帳號 | ✓ | ✓ | 待驗 |
| 8 | [停用帳號](https://rainbow-punch.e64009117.workers.dev/home) | 用 011 登入 | — | 顯示帳號或密碼有誤，不能登入 | 011 | ✓ | ✓ | 待驗 |
| 9 | [LINE 內建瀏覽器登入](https://rainbow-punch.e64009117.workers.dev/home) | 從 LINE 聊天室點網址登入 | — | 可完成登入 | 真實帳號 | — | — | 待驗 |

## 導覽與隊員功能

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 10 | [訪客導覽](https://rainbow-punch.e64009117.workers.dev/official) | 登出後看頁首與首頁卡片 | 無痕視窗 | 只有首頁、登入／註冊、河道監控、Instagram、歐噴槳 | 訪客 | ✓ | ✓ | 待驗 |
| 11 | [隊員導覽](https://rainbow-punch.e64009117.workers.dev/home) | 登入後看頁首 | — | 頁首為隊員專區、鈴鐺、個人選單；其餘功能在個人選單與首頁（7-7 調整） | 001 | ✓ | ✓ | 待驗 |
| 12 | [幹部導覽](https://rainbow-punch.e64009117.workers.dev/central) | 登入後看頁首 | — | 多出幹部後台，個人功能保留 | 003 | ✓ | ✓ | 待驗 |
| 13 | [受保護頁面的登入導引](https://rainbow-punch.e64009117.workers.dev/fees) | 登出後直接開網址 | — | 顯示登入入口，看不到任何資料 | 訪客 | ✓ | ✓ | 待驗 |
| 14 | [隊員首頁提醒](https://rainbow-punch.e64009117.workers.dev/home) | 查看待辦 | — | 002 有待繳 1 筆、賽事缺件 2 場；001 只缺照片；不出現證號（有開放中的賽季時另有練習意願待填） | 001、002 | ✓ | ✓ | 待驗 |
| 15 | [我的資料](https://rainbow-punch.e64009117.workers.dev/members) | 修改體重、槳側、社群帳號並上傳照片 | — | 儲存成功；只能改自己 | 002 | ✓ | ✓ | 待驗 |
| 16 | [賽事補件](https://rainbow-punch.e64009117.workers.dev/race-entry) | 補緊急聯絡電話 | — | 兩場缺件同時更新 | 002 | ✓ | ✓ | 待驗 |
| 17 | [補件連結](https://rainbow-punch.e64009117.workers.dev/central?admin=races) | 幹部產生連結，分別在未登入、別人、本人登入時開啟 | 賽務或超管 | 只有本人登入時有效 | 005 產生、002 開啟 | ✓ | ✓ | 待驗 |
| 18 | [我的繳費與登記](https://rainbow-punch.e64009117.workers.dev/fees) | 查看並登記一筆，上傳任意圖片 | 繳費登記開關為開啟 | 登記成功、鈴鐺出現通知，文字註明不代表已核對 | 002 | ✓ | ✓ | 待驗 |
| 19 | [停用隊員](https://rainbow-punch.e64009117.workers.dev/home) | 登入查看 | — | 可看資料，不能登記繳費 | 012 | ✓ | ✓ | 待驗 |

## 公告

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 20 | [公告三種範圍](https://rainbow-punch.e64009117.workers.dev/official) | 分別以訪客、隊員、幹部看首頁 | — | 訪客只有公開；隊員多隊內；幹部全部 | 訪客、001、003 | ✓ | ✓ | 待驗 |
| 21 | [公告管理](https://rainbow-punch.e64009117.workers.dev/central?admin=notices) | 新增、修改可見範圍、排程、停用 | — | 立即依範圍生效 | 007 | ✓ | ✓ | 待驗 |

## 幹部權限

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 22 | [無權限幹部](https://rainbow-punch.e64009117.workers.dev/central) | 登入後台 | — | 只有幹部首頁，沒有管理功能 | 003 | ✓ | ✓ | 待驗 |
| 23 | [單一權限幹部](https://rainbow-punch.e64009117.workers.dev/central) | 分別登入 | — | 只看到自己的功能 | 004–008 | ✓ | ✓ | 待驗 |
| 24 | [多權限幹部](https://rainbow-punch.e64009117.workers.dev/central) | 登入 | — | 排船、賽事、財務三項 | 009 | ✓ | ✓ | 待驗 |
| 25 | [單場賽務](https://rainbow-punch.e64009117.workers.dev/central?admin=races) | 開啟賽事 | — | 只有「端午龍舟賽」；名單證號遮罩；可下載該場 CSV | 010 | ✓ | ✓ | 待驗 |
| 26 | [指派與撤銷權限](https://rainbow-punch.e64009117.workers.dev/central?admin=accounts) | 超管增減某帳號權限 | 超管 | 移除後該帳號立即登出 | 003 | ✓ | ✓ | 待驗 |
| 27 | [財務對帳](https://rainbow-punch.e64009117.workers.dev/central?admin=fees) | 篩選、排序、CSV、手動登記與撤銷 | — | 合計正確；合成資料沒有證明檔 | 006 | ✓ | ✓ | 待驗 |
| 28 | [排船管理](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 編輯草稿船、公布、取消公布 | — | 只有同船隊員看得到；詳細項目見 86–99 | 004 | ✓ | ✓ | 待驗 |
| 29 | [Google Sheets 匯入](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 讀取預設來源並預覽 | 試算表已分享給服務帳戶 | 能解析，匯入前可預覽 | 004 或超管 | ✓ | — | 待驗 |

## LINE Bot（私訊歐噴槳）

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 30 | 我的綁定 | 私訊「我的綁定」 | 本人已用 LINE 綁定網站帳號 | LINE 綁定已完成；顯示網站帳號與隊員資料 | 真實帳號 | ✓ | — | 待驗 |
| 31 | 個人指令 | 我的資料、我的繳費、我的賽事、我的提醒、改體重 65 | 帳號已連結主檔 | 與網站一致 | 真實帳號 | ✓ | — | 待驗 |
| 32 | 公告範圍 | 私訊與群組各傳「公告」 | 三種公告各一則 | 私訊依身分；群組只有公開公告 | 真實幹部 | ✓ | — | 待驗 |
| 33 | 群組隱私 | 群組傳「我的繳費」「我的綁定」 | — | 只提示改用私訊 | 真實帳號 | ✓ | — | 待驗 |
| 34 | 說明、天氣卡片 | 傳指令 | — | 手機版面正常 | 任何人 | ✓ | — | 待驗 |

## 通知、推播與 PWA

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 35 | [站內通知](https://rainbow-punch.e64009117.workers.dev/home) | 幹部把隊員加入賽事 | — | 該隊員鈴鐺出現未讀；可單筆、全部已讀 | 005 操作、001 接收 | ✓ | ✓ | 待驗 |
| 36 | [載入較舊通知](https://rainbow-punch.e64009117.workers.dev/home) | 開鈴鐺捲到底 | — | 002 可載入第二頁 | 002 | ✓ | ✓ | 待驗 |
| 37 | [多裝置即時同步](https://rainbow-punch.e64009117.workers.dev/home) | 手機與電腦登入同帳號，一邊標已讀 | — | 另一邊數秒內更新，不需重新整理 | 001 | ✓ | ✓ | 待驗 |
| 38 | [斷線後補查](https://rainbow-punch.e64009117.workers.dev/home) | 手機關網路，期間新增通知，再恢復 | — | 未讀數補上 | 001 | ✓ | ✓ | 待驗 |
| 39 | [PWA 安裝：Samsung Internet](https://rainbow-punch.e64009117.workers.dev/home) | 「安裝網頁應用程式」 | Galaxy S23 Ultra | 程式清單出現「隊務」與灰藍圖示；獨立視窗；登入狀態、隊員首頁、鈴鐺正常 | 阿水 | ✓ | — | **✓ 2026/12/22 阿水** |
| 40 | [PWA 安裝：Android Chrome](https://rainbow-punch.e64009117.workers.dev/home) | 「加到主畫面／安裝應用程式」 | — | 名稱「隊務」、中性圖示 | 真實帳號 | ✓ | — | 待驗 |
| 41 | [PWA 安裝：iPhone Safari](https://rainbow-punch.e64009117.workers.dev/home) | 分享 → 加入主畫面 | iOS 16.4 以上 | 名稱「隊務」、中性圖示 | 真實帳號 | ✓ | — | 待驗 |
| 42 | [背景推播：Samsung Internet](https://rainbow-punch.e64009117.workers.dev/home) | 鈴鐺 → 啟用這台裝置，關閉 App 後觸發通知 | 已安裝 PWA | 收到「隊務通知」；看不出隊伍；點擊後展開通知 | 真實或 001 | ✓ | ✓ | 待驗 |
| 43 | [背景推播：Android Chrome](https://rainbow-punch.e64009117.workers.dev/home) | 同上 | — | 同上 | 真實或 001 | ✓ | ✓ | 待驗 |
| 44 | [背景推播：iPhone](https://rainbow-punch.e64009117.workers.dev/home) | 從主畫面圖示開啟後啟用 | iOS 16.4 以上 | 同上 | 真實或 001 | ✓ | ✓ | 待驗 |
| 45 | [背景推播：電腦](https://rainbow-punch.e64009117.workers.dev/home) | Chrome 或 Edge 啟用 | — | 同上；確認通知是否顯示網址 | 真實或 001 | ✓ | ✓ | 待驗 |
| 46 | [登出停止推播](https://rainbow-punch.e64009117.workers.dev/home) | 登出後再觸發 | 已啟用推播 | 不再收到 | 同上 | ✓ | ✓ | 待驗 |

## 公開功能與維運

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 47 | [河道監控與天氣](https://rainbow-punch.e64009117.workers.dev/river) | 開啟頁面 | — | 影像與天氣正常 | 訪客 | ✓ | — | 待驗 |
| 48 | [手機版面](https://rainbow-punch.e64009117.workers.dev/official) | 各主要頁面 | — | 沒有破版或橫向捲動 | 各角色 | — | — | 待驗 |
| 49 | MCP 外掛 | ChatGPT 查詢與新增公告 | Sites 轉接站同步 `viewer_scope`（GPT） | 可指定可見範圍 | 站主 | ✓ | — | 待驗 |
| 50 | 正式資料完整備份 | 執行備份工具並驗證 | Cloudflare 登入 | 「非預期 0、大小不符 0」 | 站主 | ✓（演練） | ✓（演練） | 待驗 |
| 51 | 清除合成資料 | 先 preview 再 cleanup | 1/17 導入真實資料前 | 合成資料歸零，真實資料不變 | 站主 | ✓ | ✓ | 待驗 |

## 賽季與練習意願（7-1）

正式站沒有預建賽季，請由 52 開始依序操作。**測試時請取消勾選「通知隊員」**，避免通知其他帳號。合成教練帳號 013 在正式站仍是一般隊員；要測非超管的權限時，由超管在「帳號與權限」暫時把「訓練管理」勾給 004 之類的合成幹部。

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 52 | [建立賽季](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 新增賽季「【模擬】…」，截止選週三 23:59 | 超管或訓練管理 | 狀態為草稿，隊員端看不到 | 阿水 | ✓ | ✓ | 待驗 |
| 53 | [批次產生練習日](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 預覽日期，排除過年、加開一個平日，建立 | 52 | 只列週六日與加開日，顯示各日確切截止時間；再次預覽時已建立的日期不能重複勾選 | 阿水 | ✓ | ✓ | 待驗 |
| 54 | [啟用賽季](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 取消勾選通知後啟用 | 53 | 狀態為進行中；隊員首頁出現「練習意願待填」 | 阿水、001 | ✓ | 部分 | 待驗 |
| 55 | [逐日填寫](https://rainbow-punch.e64009117.workers.dev/training) | 手機填參加、不參加、尚未確定，其中一日加備註，送出 | 54 | 下方顯示將送出的日數；儲存後顏色與文字一致，沒填的維持未填寫 | 001 | ✓ | ✓ | 待驗 |
| 56 | [批次填寫](https://rainbow-punch.e64009117.workers.dev/training) | 批次填寫 → 選取未填寫 → 參加 → 改其中一日 → 送出 | 54 | 只改到勾選的日期 | 002 | ✓ | ✓ | 待驗 |
| 57 | [互不可見](https://rainbow-punch.e64009117.workers.dev/training) | 002 登入查看 | 55 | 看不到 001 的任何意願或備註 | 002 | ✓ | — | 待驗 |
| 58 | [教練查看意願](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 查看當日意願，篩選未填寫、搜尋暱稱 | 55 | 四種人數與名單正確，未註冊者有標示 | 阿水 | ✓ | ✓ | 待驗 |
| 59 | [截止、代填與個別開放](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 把某日截止改到幾分鐘後，截止後代填 001、對 002 限時開放 | 54 | 001 不能改並看到「由幹部代填」；只有 002 能填並收到通知；撤銷後不能再填 | 阿水、001、002 | ✓ | 部分 | 待驗 |
| 60 | [批次調整與取消](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 選取多日套用截止規則、關閉填寫、取消一日 | 54 | 先列出變更與略過的日期；取消後意願保留、不能再填 | 阿水 | ✓ | 部分 | 待驗 |
| 61 | [排船幹部唯讀](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 004 登入查看 | 55 | 看得到意願與備註，沒有任何修改按鈕 | 004 | ✓ | ✓ | 待驗 |
| 62 | [停用隊員](https://rainbow-punch.e64009117.workers.dev/training) | 012 登入 | 54 | 可查看，不能填寫，也沒有待填提醒 | 012 | ✓ | — | 待驗 |
| 63 | LINE「我的提醒」 | 私訊歐噴槳「我的提醒」 | 已註冊且連結主檔的真實 LINE；有未填日期 | 出現練習意願待填與連結 | 真實帳號 | ✓ | — | 待驗 |

## 活動、賽事報名與公告分類（7-2）

正式站沒有預建活動，請由 64 開始依序操作，名稱加上「【模擬】」。**發布、取消與修改時請取消勾選「通知隊員」**；代為報名與取消一定會通知本人，請只對合成帳號測試。

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 64 | [建立活動與分類](https://rainbow-punch.e64009117.workers.dev/central?admin=activities) | 新增一個分類，建立一般活動草稿並選用 | 超管或活動管理 | 隊員頁看不到草稿 | 阿水 | ✓ | 部分 | 待驗 |
| 65 | [封面](https://rainbow-punch.e64009117.workers.dev/central?admin=activities) | 從手機上傳橫式照片，再更換、移除 | 64 | 顯示正常；移除後改為日期底色版面 | 阿水 | ✓ | 部分 | 待驗 |
| 66 | [發布](https://rainbow-punch.e64009117.workers.dev/activities) | 取消勾選通知後發布，用隊員帳號看列表與詳情 | 64 | 卡片、日期、地點、期限正確，沒有橫向捲動 | 阿水、001 | ✓ | ✓ | 待驗 |
| 67 | [報名、取消、重新報名](https://rainbow-punch.e64009117.workers.dev/activities) | 依序操作 | 66 | 每次先確認再送出，狀態立即更新 | 001 | ✓ | ✓ | 待驗 |
| 68 | [期限](https://rainbow-punch.e64009117.workers.dev/central?admin=activities) | 把報名截止改到幾分鐘後，修改期限設晚一點 | 67 | 截止後 002 不能報名；001 在修改期限內仍可取消與重新報名 | 阿水、001、002 | ✓ | — | 待驗 |
| 69 | [開放既有賽事報名](https://rainbow-punch.e64009117.workers.dev/central?admin=activities) | 新增活動 → 類型選賽事 → 連結「【模擬】端午龍舟賽」→ 發布 | 超管或賽務；連結後不能解除 | 原名單與組別不變，原本在名單上的人顯示已報名 | 阿水 | ✓ | 部分 | 待驗 |
| 70 | [缺件補齊後報名](https://rainbow-punch.e64009117.workers.dev/activities) | 用 052 開啟賽事，補上緊急聯絡電話（合成隊員都沒有照片） | 69 | 列出缺件，補齊電話前不能報名；缺照片可先報名，之後首頁提醒補傳；不要求證號與組別 | 052 | ✓ | 部分 | 待驗 |
| 71 | [名單一致](https://rainbow-punch.e64009117.workers.dev/central?admin=races) | 隊員報名後看賽事名單；由賽務移出後看隊員頁 | 69 | 兩邊一致；取消後重新報名的人組別空白並顯示原組別 | 阿水、052 | ✓ | 部分 | 待驗 |
| 72 | [權限隔離](https://rainbow-punch.e64009117.workers.dev/central) | 由超管暫時把「活動管理」勾給 003，登入查看 | 69 | 只看得到一般活動，看不到賽事與賽務資料；測完取消勾選 | 003 | ✓ | ✓ | 待驗 |
| 73 | [取消活動](https://rainbow-punch.e64009117.workers.dev/central?admin=activities) | 取消一般活動 | 67 | 隊員頁顯示已取消，不能再變更；後台名單保留 | 阿水 | ✓ | — | 待驗 |
| 74 | [公告分類](https://rainbow-punch.e64009117.workers.dev/central?admin=notices) | 新增分類、改名、停用 | 超管或行政 | 改名後既有公告跟著更新；停用後不能再選，舊公告照常顯示 | 阿水 | ✓ | — | 待驗 |
| 75 | 公告既有功能 | 看首頁、隊員首頁與 LINE「公告」 | — | 內容與可見範圍和之前相同 | 訪客、001、真實 LINE | ✓ | — | 待驗 |

## 個人行事曆（7-3）

需要先有開放中的賽季（52–54）與已發布的活動（64–66）。外部行事曆的結果因手機與程式而異，請記下裝置與實際現象。

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 76 | [月曆](https://rainbow-punch.e64009117.workers.dev/calendar) | 手機與電腦各看一次，切換上、下個月再按「今天」 | 54、67 | 沒有橫向捲動；手機顯示短字、電腦顯示標題；今天有標示 | 001 | ✓ | ✓ | 待驗 |
| 77 | [同日多事項](https://rainbow-punch.e64009117.workers.dev/calendar) | 讓一個活動與練習在同一天，點該日期 | 67 | 下方列出全部事項，練習、活動、賽事分得清楚；賽事只出現一次 | 001 | ✓ | 部分 | 待驗 |
| 78 | [直接改意願](https://rainbow-punch.e64009117.workers.dev/calendar) | 點練習日期，改意願與備註後儲存，再看「練習意願」 | 54 | 兩邊相同；四種顏色都有文字；未填寫維持灰色 | 001 | ✓ | ✓ | 待驗 |
| 79 | [截止與個別開放](https://rainbow-punch.e64009117.workers.dev/calendar) | 看已截止的日期；再由幹部對 002 個別開放 | 59 | 截止後不能改；個別開放者可改並顯示新期限 | 001、002 | ✓ | — | 待驗 |
| 80 | [活動連動](https://rainbow-punch.e64009117.workers.dev/calendar) | 從行事曆進入活動，取消報名後回來；幹部改活動日期 | 67 | 取消後消失；日期跟著更新；整場取消顯示已取消 | 001、阿水 | ✓ | 部分 | 待驗 |
| 81 | [Android：Google 日曆](https://rainbow-punch.e64009117.workers.dev/calendar) | 練習與有時間的活動各按一次「Google 日曆」 | Samsung S23 Ultra | 開啟 Google 日曆新增畫面；標題只有「練習（時間待公布）」或「活動」；台灣時間正確 | 真實帳號 | ✓ | — | 待驗 |
| 82 | [Android：ICS](https://rainbow-punch.e64009117.workers.dev/calendar) | 按「下載 ICS」並開啟；瀏覽器與主畫面 App 各試一次 | 同上 | 可加入三星或 Google 日曆；同一事件加兩次時記下是更新還是重複 | 真實帳號 | ✓ | — | 待驗 |
| 83 | [iPhone：ICS 與 Google](https://rainbow-punch.e64009117.workers.dev/calendar) | Safari 與主畫面 App 各試一次 | iPhone | Safari 顯示加入行事曆；全天與有時段的事件日期正確 | 真實帳號 | ✓ | — | 待驗 |
| 84 | [電腦：ICS](https://rainbow-punch.e64009117.workers.dev/calendar) | 下載後匯入 Google 日曆、Outlook 或 Apple 行事曆 | 電腦 | 日期時間正確、中文不亂碼 | 真實帳號 | ✓（格式） | ✓（格式） | 待驗 |
| 85 | [LINE 內建瀏覽器](https://rainbow-punch.e64009117.workers.dev/calendar) | 從 LINE 開啟後按兩個按鈕 | — | 若打不開，畫面說明有提示改用瀏覽器 | 真實帳號 | — | — | 待驗 |

## 拖曳排船與同船公布（7-4）

公布會通知該船已對應的隊員，請只用合成隊員的船次測試，或取消勾選「通知受影響的隊員」。

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 86 | [排船板拖曳](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 電腦開啟 1/2 的草稿場次，按「排船」；從名單拖到空位、拖到另一空位、拖到有人的座位 | 超管或有 `dispatch` 的帳號 | 排入、移動、互換都正確；左右重量即時更新；空位為虛線 | 阿水 | ✓ | ✓ | 待驗 |
| 87 | [跨船與移出](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 在 12/26 兩船的場次，把人拖到另一艘船，再拖回名單；先不要儲存，按「重新載入」 | 86 | 可跨船互換；重新載入後恢復原狀 | 阿水 | ✓ | ✓ | 待驗 |
| 88 | [手機點選](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 手機先點隊員再點座位；也試先點空位再點隊員；選取後按「移出船次」 | S23 Ultra、iPhone | 不用拖曳也能完成；沒有橫向捲動；底部顯示目前選了誰 | 阿水 | ✓ | ✓（模擬） | 待驗 |
| 89 | [手機長按拖曳](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 長按隊員後拖到座位 | 同上 | 可用最好；不能用時改用點選，請記下現象 | 阿水 | — | — | 待驗 |
| 90 | [篩選與意願](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 改意願、槳側、體重上下限、是否已排 | 當日有練習日 | 四種意願分得清楚；沒有練習日時會說明沒有意願可參考 | 阿水 | ✓ | ✓ | 待驗 |
| 91 | [重疊與二刷](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 同一人排進時間重疊的另一場次，再改成不重疊 | 兩個場次 | 重疊時擋下並說明在哪艘船；不重疊可以排 | 阿水 | ✓ | — | 待驗 |
| 92 | [同時修改](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 兩個視窗開同一場次，各改一處後先後儲存 | 86 | 後存的顯示已被修改，不會蓋掉；重新載入後可再調整 | 阿水 | ✓ | ✓ | 待驗 |
| 93 | [隊員對應](https://rainbow-punch.e64009117.workers.dev/central?import=1) | 貼上只有姓名的排船表，看對應建議並確認 | — | 不自動對應；確認後才綁定；外聘教練可留文字 | 阿水 | ✓ | ✓ | 待驗 |
| 94 | [公布](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 公布或重新公布合成船次 | 只用合成隊員的船 | 受影響的人各收到一則，內容沒有體重與名單；沒有改動時不重複通知 | 阿水、001 | ✓ | ✓ | 待驗 |
| 95 | [我的船次](https://rainbow-punch.e64009117.workers.dev/dispatch) | 001 登入查看；再用 021 查看 | 12/26 合成船次 | 001 只看到甲船、021 只看到乙船；自己的座位醒目；有同船體重與左右差 | 001、021 | ✓ | ✓ | 待驗 |
| 96 | [訪客](https://rainbow-punch.e64009117.workers.dev/dispatch) | 登出或無痕視窗開啟 | — | 只有登入引導，沒有船名、地點與名單 | 訪客 | ✓ | ✓ | 待驗 |
| 97 | [行事曆船次](https://rainbow-punch.e64009117.workers.dev/calendar) | 001 看 12/26；二刷時看兩筆 | 95 | 每艘一筆並有時段；匯出標題只有「練習」 | 001 | ✓ | ✓ | 待驗 |
| 98 | [練習取消](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 取消有已公布船次的練習日，再恢復 | 95、當日有練習日 | 隊員頁與行事曆顯示已取消；恢復後復原 | 阿水、001 | ✓ | — | 待驗 |
| 99 | LINE「排船」 | 群組與私訊各傳一次「排船」 | 真實 LINE 帳號 | 群組只引導到私訊；私訊只回自己的船次 | 真實帳號 | ✓ | — | 待驗 |

## 當日出席（7-5）

請用合成隊員與合成船次。出席不會發通知；過去日期的船次公布也不會通知。

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 100 | 準備 | 建立賽季（可從 12/1 起），加入一個過去或今天的練習日，取消勾選「通知隊員」；在同一天公布一艘合成船次 | 超管 | 賽季上方出現「待完成的出席紀錄」 | 阿水 | ✓ | ✓ | 待驗 |
| 101 | [應到名單](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 進入該日「登記出席」 | 100 | 船上隊員、舵手、教練各一人一列，二刷只有一列；沒有對應的人列在提示 | 阿水 | ✓ | ✓ | 待驗 |
| 102 | [手機登記](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 用手機標記未到、請假、不需出席，再按一次取消 | 101 | 立即儲存；沒有橫向捲動；人數即時更新 | 阿水（S23 Ultra、iPhone） | ✓ | ✓（模擬） | 待驗 |
| 103 | [臨時與陸訓](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 搜尋名單外的隊員，試「臨時參加」與「列入應到」 | 101 | 臨時出席與應到分開計算；可移出名單 | 阿水 | ✓ | ✓ | 待驗 |
| 104 | [改船更新](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 登記一人請假後，重新公布船次，把他移出並加入另一人，再重新整理名單 | 101 | 新的人出現；請假的人仍在並標示已不在船次 | 阿水 | ✓ | — | 待驗 |
| 105 | [完成紀錄](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 按「完成當日出席紀錄」，看確認內容 | 101 | 待確認者轉為已出席；顯示完成時間與操作者 | 阿水 | ✓ | ✓ | 待驗 |
| 106 | [完成後改船](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 完成後再改船或取消公布 | 105 | 出席紀錄不變 | 阿水 | ✓ | — | 待驗 |
| 107 | [更正與補登](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 更正一人，再補登一人 | 105 | 顯示「曾更正」；操作紀錄有前後狀態，沒有備註內容 | 阿水 | ✓ | ✓ | 待驗 |
| 108 | [取消已完成的日期](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 取消該日練習，再恢復 | 105 | 先提示會影響出席統計；紀錄沒有消失 | 阿水 | ✓ | ✓ | 待驗 |
| 109 | [未來日期](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 對未來練習日登記請假 | 有未來練習日 | 可登記請假；沒有「未到」與完成按鈕 | 阿水 | ✓ | — | 待驗 |
| 110 | [我的出席](https://rainbow-punch.e64009117.workers.dev/attendance) | 合成隊員登入，查看歷史紀錄 | 105 | 只有自己的結果；未完成的日期顯示尚未確認；看不到備註 | 001、002 | ✓ | ✓ | 待驗 |
| 111 | [權限](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 用只有排船權限的帳號查看 | 100 | 沒有任何出席按鈕 | 004 | ✓ | ✓ | 待驗 |

## 出席率統計（7-6）

需要先有已完成的出席紀錄（100–107）。數字為暫定口徑，只供訓練參考。

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 112 | [我的出席](https://rainbow-punch.e64009117.workers.dev/attendance) | 隊員登入，由「練習意願」頁按「我的出席」 | 105 | 預設進行中的賽季；顯示兩種出席率、各項天數與歷史 | 001 | ✓ | ✓ | 待驗 |
| 113 | [算法說明](https://rainbow-punch.e64009117.workers.dev/attendance) | 展開「怎麼算」 | 112 | 說明清楚，標示暫定口徑 | 001 | ✓ | ✓ | 待驗 |
| 114 | [合併賽季與自訂日期](https://rainbow-punch.e64009117.workers.dev/attendance) | 選「合併多個賽季」，再選「自訂日期」 | 有兩個賽季 | 數字跟著期間改變；沒有可算的日期時顯示「—」 | 001 | ✓ | ✓ | 待驗 |
| 115 | [沒有進行中的賽季](https://rainbow-punch.e64009117.workers.dev/attendance) | 結束賽季後開啟 | — | 顯示說明，仍可選其他賽季 | 001 | ✓ | — | 待驗 |
| 116 | [更正後立即更新](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 更正或補登一人，再看他的統計 | 107 | 重新整理後數字已改變 | 阿水、001 | ✓ | — | 待驗 |
| 117 | [取消與恢復](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 取消已完成的練習日，再恢復 | 108 | 取消後分母少一日，恢復後還原 | 阿水 | ✓ | — | 待驗 |
| 118 | [全隊統計](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 按「出席統計」，切換期間 | 有 `training` 或超管 | 列出全隊兩種出席率；有未完成日期時提示 | 阿水 | ✓ | ✓ | 待驗 |
| 119 | [搜尋與排序](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 搜尋暱稱；依出席率、未到、請假排序 | 118 | 沒有分母的人排在最後；手機沒有橫向捲動 | 阿水（S23 Ultra、iPhone、電腦） | ✓ | ✓（模擬） | 待驗 |
| 120 | [單一隊員](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 點隊員查看歷史，再返回 | 118 | 與本人頁數字相同；返回後期間不變 | 阿水 | ✓ | ✓ | 待驗 |
| 121 | [權限](https://rainbow-punch.e64009117.workers.dev/central?admin=training) | 用只有排船權限的帳號查看 | — | 沒有「出席統計」按鈕 | 004 | ✓ | ✓ | 待驗 |

## 隊員首頁與導覽（7-7）

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 122 | [訪客不變](https://rainbow-punch.e64009117.workers.dev/official) | 登出後看公開首頁 | — | 內容與頁首和之前相同 | 訪客 | ✓ | ✓ | 待驗 |
| 123 | [隊員頁首](https://rainbow-punch.e64009117.workers.dev/home) | 登入後看頁首 | — | 只有 Logo、隊員專區、鈴鐺、頭像；手機一列放得下 | 001 | ✓ | ✓（模擬） | 待驗 |
| 124 | [個人選單](https://rainbow-punch.e64009117.workers.dev/home) | 按頭像，逐一開啟各入口，最後登出 | — | 所有功能都進得去；點外面會收合；登出後回到登入畫面 | 001 | ✓ | ✓（模擬） | 待驗 |
| 125 | [幹部切換](https://rainbow-punch.e64009117.workers.dev/home) | 按「幹部後台」再回「隊員專區」 | — | 兩邊都能切換；後台權限與之前相同 | 003 | ✓ | ✓ | 待驗 |
| 126 | [下一次練習：待公布](https://rainbow-punch.e64009117.workers.dev/training) | 填一日「參加」後回首頁 | 有進行中的賽季 | 顯示該日、地點與「時間待公布」 | 001 | ✓ | ✓ | 待驗 |
| 127 | [下一次練習：已公布](https://rainbow-punch.e64009117.workers.dev/home) | 幹部公布含本人的船次後重新整理 | 本人在船上 | 顯示確切時間、船名，可查看座位；不在船上的人看不到 | 001、021 | ✓ | — | 待驗 |
| 128 | [練習天氣](https://rainbow-punch.e64009117.workers.dev/home) | 看下一次練習下方 | 地點含「百齡」「大佳」或「三腳渡」，日期在 16 天內 | 顯示天氣、溫度、降雨機率與陣風；其他地點或較遠日期不顯示 | 001 | ✓ | ✓（模擬資料） | 待驗 |
| 129 | [河道監控入口](https://rainbow-punch.e64009117.workers.dev/home) | 按「河道監控」 | — | 開啟原本的河道頁，攝影機與天氣和之前相同；首頁沒有攝影機 | 001 | ✓ | — | 待驗 |
| 130 | [待確認賽事](https://rainbow-punch.e64009117.workers.dev/activities) | 回覆一場開放中的賽事後回首頁 | 有開放報名的賽事 | 數字少 1；缺件仍在待辦提醒 | 002 | ✓ | — | 待驗 |
| 131 | [未繳費用](https://rainbow-punch.e64009117.workers.dev/home) | 與「我的繳費」核對 | — | 金額與筆數相同；自願報名不計 | 002 | ✓ | — | 待驗 |
| 132 | [活動滑動](https://rainbow-punch.e64009117.workers.dev/home) | 左右滑動，點入一張 | 有 3 個以上活動 | 一次約兩張、最多六張；沒有封面時顯示日期底色；進入詳情才能報名 | 阿水（S23 Ultra、iPhone、電腦） | ✓ | ✓（模擬） | 待驗 |
| 133 | [公告](https://rainbow-punch.e64009117.workers.dev/home) | 點開一則；用隊員與幹部帳號比較 | — | 置頂在前；隊員看不到幹部公告 | 001、003 | ✓ | ✓ | 待驗 |
| 134 | [月曆連動](https://rainbow-punch.e64009117.workers.dev/home) | 在首頁月曆修改意願 | 有可填日期 | 下一次練習與提醒立即更新 | 001 | ✓ | — | 待驗 |
| 135 | [未連結主檔的帳號](https://rainbow-punch.e64009117.workers.dev/home) | 用沒有連結隊員的幹部帳號登入 | — | 顯示說明、公告與活動，沒有費用與船次 | 阿水 | ✓ | — | 待驗 |
| 136 | [主畫面 App 與通知](https://rainbow-punch.e64009117.workers.dev/home) | 開啟已安裝的「隊務」 | 已安裝 | 名稱與圖示不變，鈴鐺與推播正常 | 阿水（S23 Ultra、iPhone） | ✓ | — | 待驗 |

## 已完成的實機驗收紀錄

2026/12/22，阿水，Samsung Galaxy S23 Ultra、Samsung Internet，以「安裝網頁應用程式」安裝正式站：

- 應用程式清單出現「隊務」，灰藍色清單圖示正常。
- 以獨立視窗開啟，沒有網址列。
- 既有登入狀態保留。
- 隊員首頁與通知鈴鐺正常顯示。

此次**沒有**驗證背景推播。

## 尚未開發（不在本清單驗收範圍）

LINE 點名、比賽排船、定時提醒、入帳確認與催繳、公告發布通知。見 [roadmap](ashui-v2-roadmap.md) 與 [第七階段交接](v2-stage7-handoff.md)。
