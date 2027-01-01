# 活動：一般活動、報名與賽事自主報名

一般活動與採買由子賢維護；賽事部分由陳龍維護（加入前由阿水代管）。規則以本頁為準。

- registrations.js：報名狀態的**唯一寫入入口** `saveRegistrations()`、本人報名 `registerSelf()`、期限判斷 `activityWindow()`。
- server.js：隊員 API、幹部 API、封面、發布與取消。
- contract.js：給財務與行事曆的唯讀函式，見下方。
- cards.js：活動卡片與狀態文字，`window.rpActivityCards`，活動頁與隊員首頁共用。
- page.js、client.js：`/activities`（`?id=` 為詳情）。隊員清單保留封面，依報名／修改中、待開放、報名已截止、已結束、已取消分組，僅報名／修改中預設展開；截止、結束及取消各自每頁 10 筆，依伺服器原有狀態及可修改權限判斷。admin.js、admin-actions.js：後台「活動管理」。報名／採買名單先篩選再每頁 10 人，採買明細預設收合（摘要件數與金額），翻頁保留尚未送出的代登記畫面。
- 分類管理共用 `shared/categories.js` 與 `shared/category-admin.js`（公告也用同一套）。
- 測試 `npm run test:activities`。

## 資料表（0034）

| 表 | 內容 |
|---|---|
| `activities` | `kind` general／race 是業務類型，建立後不變；狀態 draft／published／cancelled；台灣當地日期與時間（可只有日期或未定）；報名開放、截止、修改期限為 UTC；封面 R2 鍵值 |
| `activity_categories` | 顯示分類，可改名、停用、排序；**名稱叫「賽事」也不會讓活動變成賽事** |
| `activity_registrations` | 主鍵（活動、隊員）；joined／declined；沒有列＝未回覆 |
| `activity_registration_changes` | 每次狀態變化一列，只增不改；`id` 遞增 |
| `race_events.activity_id` | 可空且唯一；空＝舊有未連結賽事 |

## 報名規則

- joined 就是報名完成，沒有審核、候補。取消是改成 declined，不刪除。
- 首次回覆須在報名截止前；已回覆過的人在修改期限內可取消或重新報名。修改期限留空即與報名截止相同。
- 重複送出相同選擇不產生異動。停用隊員不能報名，但可以取消。幹部登記不受期限限制，會通知本人。
- 整場取消：個人報名狀態不變，名單凍結；恢復舉行後依原期限繼續。
- 只有沒有任何報名紀錄的草稿可以刪除。
- 後台活動清單分為草稿、進行中／待開放、已截止／已結束、已取消；各區有筆數與獨立展開／收合，預設只展開進行中／待開放區；各活動只顯示名稱，點擊可展開狀態、分類、日期、期限、報名人數與管理入口，預設各活動皆收合。返回清單保留本次展開狀態。草稿按建立時間由新到舊；進行中按下一個報名或修改截止時間由近到遠（一般活動與採買混排）；已截止／已結束按最後截止時間由新到舊，取消按取消時間由新到舊。不影響隊員頁、MCP 或活動權限。
- 後台單一活動頁的順序：草稿先排修改資料與費用，發布後先排報名名單，其餘設定在下面；少用的開放時間與修改期限收在「開放時間與修改期限（選填）」。名單只在顯示「全部」時才標每個人的狀態。

## 賽事與名單一致性

```mermaid
flowchart LR
  Self["隊員 /activities"] --> S["saveRegistrations()"]
  Act["活動管理：代為報名、取消"] --> R["saveRaceRoster()"]
  Race["賽事管理：單筆、批次、移除"] --> R
  MCP["站主 MCP race_manage"] --> R
  Demo["測試賽事"] --> R
  R -->|已連結活動| S
  R -->|未連結| E[("race_entries")]
  S --> G[("activity_registrations")]
  S --> H[("activity_registration_changes")]
  G -->|同一交易推導| E
```

- 已連結的賽事以 `activity_registrations` 為準；`race_entries` 由寫入後的報名狀態推導，和異動紀錄、稽核在同一個 D1 交易。活動版本或任一人的報名版本已變就整批不寫入（409）。
- **不要在別處直接寫 `race_entries`**，一律呼叫 `modules/races/roster.js` 的 `saveRaceRoster()`。唯一例外是合成資料工具（純 SQL），它依相同規則先寫報名再推導名單。
- 後台批次勾選會附上 `known_ids`（開啟畫面時的名單），只套用幹部這次改動的人，不會把期間自行報名的隊員移除。
- 取消會移出名單，當時的組別記在異動紀錄的 `group_name`；重新報名時組別為空，賽務後台顯示「原組別」供參考。隊員主檔、賽務資料與共用選手證照片都不受影響；1.0 時期的舊補件值與舊附件列會隨名單列一起刪除，與原有「移出名單」相同。
- 連結既有賽事：原名單成為 joined，異動 `source` 為 `link`，不通知、不自動發布。連結後不能解除。
- 賽事名稱與活動名稱是同一個，任一邊修改都會同步。
- 賽事報名前須補齊的項目沿用「我的賽事」的缺件規則；證號、地址、證件正反面與選手證照片都要先填好、上傳才能報名（2026/12/27 起，開關是 `raceCollects`），組別不要求。本人與幹部的入口都檢查，見 [races](../races/README.md#報名前檢查與送件7-115)。

## 權限

| 範圍 | 需要 |
|---|---|
| 一般活動、活動分類 | `activity` |
| 賽事活動：建立與連結 | `race` |
| 賽事活動：編輯、發布、取消、名單 | `race`，或該場 `race_officers` |

`activity` 看不到賽事活動，也不能讀取賽務資料、證號與選手證照片。管理名單只有編號與暱稱。MCP `activity_manage` 的 `set_cover` 沿用相同權限、版本守衛與 JPG／PNG 上傳流程；需傳原始圖片的 Base64（受 MCP JSON 限制，最多 255000 bytes），回傳 `has_cover` 及新版本；`remove_cover` 以活動 ID 與 version 沿用網站移除封面、刪除原 R2 物件的流程。不傳圖片或 R2 鍵值給 AI，不影響網站 5 MB 上傳以及既有備份範圍。詳見 [MCP](../../mcp/README.md)。

## API

| API | 說明 |
|---|---|
| `GET /api/activities`、`/api/activities/:id` | 登入即可；只含本人狀態，不含他人與人數 |
| `GET /api/activities/:id/cover` | 登入即可；草稿限管理者 |
| `PUT /api/me/activities/:id/registration` `{ status, version, fee_option_id?, fee_amount?, lines? }` | 本人；未回覆的 version 為 0 |
| `/api/admin/activities`、`/:id`、`/:id/status`、`/:id/cover`、`/:id/registrations`、`/:id/fees`、`/:id/charges`、`/:id/orders`、`/categories` | 見上方權限 |

## 費用（7-10）

- 收費方式、方案與應收都屬於財務模組，規則見 [fees 的「自動應收」](../fees/README.md#自動應收7-100037)。這裡只在 `saveRegistrations()` 保存所選方案與金額，並在同一交易最後呼叫 `activityFeeSync()`；整場取消與恢復也會呼叫。
- 後台「活動管理 → 費用」：免費、收費（一個以上方案）、費用待定。一般活動需 `activity`，賽事需 `race` 或該場賽務。
- 本人報名多帶 `fee_option_id` 與畫面上的 `fee_amount`，方案停用或金額已變回 409。幹部代報、賽事名單與 MCP 帶 `fee_option_id`；只有一個方案時可省略。
- 活動資料附 `fee: { mode, version, options }`（未設定為 null）與本人的 `my_fee: { name, amount }`。卡片上的費用文字在 cards.js。

## 採買登記（0043）

活動管理的第三種類型「採買」：只有截止時間，沒有活動日期、時間與地點，不進行事曆。一張登記表可以複選商品、尺寸與數量，沒有購物車、庫存、到貨與線上付款。

- `activities.collect`：NULL 為一般活動或賽事，`order` 為採買，`dues`（指定應繳）只預留、程式不開放。`kind` 仍是 `general`，權限與一般活動相同（`activity`）；**判斷類型時先看 `collect` 再看 `kind`**。不改 `kind` 的 CHECK，是因為重建 `activities` 會連帶刪除譯文。
- 畫面：隊員選擇與後台代為登記共用 `order-form.js`（`rpOrderForm`）；隊員頁在 client.js 的「採買」區塊，後台商品設定與統計在 admin.js。
- 寫入仍只有 `saveRegistrations()`。採買帶 `lines: [{ item_id, size_id, quantity }]` 與畫面合計 `fee_amount`；伺服器用 [fees/orders.js](../fees/orders.js) 的 `orderChoice()` 重新計價，合計不同、停售、品項已變更都回 409。
- 明細存 `activity_order_lines`（送出當下的品名、尺寸、單價、數量），只留目前報名版本；歷史在 `activity_registration_changes.items_json`。
- 改數量是 joined → joined，異動的 `change_type` 為 `items`，**不是重新報名**。明細與單價都沒變視為重複送出，不留紀錄。
- 首頁與活動頁用 `list_date`（採買為截止日）排序、`ended` 判斷結束。
- 幹部代為登記不受期限限制，會通知本人。用 AI 登記採買走 `activity_manage`，須帶明細；`race_manage` 只處理賽事名單，沒有明細的寫入會被 `saveRegistrations()` 拒絕。
- 統計、每人明細與是否已登記繳費：`GET /api/admin/activities/:id`（`orders`、`members[].lines`、`members[].paid`）；CSV：`GET /api/admin/activities/:id/orders`。不含繳款方式、末五碼與證明。

## 給財務（Tom）

7-10 起應收在報名的同一交易內建立，**不需要另外輪詢異動**。下面的唯讀函式保留，供對帳、報表或之後的會計模組使用。

```js
// 1. 依序讀取新的異動。把處理到的 id 存在財務自己的資料表。
let after = lastProcessedId;
for (;;) {
  const changes = await activityRegistrationChanges(db, { after, limit: 200 });
  if (!changes.length) break;
  for (const change of changes) {
    // { id, activity_id, activity_kind, activity_title, activity_status, activity_version, activity_cancelled_at,
    //   member_id, registration_version, previous_status, next_status, fee_option_name, fee_amount, changed_at, source }
    if (change.source === 'link') continue;          // 既有賽事名單匯入，不是新報名，不要因此產生應收
    if (change.next_status === 'joined') { /* 報名或重新報名：依財務規則建立或恢復應收 */ }
    else if (change.previous_status === 'joined') { /* 取消：依財務規則沖銷或退款 */ }
    // previous_status 為 null 且 next_status 為 declined：從未報名，不影響款項
  }
  after = changes.at(-1).id;
}
// 2. 整場取消不會產生個人異動，要另外看活動狀態。
const { activity, registrations } = await activityRegistrationState(db, activityId); // activity.status === 'cancelled'、cancelled_at
```

- **採買改數量不在這裡**：預設只回傳報名狀態的變化。要看改數量時帶 `orderChanges: true`，另附 `change_type`、`items_json`；`change_type` 為 `items` 的不可當成重新報名。
- **避免重複**：`id` 永不重複、內容永不改變；（activity_id, member_id, registration_version）也唯一。財務表以 `id` 或這三欄建唯一鍵，重跑就不會重複入帳。
- 處理異動與記錄 `after` 請放在同一個 D1 交易。
- `activity_title`、`activity_status`、`activity_version` 是讀取當下的值，不是異動當時的值。活動恢復舉行時 `cancelled_at` 會清空、`activity_version` 增加。
- 活動 ↔ 收費項目的對應在 `fee_activities`；活動本身沒有金額欄位。
- 函式不自行驗權；若要做成 API，先 `requirePermission(account, 'finance')`。可在財務頁開啟時處理，或接[共用排程](../notifications/README.md#排程通知)。

## 給個人行事曆

7-3 已接入，見 [calendar](../calendar/README.md)。活動詳情在本人已報名時另附 `export`（加入自己的行事曆）。

```js
const events = await memberActivityEvents(db, memberId, '2027-03-01', '2027-03-31');
// [{ key: 'activity:<id>', source: 'activity' | 'race', date, endDate, startsAt: '18:00' | null, endsAt, allDay,
//    title, location, status: 'published' | 'cancelled', canEdit, detailUrl }]
```

- 只含本人 joined 的活動與賽事，`memberId` 一律取自 session。跨日活動只要與範圍重疊就回傳。
- `date`、`startsAt` 是台灣當地日期與時間。沒有日期的活動不回傳；未連結活動的舊賽事沒有日期欄位，也不回傳。
- 練習日用 [training](../training/README.md) 的 `memberTrainingDays()`。

## 通知

| type | 時機 | 對象 |
|---|---|---|
| `activity.published` | 草稿發布且報名未截止 | 全體啟用隊員 |
| `activity.changed` | 已發布活動的日期、時間、地點改變 | 已報名者 |
| `activity.cancelled`、`activity.restored` | 取消、恢復舉行 | 已報名者 |
| `activity.registration_changed` | 幹部代為報名或取消 | 本人 |
| `race.enrolled` | 幹部加入賽事名單（沿用） | 本人 |

到達報名開放時間與截止前 24 小時由排程通知（scheduled.js，見 [notifications](../notifications/README.md#排程通知)），只通知還沒回覆的人。發布時的「通知隊員」同時決定是否自動通知（`auto_notify_from`，0036），發布後可在「編輯內容」單獨開關。

本人自己報名或取消不另外通知。除個別登記外，後台可取消勾選「通知隊員」。

## 子賢接手

- 一般活動的版面在 client.js，卡片在 cards.js，樣式在 `shared/site.css` 的「活動卡片與封面」區塊；沒有封面時顯示日期底色版面。封面只用自有或已授權的圖片。
- 7-7 首頁圖卡直接用 `GET /api/activities`，首頁最多取八筆；這裡沒有限制活動數量。
- 新欄位或新規則若會影響報名狀態，請改 registrations.js，不要另開寫入路徑。

## 翻譯（7-12）

活動名稱與說明無論網站、MCP 或直接 API 新增／修改，均由伺服器預設排入四種語言的翻譯（含隊員個資請取消勾選），見 [translation](../translation/README.md)。`title`、`description` 永遠是原文，畫面顯示用 `window.rpTranslation`；確認視窗以外的識別、報名、費用與日期都不使用譯文。分類、地點、方案名稱、行事曆與通知維持原文。權限與活動管理相同。

## 報名頁（2026/12/24）

- 賽事會列出本人在「我的資料」填過的內容供核對，按「確認送出」即完成，不再跳確認視窗；取消報名仍要確認。
- 活動 API 只回欄位代號與名稱，**不夾帶個資**；內容由畫面向本人的 `/api/me` 取得。證號、地址與照片只標示「已提供」。
- `PUT /api/me/activities/:id/registration` 另回 `owed`（本人未繳合計），報名後提醒用，不影響報名。
