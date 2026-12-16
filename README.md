# 彩虹重擊 Rainbow Punch

龍舟隊的公開「槳晚安競選總部」與「中央黨部」幹部後台。第 01 項包含公告、職位帳號、操作紀錄及兩個籌備入口。

## 建置

需要 Node.js、Bash。執行 `npm run build && npm run validate`，產生 Sites 用 Worker、部署 manifest 及有序 D1 SQL migration。部署至新 Sites 時，透過 Sites 設定該專案的 `project_id`，保留 `"d1": "DB"`，將站點存取設為公開，再依 Sites 的 Git 來源、封裝與發布流程部署。正式業務資料存於 D1。

## 首次設定與日常使用

全新空資料庫在 Sites 的伺服器環境設定一次性秘密 `BOOTSTRAP_CODE` 後部署。持有設定碼的站主可開啟 `/central?setup=1` 建立首個超級管理員。設定只在帳號表尚無帳號時開放。到 `/central` 登入後，需先修改初始密碼並重新登入。後續職位帳號由超級管理員建立或重設密碼。

職位帳號與 ChatGPT 身分無關。Session 採 HTTPS 同源 HttpOnly Cookie，D1 只保存隨機權杖的 SHA-256 雜湊。帳號密碼以獨立 salt 的 PBKDF2 儲存。帳號停用、權限變更或密碼更新會增加認證版本，舊 Session 即失效。初始與重設密碼只可進入修改密碼或登出流程。

公告作者與異動資訊由伺服器紀錄。首頁與公開 API 僅讀取已到發布日期且允許顯示的公告欄位。台灣時區決定發布日期。超級管理員可管理帳號及操作紀錄，一般管理員可管理公告。D1 migration 只定義結構，正式資料與秘密請在 Sites 另外保存。新增 schema 時使用循序的 migration。

## 第 02 項｜智慧交通局

訪客用 `/dispatch` 依日期查看公開排船。幹部從 `/central?dispatch=1` 操作隊員、場次、船次和發布。姓名、實際座位與舵手由超級管理員在「公開與 Google Sheets」整站開關，預設關閉。重量、偏好與備註留在管理端。

匯入時複製試算表矩形範圍，含表頭、L／R 欄及左右排數。以九欄區塊為辨識基準，可多個區塊並排或上下放置。原表只有月日需填匯入年份，或在預覽逐筆填日期。HTML 保留合併位置，以非白色淡色輔助預勾他船，幹部應確認。純文字以 Tab 保留空白欄。調整後勾選草稿、儲存，再於練習與船次個別或批次發布。重複船次預設略過，明確選擇才能更新草稿。

Google Sheets 直讀採單一服務帳戶。啟用 Google Sheets API，將指定試算表分享給服務帳戶「檢視者」，透過 Sites 祕密設定 `GOOGLE_SHEETS_SERVICE_ACCOUNT` 並套用至部署。超級管理員在後台填入實際網址與有限 A1 矩形範圍，例如 `排船!A1:AM120`。幹部之後只按「從 Google Sheets 讀取」。服務帳戶在伺服器以唯讀 scope 換取臨時權杖。來源檔可以維持私人分享。金鑰應留在 Sites 伺服器秘密。

`0001_dispatch.sql` 新增隊員、場次、船次和發布快照。座位以草稿 JSON 陣列儲存，保留當次文字及可選的主檔 ID。發布保存當時的船次與場次，公開端只讀當前已發布快照，重新發布會保留舊快照。密碼最低 4 字元，沿用既有雜湊與登入流程。

### 管理 API 與未來 MCP

各管理路徑沿用既有職位 Session、同源 JSON 寫入、伺服器驗證與操作紀錄。未來 MCP 應先接上正式服務授權，再共用這些業務邏輯。

| 路徑（前綴 `/api/admin/dispatch/`） | 用途 |
| --- | --- |
| GET `state` / `export` | 隊員、場次、船次及重量 / 附發布快照的管理 JSON |
| POST `member` / `members/import` | 主檔寫入 / `{items:[...]}` 批次增修 |
| POST `practice` / `boat` | 場次、船次草稿。更新帶入 `id` 與 `version` |
| POST `import` | `{items:[...]}` 船次批次預覽後儲存，逐筆回傳結果。以 `update:true` 允許更新相符草稿 |
| POST `publish` | `{id,version,practiceVersion,visible}` 或 `{items:[...]}`，可含 `unpublish:true` |
| POST `sheet/read` | 從已設定的唯讀來源讀取矩陣，供後續預覽 |

場次欄位為 `date,venue,starts,ends,notes`。船次使用 `practiceId` 或 `practice` 物件，以及 `name,rows,kind,training,coach,warmup,helm,notes,seats`。座位使用 `side,row,name,memberId,weight,preference,other,notes`，體重可為 null，槳側為空字串、L、R、both、L>R 或 R>L。主檔用 `name,nickname,weight,preference,active,notes`。公開查詢 `GET /api/dispatch?date=YYYY-MM-DD`，日期可省略。
