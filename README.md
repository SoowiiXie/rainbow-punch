# Rainbow Punch 彩虹重擊

<details>
<summary><b>中文版（點這裡展開）</b></summary>
<br>

台灣性別友善龍舟隊「彩虹重擊」的隊務管理網站。

**作者：[阿水](https://github.com/SoowiiXie)**。1.0 到 3.5.2（包含 3.5.2）都由阿水獨立完成，搭配多個 AI 協作。**GPT** 主導 1.0 架構，並規劃 2.0 與 3.0。

![三個手機畫面：隊員首頁、船次與左右重量、連接 AI 頁（繁中介面）](docs/images/readme-screens-zh-TW-dark.webp)

*繁中介面深色模式，全部是合成資料。*

**這是什麼**：一百多人的龍舟隊，由志工幹部管理。誰會來練習、誰坐哪裡、誰報名、誰繳費，以前靠試算表和群組訊息追；現在隊員用手機完成自己的事，幹部在同一個地方看。隊員以男同志、女同志為主，歡迎不同性別與性傾向的夥伴。

**目前版本**：3.5.2，網站裡仍以合成資料為主，預計 2027 年 1 月公測。

### 從哪裡進去

- **[正式網站](https://rainbow-punch.e64009117.workers.dev)**：3.5.2，隊員與幹部用。要有註冊連結才能註冊，請向隊長或幹部索取。
- **[3.2 公開展示／UAT](https://rainbow-punch.shapedfrond3.chatgpt.site/home)**：目前展示 3.2 主線功能的獨立合成資料站，可用隊員體驗帳號 `uatmember`／`RainbowUAT2027` 登入體驗隊員介面及正常隊員功能（共用登入密碼不可變更）。無公開幹部帳號，請勿輸入真實資料。
- **[1.0 歷史展示站](https://rainbow-punch-1-0.shapedfrond3.chatgpt.site/campaign)**：任何人都能試，但這是舊的 1.0。展示帳號寫在登入頁；資料是合成的，所有訪客共用，請勿填寫真實資料。
- **原始碼**：這個 Repository 就是最新版，舊版在 [Releases](https://github.com/SoowiiXie/rainbow-punch/releases)。

### 主要功能

- **訓練與出席**：練習意願、點名、臨時補位、出席率。
- **排船**：電腦拖曳、手機連續點人排入，隨時看左右配重；可用標籤找人，只公布給同船隊員。
- **活動與賽事**：報名、收費、賽務資料填一次每場帶出、報名前檢查缺件。
- **繳費**：應繳、登記、證明與對帳。網站不經手金流。
- **公告與通知**：公告、行事曆、推播、LINE Bot「歐噴槳」。
- **隊內小工具**：Ginder 趣味交友、迷阿論命（西洋占星與紫微斗數，可自願分享合盤結果）、抽早餐、友好店家、划船路線與里程、河道影像與天氣、意見信箱。
- **連接 AI**：幹部用自己的 Claude、ChatGPT 或 Muse 查詢與處理隊務，只有本人的權限，修改記在本人名下。MCP 2.0.0 支援智慧排船試算、訓練準備檢查、群組點名管理及更完整的隊務查詢。
- **五種語言**：繁中、英、日、泰、韓。預設跟隨手機系統，也可以自己選。公告與活動由 AI 翻譯，幹部可以修正。繁中以外的介面還沒經母語者全面校對。
- **深色模式**：可跟隨手機系統，或自己開關。

每項功能的規則寫在各模組的說明，從[模組索引](docs/module-map.md)找。

### 版本與 AI 分工

**1.0 到 3.5.2（包含 3.5.2）都由阿水獨立完成**，方向與最後決定都由阿水負責。各版本搭配的 AI：

- **[1.0](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v1.0.0)**（2026/12/22）：排船、賽事報名、繳費與 LINE Bot。**GPT 主導架構、排船與財務**，Muse 主導賽事與隊員登錄，Claude 負責 LINE Bot，Antigravity、Gemini、GitHub Copilot 參與。
- **[2.0](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v2.0.0)**（2026/12/24）：重建帳號與權限，新增訓練、活動、行事曆、自動應收、支援五種語言的介面與自動翻譯。**GPT 規劃**、Claude 開發。
- **[2.1～2.5](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v2.5.0)**（2026/12/25～27）：隊內小工具、開始可連接 AI。Claude、GPT、Muse、Grok、Copilot 協作。
- **[3.0](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.0.0)**（2026/12/27）：幹部可以用自己的 AI 操作隊務。**GPT 規劃**、Claude 開發，由 GPT 先前做的 ChatGPT 私人 MCP 改造而來。
- **[3.1～3.3.1](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.3.1)**（2026/12/28～31）：手機排船、隊員標籤、深色模式、擴充 23 項 AI 工具的查詢能力與職權指南；早餐依碼頭篩選、全隊及個人里程、公告與活動預設翻譯及常用碼頭多語顯示，並建立 3.X 公開展示／隔離 UAT；新增迷阿論命與 Ginder 自願合盤、友好店家及行政 AI 管理，改善配對通知及深色模式切換；3.3.1 更新中文版 README 的實際繁中介面截圖。Claude、GPT 協作。
- **[3.4](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.4.0)**（2026/12/31）：活動封面可透過 AI 上傳、活動清單分組收合、README 五語截圖；三家 AI（Claude、GPT、Muse）共同研究並建立前端預覽與截圖共用工具。
- **[3.4.1](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.4.1)**（2026/12/31）：後台清單 UI 精簡（公告、帳號、賽事、隊員、繳費、訓練、排船、幹部首頁）、公告獨立分頁、操作紀錄篩選（多選＋排除本人）。GPT 協作。
- **[3.5](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.5.0)**（2027/01/02）：MCP 1.5.0（維持 23 項工具）新增智慧排船試算、訓練準備檢查，完善公布快照、活動／賽務、標籤及批次回報；改善前後台分頁、功能選單、返回導覽、通知與推播體驗，以及元旦視覺與頁面圖示。GPT、Claude 協作。
- **[3.5.1](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.5.1)**（2027/01/02）：歐噴槳群組與批次點名、撤銷臨時遞補、超管群組及合格操作者查詢；移除舊 Bot 綁定、賽事自訂欄位、個人限時補件及冗餘設定欄位，統一 MCP 2.0.0（23 項工具）與 OAuth 驗權。48 組測試及正式唯讀驗收通過。GPT 協作。阿水獨立開發階段的最後一版。
- **[3.5.2](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.5.2)**（2027/01/02）：補強資訊組開發護欄與協作入口，新增 CONTRIBUTING.md、原始碼登記完整性檢查、API／MCP 契約差異檢查與 migration 相容性檢查，規範轉成 CI 自動驗證。GPT、Muse 協作。

### 資訊組分工

自 3.6.0 起由資訊組分工維護，細節見[功能分工](docs/module-ownership.md)。

- **阿水** [@SoowiiXie](https://github.com/SoowiiXie)：站主、架構、帳號、隊員、LINE、通知
- **Tom** [@chunyaocheng](https://github.com/chunyaocheng)：財務
- **陳龍** [@AlvinLiang0310](https://github.com/AlvinLiang0310)：訓練、排船、賽事、行事曆
- **子賢** [@kyletseng9681-alt](https://github.com/kyletseng9681-alt)：行政、公告、活動、前端

### 開發

單一 Cloudflare Worker、不用網頁框架。推送 `main` 後先跑完整測試，通過才部署。

```mermaid
flowchart LR
  Web["隊員與幹部"] <--> Worker
  LINE["LINE"] <--> Worker
  Helper["幹部自己的 AI"] -->|MCP| Worker
  subgraph CF["Cloudflare"]
    Worker["Worker"] --> D1[("D1<br>資料庫")]
    Worker --> R2[("R2<br>檔案")]
    Worker --> AI["Workers AI<br>翻譯"]
    Worker --> DO["Durable Objects<br>即時更新"]
  end
```

需要 Node.js 22.16 以上（CI 用 24）與 Bash；測試全用合成資料，不需任何憑證。

```bash
npm run build && npm test
```

- [AGENTS.md](AGENTS.md)：提交與協作規範
- [核心開發交接](docs/v2-handoff.md)：現況、決定與待辦
- [系統架構](docs/v2-architecture.md)：設定、部署、回復，以及在自己電腦看畫面
- [模組索引](docs/module-map.md)、[ER 圖](docs/v2-er-diagram.md)：程式與資料表在哪
- [權限說明](docs/permissions.md)：誰能看到什麼
- [連接 AI](mcp/README.md)：MCP 入口與工具
- [實機驗收單](docs/phone-check.md)：還要用真手機確認的事
- [備份還原](docs/backup-restore.md)
- [站主不在時怎麼接手](docs/takeover.md)

### 授權

程式碼與軟體文件採 [MIT License](LICENSE)，依現況提供。彩虹重擊隊徽、品牌識別、角色圖片、1.0 競選素材及其他美術素材（包括 `web/brand/`，以及 Git 歷史與 `v1.0.0` 中的 `web/campaign/`）**不在** MIT 授權範圍，權利歸各原權利人；使用程式碼不代表取得品牌使用許可或背書。第三方素材沿用原授權。

</details>

<details open>
<summary><b>English version</b></summary>
<br>

The team management web app for an LGBTQ+ inclusive dragon boat team in Taiwan.

**Created by [Soowii](https://github.com/SoowiiXie)**, who built every version from 1.0 through 3.5.2 alone, working with several AI tools. **ChatGPT (GPT)** led the 1.0 architecture and planned 2.0 and 3.0.

![Three phone screens in English: a member's overview, a boat lineup with left and right weights, and the page for connecting an AI assistant](docs/images/readme-screens.webp)

*English interface in light mode. All data shown is synthetic.*

**The problem.** A dragon boat team of more than a hundred people is run by volunteers. Who is coming to practice, who sits where, who has signed up and who has paid used to live in spreadsheets and group chats.

**The app.** Members handle their own part on their phones, and volunteer officers see everything in one place. Officers can also connect their own AI assistant and run team tasks by chatting.

**Status.** Version 3.5.2; the live site still runs mostly on synthetic data. The team beta is planned for January 2027.

### Try it

- **[Live site](https://rainbow-punch.e64009117.workers.dev)** – version 3.5.2, in five languages (the four besides Traditional Chinese have not been fully checked by native speakers). Accounts are by invitation, for team members only; visitors can see just the front page and the river camera.
- **[3.2 public demo / UAT](https://rainbow-punch.shapedfrond3.chatgpt.site/home)** – independent demo of version 3.2 with synthetic data. Sign in as `uatmember` / `RainbowUAT2027` to try the member area and its features (the shared login password cannot be changed). No public staff account; do not enter real information.
- **[Historical 1.0 demo](https://rainbow-punch-1-0.shapedfrond3.chatgpt.site/campaign)** – open to anyone. This is the older version 1.0, in Traditional Chinese only. Demo accounts are shown on the sign-in page. All visitors share the same synthetic data, so please don't enter real information.
- **Source code** – this repository is the current version. Earlier ones are under [Releases](https://github.com/SoowiiXie/rainbow-punch/releases).

### What it does

- **Practice:** members say whether they can come; officers take attendance.
- **Boat lineups:** officers drag paddlers into seats, or tap to fill seat after seat on a phone, and see the weight balance between left and right. Tags help them find the right people. Members see only their own boat.
- **Events and races:** sign-ups, plus a check for missing race documents.
- **Payments:** members see what they owe and report transfers; officers reconcile them. The app does not process payments.
- **Staying informed:** calendar, announcements, notifications and a LINE bot. (LINE is the main messaging app in Taiwan.)
- **Ginder:** a lighthearted member-matching feature for eligible team members. Members who both opt in can view their astrology compatibility results after matching.
- **Astro Readings and friendly shops:** Western astrology and Zi Wei Dou Shu natal and compatibility charts for entertainment; a directory of member-run and partner businesses, managed by administrative officers.
- **Language and dark mode:** both can follow the phone's settings, or be set by hand.

### How AI is used

**In the product**

- Officers can connect their own Claude, ChatGPT or Muse (Meta's AI assistant). The app exposes 23 tools through the Model Context Protocol (MCP). Each AI gets only the permissions of the officer who connected it, and every change is logged under that officer's name. MCP 2.0.0 supports read-only lineup planning, practice readiness checks, group attendance management and richer team-management queries.
- Announcements and events are translated by an open model on Cloudflare Workers AI. Officers can correct the result.

**In development**

Soowii set the direction and made the final decisions. The AI tools' roles by version:

- **[1.0](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v1.0.0)** (Dec 22, 2026) – lineups, race sign-ups, payments and the LINE bot. **ChatGPT (GPT) led the architecture, lineups and payments.** Muse led races and member records. Claude built the LINE bot. Antigravity, Gemini and GitHub Copilot also contributed.
- **[2.0](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v2.0.0)** (Dec 24, 2026) – rebuilt accounts and permissions; added practice, events, calendar and five languages. **GPT planned it** with Soowii; Claude developed it.
- **[2.1 to 2.5](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v2.5.0)** (Dec 25–27, 2026) – social features, rowing routes and the first AI connections. Claude, GPT, Muse, Grok and Copilot contributed.
- **[3.0](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.0.0)** (Dec 27, 2026) – officers can run team tasks through their own AI. **GPT planned it** with Soowii; Claude developed it, building on the private ChatGPT connector that GPT had made earlier.
- **[3.1–3.3.1](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.3.1)** (Dec 28–31, 2026) – easier mobile lineups, member tags, dark mode, expanded queries across 23 AI tools and role-based guidance, breakfast filtering by pier, team and personal rowing mileage, default announcement and event translation, multilingual pier labels, and the isolated public 3.X demo/UAT; added Astro Readings and opt-in Ginder compatibility, friendly shops with administrative AI management, clearer matching notifications, and improved dark-mode switching; 3.3.1 updates the Chinese README with screenshots of the Traditional Chinese interface. Claude and GPT contributed.
- **[3.4](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.4.0)** (Dec 31, 2026) – event covers can be uploaded through an AI assistant, the event list groups and collapses by status, and the README gained screenshots in all five languages; Claude, GPT and Muse jointly researched and built shared front-end preview and screenshot tooling.
- **[3.4.1](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.4.1)** (Dec 31, 2026) – streamlined staff list interfaces (announcements, accounts, races, members, payments, training, lineups and the staff home page), a dedicated announcements tab, and audit-log filters with multi-select and exclude-self. GPT contributed.
- **[3.5](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.5.0)** (Jan 2, 2027) – MCP 1.5.0 retains 23 tools and adds lineup planning and practice readiness checks, with improved published snapshots, event and race queries, member-tag filters and batch results; refined member and staff pagination, navigation, notifications and push experience, plus New Year visuals and page icons. GPT and Claude contributed.
- **[3.5.1](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.5.1)** (Jan 2, 2027) – LINE group and batch attendance, temporary substitute undo, super-admin group controls and eligible operator queries; removed legacy bot binding, race custom fields, individual entry extensions and redundant settings/columns. Unified MCP 2.0.0 (23 tools) and OAuth authorization. All 48 test suites and production read-only checks passed. GPT assisted. The final solo-development release by Soowii.
- **[3.5.2](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v3.5.2)** (Jan 2, 2027) – Strengthened development guardrails and collaboration entry points: CONTRIBUTING.md, source-manifest integrity checks, API/MCP contract diff checks, and migration compatibility checks enforced in CI. GPT and Muse assisted.

### Who maintains it

Starting with 3.6.0, the team's tech group shares the work: [Soowii](https://github.com/SoowiiXie) (owner, architecture, accounts, LINE), [Tom](https://github.com/chunyaocheng) (payments), [Alvin](https://github.com/AlvinLiang0310) (practice, lineups, races) and [Kyle](https://github.com/kyletseng9681-alt) (announcements, events, front end).

### Development

A single Cloudflare Worker with no web framework. Every push to `main` runs the full test suite before it deploys.

```mermaid
flowchart LR
  Web["Members and officers"] <--> Worker
  LINE["LINE"] <--> Worker
  Helper["Officer's own AI"] -->|MCP| Worker
  subgraph CF["Cloudflare"]
    Worker["Worker"] --> D1[("D1<br>database")]
    Worker --> R2[("R2<br>files")]
    Worker --> AI["Workers AI<br>translation"]
    Worker --> DO["Durable Objects<br>live updates"]
  end
```

Requires Node.js 22.16 or later (CI uses 24) and Bash. Tests use synthetic data and need no credentials.

```bash
npm run build && npm test
```

The documentation is in Chinese:

- [Contribution rules](AGENTS.md), for people and AI
- [Current status and to-do](docs/v2-handoff.md)
- [Architecture, deployment and running it locally](docs/v2-architecture.md)
- [Code map](docs/module-map.md) and [database diagram](docs/v2-er-diagram.md)
- [Who can see what](docs/permissions.md)
- [MCP endpoint and tools](mcp/README.md)
- [What still needs checking on a real phone](docs/phone-check.md)
- [Backup and restore](docs/backup-restore.md)

### License

The source code and software documentation are [MIT licensed](LICENSE) and provided as is. The team crest, brand identity, character art, campaign material and other artwork, including `web/brand/` and the `web/campaign/` files in Git history and `v1.0.0`, are **not** covered. Those rights stay with their owners, and using the code does not grant brand permission or imply endorsement. Third-party assets keep their own licenses.

</details>

