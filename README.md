# 彩虹重擊 Rainbow Punch

龍舟隊的公開「槳晚安競選總部」與「中央黨部」幹部後台。第 01 項包含公告、職位帳號、操作紀錄及兩個籌備入口。

## 建置

需要 Node.js、Bash。執行 `npm run build && npm run validate`，產生 Sites 用 Worker、部署 manifest 及有序 D1 SQL migration。部署至新 Sites 時，透過 Sites 設定該專案的 `project_id`，保留 `"d1": "DB"`，將站點存取設為公開，再依 Sites 的 Git 來源、封裝與發布流程部署。正式業務資料存於 D1。

## 首次設定與日常使用

全新空資料庫在 Sites 的伺服器環境設定一次性秘密 `BOOTSTRAP_CODE` 後部署。持有設定碼的站主可開啟 `/central?setup=1` 建立首個超級管理員。設定只在帳號表尚無帳號時開放。到 `/central` 登入後，需先修改初始密碼並重新登入。後續職位帳號由超級管理員建立或重設密碼。

職位帳號與 ChatGPT 身分無關。Session 採 HTTPS 同源 HttpOnly Cookie，D1 只保存隨機權杖的 SHA-256 雜湊。帳號密碼以獨立 salt 的 PBKDF2 儲存。帳號停用、權限變更或密碼更新會增加認證版本，舊 Session 即失效。初始與重設密碼只可進入修改密碼或登出流程。

公告作者與異動資訊由伺服器紀錄。首頁與公開 API 僅讀取已到發布日期且允許顯示的公告欄位。台灣時區決定發布日期。超級管理員可管理帳號及操作紀錄，一般管理員可管理公告。D1 migration 只定義結構，正式資料與秘密請在 Sites 另外保存。新增 schema 時使用循序的 migration。
