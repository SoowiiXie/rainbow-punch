# 訓練：賽季、練習日與練習意願

第七階段 7-1（2026/12/22）。長期由陳龍維護，第一版由阿水／Claude 完成。業務規則見 [需求規格](../../docs/v2-stage7-requirements.md) 第 2、3 節。

**意願、排船結果、實際出席是三種不同的資料。** 這裡只有意願：以日期為單位，不是船次或時段；沒有列＝未填寫，不代表參加或不參加；修改意願不會更動任何排船。

- schedule.js：日期產生、補班日資料、截止規則、開放狀態判斷。
- self.js：本人 API、意願寫入 `saveTrainingIntentions()`、`memberTrainingDays()`、待辦提醒 `trainingReminder()`。
- server.js：幹部 API、`practiceCandidates()`、通知。
- page.js、client.js：隊員頁 `/training`；admin.js、admin-actions.js：後台「訓練管理」。
- 測試 `npm run test:training`（固定時鐘，全部合成資料）。

## 資料表（0033）

| 表 | 內容 |
|---|---|
| `seasons` | 名稱、起訖、狀態 draft／active／closed、預設開放時間、截止規則 JSON、備註（只有幹部看得到） |
| `practice_days` | 日期全站唯一，只屬一個賽季；地點、備註（隊員看得到）、scheduled／cancelled、`registration_mode` auto／closed、`opens_at`（空＝啟用即開放）、`closes_at` |
| `practice_intentions` | 主鍵（練習日、隊員）；yes／no／maybe、備註、版本、最後修改帳號 |
| `practice_intention_exceptions` | 對單一隊員限時開放；撤銷即刪除，歷程在 audit_log |

- 隊員與練習日的外鍵為 RESTRICT：有意願紀錄的練習日與隊員主檔不能刪除，請改用取消或停用。
- 開放與截止在建立當下就換算成確切時間存入。之後修改賽季規則**不會**影響既有日期，須在後台選取日期後「套用賽季截止規則」；已截止與過去的日期會略過。

## 規則

- **能否自行填寫**由 `trainingDayState()` 判斷：賽季進行中、練習未取消，且在開放期間內，或有尚未到期的個別開放。寫入時 `trainingOpenSql` 在同一交易內再檢查一次；**兩者是同一規則，須一起修改**。
- 截止規則兩種：練習日前 N 天；練習日之前（不含當天）最近的星期幾。週六日配週三即同一週的週三，加開在週一、週二的練習則是前一週的週三。截止與個別開放最晚到練習當天 23:59。
- 「立即開放」＝清除 `opens_at`；「重新開放」＝給新的截止時間；「關閉填寫」＝`registration_mode='closed'`。個別開放可越過截止與關閉，不能越過取消或賽季結束。
- 補班日：`trainingMakeupWorkdays` 只列已依行政院人事行政總處辦公日曆表核對的年度（目前 2026、2027，皆無補班日）。其他年度介面會標示尚未核對，由幹部手動排除。每年公布新日曆後加一行即可，不需要外部服務。
- 本人與幹部代填共用 `saveTrainingIntentions()`：整批一起成功或失敗，版本不符回 409。每次修改寫入稽核（日期與前後狀態，不含備註）。
- 停用隊員可查看，不能填寫，幹部也不能代填；未註冊者只能由幹部代填。

## API

| API | 權限 |
|---|---|
| `GET /api/me/training?from=&to=` | 本人；預設本月起 400 天 |
| `PUT /api/me/training/intentions` `{ items: [{ day_id, response, note, version }] }` | 本人；1–100 日，`response: null` 為清除，未填過的 `version` 為 0 |
| `GET /api/admin/training/seasons`、`/seasons/:id`、`/days/:id` | `training` 或 `dispatch` |
| `POST /seasons`、`PATCH`／`DELETE /seasons/:id`、`POST /seasons/:id/status` | `training` |
| `POST /seasons/:id/preview`、`POST`／`PATCH /seasons/:id/days`、`DELETE /days/:id` | `training`；`PATCH` 帶 `preview: true` 只試算 |
| `PUT /days/:id/intentions`、`PUT`／`DELETE /days/:id/exceptions` | `training` |

後四列省略 `/api/admin/training` 前綴。體重只給有 `dispatch` 的人，個別開放只給 `training`；有暱稱者不提供真實姓名（與排船相同）。

## 給其他模組

```js
// 排船板候選（dispatch 的 `GET candidates` 使用）：全部啟用隊員與當日意願；response 為 null 即未填寫。呼叫前先驗 training 或 dispatch
const members = await practiceCandidates(db, practiceDayId);
// 行事曆（7-3 已接入，見 modules/calendar）：只含本人；state、closes_at 已算好，草稿賽季不會出現
const days = await memberTrainingDays(db, memberId, '2027-01-01', '2027-01-31');
```

- 不得把候選名單回傳給一般隊員、LINE 群組或公開頁。
- 出席（7-5）請另建資料，不要用意願推算；財務也不應以意願計費。
- 當日已有排船場次時，`DELETE /days/:id` 會拒絕，請改為取消練習；取消會一併通知當日已公布船次的成員。

## 通知

一次操作對同一群人只通知一則，在寫入成功後送出；API 帶 `notify: false`（後台取消勾選「通知隊員」）即不通知。

| type | 時機 | 對象 |
|---|---|---|
| `practice.signup_opened` | 啟用賽季、進行中賽季新增日期 | 全體啟用隊員 |
| `practice.signup_reopened` | 由不可填變成可填；個別開放 | 全體啟用隊員；個別開放只通知本人 |
| `practice.deadline_changed`、`practice.restored` | 開放中的截止時間改變、恢復已取消的練習 | 全體啟用隊員 |
| `practice.cancelled`、`practice.changed` | 取消、地點異動 | 當日填參加或尚未確定者 |

目前沒有排程，因此預設開放時間到達當下、即將截止都不會自動通知；由待辦提醒補足。
