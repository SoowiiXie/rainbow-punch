# 品牌素材（web/brand）

- 內容：正式隊徽 `rainbow-punch-logo.png`、頁首圖示 `loading-dragon-boat.svg`、中性頭像 `dragon-boat-icon.svg`、隊員首頁摘要的暫代背景 `home-hero.svg`（程式繪製，等船隊照片替換）。建置時 `scripts/build.sh` 讀取整個資料夾內嵌 Worker，網址為 `/brand/<檔名>`；隊徽另有固定網址 `/team-logo.png`。
- 只支援 PNG、SVG、WebP；放入其他格式（包括 README.md）會使建置失敗。改名前先搜尋引用位置。
- `/campaign/<檔名>` 只為上述三個檔案保留舊網址，因為正式站的合成隊員頭像仍指向它；合成資料清除後可從 `shared/page-router.js` 移除。
- 1.0 的競選與吉祥物素材（原 `web/campaign/`）已於 7-9 自 `main` 移除，完整保留在 `v1.0.0` Tag、Git 歷史與 1.0 展示站，需要時由該處取回。
- 主畫面 App 與系統通知使用 `web/app/` 的中性圖示，不得放入隊名、彩虹或隊徽。
- 素材不在 MIT 授權範圍內，見根目錄 README 的授權章節。負責人：子賢（見 [功能分工](module-ownership.md)）。
