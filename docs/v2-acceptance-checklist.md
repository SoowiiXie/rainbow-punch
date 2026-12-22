# 彩虹重擊 2.0｜公測驗收清單

更新：2026/12/22（第六階段）。整合第一至第六階段的全部待驗收項目，以本文件為準，不再看各次開發回報。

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
| 2 | [帳密登入與登出](https://rainbow-punch.e64009117.workers.dev/home) | 登入後再登出 | 測試帳號密碼 | 登入後導覽改為隊內功能並出現鈴鐺；登出後恢復訪客導覽 | 001 | ✓ | ✓ | 待驗 |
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
| 11 | [隊員導覽](https://rainbow-punch.e64009117.workers.dev/home) | 登入後看頁首 | — | 隊員首頁、我的資料、我的繳費、我的賽事、排船系統、河道監控 | 001 | ✓ | ✓ | 待驗 |
| 12 | [幹部導覽](https://rainbow-punch.e64009117.workers.dev/central) | 登入後看頁首 | — | 多出隊務管理，個人功能保留 | 003 | ✓ | ✓ | 待驗 |
| 13 | [受保護頁面的登入導引](https://rainbow-punch.e64009117.workers.dev/fees) | 登出後直接開網址 | — | 顯示登入入口，看不到任何資料 | 訪客 | ✓ | ✓ | 待驗 |
| 14 | [隊員首頁提醒](https://rainbow-punch.e64009117.workers.dev/home) | 查看待辦 | — | 002 有待繳 1 筆、賽事缺件 2 場；001 只缺照片；不出現證號 | 001、002 | ✓ | ✓ | 待驗 |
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
| 28 | [排船管理](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 編輯草稿船、發布、取消發布 | — | 公開頁只顯示場次與船型 | 004 | ✓ | ✓ | 待驗 |
| 29 | [Google Sheets 匯入](https://rainbow-punch.e64009117.workers.dev/central?dispatch=1) | 讀取預設來源並預覽 | 試算表已分享給服務帳戶 | 能解析，匯入前可預覽 | 004 或超管 | ✓ | — | 待驗 |

## LINE Bot（私訊歐噴槳）

| # | 功能 | 操作 | 前置條件 | 預期結果 | 帳號 | 自動 | 本機 | 實機 |
|---|---|---|---|---|---|---|---|---|
| 30 | 我的綁定 | 私訊「我的綁定」 | 本人已用 LINE 綁定網站帳號 | LINE 綁定已完成；顯示網站帳號與隊員資料 | 真實帳號 | ✓ | — | 待驗 |
| 31 | 個人指令 | 我的資料、我的繳費、我的賽事、我的提醒、改體重 65 | 帳號已連結主檔 | 與網站一致 | 真實帳號 | ✓ | — | 待驗 |
| 32 | 公告範圍 | 私訊與群組各傳「公告」 | 三種公告各一則 | 私訊依身分；群組只有公開公告 | 真實幹部 | ✓ | — | 待驗 |
| 33 | 群組隱私 | 群組傳「我的繳費」「我的綁定」 | — | 只提示改用私訊 | 真實帳號 | ✓ | — | 待驗 |
| 34 | 說明、排船、天氣卡片 | 傳指令 | — | 手機版面正常 | 任何人 | ✓ | — | 待驗 |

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

## 已完成的實機驗收紀錄

2026/12/22，阿水，Samsung Galaxy S23 Ultra、Samsung Internet，以「安裝網頁應用程式」安裝正式站：

- 應用程式清單出現「隊務」，灰藍色清單圖示正常。
- 以獨立視窗開啟，沒有網址列。
- 既有登入狀態保留。
- 隊員首頁與通知鈴鐺正常顯示。

此次**沒有**驗證背景推播。

## 尚未開發（不在本清單驗收範圍）

練習意願、個人座位與完整船次公布、出席率、比賽排船、`training` 權限、定時提醒、入帳確認與催繳、公告發布通知。見 [roadmap](ashui-v2-roadmap.md) 與 [第七階段交接](v2-stage7-handoff.md)。
