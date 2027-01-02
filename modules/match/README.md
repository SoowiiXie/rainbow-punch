# 配對（畫面名稱「Ginder」）

後端、規則與測試由阿水維護；畫面（client.js、match.css）由前端維護。

- server.js：開放範圍、資格、卡片、滑卡、配對、隱藏、重滑、退出與路由。
- bio.js：一句介紹的整理與字數。
- photo.js：上傳照片時移除拍攝地點等中繼資料。
- page.js：`/match` 外框，以及 `/match.js`、`/match.css`。
- client.js、match.css：`/match` 的加入、滑卡、配對清單與我的卡片；client.js 開頭另外負責個人選單的那一行。
- 測試 `npm run test:match`。

## 不能被沒開放的人發現

- 沒開放的人：`/match`、`/match.js`、`/match.css` 與所有 `/api/match*` 都是一般的 404；`/api/notifications/count` 不多任何欄位。開放的人該 API 多 `match: true`，前端據此補選單。
- **文字與樣式不放進公用檔案**。`shared/`、`i18n/common.json`、`navigation.js` 等檔案所有人都會下載；功能名稱、`/match` 與 `t('match.*')` 只能寫在 `modules/match/`。client.js 用到的 `match.*` 由 `scripts/i18n.cjs` 另外打包，跟著 `/match.js` 只給開放的人。測試會檢查公用檔案。
- 選單需要的名稱與網址由 `/match.js` 提供，見下方「選單」。
- 只看帳號 id，不看角色，超管沒有例外。

## 開放範圍

`match_settings.mode`：

| 值 | 誰能用 | 會看到誰的卡片 |
|---|---|---|
| `off`（預設） | 沒有人 | — |
| `listed` | `match_access` 內的帳號 | 只有模擬隊員（`ffff2026-`）與指定帳號，不發其他真實隊員 |
| `all` | 全部啟用中且連結隊員的帳號 | 全部符合資格的隊員 |

`all` 會讓每個人自動有卡片，必須同時符合兩個條件才能開啟，否則 `PUT /api/match/settings` 回 409 並說明原因：

1. 個資告知已換成說明這個功能的新版本：`2026-12-trial-3` 起已說明（阿水 12/25 決定），目前為正式版 `2026-12-28c`。之後換版本時，要把新代號加進 server.js 的 `matchPrivacyVersions`，否則自動退回指定帳號。
2. `RP_REGISTRATION` 不是 `open`（2026/12/25 起為 `invite`）。

直接改資料庫也一樣：條件不成立時 `all` 當作 `listed`；開啟後重新開放註冊，也會自動退回。資料保留，條件恢復後照常。

指定帳號與緊急關閉由站主直接改資料庫，帳號 id 不得寫進 Repository：

```sql
INSERT INTO match_access (account_id) VALUES ('<帳號 id>');
UPDATE match_settings SET mode='off' WHERE id=1;
```

## 規則

- **基本卡**：啟用中、已註冊（已完成首次改密碼）、有暱稱、生日已填且年滿 18 歲（台灣日期）的隊員自動有。只給暱稱、槳側、體重。資格不符立即不出現，包括已加入後生日被清空，補填後恢復。
- **完整卡**：本人同意加入後，改給照片與本人選的標籤，不另外給槳側，避免「不顯示標籤」失去意義。標籤以主檔左右偏好預填，另外儲存，不改主檔。加入後才能看卡片與滑卡；記錄同意時間。
- 一句介紹 `bio`：加入的人才有，選填。最多 100 個字，以看到的字數計算（`Intl.Segmenter`），組合表情算一個字，另限 4096 位元組。存檔時換行改成空格、去頭尾空白、移除看不見的字元（保留組合表情需要的）。純文字原樣存取，**畫面顯示時一定要跳脫**，不解析網址或 HTML，也不送翻譯。退出時刪除。
- 過濾：純左不配純左、純右不配純右，其他都可以。加入的人看標籤，沒加入的人看槳側；不顯示標籤的人不過濾。已配對的不受之後改標籤影響。
- 滑到還沒加入的人照樣記錄，不通知、不透露，回應與對方沒興趣相同。對方加入後也喜歡才成立。
- 雙方在[迷阿論命](../synastry/README.md)勾選記錄自己的出生資料，成立配對時及配對清單回傳計算相位與可用宮位落點；一方取消記錄並送出、生日更正或解除配對即不再回傳，不傳原始生日、出生時間、座標、排盤性別、黃經或完整紫微快取。雙方性別及紫微快取皆存在即在同一合盤區附上紫微主星與雙向四化；缺少時只顯示西洋，不影響配對。本人已有性別但未有快取時，進入 Ginder 自動補算。配對成功與配對清單的迷阿論命直接顯示標題與說明，只有西洋與紫微兩區預設收合；展開後直接顯示各項明細，不再套用後台卡片外框。
- 雙方都喜歡才成立，每一對只有一列；各收一則通知；已開放的本人在站內看到「Ginder 配對成功」，點進配對清單。資料庫、MCP 與手機鎖定畫面維持中性 `message.new`，不帶對方暱稱。不寫入模擬隊員的通知。單方喜歡不通知，任何 API 都不會透露。
- 看不到對象的原因（不存在、退出、停用、隱藏、標籤不合、不在開放範圍、自己）都回同一個 404 `match.no_longer_available`。卡片隨機排序。
- 重複送出同一張卡不改變第一次的選擇。
- 解除配對：雙方清單同時消失、不再回傳聯絡方式，之後不再遇到；不通知。
- 「不想看到他」雙向看不到，並刪除兩人之間的滑卡，不通知，沒有復原；已配對時等同解除配對。
- 重看跳過的人：只刪除自己左滑的紀錄，右滑保留並繼續有效，不限次數。已配對、已隱藏、已解除的不受影響。退出或關掉卡片後可以立刻重新加入。
- 上一步：取消自己最近一次滑卡，左滑右滑都可以，可以連續退，不通知對方。最近一次已配對就不能退；對方同時右滑時，配對先成立就不能退，先退了就不會配對。對方現在看不到時仍刪除紀錄，不說明原因。
- **關掉卡片與退出是同一件事**，沒加入的人也能關。卡片立即消失，不會退回基本卡；刪除個人設定、照片、配對與雙方互相滑過的紀錄；換新的 ref。「不想看到他」（不論誰按的）與解除紀錄保留（對應帳號），重新加入後仍然有效。
- 體重是否顯示為全站設定 `match_settings.show_weight`，預設顯示；個人不能單獨關閉。
- 不寫操作紀錄；後台、匯出、MCP、LINE Bot 不得讀取 `match_*`，測試會檢查。完整備份（`scripts/backup/`）包含這些資料，檔案須妥善保管。

## API

身分取自登入。`ref` 是隨機碼，不是隊員編號。錯誤格式與全站相同（`error`、`code`、`message`）。

| 方法與路徑 | 內容 |
|---|---|
| GET `/api/match` | 我的狀態，格式見下方 |
| PUT `/api/match/profile` | `{ label, bio, photo, share_line, share_instagram, consent }`。第一次須 `consent: true`；沒帶的欄位維持原樣。回傳同 GET |
| DELETE `/api/match/profile` | 退出，同時關掉卡片。回傳同 GET |
| PUT `/api/match/card` | `{ visible }`。不必加入也能用；false 關掉（已加入時等同退出），true 重新出現。回傳同 GET |
| POST `/api/match/photo` | multipart `file`，JPG／PNG、5 MB 內；成功即改用這張（`photo: "upload"`）。須先加入。201，回傳同 GET |
| GET `/api/match/photo/:ref` | 圖片。只給本人、目前卡片看得到的人與已配對的人 |
| GET `/api/match/cards` | `{ cards: [...] }`，最多 20 張；空陣列＝目前沒有了。基本卡 `{ ref, nickname, weight, side }`；完整卡 `{ ref, nickname, weight, label, bio, photo_url }` |
| POST `/api/match/swipes` | `{ ref, like }` → `{ matched, match }`；`match` 格式同下一列，沒配對為 null |
| GET `/api/match/matches` | `{ matches: [{ ref, nickname, bio, photo_url, line, instagram, synastry }] }`（合盤僅雙方同意時回傳），新的在前 |
| DELETE `/api/match/matches/:ref` | 解除配對 |
| POST `/api/match/hide` | `{ ref }` 不想看到他 |
| GET、PUT `/api/match/settings` | 只有指定帳號能用。`{ mode, show_weight }` → `{ mode, show_weight, blockers }`；`blockers` 為還不能開放給全部隊員的原因：`privacy_notice`、`registration_open` |
| POST `/api/match/reset` | 重看跳過的人，回 `{ ok, count }`；`count` 為重新出現的人數 |
| POST `/api/match/undo` | 上一步，回 `{ card }`，格式同 cards；對方現在看不到時 `card` 為 null |

```json
{
  "demo": true, "joined": true, "eligible": true, "reason": null, "visible": true,
  "nickname": "…", "weight": 70, "show_weight": true, "side": "L>R", "suggested_label": "L>R",
  "available": { "line_photo": true, "line": true, "instagram": false },
  "profile": { "ref": "…", "label": "L>R", "bio": "…", "photo": "line", "photo_url": "/api/match/photo/…",
    "share_line": false, "share_instagram": false, "consented_at": "…" }
}
```

- `visible`：自己的卡片目前是否會出現在別人那裡。`show_weight`：全站是否顯示體重。
- `side`（槳側，用一般文字：左槳、左>右、均可、右>左、右槳）與 `label`（趣味標籤）代號相同：`L`、`L>R`、`both`、`R>L`、`R`；`side` 為 null 是沒設定，畫面不顯示；`label` 為 null 畫面顯示「Side」（不分左右，誰都可以遇到）。`suggested_label` 為 null 時畫面不預選，要本人自己選。用有沒有 `side` 欄位分辨基本卡與完整卡。`photo`：`none`、`line`、`upload`。`photo_url` 可為 null。
- `bio`：沒填時沒有這個欄位，包括自己的 `profile`。PUT 時不帶＝不變，null 或空白＝清除。
- 卡片的 `weight`（全站關閉或沒填）、配對的 `line` 與 `instagram`（對方沒開放或沒填）：**沒有這個欄位**，不說明原因；關閉後立即生效。
- `reason`（不能使用的原因）：`member` 沒有連結啟用中的隊員、`nickname` 沒有暱稱、`birthday` 沒填生日、`age` 未滿 18 歲。還沒加入時 `profile` 為 null。
- `available`：本人有沒有 LINE 照片、LINE ID、Instagram 可以選用；沒有的選項不要顯示。
- `demo` 只在「指定帳號」模式為 true，前端可顯示範例卡片。範例只在畫面上，不得送到 API。
- 還沒加入就呼叫卡片等 API 回 409 `match.join_first`。
- iPhone 原圖可能超過 5 MB，上傳前請在瀏覽器縮到長邊 1600 px 以內並轉成 JPG。

### 錯誤代碼

| 狀態 | code | 情況 |
|---|---|---|
| 400 | `match.consent_required` | 第一次加入沒有 `consent: true`，或送了 `consent: false` |
| 400 | `common.invalid_data_format` | 欄位格式不對 |
| 400 | `match.photo_unreadable`、`members.label_only_jpg_png_files_accepted`、`members.label_content_doesnt_match_file_type` | 照片損壞、不是 JPG／PNG、內容與格式不符 |
| 400 | `match.bio_too_long` | 介紹超過 100 個字或 4096 位元組 |
| 403 | `match.need_member`、`match.need_nickname`、`match.need_birthday`、`match.need_adult` | 不符合資格，對應 `reason` |
| 404 | `match.no_longer_available` | 目前看不到這個人：把卡片移除即可，不要顯示原因 |
| 404 | `common.feature_wasnt_found` | 沒有開放 |
| 409 | `match.join_first` | 還沒加入 |
| 409 | `match.all_needs_both`、`match.all_needs_notice`、`match.all_needs_invite_only` | 還不能開放給全部隊員，附 `blockers` |
| 409 | `match.undo_matched` | 最近一次已配對，不能退 |
| 409 | `match.nothing_to_undo` | 沒有可以退的 |
| 409 | `match.photo_missing` | 選了 `line` 或 `upload` 但沒有照片 |
| 413 | `members.label_must_5_mb_smaller` | 照片超過 5 MB |
| 429 | `auth.too_many_attempts_try_again_in` | 10 分鐘內上傳超過 20 次 |

### 選單

`/api/notifications/count` 有 `match: true` 時，`modules/notifications/client.js` 才動態載入 `/match.js`，由它在個人選單「小工具」裡「LINE Bot」下面加一行（`data-extra-link`）。登出或標記消失時移除。沒開放的人不會載入任何東西，手動載入也是 404。公用檔案不能寫出功能名稱或 `/match`，測試會檢查。`/match` 頁本身已載入 `/match.js`，再載入一次不會重複執行。

### 畫面

- 功能名稱只在 `match.title`，五種語言相同。加入頁船上的字是另一個鍵 `match.boat`，兩字一排放進座位，字多或有空格只畫空船；改名不影響船。
- 加入頁沒有勾選框（阿水，2026/12/25）：按「開始玩」表示同意，先看自己的卡片，按「儲存，開始滑」才送 `consent: true` 真的加入。年齡由後端用生日檢查。上傳的照片在儲存時才送出，先縮到長邊 1600 px 並轉成 JPG。
- 卡片先移走再等結果；沒送成功會放回最上面，404 直接略過不說明。滑卡、隱藏、重看與上一步依序送出，因為「上一步」退的是伺服器上最近一筆。
- 一句介紹：畫面上限 30 個字（`bioLimit`），是 320 px 寬的手機兩行放得下的中文字數；超過時不送出。卡片最多兩行（較窄的預覽與清單三行）並限制高度，經 `esc()` 當純文字，不變成連結。
- 「上一步」一直可以按，有沒有可以退的由 API 決定；看完的頁面也有。
- 沒有真卡片時不顯示範例，直接是「這一輪都看完了」。

## 資料表（0045～0047）

| 表 | 內容 |
|---|---|
| `match_settings`、`match_access` | 開放範圍、是否顯示體重、指定帳號 |
| `match_people` | 每張卡片一列（第一次需要時建立）：隨機 ref、是否關掉；0061 移除已停用的 `reset_on` |
| `match_profiles` | 有這一列＝已加入：標籤、介紹、照片、聯絡方式、同意時間；自己的滑卡與配對隨它一起刪除 |
| `match_photos` | 上傳的照片（私人 R2 `match-photos/`）。`account_id` 為空＝等待刪除，刪除失敗由排程重試 |
| `match_swipes`、`match_pairs`、`match_hidden` | 滑卡、配對（兩人固定由小到大一列）、隱藏與解除（對應帳號，退出後仍保留別人按的與解除紀錄） |
