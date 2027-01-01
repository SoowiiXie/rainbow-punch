# 內容翻譯（7-12，`0039`）

把幹部自己寫的公告與活動翻成英、日、泰、韓。網站固定文字（按鈕、提示）不在這裡，見 [i18n.md](../../docs/i18n.md)。

維護：阿水（翻譯機制、模型、資料表）；子賢（公告與活動的翻譯操作介面，admin.js、display.js 與樣式 `.translated-*`）。

## 規則

- **原文是唯一正式來源**。公告、活動照原本方式儲存與發布，原文儲存成功後由伺服器持久化翻譯工作，背景執行；失敗不影響原文。
- 後台新增或修改公告、活動時，預設勾選「儲存後產生翻譯」；含隊員個資時請取消勾選。未變更的有效譯文不重複呼叫模型。既有項目未重新儲存前不會批次補譯，可按「產生缺少的翻譯」；排程只處理已經要求過的項目。網站、MCP 與直接 API 新增、修改原文（含已連結活動的賽事改名）均由伺服器共用 autoTranslateContent() 預設加入四語工作，明確傳 translate=false 才跳過；含隊員個資務必取消或傳 false。不需再呼叫 translation_manage。只改狀態、日期、封面等不會重翻；可在原文儲存時明確傳 translate=true 補缺譯文。既有資料不自動批次送出。
- 送出的欄位只有：公告標題與內文；活動（含賽事）名稱與說明。分類、地點、連結、名單、費用設定都不送。
- 讀取時譯文必須對應**目前的原文**才會顯示；原文一改就自動回到原文，不需要另外標記。
- 幹部的 AI 可用 MCP `translation_manage` 產生、修正或移除譯文，走下方同一組 API，見 [mcp](../../mcp/README.md)。
- LINE Bot、MCP 的內容查詢、CSV、匯出、通知、行事曆與個人行事曆檔維持原文。
- 沒有連結活動的舊賽事（`race_events`）沒有隊員頁面，不在範圍內。

## 檔案

- provider.js：模型、提示、分段與結果檢查。換模型只改這裡。
- glossary.js：固定用語，欄位順序同 `i18n/languages.json`；母語者校對後直接修改。
- server.js：可翻譯的內容類型與權限、儲存、執行、API、`withTranslations()`。
- admin.js：後台勾選框、翻譯區塊與操作；公告、活動共用 `translationCard()`、`loadTranslations()`、`generateTranslations()`。
- display.js：隊員頁面的標題、內文、AI 標示與「查看原文」。公開首頁不顯示公告。

## 資料表 `content_translations`

每則內容、每個語言一列（`notice_id`／`activity_id` 二擇一，與 `language` 唯一），刪除公告或活動時一併刪除。

- `source_title`、`source_body`：送翻時的原文，與目前內容逐字比對。沒有用雜湊，是因為直接在 SQL 比對即可，不必每次閱讀都計算；內容最長約 3,000 字，空間影響很小。原文改回來時舊譯文會重新有效。
- `status`：`pending`、`done`、`failed`；`error`：`quota` 額度、`busy` 暫時無法使用、`output` 結果不合格。
- `origin`：`ai` 或 `staff`（幹部修正過）；`needs_review`：可能殘留中文。
- `next_attempt_at`：下次可執行時間；執行中往後推 15 分鐘，避免重複執行。

**新增語言**：在 `i18n/languages.json` 加語言後，於 provider.js 的 `translationNames` 加英文名稱、glossary.js 加一欄，資料表不用改。
**新增內容類型**：migration 加一個可空外鍵欄位與唯一鍵，再於 server.js 的 `translationTypes` 加一列。

## API

`/api/admin/translations/:type/:id`，type 為 `notice`（需 `administration`）或 `activity`（與活動管理相同：一般活動需 `activity`，賽事需 `race` 或該場賽務）。

| 方法 | 內容 | 說明 |
|---|---|---|
| GET | — | 原文與各語言狀態 |
| POST | `{ confirmed: true, languages?, regenerate? }` | 產生；`confirmed` 代表已確認沒有個資。會等到完成才回應 |
| PUT | `{ language, version, title, body, source }` | 修正單一語言；`source` 須與目前原文相同 |
| DELETE | `{ language, version }` | 移除，改回顯示原文 |

隊員端沒有任何可以輸入文字呼叫 AI 的 API。前台的公告與活動在介面不是繁體中文時多一個 `translation: { title, body, origin }`，原本欄位完全不變。

## 執行與失敗

1. 原文儲存或手動 POST 先寫入 `pending`；自動翻譯以 waitUntil 背景執行，手動 POST 等結果。每 15 分鐘排程接手，僅執行仍與目前原文相符的工作。儲存回傳 translation_status（queued、unchanged、skipped、private、unavailable、failed）。
2. 內容依行編號、每 800 字一段送出。程式核對每一行都有譯文，而且**日期、時間、金額與網址都還在**；沒通過的行重送一次，仍不合格就標示失敗，不會顯示給隊員。
3. 英、泰、韓文若殘留中文，仍會顯示但標示「請檢查」。
4. 暫時失敗 10 分鐘後重試、額度用完等隔天早上 8 點（UTC 00:00）後重試，最多三次。
5. 重新產生期間與失敗時，仍顯示原本有效的譯文。

模型輸出一律當純文字，顯示時跳脫。

## 模型與免費額度

使用 `@cf/google/gemma-4-26b-a4b-it`，經 wrangler.jsonc 的 `AI` 綁定呼叫，不需要金鑰。2026/12/23 以合成公告比較：

| 模型 | 結果 |
|---|---|
| `m2m100-1.2b` | 不採用。韓文把「1/9（六）」翻成星期日、碼頭翻成游泳池；泰文出現二月；漏掉「甲船」；救生衣翻成救生員 |
| **`gemma-4-26b-a4b-it`** | **採用**。附用語並關閉思考後四語通順，數字與船次正確，每則每語約 4–8 Neurons、2–8 秒 |
| `qwen3.8-27b` | 品質相近，但用量約 8 倍，泰文會殘留中文、把 6/12 改寫成 12/6 |
| `gemma-sea-lion-v4-27b` | 部分語言整段沒有翻譯 |
| `gpt-oss-20b／120b`、`glm-4.7-flash` | 推理用掉大量輸出，常沒有結果 |
| `llama-4-scout`、`mistral-small-3.1` | 泰文有明顯誤譯或殘留中文 |

已知限制：地名是音譯，可能不是慣用寫法（例如韓文「百齡」翻成「백령」），語氣也未經母語者校對；重要公告請幹部看過再發布。

- Workers AI 免費額度每天 10,000 Neurons，台灣時間早上 8 點重置；免費方案用完只會報錯，**不會收費**。
- 一般公告四語約 20–30 Neurons；3,000 字上限的公告估計約 400。本站另設每日 8,000 的上限（`translationDailyNeurons`），累計存在 `site_settings` 的 `translation.usage`。
- 每個帳號 10 分鐘最多 20 次。
- 用量可在 Cloudflare 後台 Workers AI 查看。

更換模型時，請用 [翻譯範例](#合成範例) 的原文重測四種語言，並更新這張表。

## 個資

依 Cloudflare 官方說明，一般推論請求只在處理期間保留輸入與輸出，不用於訓練模型；帳號、時間、token 數等中繼資料會保留。本站沒有使用 AI Gateway 記錄。

- 疑似證號、手機或市話、Email、九位以上連續數字的內容會直接拒絕送出；幹部仍可自行填寫譯文。
- 人名、請假原因、欠費、船位等無法可靠辨識，因此由幹部在勾選時確認。
- 稽核只記操作、類型與語言，不記內容；執行紀錄只有錯誤代碼。

## 合成範例

原文：「請於 1/9（六）早上 8:30 在百齡碼頭集合熱身，9:00 準時下水，10:30 上岸。甲船舵手請提早 15 分鐘到場；乙船槳手記得帶救生衣與水。」

- English：Please meet at Bai Ling pier at 8:30 AM on 1/9 (Saturday) for warm-up, get on the water at 9:00 sharp, and back ashore at 10:30. Boat A steerer please arrive 15 minutes early; Boat B paddlers remember to bring life jackets and water.
- 日本語：1/9（土）午前8:30に百齡船着場に集合して準備運動を行い、9:00に定刻で出艇、10:30に着岸してください。甲艇の舵取りは15分早めに集合してください。乙艇の漕ぎ手はライフジャケットと水を持参してください。
- ไทย：กรุณามารวมตัววอร์มอัพที่ท่าเรือ Bai Ling ในวันที่ 1/9 (วันเสาร์) เวลา 8:30 น., ลงน้ำออกพายตรงเวลา 9:00 น. และขึ้นฝั่งเวลา 10:30 น. นายท้ายเรือ A กรุณามาถึงก่อนเวลา 15 นาที; ฝีพายเรือ B อย่าลืมนำเสื้อชูชีพและน้ำดื่มมาด้วย
- 한국어：1/9(토) 오전 8:30에 백령 선착장에 집합하여 준비운동을 해주시고, 9:00 정각에 출항하여 10:30에 상륙합니다. A호 키잡이는 15분 일찍 도착해 주시기 바랍니다. B호 패들러는 구명조끼와 물을 지참해 주세요.

## 本機開發與測試

- `npm run test:translation` 使用假的模型。沒有 `AI` 綁定時，翻譯會回報「尚未設定」，其他功能照常。
- `wrangler dev` 的 AI 綁定會連到真實帳號並使用免費額度；測試時只用合成內容。
