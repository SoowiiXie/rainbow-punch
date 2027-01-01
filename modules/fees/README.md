# 隊員繳費（財務）

- server.js：feeManageApi、memberFeeApi、feeFinanceApi、feeProofApi、feeCsvExport；收費項目、應繳名單、繳款證明與查帳。
- page.js：本人繳費頁 HTML；public.js：清單、預覽、上傳、送出。依待繳、待財務處理、自願報名、已登記繳款、免繳分組，前三組預設展開，後兩組預設收合並各自每頁 10 項。已登記不代表財務已對帳；點一項就在那一列下面展開繳費內容，沒有另外的下拉選單。尚未開放登記時，提醒放在頁面最上面；admin.js / admin-actions.js：收費設定、後台名單、篩選、金額排序及證明調閱。
- 後台收費項目依啟用／停用各自分頁（每頁 10 項），啟用預設展開；每項收合時保留已繳、應收、實收及金額不符／待財務處理摘要。繳費開關、賽季費設定、付款方式收合。後台應繳名單先篩選及排序全量名單，再每頁 10 人顯示，統計與 CSV 不受分頁影響。應收異動紀錄預設收合、摘要顯示筆數，展開後獨立每頁 10 筆。
- 後台應繳名單（admin.js 的 `showFeeEntries()`）：最上面的「已繳費／未繳費」可以點，直接篩選名單，再點一次看全部。每位隊員預設收合，摘要保留身分、繳款狀態、金額、差額、付款方式與末五碼，證明、完整異動原因與修改操作展開再看。加入隊員表單預設收合，勾選搜尋結果時只加選符合者，保留其他已選隊員，可一次清除全部選取。
- 後台名單與加入隊員的搜尋框可以輸入 LINE Pay、銀行明細的「王*明」（`shared/name-mask.js`），比對證件姓名；AI 用 `site_query` 的 `members` 帶 `names` 一次比對整份表。只查詢，不登記繳款。同名遮罩與代付仍要財務確認。
- /fees、/api/fees、/api/admin/fees/*；D1 fee_items、fee_entries、fee_methods，繳費資料及附件欄位見 drizzle/0021–0023。私人 R2 證明沿用原 bucket，隊員公開端不可回讀舊附件。
- charges.js：活動收費方案、賽季練習費與自動應收，見下方「自動應收」。
- orders.js：採買的商品、尺寸、計價、統計與 CSV。合計寫入 `activity_registrations.fee_amount`，應收與待繳沿用自動應收，沒有另一套計算；規則見 [activities](../activities/README.md#採買登記0043)。
  - `fee_activity_items`、`fee_activity_item_sizes`：停售仍看得到但不能增加；移除改為 `removed`，還有人登記的不能移除。
  - 改價不影響已送出的人；本人修改時整張登記改用新價格，並先看到新合計。
  - 每人上限是同一商品所有尺寸合計。已登記繳費後改數量，沿用「標記待財務處理」，不自動退款。
- 指定應繳／自願報名、個別金額、實際繳款金額與轉帳末五碼；公開送出必須證明且同項目同隊員重新上傳取代。已登記不等於實收對帳完成；後台需要 finance 權限。
- `/api/fees` 須登入，隊員取自帳號的 member_id，不提供隊員清單、不接受編號；停用隊員只能查看。收費連結只帶項目（`/fees?fee=`），未登入時登入後會回到同一項目。
- `memberFees()`：本人項目查詢，網站與首頁提醒共用；`feeDue()` 是唯一的待繳金額計算，`feeOwed()` 為是否待繳。
- `feeSummary()`：隊員首頁的未繳筆數與合計，規則同 `feeOwed()`。
- `feeReminder()`：隊員首頁的待繳提醒，只列啟用中、應繳且未登記、金額大於 0 的本人項目；自願報名不算欠費。
- 未登記變成已登記時，本人會收到站內通知（`feeRegisteredNotice()`）；文字註明登記不代表財務已核對入帳。
- MCP fee_query / fee_manage 使用受限查詢介面，不傳附件。測試 npm run test:fees。

## 自動應收（7-10，`0037`）

活動報名與練習意願會自動產生應收，供公測展示與 Tom 接手的基礎。**練習費公式與金額是暫定展示規則，不是正式收費政策；這裡沒有出納、會計、退款、折抵與欠費限制。**

模擬資料沒有特例（阿水 2026/12/25 決定，取代 12/23 的限制）：真人報名【模擬】活動、採買、賽事或填模擬賽季的意願，照一般規則產生應收，首頁與繳費頁都看得到；收費項目名稱以【模擬】開頭，讓人知道不是真的欠款。清除模擬資料時，真人在模擬項目的應收、異動紀錄與繳費證明一起清掉，見 [scripts/synthetic](../../scripts/synthetic/README.md#隊員首頁展示資料home-demo)。

### 做法

每場收費活動、每個計費賽季各對應**一個既有的收費項目** `fee_items`，應收仍是 `fee_entries`（每人每項一筆，主鍵即防重複）。程式在 `charges.js`：

```mermaid
flowchart LR
  A["活動、賽事名單、MCP<br/>saveRegistrations()"] --> S1["activityFeeSync()"]
  B["整場取消、恢復"] --> S1
  C["財務確認後建立應收<br/>chargeRegistrations()"] --> S1
  D["本人、批次、幹部代填<br/>saveTrainingIntentions()"] --> S2["seasonFeeSync()"]
  E["取消、恢復練習日"] --> S2
  F["財務改費率、上限、停用"] --> S2
  S1 --> W["feeSyncWrites()"]
  S2 --> W
  W --> H[("fee_entry_changes<br/>異動紀錄")]
  W --> R[("fee_entries<br/>應收")]
  R --> M["memberFees() / feeDue()"] --> V["隊員首頁、繳費頁、提醒"]
```

- `feeSyncWrites()` 是自動應收的**唯一寫入入口**，附在報名或意願的同一個 D1 交易最後，依「寫入後的狀態」重新推導。重送、同時操作或重跑都不會重複計費，金額沒變就什麼都不寫。
- 其他模組不直接寫 `fee_*`，也不需要判斷有沒有收費；沒有設定的活動與賽季不會有任何作用。

| 資料表 | 內容 |
|---|---|
| `fee_activities` | 活動 ↔ 收費項目。`mode`：free 免費、priced 收費、pending 待定；沒有列＝未設定（不計費，也不顯示免費） |
| `fee_activity_options` | 收費方案。單一費用就是只有一個方案；移除改為停用 |
| `fee_seasons` | 賽季 ↔ 收費項目，`daily_rate`、`season_cap`、`active` |
| `fee_entry_changes` | 自動應收每次變動一列，只增不改；`id` 遞增可當游標，`paid` 為當時是否已登記繳款 |
| `fee_entries.review_reason` | 登記繳款後應收有變動：`cancelled`、`amount_changed`，待財務處理 |
| `activity_registrations.fee_*` | 報名當時的方案與金額快照；改價不影響。異動紀錄同樣保留 |

### 規則

| 情況 | 結果 |
|---|---|
| 免費、待定、未設定 | 不產生應收。待定改為收費後**不自動追溯**，由活動幹部勾選名單「建立應收」 |
| 收費改為免費／待定 | 同步清掉既有應收：未繳刪除、已繳標記待財務處理；改回**收費**時依報名快照恢復 |
| 連結既有賽事 | 原名單不產生應收，同樣要明確建立 |
| 改價、移除方案 | 只影響之後的報名；畫面金額過期時拒絕送出 |
| 換方案 | 先取消再重新報名 |
| 未登記就取消（含整場取消） | 刪除應收，留異動紀錄；恢復舉行時依原方案恢復 |
| 已登記後取消或金額變動 | 繳款金額、方式、末五碼、證明、時間都不動；應繳改為新金額並標記待財務處理。不自動退款 |
| 重新報名 | 依當時有效方案；金額與已登記相同時標記自動清除 |

**練習費（暫定）** `min(有效參加意願日數 × 每日費率, 賽季上限)`：只算填「參加」且未取消的練習日；一天一次，二刷不增加；各賽季獨立；與實際出席無關。沒有設定的賽季不計費，後台也不預填金額。

### 待繳判斷

`feeDue(item)` 是唯一的計算，`feeOwed()`、`feeSummary()`、`feeReminder()`、繳費頁與 AI 都用它：

- 未登記的必繳項目：全額。
- 自動項目登記後增加：差額仍列為待繳。
- **手動建立的項目維持原規則**：登記過就不再列待繳，金額不符由財務對帳。

### 已知限制：一筆應收只存一次繳款

`fee_entries` 只有一組繳款欄位。隊員登記後應收又增加時，若讓本人再上傳，會蓋掉原本的金額與證明，所以改由財務處理：在「更正繳費資料」填**累計金額**，不選檔案即保留原證明。要支援分次繳款，建議 Tom 另建 `fee_payments`（一筆應收多筆繳款），再把既有欄位移入；這是較大的模型調整，7-10 沒有做。

### API

| API | 權限 |
|---|---|
| `GET /api/admin/fees/status` | 全體幹部；每個必繳項目還沒繳的人與差額，不含繳款方式、末五碼與證明。目前沒有畫面使用，沒有 `finance` 的幹部也不顯示繳費入口 |
| `GET /api/admin/fees/seasons`、`PUT /api/admin/fees/seasons/:id` `{ daily_rate, season_cap, active, version, preview? }` | finance；`preview: true` 只回影響人數與金額 |
| `PATCH /api/admin/fees/:id/entries/:member/payment` `{ version, reviewed: true }` | finance；只清除待處理標記 |
| `PUT /api/admin/activities/:id/fees` `{ mode, options: [{ id?, name, amount }], version }` | 一般活動 activity；賽事 race 或該場賽務 |
| `POST /api/admin/activities/:id/charges` `{ member_ids, fee_option_id, version }` | 同上 |

自動項目的名稱、名單與應繳金額不能在財務後台或 MCP 手動修改；繳款登記、更正、撤銷與 CSV 照常。活動與賽務幹部只看得到方案與報名時的金額，看不到繳款資料。

### 給 Tom 與他的 AI

- **可以直接改**：`feeSyncWrites()` 之後的一切（對帳畫面、報表、`fee_payments`、出納與會計模組）、`seasonCharges()` 的公式。
- **改公式的位置**：只有 `charges.js` 的 `seasonCharges()`。改用實際出席計費時，把日數來源換成 `practice_attendance`（只取已結案日），或用 `trainingAttendanceForFinance()` 另算；同時要在出席結案、更正與取消時呼叫 `seasonFeeSync()`，並請陳龍一起確認。
- **不同隊員適用不同收費方案**：不同賽季的身分可能不同，建議以「隊員 × 賽季 × 收費方案」的關聯資料管理。**不要把計費身分寫進 `dispatch_members`，也不要和 `account_roles` 幹部權限混用。** 目前所有人適用同一費率，資料表由 Tom 決定。
- **欠費限制**：目前欠費不影響填意願、報名或參賽。要加限制，先與陳龍（訓練、賽務）、子賢（活動）協調，由各自的寫入入口檢查，不要在畫面擋。
- **未定案**：正式費率、參賽隊員固定費用、免收與優惠、退款、折抵、取消費、欠費期限、實際出席計費、分次繳款。
- 測試 `npm run test:billing`。
