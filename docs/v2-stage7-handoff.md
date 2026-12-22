# 第七階段（訓練、練習意願、排船、出席）技術現況與交接

更新：2026/12/22（Claude 第六階段技術現況，GPT 依當晚新需求修訂入口）。此文件保存第六階段完成時的實際排船程式資訊，不代表第七階段功能已存在。架構總覽見 [v2-architecture.md](v2-architecture.md)。

## 第七階段定案與開發入口

先閱讀 [需求規格](v2-stage7-requirements.md)、[資料庫及跨模組契約](v2-stage7-database.md)、[逐階段開發計畫](v2-stage7-development-plan.md)，另見 [隊員介面及原始草圖](v2-interface-reference.md)。今晚最新規格已取代先公布個人座位再公布完整船次的早期構想：意願與出席按日、一日多時段；公布直接整船且僅同船隊員可見，含配重所需體重；先做練習意願與活動，再接行事曆、排船、出席。未收到賽季流程表不阻塞。

**意願、排船結果、實際出席是三種不同的資料**。教練／舵手長可組合 training + dispatch，但不因此取得證號等賽務資料。

## 現有排船

| 項目 | 現況 | 位置 |
|---|---|---|
| 場次 | `dispatch_practices`：日期、地點、起訖時間、備註、版本。同日期＋地點＋時段唯一 | practice.js、server.js `savePractice()` |
| 船次 | `dispatch_boats`：`details` JSON（船名、排數、船型、訓練、教練、熱身、舵手）與 `seats` JSON | boats.js `boatData()`、server.js `saveBoat()` |
| 座位 | `{ side, row, name, nameKey, memberId, paddler, weight, preference, other, notes }`。以名字比對主檔，唯一相符才填 `memberId`；臨時參與者 `memberId` 為 null | boats.js |
| 檢查 | 同一場次的同一槳手不能在兩艘船；跨場次時間重疊、槳側不符只提出警告 | server.js |
| 發布 | 將當下內容完整複製到 `dispatch_publications`，船次的 `snapshot_id` 指向它；修改草稿不影響已發布內容，須重新發布 | server.js `publishBoat()` |
| 取消發布 | 清空 `snapshot_id`，歷史快照保留 | 同上 |
| 公開查詢 | `publicDispatch()`：只給場次、船名、船型、排數；`/dispatch` 與 LINE Bot 共用 | server.js |
| 匯入 | Google Sheets 唯讀（預設來源＋最多 8 個額外來源，每次最多 300 列×120 欄）或貼上表格；解析在 table.js，匯入時可直接發布 | sheets.js、table.js、admin.js |
| MCP | `dispatch_manage`、`dispatch_import` 等，沿用同一套函式 | mcp/ |

### 權限與公開設定

- 全部排船寫入與草稿讀取需要 `dispatch` 權限；公開設定與試算表來源限超管。只有 `dispatch` 時，看得到隊員暱稱、體重、槳側，看不到有暱稱者的真實姓名、社群帳號與賽務資料。
- `training` 已於 7-1 開放指派；`dispatch` 同時可唯讀練習日與意願。
- `dispatch.namesPublic`（目前正式站為 `1`）是 1.0 的「公開名單」開關。現在**不論開或關，公開頁與 Bot 都不顯示名單**：`publicDispatch(db, url, showRoster)` 的 `showRoster` 沒有任何呼叫端傳 true。第七階段 7-4 將移除其公開名單的舊語意，任何舊開關不得繞過同船限制。
- 目前沒有「個人座位已公布、完整船次未公布」的狀態，發布只有整艘船一種，`visible` 只區分是否列在公開頁。

### 訪客能看到的排船

第六階段已不在訪客導覽列出排船，但 `/dispatch` 與 `GET /api/dispatch` 仍可直接開啟，內容只有場次與船型。**7-4 已定案改為登入限定且只回本人所屬的已公布船；目前尚未開發。**

## 與其他資料的關係

- **隊員主檔**：座位的 `memberId` 只在 JSON 內，沒有外鍵。隊員改名後，舊快照仍是當時的名字；沒有帳號、繳費與照片紀錄的主檔可以刪除，刪除後座位會留下失效的 `memberId`。
- **歷史匯入資料**可能沒有 `memberId`，只有名字。用來查「某人的座位」時不能只靠名字比對，同名或改名會顯示錯人。
- **賽事**：`race_entries` 與排船目前沒有任何關聯；比賽排船尚無資料結構。7-2 起賽事可連結活動，名單只能經 `saveRaceRoster()` 寫入，見 [activities](../modules/activities/README.md)。
- **意願**：7-1 已完成，見 [training](../modules/training/README.md)；排船候選用 `practiceCandidates()`。**出席**仍沒有資料表與程式。
- `dispatch_members.active` 是「隊員停用」，繳費登記與練習意願會據此限制；排船名單屆時要自行判斷。

## 可直接沿用

- 場次、船次、座位驗證、配重計算（`weightSummary()`）、船圖（`dragonMarkup()`）、試算表匯入、發布快照與版本檢查。
- 身分與權限：`requireMemberId()`（本人）、`requirePermission(account, 'dispatch')`（幹部）。
- 待辦提醒（例如「還沒填意願」）：`reminderProviders`，隊員首頁與 LINE Bot「我的提醒」同時生效。
- 通知（例如「座位已公布」）：`notify()`，範例見 [notifications](../modules/notifications/README.md)；公布座位時請在發布成功後才通知，且只通知已公布的人。
- 即時更新（例如多位教練同時排船）：`realtimePublish(env, accountIds, 'dispatch.changed', { ref: practiceId })`。

## 第七階段尚未實作

7-1～7-3 已完成（2026/12/23），以下為 7-4 以後。公布船次後接入行事曆的步驟見 [calendar](../modules/calendar/README.md)。

依 [逐階段開發計畫](v2-stage7-development-plan.md) 的 7-1～7-9 順序。已定案規則不再採用舊版兩階段公布。財務、正式參賽資格、特殊課程同日計次、固定船隊／比賽排船細節與正式統計政策仍由責任人後續決定，詳 [需求規格](v2-stage7-requirements.md)。

## 開發提醒

- 只建立指定子階段需要的 migration，下一號依 `drizzle/` 最大編號加一；新表規劃已在資料庫文件定案。
- 正式站有公測合成資料：場次「【模擬】碼頭」兩場、船次三艘（其中一艘未發布），可用來測試；見 [scripts/synthetic](../scripts/synthetic/README.md)。7-1 的賽季與意願已納入工具，但正式站現有批次建立於 7-1 之前，沒有合成賽季。之後新增資料表時請繼續同步更新建立、清除與預覽。
