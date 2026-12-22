# 展示版建置（僅存在於 `demo/sites-port` 分支，不併入 main）

全部資料與圖片為程式產生的虛構內容。正式原始碼未修改；展示版差異只在建置結果附加。

正式站現有 D1／R2 內容是阿水自建的測試資料，展示版也可利用（注意事項見 `docs/sites-port-notes.md`「現有測試資料可利用」）；本分支的建置腳本仍預設使用合成資料。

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

- 沒有 R2：合成照片與證明照常顯示；訪客上傳存進 D1 的 `demo_objects`，單檔上限 1.5MB，重設時清空。有綁定 R2 時上傳走 R2（舊物件不會隨重設清除）。
- MCP 轉送變數一律忽略。LINE、Google Sheets 不設定憑證即為停用提示。

## 公開展示帳號時，訪客能做什麼（阿水決定是否公開）

| 身分 | 可操作 |
|---|---|
| 不登入 | 首頁公告、河道、已發布排船、隊員清單與自助修改一般資料、繳費登記（含上傳證明） |
| `demo_officer` | 公告新增／修改／刪除、排船新增／修改／發布、河道鏡頭、被指派賽事的報名、組別、補件連結與匯出；不能看帳號、財務、隊員賽務資料 |
| `demo_super` | 以上全部，加上帳號管理、隊員賽務資料與照片、建立賽事與指派、收費與查帳、主題、操作紀錄、業務匯出 |
| 持補件連結 | 補賽務欄位、上傳／檢視／刪除自己的照片 |

做不到：LINE Login／Bot、Google Sheets 匯入、真實河道影像（保留入口或提示）。

**共用同一份資料**：任何人的修改其他人都看得到，上傳的檔案也可能被持展示帳號者看到，公開頁面應註明「請勿填寫或上傳真實資料」。
訪客可改掉展示密碼、改名或停用帳號（介面沒有刪除帳號功能）；站主不需能登入，重新部署新標籤即可取回。
多人輸錯密碼也可能暫時觸發登入限流。

## 恢復展示資料

改成**沒用過**的 `DEMO_SEED_TAG`（例如 `v1`→`v2`；用過的標籤不會重跑）後重新建置、部署：所有資料表與上傳檔清空重灌，密碼改回建置時提供的值，訪客登出。
只改密碼或日期而沒改標籤，不會重新套用。沒有自動定時重設；需要時手動部署。

## ChatGPT Sites 專用建置（GPT，2026/12/22）

公開展示網址：https://rainbow-punch-1-0.shapedfrond3.chatgpt.site
獨立 Sites 專案：`appgprj_6b2a120e8a5081918975b68f1074f80e`。D1 為獨立的 DB，附件採原展示版 D1 fallback（1.5 MB/檔），不連正式 D1 或 R2。

公開展示帳密：`demo_super / RainbowSuper10`、`demo_officer / RainbowOfficer10`。非正式帳密，不得用於其他系統。

```bash
DEMO_SITES=1 DEMO_OUT=dist DEMO_SEED_TAG=v0003 DEMO_SITE_ORIGIN=https://rainbow-punch-1-0.shapedfrond3.chatgpt.site DEMO_SUPER_PASSWORD=RainbowSuper10 DEMO_ADMIN_PASSWORD=RainbowOfficer10 DEMO_TODAY=2026-12-22 node demo/build-demo.mjs
```

先執行測試再執行上述建置；測試會覆蓋 dist/，不可將測試後的原始 dist/ 直接封裝。

Sites 封裝器從根目錄 `drizzle/` 取得 migrations。建置會保存首次產生的 seed，已套用的 SQL 不覆寫。
重設時改用下一個未使用且遞增的標籤（如 `v0004`），重新建置、保存來源版本、發布；原有 migrations 留存。此操作不依賴展示管理員登入。若更改公開密碼，需同時使用新 seed tag。
`RP_MCP_OWNER_EMAIL` 只設於獨立 Sites 的環境變數（站主），不設定任何 LINE、Sheets、relay 或正式服務憑證。

備份：GitHub 展示分支及 Sites 原始碼版本保存完整程式、所有 migrations、合成附件產生器與初始 seed，可重建 1.0。訪客的現場異動與 D1 `demo_objects` BLOB 不包含於程式備份，Sites 原生逐表讀取工具不是完整 SQL/BLOB 匯出或還原工具。此版本沒有 R2 物件。
