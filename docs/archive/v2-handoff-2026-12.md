# 彩虹重擊 2.0｜核心開發交接

更新：2026/12/26。最新狀況先看下方 12/26 進度。公測前的資安、註冊限制與展示資料修正見 [RC1 修正紀錄](v2-rc1.md)。給接手的功能負責人、工程師與 AI，不需要先前的聊天紀錄。2.0 尚未正式上線：核心程式已完成並部署，**實機驗收、真實資料導入與下列未定案事項仍待處理**。

## 從哪裡開始

1. [AGENTS.md](../../AGENTS.md)：提交格式、分支、驗證分級。
2. [系統架構](../v2-architecture.md)：整體架構、核心流程、共用服務用法、部署與回復。
3. 下方自己的段落 → 對應模組的 README。
4. 需要時再查：[模組索引與相依](../module-map.md)、[ER 圖](../v2-er-diagram.md)、[權限](../permissions.md)、[驗收清單](../v2-acceptance-checklist.md)、[備份還原](../backup-restore.md)、[進度](ashui-v2-roadmap.md)。

開發：同步 `main` → 改 `modules/<自己的模組>/` → 依 [AGENTS.md](../../AGENTS.md) 的修改類型分級驗證（純文件查連結；文案／CSS build+validate；單一功能加該功能測試；跨模組／資料庫／權限跑 `npm test`）→ 推 `main`（自動部署；GitHub Actions 測試不阻擋部署）。不改 `dist/`；新檔案登記 `scripts/source-manifest.json`；新資料表的 migration 交站主編號提交。

## AI 接手順序（2026/12/24）

Claude 為現階段主要接手的開發 AI；阿水為站主及最終決策者。Claude 的開發對話負責修正與交付，獨立審查對話負責唯讀複驗；GPT 負責 ChatGPT 平台專屬工作、必要的介面契約同步及協調。沿用既有模組、測試與文件，不重做 7-1～7-13 或重啟全面開發。

- 12/25 Demo 前維持功能凍結：只修必要 bug、資安與展示阻塞問題，不自行擴充業務功能。阿水 12/24 白天另外同意一批調整，見[12/24 進度](#1224-進度)；**12/24 20:00 起只修壞掉的地方**。以 [Demo 流程](v2-demo-flow.md) 與 [RC1 紀錄](v2-rc1.md) 為準。正式站展示起始數字為 2 場、NT$600、80.0%；試走後由站主確認是否還原 001。
- 1/10 公測前優先核對真人特權帳號安全、正式個資告知、展示幹部停用與展示賽季清除、LINE／手機實機驗收，以及部署是否確實受測試結果把關。展示超管新增的其他帳號不一定會由合成資料工具清掉，清除時須人工核對或修正工具；不要誤刪真人資料。
- 1/17 真實資料導入前完成含附件的 D1／R2 備份與還原演練、合成資料清理、個資保存期限等決策。財務正式計費、裝備採購、美術與其他未定政策交各功能負責人，不替他們定案。
- 最新狀態以 main、驗收清單及站主確認為準。試用版告知已生效，LINE 註冊目前為邀請（invite）模式；不自行切換。Chrome 安裝的 App 背景推播已由阿水於 12/23 驗收通過（第 43、227 項）；Samsung Internet 在阿水的裝置未通過，iPhone 仍待驗。

### ChatGPT 平台專屬工作

Claude 可先完成 GitHub／Cloudflare 端的程式、測試與契約，以下 ChatGPT 平台操作則交由有相應權限的 GPT 處理：

| 項目 | 狀態／下一步 |
|---|---|
| 既有 Sites MCP 轉接站及私人外掛的工具 schema、說明、發布 | 12/23 已完成 12 項工具同步；仍須同步並驗證兩項：0042 公告 `end_date`；12/24 船次新增的 `gatherAt`、`warmupAt`（`7b9b676`）。不另建轉接站 |
| 正式 MCP 驗收 | 12/24 第 49 項正式外掛新增、查回及刪除合成公告已通過；站主自行操作仍待驗 |
| ChatGPT 定期備份任務 | 12/24 已同步既有每月 25 日的備份任務之彩虹重擊匯出契約；下一次預定 12/25 09:07（台灣時間），尚待確認實際執行結果。此為 MCP JSON 匯出，不是完整 D1／R2 備份 |
| ChatGPT Library 或其他使用者私人資源 | 只有確有需求時才由 GPT 依站主授權處理 |

遇到 GPT 額度耗盡、工具未開放或權限不足時，Claude **先跳過該項，繼續其他獨立工作**；在交付回報與本文件明列「待 GPT」、必要前置條件及尚未驗證處，提醒阿水等額度恢復再交 GPT 完成。不得為了繞過限制另建公開入口、轉接站或使用不安全的憑證；需要 GPT 的驗收不能標為完成。若某項是正式上線的必要條件，仍應保留為上線阻塞事項。

備份須區分現有歷史 JSON 快照與正式 D1／R2 還原副本；試用個資告知與既有保留歷史的備份流程須於真實資料導入前確認一致的保存期限及清除方式，不自行刪除唯一備份或改動保留政策。

## 12/24 進度

核對到 `40daef5`：全套測試通過，正式站已部署，migration 到 0044。採買登記、出席自動完成、公告通知與右上角照片的實機驗收為第 231～235 項，都還待驗。

| 完成並上線 | 說明 |
|---|---|
| 隊員首頁與外觀 | 照隊長設計圖改版、手機固定選單、進站畫面與前後台配色；外面只留進站畫面，不再顯示公開公告 |
| 採買登記（0043） | 尺寸、數量、統計、CSV；規則暫定，見 [需求](../equipment-purchase-requirements.md) |
| 出席 | 預設有到，練習隔天中午自動完成；按「參加」後本季出席率當場變動，見 [training](../../modules/training/README.md#即時出席率) |
| 公告 | 可勾選發送通知（新增預設勾並顯示、編輯預設不勾通知），點通知直接開啟該則 |
| 船次 | 新增集合與暖身時間 |
| 右上角照片（0044） | LINE 照片、選手證照片或名字第一個字，只有本人看得到 |
| App 與推播 | 改名「Punch」、單色拳頭圖示；推播只寫是哪一類，不含隊名、姓名、金額 |
| 後台 | 新增「今天要處理」；操作紀錄改成一般句子 |
| 用語 | 隊員畫面用「本季／這一季」，後台維持「賽季」 |

**阿水 12/24 的決定**

- 出席率：填參加或在已公布船次上就先算會到，教練標未到、請假才扣；加入前的練習日也算進總日數。只供參考，不用於參賽資格。
- 「季」只是一段日期，不連結比賽。
- App 不上架 Google Play 與 App Store。

**未完成或待確認**

- 等隊長：隊徽英文字版、船隊照片、個資告知正式版、是否要做未繳費自動提醒（目前沒有）。
- 手卡 PDF 重出後文字又有小改；以 [Demo 流程](v2-demo-flow.md) 文字版為準。
- 手機通知仍可能露出一小段含隊名的網址，要換中性網域才會消失，會影響 LINE 登入，展示後再評估。
- 幹部測試時建立、沒有【模擬】標示的公告與活動已於 12/24 清除。`home-demo-clear`、`cleanup` 只認合成編號，**12/25 展示結束前不要執行**，否則展示資料會消失。

## 12/25 進度

目前版本 2.4.0，migration 到 0051。

**分工方式**：阿水決定要做什麼；三個 Claude 對話分別負責規劃與驗收、開發（後端、資料庫、LINE）、前端（畫面、手卡）。換成其他 AI 接手時沿用同樣的分工與本文件，規則見 [AGENTS.md](../../AGENTS.md)。

**2.1 Grinder（12/25 起開放全隊）**

- 規則、API 與資料表以 [match 說明](../../modules/match/README.md) 為準。
- 阿水的決定：全隊自動有基本卡（暱稱、槳側、體重）；加入後才有照片、標籤與一句介紹。重看、退出與重新加入都不限次數，加入時不用勾選。年齡用生日檢查，保留 18 歲限制。
- 12/25 展示後阿水決定全隊開放。個資告知已更新，註冊也改為要有連結，兩個條件都符合後自動開放。之後若把註冊改回 `open` 或換了沒列入的告知版本，會自動退回指定帳號。

**2.2 抽早餐（網頁、選單入口與 LINE Bot 指令 12/25 完成）**

- 練完船抽一間早餐店，附地圖並可傳到 LINE。網頁為 `/breakfast`，登入後使用；LINE Bot 指令為「抽早餐」或「早餐吃什麼」，群組與私訊都能用，不需綁定。
- 名單與抽籤邏輯集中在 `modules/breakfast/places.js`，網頁與 LINE 共用，**不存資料庫**。增減店家改這個檔再推 `main`。日後要讓隊員推薦或在後台維護，再改存資料庫。
- 公平隨機；當天公休的不抽，以台灣日期為準。不記錄誰抽過什麼。
- 12/26 起，河道監控、LINE Bot、Grinder、抽早餐與划船路線收進個人選單的「小工具」，點了才展開，讓隊務功能優先（阿水 12/26 決定）。隊長沒提的功能他不太喜歡，不要放回首頁或固定選單。未來陳龍做的成就系統也放小工具，排在划船路線下方，因為高機率與路線里程有關（阿水 12/26）。
- 入口放在個人選單「LINE Bot」下面，看得到 Grinder 的人則接在 Grinder 後面；全隊可用，隨功能一起上線（阿水 12/25 決定）。首頁與手機底部選單不放。Bot 的「說明」也列出「抽早餐」。

**2.3 划船路線（阿水 12/25 決定；後端、頁面與選單入口 12/25 完成，是否上線以 `main` 為準）**

- 每艘船由一個人上傳手錶匯出的軌跡，全隊看當天路線、距離、時間、最快 500 公尺、本季與累計公里數。規則與 API 見 [routes](../../modules/routes/README.md)。
- 檔案在手機上解析，伺服器只收路線點，不收原始檔、心率與槳頻。點位存 D1（`row_routes`，0048、0049），不用 R2。
- 不串接 Strava API：其規定取得的資料只能顯示給本人。
- 船名用選的（2.3.1）：`GET /api/routes/boats` 列出當天已公布的船，沒排船的日子才自己填；後端 12/25 完成，前端是否接上以 `main` 為準。
- 沒有練習日也可以上傳。同一天、同一艘船、時間重疊才算同一趟，任何隊員都可以取代，操作紀錄會記；沒重疊就是二刷。
- 公里數每天先把同一艘船的每趟相加，再取最多的那艘；本季算賽季開始日到結束日之間的每一天（含比賽、加練、取消後自行下水），累計不限。
- 不限定河道範圍（阿水 12/25 決定）：伺服器只檢查座標在台灣。前端會自動剪掉持續超過 20 km/h 的頭尾；走路不會自動剪，預覽頁提醒上傳的人把頭尾拉進來。
- 個資告知自 `2026-12-trial-3` 起已說明位置資料。
- 真實匯出檔含個人位置，不得放進本 Repository。

**註冊連結（阿水 12/25 決定，已完成）**

- `RP_REGISTRATION` 改為 `invite`：持有效的全隊註冊連結或個人認領連結才能註冊。超管在「帳號與權限」產生，預設 30 天，可換新或停用；說明見 [auth](../../auth/README.md#全隊註冊連結0050)。
- 上線後要先由超管產生連結並貼到群組，否則新隊員無法註冊。連結只顯示一次，不得寫進本 Repository。

**公告：首頁五則與全部公告頁（隊長提出、阿水 12/25 決定，12/25 完成）**

- 首頁只列置頂在前的五則，其餘與已結束的在 `/notices`，可搜尋與依分類篩選。規則與 API 見 [notices](../../modules/notices/README.md)。
- 新增公告預設不自動下架，原本預設一個月；已存在的公告不動。
- **待 GPT**：MCP 新增公告預設不再自動下架（`end_date` 未帶即為空白），Sites 轉接站、外掛與 Skill 的說明要跟著改。

**意見信箱（隊長提出、阿水 12/25 決定，12/25 完成）**

- 個人選單「登出」上面進入 `/feedback`，隊員可匿名或具名寫意見給幹部；後台「意見信箱」由新權限 `feedback` 控制，預計給行政，對象待隊長確認。規則、匿名的做法與限制見 [feedback](../../modules/feedback/README.md)。
- 為了讓匿名對不回本人，`wrangler.jsonc` 關閉了 Cloudflare 的每次請求紀錄（`invocation_logs`，內含 IP 與毫秒時間）；程式自己印出的錯誤仍會保存。**不要再打開**，查問題改用錯誤紀錄。關閉前的舊紀錄由 Cloudflare 依保留期限刪除。

**暱稱與點名（阿水 12/25 決定，12/25 完成）**

- 暱稱只能用中文、英文字母、數字與中間的空格，至少一個中文或英文字；既有暱稱下次修改時才檢查。規則見 [members](../../modules/members/README.md#暱稱規則)。
- LINE 群組點名加上「已到」，和「到了」相同。
- **待 GPT**：MCP `member_manage` 套用同一個暱稱檢查，外掛與 Skill 的說明可補上這句。

**其他變更**

- 模擬活動、採買、賽事與賽季對真人也照一般規則產生應收（阿水 12/25 決定，取代 12/23 的限制），名稱維持【模擬】開頭。先前已報名的真人已補算一次。說明見 [fees](../../modules/fees/README.md)。
- 個資告知現為 `2026-12-trial-5`（12/26 統一體重公開範圍文字）：暱稱、槳側、體重全隊看得到，隊外看不到；另說明 Grinder、划船路線與意見信箱。
- 新增公告預設同時勾選「顯示公告」與「發送通知」；編輯時不預設發通知。公告本身沒有已讀未讀，只有通知有。
- 登入不再 12 小時過期：維持 400 天，有在用就自動延長（阿水 12/25 決定）。

**版本規則**：README 版本表每個大階段一列，小版號就地更新。已發布的 Tag 不移動；有新內容就用新版號。

**展示後修改（12/25 晚，與隊長討論後）**

- 已上線：全隊註冊連結、Grinder 開放全隊、模擬活動對真人收費、公告五則與搜尋頁、意見信箱。
- 12/25 程式與正式站全部驗收完成（含當晚的登入修正，到 `3a5a12a`），剩手機實測：項目見 [12/25 展示後修改](check-2026-12-25-night.md)，任何 AI 都可以接手。
- 意見信箱由隊長提出；阿水決定以獨立權限開給特定幹部，預計由行政負責，對象待隊長確認。

**展示後待辦**

- 停用幹部展示帳號：隊長組於展示當天，其他三組於 1/10 前。
- CI 測試沒過時不部署（12/26 已設定 Workers Builds 測試閘門，見最新進度）。
- 新增公告儲存前的確認視窗，避免誤發通知。
- LINE Bot 縮小範圍：**先不做，等阿水通知**（12/25）。目的是讓隊員習慣用網頁，只減少隊員的查詢功能；群組點名等幹部功能一律保留。要做時，圖文選單必須同時換，圖片由阿水在 LINE 後台更新，兩邊約好時間一起上線。
- 3.0 構想（未定案）：標準 MCP 入口與 OAuth，讓其他 AI 工具也能連線。

## 12/26 進度

- 個資告知升 `2026-12-trial-5`：暱稱、槳側、體重全隊看得到（隊長與阿水確認），告知與欄位提示文字統一；Grinder 基本卡可關閉、維持藏在加入頁。活動改免費／待定同步清掉既有應收，改回收費依快照恢復。賽務資料未送欄位不清空，姓名只剩賽務資料一個入口（一般資料與匯入改名被拒），備註與主檔同批守衛。賽季取消草稿狀態（migration 0052 既有草稿轉進行中），建賽季直接進行中、加練習日時勾選通知。備份已知問題（收待刪附件、還原不檢查 bucket 為空）已於 12/26 晚修正，見下方 GPT 續接及 [backup-restore.md](../backup-restore.md)。頁尾「開發協作」九個名稱固定為 Antigravity、ChatGPT、Claude、Cloudflare、Copilot、Gemini、Grok、LINE、Muse，全部同一行是阿水要求（炫耀用、不求好點）；Google 已移除、不要加回；答答狗圖示不在頁尾，阿水 12/26 決定不加。文件清理：賽事三份文件加已被 2.0 定版取代橫幅，1/10 與 1/17 改標建議待確認，驗收清單與交接文件日期和過時說法修正，歷史文件加橫幅。路線同船取代別人的軌跡是刻意設計，不修。
- 進站頁尾的開發協作加入 Grok（https://grok.com/），與既有名稱一樣附上標誌與外部連結，依英文字母排序，整列名稱維持同一行。
- 12/26 晚審查後續（Muse）：公告卡永遠顯示全部公告連結；首頁「其他功能」區移除，入口都在個人選單；意見信箱維持即時通知、排在小工具上方；賽務照片原檔保存不清 EXIF；README 對外版更新；權限文件與賽事 CSV 範圍對齊程式（單場賽務 CSV 含證號完整號碼、不含地址與證件）；模組索引補 match／routes／feedback／breakfast 相依。新增兩支靜態檢查進 npm test：表單欄位名必須在後端出現（tests/form-fields.mjs，details 群組名 account-group 已放行）、bundle 頂層宣告不重複（tests/bundle-names.mjs）。清除賽務資料一併清舊欄位複本，之後三個舊欄位直接刪除（migration 0053）。讀取請求內容前先檢查宣告大小，超限或缺 Content-Length 回 413。通知與意見信箱保留 365 天到期自動刪除（測試通知 7 天，retention 清單在 modules/notifications/retention.js）；個資告知未寫保留期限，要寫須升版本。密碼最低改 8 字元（舊密碼不強制更換），session 400 天阿水決定不改。個人選單：固定選單已有的頁面不重複列（所有寬度，後台仍列出）；語系收進可展開列，標題寫死「語言 · Language」加小字目前語言（刻意不做多語系，i18n 測試已豁免此字串）；底部固定選單順序首頁、繳費、活動、船次、行事曆。
- 阿水 12/26 交辦（原始待辦；部署項已於下方處理）：(1) wrangler 是否鎖版、CI 測試失敗是否擋部署。目前專案零依賴、無 package-lock，部署用 Cloudflare Workers Builds 自己的 wrangler，文件與備份腳本用 `npx wrangler@4`；GitHub Actions 合成資料測試不阻擋推送與部署，12/26 已發生測試紅仍部署。鎖版等於加 devDependency 與 package-lock、每次部署多 npm install。(2) 備份修復：已知問題見 backup-restore.md（referencedObjects 收待刪附件還原會復活、restore 不檢查目標 bucket 為空），GPT 已完成，見下方。

- GPT 接手部署：12/26 已查核 main `0a96839` 的 GitHub Actions 全套測試成功與 Cloudflare 既有部署紀錄（Node.js 24.22.1、Wrangler 4.177.0）。原先 build.sh 與 Deploy command 重複執行正式 migration；已將 Workers Builds 的 Build command 設為 `WORKERS_CI=0 npm test`，保留原 Deploy command。測試不過不進入正式 migration／部署，GitHub Actions 保留獨立回報，直推 main 不變、不新增依賴、不鎖版。新設定已由 Cloudflare build `69e75dbc` 驗證成功，先完成測試、後執行正式 migration（無待執行項）與 deploy；不靠 GitHub 分支保護。

- GPT 完成備份修復：有效附件才進備份，已刪／待刪鍵記入 manifest，舊備份亦不還原這些物件；還原前確認 D1 與 R2 均空白。隔離 [GitHub Actions #51950853703](https://github.com/SoowiiXie/rainbow-punch/actions/runs/51950853703) 的全套測試及本機 Wrangler 合成 D1/R2 演練通過（migration 0053、64 表、6 有效附件一致，3 略過物件不在還原端；非空 R2 阻止任何 D1 寫入）。未操作正式 D1/R2、阿海帳號、cleanup 或 home-demo-clear。遠端完整備份／還原未驗。既有 12/26 完成的七個私人系統 Google Apps Script 每月 JSON 備份保留；彩虹重擊獨立唯讀 Worker 的受限業務 JSON 並非完整 D1/R2 備份。GPT 完成本次兩件後停止，其他待辦等站主指示。

- GPT 公測前帳號與權限複驗：以 main `347fda3` 為基礎（GitHub Actions／Workers Builds 均成功），本機 build、validate 及 accounts、members、line-login、permissions、portal、river 六組合成資料測試通過。補上既有 7 字元密碼仍可登入、新密碼最低 8 字元的各入口回歸、失敗重設不解除 LINE 綁定、成功改密碼撤銷舊 session；沿用邀請、認領、身分隔離及權限矩陣。正式站五項受保護 API 均以未登入 GET 確認 401。未操作任何正式帳號、未執行正式資料清理、未新增業務規則。真實 LINE 註冊／認領、登入、忘記密碼與裝置驗收仍待站主，細節見 [公測驗收清單](../v2-acceptance-checklist.md#1226-gpt-帳號認領及權限複驗)。

- 阿水 2026/12/26 追加里程碑：2027/1/5 前處理帳號實機驗收與行政組第一次開會前的準備。子賢會出席行政組第一次會議，阿水可能不出席；會議準備與待決事項見下節。前述 `d40e018` 的 GitHub Actions／Workers Builds 已確認成功。

## 2027/1/5 前：行政組首次會議準備

**已知安排**：1/5 前完成準備；子賢會出席行政組第一次會議，阿水可能不出席。1/10 公測與 1/17 發表會／導入資料仍依原計畫確認，不把行政會議視為正式上線。以下為會議準備建議，不是新增權限或已通過的業務決議。

### 會前驗收與展示

| 項目 | 入口／既有規格 | 待處理 |
|---|---|---|
| 帳號與身分 | [入口](https://rainbow-punch.e64009117.workers.dev/)；[驗收清單](../v2-acceptance-checklist.md#帳號與登入) 第 1～9、RC1-4／5 | 1/5 前以真實 LINE 確認邀請註冊、認領、忘記密碼及手機登入；由阿水或經同意的實際使用者操作；不使用他人的 LINE 或正式帳號做人工模擬 |
| 公告、分類、河道 | [公告管理](https://rainbow-punch.e64009117.workers.dev/central?admin=notices)、[notices](../../modules/notices/README.md) | 公告範圍、置頂、結束日、分類、選擇通知；權限 `administration`；驗收第 20、21、74、75、230、234 項 |
| 一般活動與採買 | [活動管理](https://rainbow-punch.e64009117.workers.dev/central?admin=activities)、[activities](../../modules/activities/README.md) | 活動草稿、報名、取消、名單、採買及 CSV；需 `activity`，不等於賽務或財務權限；驗收第 64～68、72～73、231～232 項 |
| 意見信箱 | [意見信箱](https://rainbow-punch.e64009117.workers.dev/feedback)、[feedback](../../modules/feedback/README.md) | 匿名／具名、收件與標記已處理；後台需獨立 `feedback` 權限，行政組歸屬與收件人由隊長／阿水確認 |
| 首頁、語系與翻譯 | [隊員首頁](https://rainbow-punch.e64009117.workers.dev/home)、[home](../../modules/home/README.md)、[translation](../../modules/translation/README.md) | 手機操作和行政介面由子賢／幹部實機確認；翻譯按需觸發，原文仍是正式來源 |

程式化測試以既有完整 CI 及模組測試為證據，不把它們標成實機通過。會前由阿水確認子賢自己的帳號是否可用、是否具備本次所需已授權權限；不替子賢指派未確認功能、超管或真實幹部角色。展示以既有合成資料及草稿為主；若在正式站操作示範，避免發送全隊通知、不填真實個資、不操作正式應收，且不自行執行資料清理。若阿水缺席，子賢可展示既有功能、收集行政需求與決議，再與負責人協調；未定規則不視為已授權上線。

### 會議建議議程（待確認）

1. 公告／一般活動實際作業流程：誰可建稿、誰發布、誰負責翻譯、哪些情境通知隊員。
2. 1/10 公測前必要的帳號／行政操作驗收，確認問題的負責人與回報方式。
3. [個資正式告知](../privacy-notice-draft.md#已決定阿水2026122627)：阿水已確認意見信箱統一受理所有問題；未續約保留帳號、主檔與歷史紀錄以利回歸，賽務資料沿用既有清除；備份沿用現況，不增加例行人工維護或複雜分類政策。正式告知待一次更新，其他既有待決事項依原分工處理。
4. [裝備採購／團購](../equipment-purchase-requirements.md)：第一版已完成，商品、尺寸、上限、取消／退款等政策由子賢與 Tom 確認。
5. 尚未開發或尚未定案的招募、排房、會議紀錄與正式視覺需求，建議排優先順序；不承諾在 1/5 前全部開發完成。

會後將決議、負責人、預計完成日及待阿水確認項目記入 GitHub 交接或對應模組規劃；只在明確授權範圍進行開發。

- 12/26 阿水補充：彩虹重擊為非營利隊務工具，應避免企業級維護負擔與額外 AI 額度消耗。所有問題統一透過意見信箱反映；未續約保留帳號、主檔及歷史紀錄，沿用原賽務清除機制。備份維持現行工具及自動備份，不增例行維護或複雜分類政策，未定固定期限。上述為正式告知方向，現行試用版文字與版本暫不逐項更新。

- 12/26 阿水確認簡單的隊內資料原則：一般隊務資訊全體登入隊員可見（不對網際網路公開）；賽務個資含證號、證件照片及緊急聯絡人全體幹部皆可查看，一般隊員不得查看他人賽務個資。登入憑證、匿名意見與其他獨立用途私人資料沿用既有規則。現行賽務讀取 API 部分仍依 `race`／單場指派限制，後續由規劃師協調實作與驗收、同步權限文件與正式告知。查看授權不等於新增寫入、刪除或完整匯出權限；不在本次文件紀錄直接改正式驗權。

## 各階段 commit

| 階段 | 內容 | commit | migration |
|---|---|---|---|
| 1～2 | 帳號架構、LINE 註冊與認領 | 見 [roadmap](ashui-v2-roadmap.md) | 0028、0029 |
| 3～6 | 隊員存取、功能權限、通知／推播、合成資料 | 見 [roadmap](ashui-v2-roadmap.md) | 0030～0032 |
| 7-1 | 賽季與練習意願 | `cd41e8f` | 0033 |
| 7-2 | 活動、賽事自主報名、公告分類 | `08273ce` | 0034 |
| 7-3 | 個人行事曆 | `4a38665` | — |
| 7-4 | 拖曳排船、同船公布 | `7ce84fe` | — |
| 7-5 | 當日出席 | `1f3b1a4` | 0035 |
| 7-6 | 出席率統計 | `f61713a` | — |
| 7-7 | 隊員首頁與導覽 | `0b91df7` | — |
| 7-8 | LINE Bot 訓練查詢與群組點名 | `5102f87` | — |
| 7-8.5 | 共用排程通知 | `80dab7a` | 0036 |
| 7-9 | 整合測試、移除競選主題、交接 | `da1c50f` | — |
| 7-10 | 基礎計費與首頁金額連動 | `f24a8af` | 0037 |
| 7-11 | 五語系介面 | `8fe302c` | — |
| 7-11.5 | 註冊欄位、報名前驗證、送件狀態、賽務個資清除 | `1ca875e` | 0038 |
| 7-12 | 公告與活動自動翻譯、LINE ID 改選填 | `e2cd62a` | 0039 |
| 7-13 | 資安與效能審查、併發測試、正式 D1 備份、分工與文件 | `9d1de7e`、`git log --grep 7-13` | 0040（只有索引） |
| RC1 | 歷史網址、個資告知與註冊限制、展示計費隔離、首頁區塊 | `0ee0825` 起，見 [紀錄](v2-rc1.md) | 0041 |
| 修正 | 公告到期自動下架與歷史公告（子賢 12/23 回報） | 見 [公告](../../modules/notices/README.md) | 0042 |
| 採買 | 新人裝備採買：複選商品、尺寸、數量，統計與 CSV | 見 [activities](../../modules/activities/README.md#採買登記0043) | 0043 |
| 12/24 | 首頁改版、即時出席率、公告通知、本人照片、App 改名 | `408ef45`～`40daef5`，見 [12/24 進度](#1224-進度) | 0044 |
| 2.1 | Grinder 趣味配對 | `3d4da39`～`8c2fc47`，見 [match](../../modules/match/README.md) | 0045～0047 |
| 2.2 | 抽早餐（網頁與 LINE Bot） | `ba88a60`、`fe4989a`、`1b80122`，見 [breakfast](../../modules/breakfast/README.md) | — |
| 2.3 | 划船路線 | `6e3d183`～`1a68cad`，見 [routes](../../modules/routes/README.md) | 0048、0049 |

7-13 的發現、量測與已知上限見 [審查報告](v2-stage7-13-review.md)；12/25 展示見 [Demo 流程](v2-demo-flow.md)。

## 多語系（所有負責人）

網站介面已支援五個語言，之後新增的介面文字都要一起提供五個語言，做法見 [i18n.md](../i18n.md)。語系選單與樣式由子賢維護，共用機制找阿水；英、日、泰、韓尚待母語者校對。

## 負責人交接

「可直接修改」指自己推 `main` 即可；「先協調」指先找右欄的人或阿水。共用規則見 [功能分工](../module-ownership.md)。

### 陳龍：訓練、排船、出席、行事曆（以及賽事）

GitHub 帳號 `AlvinLiang0310`，阿水已發出邀請，2026/12/23 查證尚未取得 Write；在此之前由阿水代管。

| 範圍 | 開發入口 | 資料表 | 隊員 API | 後台 API |
|---|---|---|---|---|
| 賽季、練習日、意願 | [training](../../modules/training/README.md) | `seasons`、`practice_days`、`practice_intentions`、`practice_intention_exceptions` | `/api/me/training`、`/api/me/training/intentions` | `/api/admin/training/*` |
| 出席、出席率 | 同上（attendance.js、stats.js） | `practice_attendance`、`practice_days.attendance_*` | `/api/me/training/attendance`、`/stats` | `/api/admin/training/days/:id/attendance` |
| 排船與公布 | [dispatch](../../modules/dispatch/README.md) | `dispatch_practices`、`dispatch_boats`、`dispatch_publications` | `/api/me/boats` | `/api/admin/dispatch/*` |
| 個人行事曆 | [calendar](../../modules/calendar/README.md) | 無（即時彙整） | `/api/me/calendar` | — |
| 賽事名單、必要資料、送件狀態 | [races](../../modules/races/README.md#報名前檢查與送件7-115) | `race_*` | `/api/me/races` | `/api/admin/races/*` |

- **成就系統**：可使用划船路線的里程，資料與找到船上隊員的方式見 [routes 的「給成就系統」](../../modules/routes/README.md#給成就系統)。
- **共用函式**：`practiceCandidates()`（排船候選）、`practiceBoatRoster()`（應到名單）、`markAttendance()`（網站與 LINE 點名共用寫入）、`memberSeasonAttendance()`、`memberTrainingDays()`、`memberPublications()`、`calendarProviders`、`saveRaceRoster()`（名單唯一寫入入口）。
- **可直接修改**：上列模組的畫面、文字、篩選、後台操作與測試；行事曆的顯示方式。
- **先協調**：`trainingAttendanceForFinance()` 的欄位與 `seasonFeeSync()` 的呼叫（Tom）；出席率公式與請假是否扣除（隊長）；同船可見範圍、`training`／`dispatch` 權限（阿水）；LINE 點名指令（阿水）；活動與賽事名單的連動（子賢、阿水）。
- **未完成**：賽季流程表、特殊計次課程、固定船隊、比賽排船與參賽資格、各賽事自訂必要文件與主辦單位格式匯出、中途入隊與請假扣除。沒有定案前不要寫成規則。

### Tom：繳費、財務、會計

| 範圍 | 開發入口 | 資料表 | API |
|---|---|---|---|
| 隊員繳費與對帳 | [fees](../../modules/fees/README.md) | `fee_items`、`fee_entries`、`fee_methods` | `/api/fees`、`/api/admin/fees/*` |
| 自動應收：活動方案、賽季練習費 | [fees「自動應收」](../../modules/fees/README.md#自動應收7-100037) | `fee_activities`、`fee_activity_options`、`fee_seasons`、`fee_entry_changes` | `/api/admin/fees/seasons`、`/api/admin/activities/:id/fees`、`/charges` |
| 活動報名異動（讀取） | [activities「給財務」](../../modules/activities/README.md) | `activity_registration_changes`（遞增 id 可當游標） | 伺服器函式 `activityRegistrationChanges()`、`activityRegistrationState()` |
| 出席計費（讀取） | [training](../../modules/training/README.md) | `practice_attendance` | 伺服器函式 `trainingAttendanceForFinance()`，只回已完成的日期 |

- **共用函式**：`feeDue()`（唯一的待繳金額計算）、`feeSyncWrites()`（自動應收唯一寫入）、`seasonCharges()`（暫定公式）、`feeSummary()`（首頁）、`feeReminder()`（待辦）、`memberFees()`（網站與 LINE）。
- **可直接修改**：`modules/fees/` 全部；新增 `treasury`、`finance`、`accounting` 模組；繳費截止提醒接 [排程通知](../../modules/notifications/README.md#接入新的來源)。
- **先協調**：改 `feeDue()` 會同時影響首頁、LINE 與 MCP；欠費時限制報名或填意願要改 activities／training（子賢、陳龍、阿水）；新資料表（阿水）；MCP `fee_*` 參數（阿水、GPT）。
- **7-10 已完成的基礎**：活動報名與練習意願自動建立應收，公式為 `min(參加意願日數 × 每日費率, 賽季上限)`。這是**暫定展示規則**，可以整套替換。
- **未完成**：正式費率、個別收費資格、退款、折抵、取消費、分次繳款、欠費限制、入帳確認、實際出席計費。未完成的當日出席不可作為計費依據。
- **裝備採購與團購**：第一版「採買」已完成（0043），由子賢協同 Tom 決定應收、取消與退款，見 [需求](../equipment-purchase-requirements.md)。
- **設計提醒**：不同賽季的隊員可能適用不同方案，建議用「隊員 × 賽季 × 收費方案」的關聯資料，不要寫進 `dispatch_members`，也不要和幹部權限混用。欠費限制須先與陳龍、子賢協調。

### 子賢：公告、活動、行政、首頁、招募、前端設計

| 範圍 | 開發入口 | 資料表 | API |
|---|---|---|---|
| 公告與分類 | [notices](../../modules/notices/README.md) | `notices`、`notice_categories` | `/api/notices`、`/api/admin/notices` |
| 一般活動 | [activities](../../modules/activities/README.md) | `activities`、`activity_categories`、`activity_registrations`、`activity_registration_changes` | `/api/activities`、`/api/me/activities/:id/registration`、`/api/admin/activities/*` |
| 公開首頁、隊員首頁 | [home](../../modules/home/README.md)（含「修改首頁介面」對照表） | 無 | `/api/me/home`、`/api/me/reminders` |
| 河道與天氣、操作紀錄、匯出 | [river](../../modules/river/README.md)、[audit](../../modules/audit/README.md)、[export](../../modules/export/README.md) | `river_cameras`、`audit_log` | `/api/river`、`/api/admin/river`、`/api/admin/audit`、`/api/admin/export` |
| 樣式與導覽 | [shared](../../shared/README.md) | — | — |

- **共用函式**：`visibleNotices(db, account)`（所有前台讀公告都用它）、`officialHome()`、`rpActivityCards`、`rpBoats`／`rpCalendar`／`rpAttendance` 的 `mount()`、`routes`（導覽與首頁卡片）。
- **可直接修改**：`shared/site.css`、`shared/layout.js` 的頁首與頁尾文字、首頁區塊順序與版面、活動卡片、公告畫面、`web/brand/`；套用新設計不需要動 API。
- **先協調**：`shared/page-shell.js` 的函式與 `viewer` 身分、`shared/navigation.js` 的登入切換、`escapeHtml`／`esc` 等共用函式（阿水）；收費方案與應收（Tom）；月曆、船次、出席率元件（陳龍）；活動報名狀態與賽事連動（陳龍、Tom）。
- **裝備採購與團購**：第一版已完成，暫定規則待確認，見 [需求](../equipment-purchase-requirements.md)。
- **必須保留**：隊徽、AI 協作署名（頁尾，12/24 起只在進站畫面）、主畫面 App 的中性名稱與圖示。
- **內容翻譯**（7-12）：公告與活動的翻譯勾選、修正與隊員端顯示由子賢維護，見 [translation](../../modules/translation/README.md)；模型、額度與資料表找阿水。
- **未完成**：Figma／正式視覺、招募、排房、會議紀錄。

### 阿水：帳號、隊員、權限、LINE、通知與共用架構

| 範圍 | 開發入口 | 資料表 | API |
|---|---|---|---|
| 登入、註冊、認領、權限 | [auth](../../auth/README.md)、[權限](../permissions.md) | `accounts`、`account_roles`、`sessions`、`account_line_logins`、`line_registrations`、`account_password_resets`、`login_limits` | `/api/session`、`/api/register`、`/api/admin/accounts/*` |
| 隊員主檔 | [members](../../modules/members/README.md) | `dispatch_members`、`member_profiles`、`member_race_attachments`、`race_file_deletions`、`member_claim_links` | `/api/me`、`/api/me/race-data`、`/api/admin/member-profiles/*` |
| LINE Bot | [line](../../modules/line/README.md) | `site_settings` 的 `line.attendance_group:*` | `/line/webhook` |
| 通知、排程、推播、WebSocket | [notifications](../../modules/notifications/README.md)、[realtime](../../modules/realtime/README.md) | `notifications`、`push_subscriptions` | `/api/notifications`、`/api/push`、`/api/admin/schedule`、`/ws` |
| 共用、MCP、部署、備份 | [shared](../../shared/README.md)、[mcp](../../mcp/README.md)、[備份](../backup-restore.md) | `site_settings`、`audit_log` | `/_sites/mcp` |

- **共用函式**：`requireMemberId()`、`requirePermission()`、`can()`、`commitChange()`、`notify()`、`realtimePublish()`、`scheduledNotices`、`reminderProviders`、`safeReturnPath()`。
- 其他人要新增權限代碼、資料表、排程來源以外的共用介面時由阿水協調；修改 `notify()`、session 或 `auth/access.js` 後一律跑 `npm test`。
- **未完成**：真實 LINE Login／Web Push／群組驗收、個資告知定稿、證號保留期限、正式網域、重複主檔合併。

### 同時會改到的檔案

`shared/admin-core.js`、`shared/admin-router.js`、`shared/page-shell.js`、`shared/site.css`、`scripts/source-manifest.json`。小批提交、推送前先同步 `main`，不要整檔重排格式。

## Sites／MCP／外掛待同步（GPT）

2026/12/23（7-13）比對 `v1.0.0` 與目前原始碼的 `tools/list`，並確認正式站部署的程式包含相同的 12 項工具。當時 Sites 轉接站與 ChatGPT 外掛仍是舊 schema，後續已完成同步，詳見下方紀錄。後續異動以 `mcp/schema.js` 為準。

**GPT 同步紀錄（2026/12/23）**：既有 Sites 轉接站 v39 已發布（Sites 原始碼 commit `81ea54a`），以正式 `mcp/schema.js` 同步 12 個工具，補充批次續送、公告與費用規則。站主授權、簽章轉接、參數與未設定轉接時拒絕寫入均通過本機合成測試；正式外掛 `site_query overview` 成功。Sites 發布確認 `has_mcp=true`；已開啟的對話可能仍快取舊工具清單，需在新對話確認 12 項與新參數。該次未對正式業務資料做測試寫入。未變更正式站或 1.0 展示版。

**GPT 後續紀錄（2026/12/24）**：正式 MCP 第 49 項新增隱藏隊內合成公告、讀回可見範圍、依版本刪除並確認零筆，已通過（見驗收清單）。站主自行操作仍待驗。0042 新增的公告 `end_date`（12/25 起新增未帶時預設不自動下架，不再是一個月），以及 12/24 新增的船次 `gatherAt`、`warmupAt`，當時仍待同步至 Sites 與外掛；其餘既有 12 項工具不需要重做。

**GPT 後續紀錄（2026/12/26）**：既有 [Sites 轉接站](https://rainbow-punch.shapedfrond3.chatgpt.site) v40 已發布成功（Sites 原始碼 `ec5617eeec85d18f141f6e91c0f40ce548218d8c`），保留相同私人外掛、12 項工具、站主授權、正式端簽章及 1.0 展示版。同步公告 `end_date`、船次 `gatherAt`／`warmupAt`（手動管理與匯入），並補充隊員暱稱規則；`audience` 僅保留向下相容、正式站忽略。未新增 Skill（既有外掛沒有獨立 Skill），未變更正式站業務規則或備份。`npm run build`、`npm run validate`、`npm run test:relay` 均通過；以合成資料／模擬上游核對新增欄位、簽章與拒絕不合法輸入；正式發布 `has_mcp=true`、原私人外掛 `site_query overview` 成功。額度恢復後重新取得工具契約，確認三項新欄位及暱稱說明已出現在原私人外掛；正式外掛 `dispatch_import` 合成資料唯讀 preview 驗證正常集合與暖身時間通過、暖身早於集合回 400；未對正式 D1／R2 做測試寫入。公告期限與暱稱正式寫入待實際使用驗證。Sites 原始碼由既有 Sites Git 儲存庫保管，正式 GitHub 僅記錄交接，不另建儲存庫。

### 工具對照

| 工具 | 與舊 schema 比較 | 要同步的內容 |
|---|---|---|
| `theme_manage` | **移除** | 刪除工具與說明；呼叫只會得到錯誤 |
| `content_manage` | **修改** | 公告新增 `end_date`（顯示到哪一天，null 為不自動下架，新增未帶時也是不自動下架）與 `viewer_scope`（`public`／`member`／`staff`，新增預設 `member`）；`category` 由五個固定選項改為文字（最長 40 字），由伺服器核對啟用中的自訂分類；`audience` 停用，仍接受但忽略，請從說明移除 |
| `dispatch_manage` | **修改** | 船次可帶 `coachId`、`helmId`（隊員 id 或 null）；12/24 起可帶 `gatherAt`（集合）、`warmupAt`（暖身），格式 HH:MM，可空白，暖身不早於集合；回傳 `unlinked`；說明文字更新 |
| `dispatch_import` | **修改** | 同上；`visible=true` 改為「公布給同船隊員並通知」 |
| `race_manage` | **修改** | `add_member` 新增 `fee_option_id`，賽事有多種收費方案時必填 |
| `fee_query`、`fee_manage` | **只改說明** | `source` 為 `activity`／`season` 的項目由系統計算，不能用 `fee_manage` 改名稱、金額或名單 |
| `site_query`、`member_manage`、`account_query`、`account_manage`、`race_query`、`site_export` | 參數**不變** | 回傳差異見下表 |

沒有新增工具。訓練、意願、出席、活動方案、練習費率、送件狀態、證件與翻譯都**沒有** MCP 工具，是否新增由站主決定。

### 行為與回傳（不需改 schema，建議更新外掛／Skill 文字）

| 階段 | 內容 |
|---|---|
| 7-4 | 姓名不再自動對應隊員；`unlinked` 列出未對應者與候選，須與站主確認後才填 id。同一人排在重疊時段回 409。內容沒變回 `unchanged` |
| 7-9 | 移除競選頁與首頁主題的說明；`site_query`、`site_export` 的設定不再含首頁主題 |
| 7-10 | `race_query` 的 races 新增 `fee`；`fee_query` 的 items 新增 `source`、`review_count`，entries 新增 `review_reason` |
| 7-11 | HTTP API 的錯誤新增 `code`（穩定代碼），`error` 仍為繁體中文。MCP 的回應沒有改變 |
| 7-11.5 | `add_member` 會檢查賽務資料，不齊時回錯誤並列出缺少的欄位；`race_query` 的 `missing` 多了國籍、生理性別。LINE ID 改為選填 |
| 7-12 | **不影響契約**。公告與活動一律是原文；修改公告後舊譯文自動失效，由幹部在後台重新產生 |
| 7-13 | `member_manage`、`dispatch_manage`、`dispatch_import` 一次請求處理不完時，未處理的項目回 `status: 429`、`unprocessed: true`。**請只把這些項目再送一次**；建議外掛說明寫「隊員每次 15 位以內、船次每次 8 艘以內」 |
| 權限 | MCP 只限站主，不適用一般幹部權限 |

正式 MCP 查詢、合成公告新增與刪除已於 12/24 驗證（[驗收清單](../v2-acceptance-checklist.md) 第 49 項）；12/26 已同步並以合成資料驗證 `end_date`、`gatherAt` 與 `warmupAt` 轉接；外掛新參數可見性與船次正式唯讀預覽已驗證；公告期限、暱稱及船次實際寫入與站主自行操作另待驗。

## 公測前必須處理

依序處理，負責人為阿水，除非另註。

1. **真實帳號與裝置驗收**：LINE 註冊、認領、LINE Login、忘記密碼、Web Push、手機版面，見 [驗收清單](../v2-acceptance-checklist.md) 的「待驗」。
2. **幹部展示帳號**：2026/12/23 已在正式站設定隊長、訓練及賽務、財務、行政及活動四組，供公測前試用。帳號由阿水分別提供；**用完即停用**。
3. **指派真實幹部權限**：教練與舵手長 `training` + `dispatch`；目前沒有任何真人具 `training`、`activity`。
4. **自動通知**：以「測試」模式驗收後再決定是否正式啟用；目前停用。
5. **正式資料備份**：D1 已於 2026/12/23 完成並驗證；含 R2 的完整備份由阿水在自己的電腦執行一次（第 50 項），並決定[定期備份與保留期限](../backup-restore.md#定期備份沿用現況)。
6. **幹部密碼長度**：已於 12/26 改為全站最低 8 個字元（舊密碼不強制更換）。

導入真實資料前（預計 2027/1/17）另須完成：

7. **合成資料與特權帳號**：正式站另有[隊員首頁展示資料](../../scripts/synthetic/README.md#隊員首頁展示資料home-demo)（賽季、活動、練習費；真人報名也會產生【模擬】應收，清除時一起移除）。003～010 已於 RC1 停用。四個[幹部展示帳號](../../scripts/synthetic/README.md#幹部展示帳號demo-staff)（含一個展示超管）具有真實的功能權限。執行 `cleanup`；若公測期間仍要保留合成隊員，至少先執行 `disable-staff`。步驟見 [scripts/synthetic](../../scripts/synthetic/README.md)。
8. **個資告知與保留期限**：[試用版](../privacy-notice-draft.md)已於 2026/12/23 生效，12/25 起要有註冊連結或認領連結（`RP_REGISTRATION=invite`）；**1/10 公測前要與隊長確認正式版**並換新版本代號。其他待定（含備份最多保留多久）定案（阿水、幹部、賽務）：證號、地址、證件正反面是否收集、哪些賽事需要；之後將 `modules/members/privacy.js` 的 `raceCollects` 對應項目改為 `true`。賽務個資及緊急聯絡人查看範圍已由阿水確認為所有幹部，須將現行驗權與正式告知對齊。

## 可延後

正式 UI／Figma；多語系的母語校對；賽季流程表與特殊計次；比賽排船與參賽資格；正式收費政策、退款與欠費限制（Tom）；正式網域（更換會影響 LINE Callback／Webhook、MCP 轉接、已安裝的 App 與推播）；LINE 官方帳號名稱、頭像與圖文選單是否更換；重複主檔合併工具；停用欄位與資料表清理（`line_bindings`、`notices.audience`、`site_settings.home_theme`、`social_type`／`social_account`、舊賽事欄位表）。這些都還沒有決定，**不要自行寫成規則**。
