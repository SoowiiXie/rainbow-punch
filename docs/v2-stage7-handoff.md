# 第七階段（訓練、練習意願、排船、出席）技術現況與交接

更新：2026/12/22（第六階段，Claude 整理）。這份只說明**現有程式能做什麼**與**還沒決定的事**，不是需求定案。需求、資料表與子階段由阿水與 GPT 定案後再開發。架構總覽見 [v2-architecture.md](v2-architecture.md)。

## 後續需求討論（GPT／阿水，2026/12/22）

隊長的介面草圖及阿水同意的需求評估已另存於 [隊員專區介面參考](v2-interface-reference.md)。其中已確認意願／出席按日、同日多時段、分階段公布、拖曳排船、月曆及截止規則等方向；下方保留原第六階段交接時的技術現況與待確認清單，若業務方向與新紀錄不同，以後續定案文件為準。完整第七階段資料庫及開發規格仍待定案。

## 已確認的業務方向

1. 建立練習場次。
2. 隊員填寫個人練習意願，不得看到其他人的填寫結果。
3. 教練依意願排船。
4. 先公布個人座位。
5. 依安排另行公布完整船次。
6. 記錄實際出席。
7. 統計出席率。
8. 作為未來比賽參與資格的依據。

**意願、排船結果、實際出席是三種不同的資料**，不可互相推定。教練與舵手長取得排船與訓練權限，但不因此取得證號等賽務資料。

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
- `training` 代碼**尚未開放指派**（`auth/access.js` 的 `permissionNames` 沒有它），開發訓練功能時再加入。
- `dispatch.namesPublic`（目前正式站為 `1`）是 1.0 的「公開名單」開關。現在**不論開或關，公開頁與 Bot 都不顯示名單**：`publicDispatch(db, url, showRoster)` 的 `showRoster` 沒有任何呼叫端傳 true。第七階段要決定這個設定改成什麼意思或移除。
- 目前沒有「個人座位已公布、完整船次未公布」的狀態，發布只有整艘船一種，`visible` 只區分是否列在公開頁。

### 訪客能看到的排船

第六階段已不在訪客導覽列出排船，但 `/dispatch` 與 `GET /api/dispatch` 仍可直接開啟，內容只有場次與船型。**是否改為登入才能看，留待第七階段決定。**

## 與其他資料的關係

- **隊員主檔**：座位的 `memberId` 只在 JSON 內，沒有外鍵。隊員改名後，舊快照仍是當時的名字；沒有帳號、繳費與照片紀錄的主檔可以刪除，刪除後座位會留下失效的 `memberId`。
- **歷史匯入資料**可能沒有 `memberId`，只有名字。用來查「某人的座位」時不能只靠名字比對，同名或改名會顯示錯人。
- **賽事**：`race_entries` 與排船目前沒有任何關聯；比賽排船尚無資料結構。
- **意願、出席**：完全沒有資料表與程式。
- `dispatch_members.active` 是「隊員停用」，目前只有繳費登記會據此限制；練習意願與排船名單屆時要自行判斷。

## 可直接沿用

- 場次、船次、座位驗證、配重計算（`weightSummary()`）、船圖（`dragonMarkup()`）、試算表匯入、發布快照與版本檢查。
- 身分與權限：`requireMemberId()`（本人）、`requirePermission(account, 'dispatch')`（幹部）。
- 待辦提醒（例如「還沒填意願」）：`reminderProviders`，隊員首頁與 LINE Bot「我的提醒」同時生效。
- 通知（例如「座位已公布」）：`notify()`，範例見 [notifications](../modules/notifications/README.md)；公布座位時請在發布成功後才通知，且只通知已公布的人。
- 即時更新（例如多位教練同時排船）：`realtimePublish(env, accountIds, 'dispatch.changed', { ref: practiceId })`。

## 可能涉及的修改

| 需求 | 可能涉及 |
|---|---|
| 練習意願 | 新資料表（場次、隊員、意願、時間）；隊員 API 放在 `requireStaff` 之前；教練檢視需排船或訓練權限；提醒與通知 |
| 依意願排船 | 後台排船介面顯示意願；`boatData()` 的名單來源；停用隊員排除 |
| 個人座位先公布 | 發布狀態的設計（場次或船次層級）；本人查詢須以 `memberId` 比對；LINE Bot「我的排船」目前回覆尚未開放，屆時接上 |
| 完整船次公布 | `publicDispatch()` 的 `showRoster` 與 `dispatch.namesPublic` 的新意義；顯示哪些欄位（體重是否公開） |
| 出席 | 新資料表，不可直接用座位推定；補登與更正的稽核 |
| 出席率與資格 | 計算方式、起算日、分母；賽事選人畫面是否顯示 |
| 權限 | `training` 加入 `permissionNames` 與「帳號與權限」；`tests/permissions.mjs` 矩陣 |
| 定時提醒 | 「即將截止」需要排程（Cloudflare Cron Triggers），目前沒有任何定時工作 |

## 待阿水與 GPT 決定

1. 意願選項（參加、不參加、未定、備註？）、可修改期限、截止後如何處理、未填是否等於不參加。
2. 請假與臨時取消規則；是否需要理由；誰看得到。
3. 個人座位公布與完整船次公布的觸發者、條件、能否收回；公布後異動是否通知。
4. 完整船次對哪些人顯示、是否含體重與槳側；訪客是否還能看場次。
5. 出席由誰登記、狀態種類（出席、遲到、早退、請假、缺席）、補登期限。
6. 出席率公式：分母含哪些場次、請假是否計入、起算日、新隊員如何計算。
7. 參賽資格門檻、例外核准、是否只提示不強制。
8. 比賽排船是否沿用練習排船的資料結構，與賽事名單、組別如何對應。
9. 既有試算表匯入在意願功能上線後保留多久，兩種來源並存時以何者為準。
10. 教練、舵手長的權限組合：只有 `dispatch`、只有 `training`，或兩者。
11. 歷史排船（目前正式站 7 場）是否要補 `memberId` 或回填出席。

## 開發提醒

- 資料表定案前不要先建 migration。下一號依 `drizzle/` 最大編號加一。
- 正式站有公測合成資料：場次「【模擬】碼頭」兩場、船次三艘（其中一艘未發布），可用來測試；見 [scripts/synthetic](../scripts/synthetic/README.md)。新增第七階段資料表後，請同步更新該工具的建立、清除與預覽。
