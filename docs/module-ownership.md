# 彩虹重擊｜功能負責人與直推規範

依 2026/12/21 資訊組會議分工整理。站主與站主直接授權的 AI（包括 GPT、Claude 等）保有全部功能的修改及直推權限。

## 功能分配

| 負責人 | GitHub | 現有功能／資料夾 | 未來功能 |
|---|---|---|---|
| Tom | @chunyaocheng | 隊員繳費 `modules/fees/` | 出納、財務、會計（如 treasury、finance、accounting） |
| 陳龍 | 尚未加入，帳號待定 | 排船 `modules/dispatch/`、賽事 `modules/races/` | 訓練（如 training） |
| 阿水 | @SoowiiXie | LINE Bot `modules/line/`、隊員 `modules/members/`、登入與權限 `auth/` | 登入系統及站主交辦開發 |
| 子賢 | @kyletseng9681-alt | 行政：首頁 `modules/home/`、公告 `modules/notices/`、河道與天氣 `modules/river/`、操作紀錄 `modules/audit/`、業務匯出 `modules/export/`、網站美術／頁尾與行政文件 | 招募、排房、會議紀錄等其他行政功能 |

未來功能名稱僅用於分工，不預建空資料夾或資料表。

## 直推 main

- 已加入且有 Write 權限的負責人及其 AI，可以直接推送自己的功能程式、對應測試與功能文件至 main；完成必要非瀏覽器驗證，不必每次開 PR。
- 陳龍加入前，排船、賽事的 GitHub CODEOWNERS 暫由站主代管；站主確認正確帳號及 Write 後更新。
- 跨功能共用部分（`shared/`、`worker/`、`mcp/`、`drizzle/`、`scripts/`、部署與規範設定）由站主統籌。首頁導覽、頁尾、樣式等行政 UI 由子賢負責，若影響其他模組，先與相關負責人協調。
- 自己功能新增 API、表或 migration、MCP、共用路由及建置清單時，先確認影響範圍，再同批完成必要相依改動；不要求為純功能內部修改另開 PR。
- 推送前同步最新 main，避免覆蓋其他隊員提交，不以他人的署名或 AI 名稱冒充授權。Commit 格式依 AGENTS.md。
- main 是正式部署分支；部署與快取可能延遲。使用者自行驗收網站畫面。

## GitHub 權限實際狀態

本專案為個人公開 Repository。Write 權限涵蓋整庫，不能透過 CODEOWNERS 限制直接推送的資料夾；CODEOWNERS 僅標示負責區域並在 PR 時請求審查。本規範是協作約定，不是技術隔離。

2026/12/21 查核：Tom、子賢皆已有 Write；main 未設分支保護／ruleset。子賢的實際協作者帳號為 kyletseng9681-alt（kyletseng 不是具 Write 權限的帳號）。本次不變更現有 GitHub 權限，不另外授予任何名為 claude 的第三方帳號。站主授權自己的 Claude 依原有連線使用全功能權限。

接手先讀 [AGENTS.md](../AGENTS.md)、[模組索引](module-map.md) 及各模組 README。
