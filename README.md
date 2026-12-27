# 彩虹重擊 Rainbow Punch

台灣性別友善龍舟隊「彩虹重擊」的**數位隊務管理平台**，為一百多人的隊伍設計，涵蓋練習意願、排船、點名、活動、賽事與繳費。

隊員用手機完成自己的事，志工幹部不必再靠試算表與群組訊息追資料。隊員以男同志、女同志為主，歡迎不同性別與性傾向的夥伴。

| 版本 Version | 連結 Link | 說明 Notes |
|---|---|---|
| **3.0.0** | [正式網站 Live site](https://rainbow-punch.e64009117.workers.dev)｜[原始碼 Source](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.0.0) | 2026/12/27，幹部可以直接請自己的 AI 處理隊務：公告、排船、練習與出席、活動、賽事、繳費，查詢與修改都行 |
| **2.5.0** | [原始碼 Source](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v2.5.0) | 2026/12/27，開始可連接 Claude、ChatGPT、Muse；LINE 臨時補位、幹部跑馬燈、選單與後台整理、個資告知正式版 |
| **2.0.0** | [原始碼 Source](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v2.0.0) | 2026/12/24，核心功能完成，由 GPT 規劃、Claude 開發 |
| **1.0** | [公開展示站 Public demo](https://rainbow-punch-1-0.shapedfrond3.chatgpt.site) | 展示帳號列於登入頁；訪客共用合成資料，請勿填寫真實資料 |
| **1.0** | [原始碼封存 Source release](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v1.0.0) | 2026/12/22 封存的 `v1.0.0` 程式碼 |

## English Overview

**Rainbow Punch** is the operations platform of an LGBTQ+ inclusive dragon boat team in Taiwan, built for a roster of more than a hundred. Version 3.0 is deployed and being prepared for its team beta.

**What it does**

- **Members** say when they can practise, see which boat they are in, sign up for events and races, and report payments from their phones.
- **Volunteer officers** build lineups on a drag and drop board with weight balancing, take attendance and prepare race entries.
- **Everyone** gets an installable web app in five languages, with live updates, push notifications that carry no team name or content, a LINE bot, rowing routes with mileage, a breakfast draw, and an anonymous feedback box.

**How it is built**

- **Platform:** a single Cloudflare Worker with no web framework, using D1, private R2 storage and Durable Objects.
- **Access:** LINE Login, with administration limited by permission.
- **Bring your own AI:** officers can connect Claude, ChatGPT or Muse through a standard MCP endpoint with OAuth 2.1 and 16 tools. Each AI gets only the permissions of the person who connected it.
- **Translation:** announcements and events can be translated by an open model on Workers AI, with staff review.
- **AI collaboration:** Everything before 3.0 was built by one person, Soowii, working with AI tools. ChatGPT (GPT) led the architecture, lineups and fees in 1.0, alongside Muse, Claude and other AI tools. Version 2.0 is planned with GPT and developed by Claude.

**Try it**

- Open the [1.0 demo](https://rainbow-punch-1-0.shapedfrond3.chatgpt.site). Demo accounts are listed on the sign-in page.
- The data is synthetic and shared by all visitors, so please do not enter real information.

The code is [MIT licensed](LICENSE); the team crest and artwork are not.

## 核心功能 Features

| 功能 | 內容 | 模組 |
|---|---|---|
| 帳號與隊員 | LINE 註冊與登入、認領既有主檔、本人資料與照片、賽務個資保留或清除 | [auth](auth/README.md)、[members](modules/members/README.md) |
| 訓練與出席 | 賽季、練習意願、截止與個別開放、當日點名、出席率 | [training](modules/training/README.md) |
| 排船 | 拖曳座位、左右配重、教練與舵手、重疊檢查、只公布給同船隊員 | [dispatch](modules/dispatch/README.md) |
| 公告與活動 | 三種可見範圍、自訂分類、封面、搜尋與通知、報名期限、多種收費方案 | [notices](modules/notices/README.md)、[activities](modules/activities/README.md) |
| 賽事 | 資料登錄一次每場帶出、報名前檢查缺件、送件狀態、CSV | [races](modules/races/README.md) |
| 財務與繳費 | 應繳與登記、證明、對帳；活動費與練習費自動列入應收 | [fees](modules/fees/README.md) |
| 隊員首頁與行事曆 | 下一次練習、待辦、待繳金額；行事曆可加入 Google 日曆或下載 ICS | [home](modules/home/README.md)、[calendar](modules/calendar/README.md) |
| 通知與即時更新 | 站內通知、WebSocket、背景推播（不含隊名與內容）、排程提醒 | [notifications](modules/notifications/README.md)、[realtime](modules/realtime/README.md) |
| LINE Bot 歐噴槳 | 私訊查自己的練習、船次、繳費；授權群組點名與臨時補位 | [line](modules/line/README.md) |
| 多語系與翻譯 | 五語介面；公告與活動由 AI 翻譯、幹部可修正 | [i18n](docs/i18n.md)、[translation](modules/translation/README.md) |
| 河道與天氣 | 練習地點即時影像、天氣與下一次練習預報 | [river](modules/river/README.md) |
| 連接 AI | 幹部用自己的 Claude、ChatGPT、Muse 查詢與管理公告、隊員、訓練與出席、排船、活動、賽事、繳費，依本人權限 | [mcp](mcp/README.md) |
| 隊內趣味與意見 | Grinder 趣味交友、抽早餐、划船路線與里程、意見信箱（可匿名） | [match](modules/match/README.md)、[breakfast](modules/breakfast/README.md)、[routes](modules/routes/README.md)、[feedback](modules/feedback/README.md) |

## 技術架構 Architecture

```mermaid
flowchart LR
  Web["隊員與幹部"] <--->|HTTPS、WebSocket| Worker
  LINE["LINE"] <---> Worker
  Helper["幹部自己的 AI"] --->|MCP、OAuth| Worker
  subgraph CF["Cloudflare"]
    Cron["Cron Trigger"] --> Worker["Worker"]
    Worker --> D1[("D1")]
    Worker --> R2[("R2")]
    Worker --> AI["Workers AI"]
    Worker --> DO["Durable Objects"]
  end
  DO --> Push["Web Push"]
```

- **單一 Worker、無框架**：Cloudflare Workers、D1（SQLite）、私人 R2；依功能分資料夾，一次部署。
- **即時與推播**：每個帳號一個 Durable Object，以 WebSocket Hibernation 維持連線；Web Push 只送中性提醒。
- **排程**：一個 Cron Trigger 處理提醒、檔案刪除重試與翻譯重試。
- **翻譯**：Workers AI 的 `@cf/google/gemma-4-26b-a4b-it`，有每日用量上限與個資阻擋。
- **整合**：LINE Login、LINE Messaging API（只被動回覆）、Google Sheets 唯讀匯入，以及通用 MCP（OAuth 2.1）：幹部可用自己的 AI 依本身權限管理隊務。
- **CI/CD**：推送 `main` 後，Cloudflare Workers Builds 先跑全部測試，通過才套用 migration 並部署；GitHub Actions 另外獨立回報。

### 多語系

介面支援繁體中文、English、日本語、ไทย、한국어，由固定的 i18n 翻譯檔提供；公告與活動內容則由 Workers AI 動態翻譯，並可查看原文。繁體中文以外的四種語言尚未經母語者全面校對。

## 開發入口 Development

```bash
npm run build && npm test   # 需 Node.js 24 與 Bash；全部使用合成資料，不需任何憑證
```

| 想知道 | 文件 |
|---|---|
| 提交與協作規範 | [AGENTS.md](AGENTS.md) |
| 系統架構、設定、部署與回復 | [系統架構](docs/v2-architecture.md) |
| 程式在哪、會影響誰 | [模組索引](docs/module-map.md)、[ER 圖](docs/v2-er-diagram.md) |
| 誰負責什麼 | [功能分工](docs/module-ownership.md) |
| 誰能看到什麼 | [權限說明](docs/permissions.md) |
| 接手與未完成事項 | [核心開發交接](docs/v2-handoff.md) |
| 測試與實機驗收狀態 | [驗收清單](docs/v2-acceptance-checklist.md) |
| 備份與還原 | [備份還原](docs/backup-restore.md) |

自動測試通過、已部署與實機驗收是三件不同的事，各項目前狀態以驗收清單與核心開發交接的最新進度為準。

## 團隊與歷史 Team

**3.0 以前都由阿水獨立完成**，搭配多個 AI 協作：

| 版本 | 重點 | AI 協作 |
|---|---|---|
| 1.0 | 排船、賽事報名、繳費與 LINE Bot，2026/12/22 封存並發布展示站 | GPT 主導架構、排船與財務，Muse 主導賽事與隊員登錄，Claude 負責 LINE Bot，Antigravity、Gemini、GitHub Copilot 參與 |
| 2.0 | 重建帳號與權限，新增訓練、活動、行事曆、自動應收、五語介面與自動翻譯 | GPT 規劃、Claude 開發 |
| 3.0 | 幹部可以用自己的 AI 操作隊務 | Claude 規劃與開發，GPT 參與 |

**之後由資訊組分工維護**：

| 成員 | GitHub | 負責 |
|---|---|---|
| 阿水 | [@SoowiiXie](https://github.com/SoowiiXie) | 站主、架構、帳號、隊員、LINE、通知 |
| Tom | [@chunyaocheng](https://github.com/chunyaocheng) | 財務 |
| 陳龍 | [@AlvinLiang0310](https://github.com/AlvinLiang0310) | 訓練、排船、賽事、行事曆 |
| 子賢 | [@kyletseng9681-alt](https://github.com/kyletseng9681-alt) | 行政、公告、活動、前端 |

## 授權 License

程式碼與軟體文件採 [MIT License](LICENSE)，依現況提供。彩虹重擊隊徽、品牌識別、角色圖片、1.0 競選素材及其他美術素材（包括 `web/brand/`，以及 Git 歷史與 `v1.0.0` 中的 `web/campaign/`）**不在** MIT 授權範圍，權利歸各原權利人；使用程式碼不代表取得品牌使用許可或背書。第三方素材沿用原授權。
