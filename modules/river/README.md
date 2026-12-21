# 河道監控及天氣

- server.js：cameraList、seedRiver、manageRiver、writeRiver、riverPage；攝影機來源、公開查詢和畫面。
- public.js：河道頁互動；weather.js：Open-Meteo 天氣查詢與渲染；admin.js / admin-actions.js：管理攝影機。
- /river、/api/river、/api/admin/river；D1 river_cameras、site_settings 初始化標記；外部攝影機／YouTube、天氣服務。LINE 與 MCP 共用資料，不另建攝影機主檔。
- 測試 npm run test:river、node tests/river-weather.mjs；外部影像即時可用性需站主實際驗收。
