# 賽事報名｜正式上線清單

> **已被取代（2026/12/26 標示）**：2026-12-23 的 2.0 定版重新加入送件標記，新增國籍、生理性別、居住地址與證件附件，全部送件或取消後依本人選擇清除賽務資料。現行規格見 [modules/races/README.md](../../modules/races/README.md) 與 [modules/members/README.md](../../modules/members/README.md)；下文是 12/20 簡化版的歷史紀錄，不要照下文開發。

更新：2026-12-20，依站主簡化定版及第二輪 R1–R4 工作分支 `4b43e4e`。正式 main 查核仍為 `13a9792`。八階段程式已完成交接，不等同真人資料上線。正式部署存在，但會議決議與必要驗收前僅使用合成資料。

## 1. 已知完成／實測範圍

- [x] 原始碼有 R2 `ATTACHMENTS` 綁定（`rainbow-punch-attachments`）及 Workers Observability logs 設定。
- [x] 站主回報 R2 上傳成功、補件 field_undefined 問題修正後表單實測成功；此為站主回報，不是 GPT 重跑的結果。
- [x] 新賽事預設固定六欄，隊員選人、賽務資料、限時補件及附件功能存在。
- `npm run test:races` 驗證合成資料直接送 API（不涵蓋實際瀏覽器操作）；第二輪已加入 HTML 表單欄位名稱及 POST API 的合成資料回歸，不能宣稱已經站主實際操作驗收。
- 附件維持 JPG／PNG／PDF、5MB 上限。私人 bucket 的實際公開設定、完整跨場生命週期已通過本機測試，正式環境仍須確認。

## 2. 12/21 會議待決

- [ ] 參照 [會議提案](race-registration-meeting-proposal.md)：主辦方空白表、額外證件／切結書私密收件及送件備援。
- [ ] 超級管理員、賽務、訓練、財務各自可見／修改範圍及公開一般資料編輯風險。
- [ ] 個資告知正式文字、聯絡窗口及處理方式；現行為暫定版，原告知版本欄位已移除。
- [ ] 賽務資料、照片、退隊資料、匯出及備份保留期限、執行者與刪除驗證。
- [ ] 個人幹部帳號及賽事授權範圍確認。
- [ ] 是否需要批次匯入既有試算表；未決前不開發。

## 3. 第二輪收尾狀態（工作分支，尚未正式發布）

- [x] R1：新增隊員層級照片表，搬移既有 active 照片 object key，跨場讀取／替換／移出名單經合成資料測試。舊表及物件不在 migration 刪除，重複舊物件依保留政策處理。
- [x] R2：隊員補件只改五項主檔資料，組別伺服器唯讀，版本／資料驗證及稽核；跨場取最新主檔。
- [x] R3：固定六欄直接帶入，組別保存於 race_entries.group_name，race_events.groups_json 記可選組別；舊表與欄位保留，舊寫入、送件、清除及欄位設定已停用。全名單 CSV（缺件留白，含備取）；歷史賽事只顯示賽事｜船別；賽事頁僅保留連結撤銷，產生移至隊員頁。
- [x] R4：新增 `race_query`／`race_manage`；已測站主授權、白名單、版本、名單維護、稽核與合成 ECDSA 簽章轉接／防重送。正式 Sites relay 與私人外掛未更新。
- [ ] 依序套用 0019、0020 D1 migration，再部署新 Worker；不得在新舊版本切換期間操作照片或組別。工作分支已通過 npm run test:races，本機 SQLite/R2 shim 不是正式環境測試。正式站仍待部署，舊資料不能靠舊 Worker 回滾直接寫回。
- [ ] 站主驗收及會議決議：私人 R2 實際設定與清理政策、公共一般資料匿名修改／社群帳號風險、資料告知、權限、保留期限、備份。

## 4. 合成資料驗收（瀏覽器由站主操作）

- [ ] 後台建賽事、選人（含備取）、同人多場帶入、缺件與更新警告。
- [ ] 隊員專屬連結：修改五項個人資料、組別唯讀、成功顯示「✓ 補件成功，資料已儲存。」重新開啟及後台核對確實儲存；過期／撤銷／重發與跨隊員拒絕。
- [ ] 跨場照片上傳、預覽／PDF 下載、取代；移出名單不誤刪共用照片；R2 private 設定、無權下載、格式／大小限制、孤兒物件處理。
- [ ] 同一人資料更新後所有賽事帶入最新資料，匯出名單筆數與組別正確，轉填官方空白表、備援交件及留證。
- [ ] 公開排船、公開清單、一般 JSON 匯出、現有 MCP、日誌及每月備份不誤帶賽務資料或附件。現有業務 JSON 匯出並非完整賽務備份；獨立受限的備份／復原政策待定。
- [ ] 真人上線由站主依會議結論核准。

## 5. 正式部署順序（R5）

目前 `main` 尚未包含 R1–R4；工作分支 `gpt/r1-member-photo` 程式基準 `4b43e4e`。已查核 `wrangler.jsonc` 指向既有 D1 `rainbow-punch`，migration 目錄為 `drizzle`，但無法由 GitHub 確認 Workers Builds 實際部署命令或正式 D1 已執行的 migration。未操作正式 D1、未觸發部署、未操作瀏覽器。

1. 確認正式 D1 目標及已套用的 migration；先保有可復原的 D1 備份。會議確認保留政策前，不刪除舊表或舊 R2 物件。
2. 在切換期間暫停賽務資料、照片及組別寫入。依序套用 `0019_member_race_attachments.sql`、`0020_race_group_name.sql`；核對一名成員僅有一筆 active 照片、新組別與原本資料一致（舊資料保留）。若 Workers Builds 已配置自動 migration，確認確實先遷移、成功才部署，再同步 main；否則由有正式 D1 權限者先套用，確認後再快轉 main。不需要 PR。
3. Cloudflare 部署新 Worker 後，確認新版本及 D1/R2 綁定正常。新版本已開始寫入後，不可只回滾舊 Worker 就恢復舊表寫入；先暫停寫入並評估新舊資料同步，避免遺失資料。
4. 在既有 Sites 轉接站同步兩個工具的 schema，保留站主授權、簽章、nonce、allowlist 及既有轉接。2026-12-20 Git 存取因 TLS 憑證鏈驗證失敗停止；恢復可信連線後才更新，不關閉 TLS 驗證。發布既有 Sites 後同步私人外掛，確認工具實際可用及未授權呼叫拒絕；勿將 Cloudflare 資料切回 Sites D1。
5. 沿用 R1–R4 已通過的本機合成資料測試。部署後只驗證受影響正式 API/MCP（讀取、必要隔離合成寫入），以及由站主自行操作第 4 節的頁面。無法驗證即如實留待辦，不重跑無關模組。
6. 12/21 會議確認個資告知、角色權限、保留期限及送件備援，按實際決議局部調整；站主核准後才開始真人資料收件。

### 開啟位置

- [正式網站](https://rainbow-punch.e64009117.workers.dev/) ／ [隊務後台](https://rainbow-punch.e64009117.workers.dev/central) ／ [我的資料](https://rainbow-punch.e64009117.workers.dev/members)
- [Cloudflare 控制台](https://dash.cloudflare.com/)（Workers & Pages → rainbow-punch，及 D1 資料庫）
- [共用開發及交接紀錄](race-registration-plan.md)

## 6. 下一輪預留

隊員繳款功能等站主討論需求後開工。與賽務資料權限、財務可見範圍一起確認，但不預先新增資料表、頁面或工具。尚未決議前不假設收費方式。

## 2026-12-20 正式部署指示

站主明確指示部署；整合原工作分支 R1–R5 與最新 main（保留 Gemini 協作及頁尾修改）。正式 Workers Builds 的 main 建置由 `scripts/build.sh` 成功產出後執行 `npx --yes wrangler d1 migrations apply DB --remote`，失敗即中止建置、保留原 Worker；本機與非 main 分支不操作遠端 D1。已用模擬 npx 驗證環境條件與失敗阻斷，Cloudflare GitHub check 已回報 success（版本 d4a5607d-ac5e-434f-996d-1e7cfaccabfb），正式部署成功；未直接查詢正式 D1 migration 紀錄。若建置 token 缺 D1 權限，須由站主於 Cloudflare 更新建置 token 或另行套用 migration；不可略過遷移硬部署。Sites relay v37（commit 21128cc）已發布成功，保留原公開範圍、站主驗權及簽章轉接；本機驗證 11 項工具與未授權拒絕、未設定 relay 不回寫 Sites D1。正式既有 site_query overview 呼叫成功。新 race_query／race_manage 尚未出現在當前對話工具清單，待新對話刷新後做唯讀及合成寫入驗證。會議決議及站主正式操作驗收仍待完成。

> 最新上線紀錄：`9332a28` 正式 Cloudflare 建置及部署成功；Sites v37 正式發布成功。上文敘述工作分支或待發布的段落為歷史交接紀錄。真人收件仍待會議及站主核准。
