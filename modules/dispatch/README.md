# 排船

第七階段 7-4（2026/12/23）改為拖曳排船與「整船公布、只有同船可見」。業務規則見 [需求規格](../../docs/archive/v2-stage7-requirements.md) 第 6 節。**沒有新增 migration。**

| 檔案 | 內容 |
|---|---|
| server.js | 場次、船次、匯入、排船板儲存 `saveBoats()`、公布 `publishBoats()`、後台 API |
| boats.js | 座位驗證、隊員對應建議、重疊時段規則（JS 與 SQL 各一份，須一起改） |
| published.js | 已公布船次的讀取：本人船次、行事曆來源、7-5 名單、公布通知 |
| board.js | 排船板的資料操作，不碰畫面，可單獨測試 |
| board-view.js、admin.js | 排船板畫面（見下方「排船座位」）；場次、單船表單、匯入與公布 |
| member-boats.js、page.js | 可重用的本人船次元件；`/dispatch` 外框 |
| practice.js、sheets.js、table.js | 場次欄位（畫面的地點用共用的 `venueField()`，見 [shared](../../shared/README.md)）；Google Sheets 唯讀；貼上解析、配重與後台船圖 |

測試：`npm run test:lineup`（7-4 規則）、`npm run test:dispatch`（解析、匯入、單船）。Sheets 真實連線由站主驗收。

## 資料

- 沿用 `dispatch_practices`、`dispatch_boats`、`dispatch_publications`。`details` JSON 多了可空的 `coachId`、`helmId`，舊資料沒有這兩欄即視為尚未對應。1.0 時期的 7 艘已公布船次只有姓名，決定保留歷史、不補對應也不重新公布，隊員看不到。
- **有效的公布** = `snapshot_id` 指向的快照且 `visible=1`。`visible=0` 只保存快照，隊員看不到；後台不再提供這個選項，保留給舊資料與 MCP。
- 練習日以**日期**對應 `practice_days`，沒有外鍵。該日練習取消時，當天船次對隊員顯示已取消、不能公布；快照不刪，恢復練習後即恢復。
- 不把歷史排船推算成意願或出席。

## 排船座位（排船板）

入口是場次的「排船座位」；船次的「編輯船次資料」是單船表單，兩者不同。

- **電腦（寬 1000px 以上）**：左邊名單、右邊各艘船，可拖曳，也可先點人再點座位或反過來。
- **手機**：主畫面只有座位，名單是從底部滑出的面板。不做側拉，因為 360px 寬會蓋掉一整側座位，看不到左右。
  - 點空位：打開名單，標題寫正在排哪艘船、哪個位子。點人就排入，自動選下一個空位（`boardNextSeat()`：同一艘船每排先左後右往下，到底再回頭補漏掉的，不含舵手與教練），名單不關；坐滿才收起。
  - 名單開著時可直接點另一個空位（或另一艘船的）改排那裡；點有人的座位則改為選取那個人，用來移動、對調或移出。
  - 底部列的「隊員名單」隨時可開；沒選空位時點人會收起名單，再點座位。
  - 關閉：✕、點旁邊、Esc。`boardSteady()` 讓座位停在原處，`boardReveal()` 只在正在排的位子被擋住時才捲一點，不要改回 `scrollIntoView()`。
  - 船名與左右配重捲動時固定在最上面；名單開著時，儲存鈕在面板標題列，排不進去的原因在面板底部，並留在同一個位子讓人換人。
- **篩選預設收合**，但預設就只列「參加、尚未排入」，所以條件與「顯示幾人／共幾人」一定要寫出來，並有「顯示全部」。
- **標籤**：名單上方的選單只列有該標籤的人，和其他條件一起生效，不算在「篩選」的數字裡；沒有使用中的標籤就不顯示。「顯示全部」連標籤一起清掉。名單列出每人的標籤，選了標籤時不重複列那一個；座位只放一個，選了標籤時不在裡面的人標「不在這個標籤」。標籤不影響任何排船規則。
- **他船**（座位的 `other`）：選取座位上的人後按「標成他船」／「取消他船」，按「儲存排船」才寫入；移動或對調時跟著人走，移到舵手或教練就沒有這個註記。後台座位、匯入船圖與隊員的船次頁用同一種淡青底加「他船」小標；隊員頁有他船的人才顯示圖例，本人座位維持黃色並保留小標。不要用標籤自動判斷，標籤只給幹部看；座位備註也只有幹部看得到。
- **名單上沒有的人**：名單最下面，或搜尋不到時（帶入打好的字），直接在面板裡填，不跳頁。
  - 「新增並排入」（全體幹部都可以新增隊員）：用既有的 `POST /api/admin/dispatch/member` 建立隊員資料，不註冊也能算出席和費用；成功後只更新名單，不重新載入排船板，也不動其他座位。隊員資料立刻存好，座位仍要按「儲存排船」，結果訊息會分開講清楚。失敗時內容、座位都留著，可以重試。暱稱相同或很像（`boardSimilar()`，含停用）時先列出現有隊員，再按一次才新增。
  - 「只排這一次」：給別隊來支援一次的人，只存成文字座位（`memberId` 為 null，來源 `{ guest }`），不算出席和費用。選取座位後可「修改名字」。
  - 兩者都走 `boardMove()` 的檢查；教練不問體重和槳側。沒選座位時先選好這個人，等人點座位。
  - 文字座位的名字和現有隊員相同時標「未對應」並列出建議，不自動對應；沒有同名的只標中性的「不在名單上」，公布前的確認也分開計數。
- **還沒儲存的座位**：每次重畫都存一份在這個分頁（`sessionStorage` 的 `rp-lineup`，依場次、只存有改動的船，並比對帳號），切去隊員專區、重新整理或再打開同一場都會接回來並標「未儲存」；儲存、確定放棄或登出後清掉。由站內連結離開不跳提醒，關掉分頁或重新整理照舊提醒。
  - 接回時別人已經改過同一艘（`version` 不同、內容也不同）：兩份差在哪裡列出來，由人選「用我的」或「用別人的」；沒選之前不能儲存，伺服器的版本檢查也會擋。船或場次已被刪除時會說明。
- 斷點 999px 同時寫在 `boardCompact()` 與 `site.css`，要一起改。規則檢查一律走 `boardMove()`。

## 隊員對應

- 姓名**不會**自動對應，同名不等於同一人。存檔回傳 `unlinked`（位置、姓名、候選），後台列出建議由幹部確認後寫入 `memberId`、`coachId`、`helmId`。
- 沒有對應的人看不到自己的船，也收不到通知。外聘教練與臨時參與者留文字即可。
- 重新匯入既有船次時，同名者沿用先前在這艘船確認過的對應；手動改名則解除對應。
- 停用隊員可留在原位，不能新排。
- 教練的對應不給任何後台權限。

## 重疊時段

同一人（槳手或舵手）不能同時在兩艘時間重疊的船，儲存與改場次時間都會擋；前後相接（10:30 結束、10:30 開始）不算重疊，可二刷。雙方都有隊員 id 時比 id，否則比姓名，因此同名的不同人要先分別對應。**教練不受限制**，可同時帶多艘（阿水、GPT 2026/12/23 確認）。

## 後台 API（需 `dispatch`）

| API | 說明 |
|---|---|
| `GET state`、`GET export` | 全部船次；`changed` 表示草稿與公布內容不同，`links` 為對應建議 |
| `GET candidates?date=` | 當日隊員名單與意願，沿用 training 的 `practiceCandidates()`；附使用中的隊員標籤，見 [members](../members/README.md) |
| `POST boat`、`POST import`、`POST practice` | 單船、匯入、場次（既有）。`import` 與 `members/import` 每次能處理的筆數有限（約 8 艘或 14–40 人），其餘標示 `unprocessed`，後台會自動續送 |
| `POST boats` | 排船板：`{ items: [{ id, version, seats, … }] }`，同一交易全部成功或全部不變；沒帶的欄位維持原值 |
| `POST publish` | `{ items: [{ id, version, practiceVersion, unpublish?, notify? }] }`，逐筆回報錯誤，通過的在同一交易公布 |

跨船移動後只公布其中一艘，會讓同一人同時出現在兩艘已公布的船，伺服器會拒絕並提示一起公布。內容沒變時不產生新快照、不通知。

## 本人船次

`GET /api/me/boats?from=&to=`：只回本人在快照中有隊員 id 的船，最多 100 天。含同船暱稱、座位、體重、槳側與配重；不含隊員 id、真實姓名、備註、電話與熱身人員。體重取自快照，日後更新主檔不回改。已取消的練習只回時段與船名。

沒有任何匿名或跨船的讀取入口：`GET /api/dispatch`、`publicDispatch()`、`namesPublic`、`showRoster` 都已移除。LINE Bot 也不回船次。

## 通知

`notifyBoatChanges()` 比較公布前後的有效快照：新成員收「船次已公布」；自己的位置、時段、地點、船名、教練或舵手改變，或被移出、取消公布，收「船次異動」。其他人換位不通知（已確認沿用）；教練與舵手另會收到整船座位異動。同一次操作每人最多一則，過去的日期不通知，內容不含體重與名單。練習取消由 training 通知，已加上當日同船成員。

## 給後面階段

```js
// 出席（training 已使用）：某練習日已公布且有效的船次。member_ids 已去重；取消的練習回空名單。先驗 training 或 dispatch
const { practice_day_id, cancelled, boats, member_ids } = await practiceBoatRoster(db, '2027-01-09');
// boats: [{ boat_id, snapshot_id, name, starts, ends, venue, members: [{ role: 'coach'|'helm'|'paddler', member_id }], unlinked: [{ role, name }] }]
```

- 教練與舵手也在 `member_ids`，出席預設都算應到，由幹部調整。`unlinked` 只供幹部核對，不能依姓名認列。

```js
// 7-7 首頁：另外載入 /boats.js
void window.rpBoats?.mount(root.querySelector('[data-home-boats]'), { days: 7, history: false });
```

- 頁面已有的 `[data-my-boats]` 會自動顯示。元件自己取資料、處理未登入，不能指定隊員。

## 匯入與 Google Sheets（唯讀）

- **複製貼上匯入**：複製試算表矩形範圍（含表頭、L／R 欄及左右排數），以九欄區塊為辨識基準，支援多個區塊並排或上下放置。原表僅有月日時以台灣當年為預設，也可於預覽逐筆填日期。HTML 格式保留合併位置並以非白色淡色輔助預勾他船；純文字以 Tab 保留空白欄。
- **Google Sheets 唯讀直讀**：啟用 Google Sheets API 並將試算表分享給服務帳戶「檢視者」，將 `GOOGLE_SHEETS_SERVICE_ACCOUNT` 設為 Worker 執行階段機密。超級管理員可設定預設來源的網址、工作表名稱與有限 A1 矩形範圍（例如 `排船!A1:AM120`），並可額外加入最多 8 個唯讀來源，共用同一服務帳戶。幹部僅從清單選取讀取，不會接觸試算表識別碼或伺服器金鑰，來源檔可維持私人分享。
- 同場次同名船次預設擋下，需明選「更新同名既有船次」或略過。直達網址：`/central?dispatch=1&tab=import`、`/central?dispatch=1&tab=settings`（超管的來源設定）。

場次欄位：`date,venue,starts,ends,notes`。船次欄位：`practiceId`（或 `practice` 物件）及 `name,rows,kind,training,gatherAt,warmupAt,coach,warmup,helm,notes,seats`（集合與暖身時間為 `HH:MM`，可空白；`warmup` 是帶暖身的人，三者同船隊員都看得到）。座位欄位：`side,row,name,memberId,weight,preference,other,notes`（體重可為 `null`，槳側為空字串、`L`、`R`、`both`、`L>R` 或 `R>L`）。主檔欄位：`name,nickname,weight,preference,active`；舊 `notes` 輸入相容寫至賽務資料；社群帳號不公開讀取。
