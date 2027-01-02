# 共用層

- runtime.js（含正式網域 `publicSiteOrigin`）、text.js、request.js：HTTP 錯誤、回應、SQL wrapper、日期、請求、雜湊與共用基礎工具。
- time.js：台灣日期與 UTC 時間換算、顯示文字（伺服器）；categories.js、category-admin.js：公告與活動共用的自訂分類 API 與畫面。
- calendar-links.js：加入外部行事曆的按鈕（行事曆與活動共用）。
- actor.js、write.js：actorGuard / actorBindings、稽核與樂觀鎖寫入；manage-router.js：公告、帳號與稽核 API 的共用入口。
- query-budget.js：逐筆處理的批次用 `meteredDb()` 計算 D1 查詢數，接近免費方案每次請求 50 個的上限就停止，未處理的以 `unprocessed` 回報；後台由 `apiBatch()`（admin-core.js）自動續送，MCP 由呼叫端把未處理的再送一次。
- page-shell.js：`routes` 導覽設定、PWA manifest 與 escapeHtml；layout.js：導航、頁尾、通用 HTML shell；page-router.js：頁面及資源 URL 分派。
- admin-core.js：後台共用登入畫面、session、通知、API helper、導覽（`adminTabs()` 依原權限過濾，第四欄為選單分類；`adminMenu()` 將入口分為隊務行政、訓練與排船、活動與財務、設定與工具，空分類不顯示、點開功能選單即可直接選擇）；admin-router.js：各功能畫面與 submit/click 分派、共用 input/change 事件及初始化。新增管理功能應將業務操作寫在模組 admin-actions.js，再於共用路由註冊。
- 導覽依登入身分顯示：`routes` 每筆的 `viewer` 為最低身分（guest／member／staff），頁首、個人選單與首頁卡片共用。登入後頁首只顯示有 `bar: true` 的入口（隊員專區、幹部後台），其餘在頭像的個人選單（`accountMenu()`）；`viewerAttribute()` 產生 `data-viewer` 與 `hidden`，頁面內登入或登出時由 navigation.js 依 `rp:viewer` 切換；個人選單的開合與登出也在此檔。只影響顯示，**不是權限控制**。
- 頁首鈴鐺由伺服器確認登入後直接顯示；navigation.js 以通知 API 的登入代號在 sessionStorage 接回同一次登入的暱稱、頭像與未讀數，背景更新，登出或換帳號清除。header-prepaint.js 是首次繪製前套用相同快取的小型行內腳本，CSP 只允許其建置雜湊；navigation.js 接手已載入的照片。page-transition.css 僅登入且非受限功能頁啟用跨頁轉場，無支援或減少動態效果的裝置維持正常整頁導覽。
- navigation.js、site.css：全站導覽及樣式；由伺服器判斷登入的頁面（/routes、/breakfast、/feedback）訪客版要在 `<main>` 加 `data-login-needed`，從 LINE 等外部連結進來、其實已登入的人才會自動重新載入；dispatch-helpers.js：排船與隊員共用驗證。
- places.js、admin-place.js：幹部按頁首切換鈕在隊員專區與後台之間來回時，兩邊各自回到原本的頁面、子畫面（點名、名單、排船場次）與捲動位置（阿水 2026/12/28）。
  - 只有按那兩顆切換鈕才接回；直接打開的網址、通知連結照網址走。按目前這一邊就回這一邊的首頁。
  - 頁首不跟著捲動，按切換鈕前一定會先捲回最上面，所以記的是「上去之前停留的位置」，不是離開當下的 `scrollY`。
  - 跨區位置只存 `sessionStorage`（`rp-places`），登出、變成訪客就清；後台另外比對帳號。那一筆不在或沒有權限時回該功能第一層或首頁。後台新增「點進去看一筆」的畫面時，在 `adminPlace()`、`openAdminPlace()` 各加一行。表單填到一半的內容不記。
  - 後台訓練（賽季、意願、出席、統計）、活動、繳費、賽事名單及貼標籤頁的內頁使用原生 History API；手機／瀏覽器返回及前進會復原對應畫面與捲動位置。網站內的返回按鈕沿用同一筆歷史（沒有父層紀錄才回列表），篩選、分頁、儲存、收合不新增歷史。新內頁在 `adminChildActions` 登記進出動作；排船工作台維持自身的草稿與導覽機制。
- new-password.js：設定新密碼時的「再輸入一次」與「顯示密碼」，註冊、修改密碼、LINE 重設（modules/members/client.js）與後台修改密碼（admin-core.js）共用。只在前端比對，第二格沒有 `name`，不會送到伺服器；一般登入與超管設定初始密碼不用。
- venue-field.js：練習地點欄位 `venueField()`，訓練的新增練習日與批次修改、排船的場次、建立船次與匯入預覽共用。常用地點 `practiceVenues` 保留原文值；選項與隊員頁面使用 `practiceVenueLabel()` 顯示固定五語名稱（共用 i18n 客戶端，不呼叫 AI）；選「其他」才出現輸入框。不預先選好；舊資料與匯入內容不在常用地點內時選「其他」並原樣帶出，不改名也不清空。可以不填的欄位才有「不填」。
- scripts/source-manifest.json 決定組裝順序，同一 bundle 共用作用域，不直接在 dist 改程式。公開 URL 不變。 publicAssets 列出允許長期快取的公開 JS/CSS，build 依實際內容產生雜湊；HTML 自動帶上版本，版本相符才 immutable，受限資源、HTML、API 與 Service Worker 維持不快取。
- 共用改動影響多項功能，至少 npm run build && npm run validate，並依影響範圍執行既有測試。
- i18n.js、i18n-core.js、i18n-client.js：多語系；用法與維護見 [docs/i18n.md](../docs/i18n.md)。語系選單在 layout.js 的 `languageMenu()`、`languageLinks()`。

## 前端刻意這樣做的

不是漏掉，也不是還沒做。要改先看原因；只影響單一功能的寫在該模組 README。

| 做法 | 原因 |
|---|---|
| 後台操作結果在畫面外時用浮動提示（`message()` → `adminToast()`），**不要改成捲到結果位置** | 2026/12/27 改成捲動後，點名每點一人就被帶回最上面。`npm run test:site` 會擋 |
| 打開單一活動、賽事、賽季、練習日時從頂端看起；返回時回原清單位置（無歷史則從頂端看起） | 從長清單點進去時會停在原本的位置，看不到標題。在名單裡登記、儲存不放進這份清單 |
| 名單先顯示狀態與常用操作，其他收進「展開」 | 58 人的點名、17 人的賽事名單全部攤開要滑一萬多像素。新增欄位時放進收合區 |
| 後台清單用分隔線，細項收合箭頭置右；表單與獨立功能保留卡片 | 減少卡片套卡片的視覺負擔，維持至少 44px 的操作區。只有後台共用樣式生效，不影響隊員前台及排船專用工作台 |
| 收合標題寫出缺什麼；缺的那一段自動展開，不標「選填」 | 必填欄位藏在「選填」裡，隊員找不到 |
| 不在樣式裡寫深色（`prefers-color-scheme` 或另一套顏色） | 深色由建置時自動算出，手寫會打架，見下方「深色模式」 |
| Service Worker 不快取、不能離線看 | 部署後立即用新版，見 [service-worker.js](../modules/notifications/service-worker.js) |

## 深色模式

阿水 2026/12/28 要做的。預設依系統設定；登入後在個人選單選「跟隨系統／開／關」，訪客用頁首右邊的月亮／太陽按鈕（`themeToggle()`，navigation.js 當場切換）。列印一律淺色。

- `theme.js`：選擇記在 Cookie `rp_theme`（`/theme?to=`），`withDarkStyles()` 在每個樣式連結後面加上 `/dark/<檔名>`，由 `media` 決定套不套用。個人選單與訪客按鈕均由 navigation.js 即時切換，不重新載入；無 JavaScript 時才走連結回原頁。
- `scripts/dark-css.cjs`：建置時從原本的樣式算出深色版，只輸出顏色。**平常照樣寫淺色就好，新顏色會自動有深色。** 鮮豔的底色（黃色按鈕、標籤）與本來就深的底色不變，同一條規則裡的文字也不變。
- 算出來不好看時，在 `dark-fixes.css` 補幾行，選擇器前面要有 `html:root`。常見的是黃底維持黃色，但裡面的字在別條規則，被換成淺色。
- 每份樣式（`site.css` 與 match、breakfast、routes、feedback、notices）建置時都會各自產生深色版，新增樣式檔也會。
- 頁面最前面有 `color-scheme`，樣式還沒載入時就用對的底色，切換頁面不會閃白。頁首兩種模式同色，手機狀態列的 `theme-color` 不用換。
- 插圖、照片、隊徽、截圖與 SVG 的 `fill`、`stroke` 不換。進站畫面例外，另有一張夜景 `web/brand/landing-night.svg`；改 `landing.svg` 的龍舟或人物時要一起改。改完樣式，淺色與深色都要看一次。

## 後台清單 UI/UX

- 可持續累積的清單預設每頁 10 筆；依狀態分組時各組獨立分頁，總數不因分頁改變。當前／進行中區塊優先展開，其餘及個別資料的詳細內容預設收合；短小固定清單不強制分頁。
- 摘要只保留識別與操作需要的資訊，盡量合併在一至兩行，自然換行；不重複顯示所在區塊已表達的身分或類別。幹部用職稱及暱稱（姓名），一般隊員直接用暱稱（姓名）；登入帳號、權限等細節展開再看，例外狀態保留。沿用現有折疊、分頁及樣式，兼顧手機與桌面、五語、深淺色，不能因收合而失去管理功能。
