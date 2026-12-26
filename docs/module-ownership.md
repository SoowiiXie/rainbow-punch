# 彩虹重擊｜功能負責人與直推規範

依 2026/12/21 資訊組會議分工整理。站主與站主直接授權的 AI（包括 GPT、Claude 等）保有全部功能的修改及直推權限。

## 功能分配

| 負責人 | GitHub | 現有功能／資料夾 | 未來功能 |
|---|---|---|---|
| Tom | @chunyaocheng | 隊員繳費 `modules/fees/` | 出納、財務、會計（如 treasury、finance、accounting） |
| 陳龍 | @AlvinLiang0310（邀請狀態見[下方](#github-權限實際狀態)） | 訓練與出席 `modules/training/`、排船 `modules/dispatch/`、賽事 `modules/races/`、行事曆 `modules/calendar/` | 固定船隊、比賽排船、賽季流程、主辦單位匯出格式 |
| 阿水（站主） | @SoowiiXie | 架構與共用基礎設施、帳號與權限 `auth/`、隊員 `modules/members/`、LINE Bot `modules/line/`、通知 `modules/notifications/`、即時 `modules/realtime/`、翻譯機制 `modules/translation/`、Grinder `modules/match/`、抽早餐 `modules/breakfast/`、划船路線 `modules/routes/`、意見信箱 `modules/feedback/`（尚未另外指派） | 跨模組整合與站主交辦開發 |
| 子賢 | @kyletseng9681-alt | 行政與前端：公告 `modules/notices/`、活動 `modules/activities/`、首頁 `modules/home/`、河道與天氣 `modules/river/`、操作紀錄 `modules/audit/`、業務匯出 `modules/export/`、網站美術／頁尾與行政文件 | [裝備採購／團購](equipment-purchase-requirements.md)（協同 Tom）、招募、排房、會議紀錄等其他行政功能 |

未來功能名稱僅用於分工，不預建空資料夾或資料表。

**潛在協作者**：`tzh1992`，可能協助前端。尚未指定負責模組，不列入 CODEOWNERS，確認加入與範圍後再更新。

2026/12/22 第七階段：陳龍回國前由阿水／Claude 先做第一版的訓練、活動等核心。子賢後續維護一般活動及行政／首頁；陳龍維護訓練、排船、賽事及練習行事曆；Tom 依共同報名及結案出席契約決定費額、退款、欠費與停權規則；阿水統籌共用行事曆、跨模組資料、權限及整合。分工不改現有推送權限；CODEOWNERS 已於 2026/12/23（7-13）加入陳龍。各人的入口、契約、未完成事項與需先協調的範圍見 [2.0 核心開發交接](v2-handoff.md)。

## 直推 main

- 已加入且有 Write 權限的負責人及其 AI，可以直接推送自己的功能程式、對應測試與功能文件至 main；完成必要非瀏覽器驗證，不必每次開 PR。
- 7-12：內容翻譯的機制、模型與資料表由阿水統籌；公告與活動的翻譯操作介面、隊員端顯示由子賢維護。
- 7-11.5：隊員資料、登入與賽務個資清除機制由阿水維護；參賽必要欄位、送件管理與主辦單位報名規則由陳龍接手。
- 陳龍取得 Write 前，訓練、排船、賽事與行事曆由站主代管；CODEOWNERS 同列兩人，確認加入後可移除站主。
- 跨功能共用部分（`shared/`、`worker/`、`mcp/`、`drizzle/`、`scripts/`、部署與規範設定）由站主統籌。CODEOWNERS 表示主要維護責任，不等同於禁止其他負責人做必要的相依修改；允許的範圍見下方「共用程式的必要相依修改」。
- 首頁導覽、頁尾、樣式等行政 UI 由子賢負責，分兩種情況：
  - 視覺、樣式與文案（例如 `shared/site.css`、頁尾與導覽的文字及圖示）：子賢可直接修改。
  - 共用函式、路由、參數與介面契約（例如 `shared/page-shell.js` 的 `escapeHtml` 等被多個模組呼叫的函式）：先與相關負責人或站主協調，影響範圍依[模組索引的相依表](module-map.md#跨模組相依)判斷。
- 多語系：共用機制由阿水統籌；語系選單與各語言的樣式由子賢維護；各負責人維護自己模組的 `i18n/<模組>.json` 與術語，五個語言一起提交，見 [i18n](i18n.md#分工)。
- 不要求為純功能內部修改另開 PR。
- 推送前驗證依 AGENTS.md 的修改類型分級；跨模組、資料庫、權限的修改執行 `npm test`。

## 共用程式的必要相依修改

功能負責人可直接修改自己功能所需的最小相依部分，先確認影響範圍，再與功能程式同批完成，不必等站主修改。例如：

- 在 `mcp/` 新增自己功能的 MCP 工具。
- 新增自己功能的 API 路由，並在共用路由註冊。
- 在 `scripts/source-manifest.json` 登記自己功能的新檔案。

下列情況先與相關負責人或站主協調：

- 涉及其他功能的程式、資料或權限。
- 修改共用函式或既有介面契約（含既有 MCP 工具的參數與回傳）。
- 影響全站權限。
- 修改部署與建置程式本身。

Migration 不適用本節，見下一節。

## Migration 與治理文件

- 推送 `main` 會自動對正式 D1 執行 migration，因此 `drizzle/` 集中管理。負責人可設計 SQL 並提出需求，編號、提交及部署由站主或站主授權的 AI 統一處理。
- 下一筆編號依同步最新 `main` 後 `drizzle/` 的最大編號加一決定，不在文件中寫死。`0015`、`0016` 在 `main` 歷史中不存在（`0014` 直接接 `0017`），原因無紀錄；不補回空號、不重新編號。
- `.github/`、`AGENTS.md`、`docs/module-*.md`、`wrangler.jsonc` 及部署與建置設定由站主或站主授權的 AI 管理。新增來源登記 `scripts/source-manifest.json` 屬功能開發必要改動，不在此限。各功能自己的 README 與規劃文件由負責人直接維護。
- `docs/module-map.md` 的跨模組相依表由站主統籌；功能負責人發現相依變更時通知站主，或經站主授權後同批更新。
- 以上是協作規範，不是 GitHub 的強制檔案權限。

## 其他檔案歸屬

| 檔案 | 負責 |
|---|---|
| `web/brand/` 隊徽與圖示及[說明](brand-assets.md) | 子賢 |
| `docs/images/` | 行政用圖由子賢；功能專屬圖片由該功能負責人（`dispatch-preview.jpg` 由陳龍） |
| `docs/assets/` | 依用途；LINE 圖文選單圖檔由阿水 |
| 根目錄 `README.md` | 子賢維護一般介紹；阿水統籌架構、授權與協作說明（CODEOWNERS 無法拆段，列站主） |
- 推送前同步最新 main，避免覆蓋其他隊員提交，不以他人的署名或 AI 名稱冒充授權。Commit 格式依 AGENTS.md。
- main 是正式部署分支；部署與快取可能延遲。使用者自行驗收網站畫面。

## GitHub 權限實際狀態

本專案為個人公開 Repository。Write 權限涵蓋整庫，不能透過 CODEOWNERS 限制直接推送的資料夾；CODEOWNERS 僅標示負責區域並在 PR 時請求審查。本規範是協作約定，不是技術隔離。

2026/12/21 查核：Tom、子賢皆已有 Write；main 未設分支保護／ruleset。子賢的實際協作者帳號為 kyletseng9681-alt（kyletseng 不是具 Write 權限的帳號）。

2026/12/23（7-13）：阿水確認陳龍的帳號為 `AlvinLiang0310`，並已發出邀請。當日以 GitHub 的 CODEOWNERS 檢查（`/codeowners/errors`）查證，他仍列為 Unknown owner，表示**尚未取得 Write**；Tom 與子賢正常。他接受邀請後該錯誤會自動消失，也可在 Settings → Collaborators 確認。`main` 仍未設分支保護。

本文件的更新不變更現有 GitHub 權限，不另外授予任何名為 claude 的第三方帳號。站主授權自己的 Claude 依原有連線使用全功能權限。

接手先讀 [AGENTS.md](../AGENTS.md)、[模組索引](module-map.md) 及各模組 README。
