# 展示版建置（僅存在於 `demo/sites-port` 分支，不併入 main）

全部資料與圖片為程式產生的虛構內容。正式原始碼未修改；展示版差異只在建置結果附加。

## 建置與初始化

需要 Node 22.5 以上。密碼由執行者以環境變數提供（至少 8 字元），不寫入 Git。

```bash
export DEMO_SUPER_PASSWORD='自訂' DEMO_ADMIN_PASSWORD='自訂'
node demo/build-demo.mjs          # 輸出 dist-demo/
node demo/test-demo.mjs           # 自我檢查（使用臨時亂數密碼，會覆蓋 dist-demo/，之後要重新建置）
```

| 變數 | 用途 |
|---|---|
| `DEMO_SITE_ORIGIN` | 展示站網址（建站後才知道），取代正式網域 |
| `DEMO_SEED_TAG` | 預設 `v1`；改名後重新部署會再套用一次，重設展示資料 |
| `DEMO_TODAY` | 資料基準日，預設台北當日；場次與公告日期依此推算 |
| `DEMO_OUT` | 輸出目錄，預設 `dist-demo` |

初始化方式：`dist-demo/drizzle/9000_demo_seed_<tag>.sql` 依序排在正式 migrations 之後。它會先清空再寫入，
但只允許套用在全空或已標記為展示版的資料庫。`dist-demo` 不可部署到正式 Cloudflare。

## 帳號與內容

- `demo_super`（超級管理員）、`demo_officer`（賽務，負責兩場賽事）。
- 44 位隊員（2 位停用）、10 位賽務資料完整、6 位缺部分；8 張照片、1 份 PDF。
- 6 個場次（3 過去、3 未來，每船 20 席；最後一個場次保留草稿）。
- 3 場賽事（含缺照片、缺資料、缺組別與空名單）。
- 4 個收費項目、三種繳款方式、不同金額與缺證明案例。
- 5 則公告、3 個未串接影像的鏡頭、LINE 綁定位置。

## 行為

- 沒有 R2：合成照片與證明照常顯示；上傳回「展示版未啟用檔案上傳」。有綁定 R2 時上傳走 R2。
- MCP 轉送變數一律忽略。LINE、Google Sheets 不設定憑證即為停用提示。

## 站主需決定

展示帳號密碼是否公開。公開後訪客可改資料、改密碼或停用帳號，需改 `DEMO_SEED_TAG` 重新部署才會還原。
