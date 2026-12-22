# 競選頁美術素材（web/campaign）

- 位置：`web/campaign/`。建置時 `scripts/build.sh` 讀取整個資料夾，轉成 base64 內嵌 Worker，由 `shared/page-router.js` 依檔名提供。
- 2.0 正式頁面只使用隊徽與載入圖示；六個吉祥物的圖片只出現在 `/campaign` 競選主題頁（7-8.5）。`campaign-boyang-paddle.webp`、`campaign-open-paddle.webp` 目前沒有頁面使用，僅保留素材。
- 只支援 PNG、SVG、WebP。放入其他格式（包括 README.md）會使建置失敗，所以素材說明寫在本文件，不放在該資料夾。
- 檔名即公開素材名稱，替換或改名會影響引用該素材的頁面，改前先搜尋引用位置。
- 素材不在 MIT 授權範圍內，權利仍歸各原權利人，見根目錄 README 的授權章節。
- 負責人：子賢（見 [功能負責人與直推規範](module-ownership.md)）。
