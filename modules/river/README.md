# 河道監控及天氣

- server.js：cameraList、seedRiver、manageRiver、writeRiver、riverPage；攝影機來源、公開查詢和畫面。
- public.js：河道頁互動；weather.js：Open-Meteo 即時天氣查詢與渲染；conditions.js：天氣代碼對照（網站與 LINE 共用）；admin.js / admin-actions.js：管理攝影機。
- /river、/api/river、/api/admin/river；D1 river_cameras、site_settings 初始化標記；外部攝影機／YouTube、天氣服務。LINE 與 MCP 共用資料，不另建攝影機主檔。
- 隊員首頁的練習天氣：`riverPlaces(env, 地點)` 的 `forecast`（AI 工具用 `riverForecastPlace()`，同一份比對）以啟用中監控地點的名稱比對（「百齡碼頭」對應「百齡」），沒有或同時符合多處就不顯示；forecast.js 的 `riverDayForecast()` 由瀏覽器查該日預報；AI 工具 `site_query` 的 `weather` 用同一支，由伺服器查。新增監控地點要有天氣時，在 `riverWeatherLocations` 加座標。座標是碼頭的位置，以攝影機 id 為鍵；同一地點可以放多支攝影機，天氣只顯示在有座標的那一支，不影響首頁比對。
- **地點分頁**：`riverCameraContent()` 依攝影機的地點分組輸出，名稱與順序都來自資料，不寫死；兩個以上地點才有分頁列。`startRiverPlaces()`（public.js）啟用分頁，一次只顯示一個地點；沒有 JavaScript 時分頁列不出現、全部列出。
  - 網址：`/river?place=百齡` 開該地點（地點名稱要完全相同）；`/river#camera-<id>` 先切到那一支所在的分頁再跳到卡片。沒帶、空白或對不到時開第一頁。切換時改寫網址，不增加上一頁紀錄。
  - 隊員首頁的「現場」：`riverPlaces()` 的 `place`，涵蓋所有啟用中的地點，不需要天氣座標，也不受預報天數限制。
  - 離碼頭多遠、拍到什麼只寫在 `description`，卡片顯示完整說明。
- 只能外部看的卡片不留空白影像框；影像載入中或失敗的仍保留，避免畫面跳動。
- 測試 npm run test:river、node tests/river-weather.mjs；外部影像即時可用性需站主實際驗收。
- 後台攝影機清單直接展開該筆編輯，預設收合；摘要顯示地點、名稱、影像模式及停用狀態，排序與其他資料展開修改。
- 管理來源欄位：`location,name,source_name,source_code,provider,image_url,watch_url,backup_url,description,mode,sort_order,active`，模式 `embed`／`image`／`link`／`pending`；修改須帶 `id` 與 `version`。新部署可用 `RIVER_INITIAL_CAMERAS`（每筆含唯一 `id`）匯入一次，之後以後台為準。影像約每 60 秒更新，不保存畫面。
