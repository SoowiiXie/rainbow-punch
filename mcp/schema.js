const mcpServerVersion = '1.6.1'; // MCP 功能版本，獨立於網站版號及協定日期。
const mcpObject = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const mcpString = (maxLength = 150, description) => ({ type: 'string', maxLength, ...(description ? { description } : {}) });
const mcpEnum = (...values) => ({ type: 'string', enum: values });
const mcpInt = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
const mcpBool = { type: 'boolean' };
const mcpTranslate = { type: 'boolean', description: '預設 true：儲存名稱／標題與內文後自動翻成英日泰韓。含隊員個資（姓名名單、電話、欠費、請假等）必須帶 false；不需另呼叫 translation_manage。' };
const mcpNullable = maxLength => ({ type: ['string', 'null'], maxLength });
const mcpWeight = { type: ['number', 'null'], minimum: 0, maximum: 500 };
const mcpId = mcpString(60);
const mcpDate = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const mcpVersion = mcpInt(1, Number.MAX_SAFE_INTEGER);
const mcpLimit = mcpInt(1, 100);
const mcpItems = (items, maxItems = 30) => ({ type: 'array', items, minItems: 1, maxItems });
const mcpDates = { from: mcpDate, to: mcpDate };
const mcpFilter = { id: mcpId, name: mcpString(), status: mcpEnum('active', 'inactive', 'visible', 'hidden', 'published', 'draft'), limit: mcpLimit, offset: mcpInt(0, 100000) };
const mcpPractice = { date: mcpDate, venue: mcpString(100), starts: mcpString(5), ends: mcpString(5), notes: mcpString(1200) };
const mcpMember = { id: mcpId, version: mcpVersion, name: mcpString(100), nickname: mcpString(100),
  weight: mcpWeight, preference: mcpEnum('', 'L', 'R', 'both', 'L>R', 'R>L'), active: mcpBool, notes: mcpString(1200),
  line_contact_id: mcpString(100, '選填，只能填寫，查詢時不會回傳。'), instagram_account: mcpString(100, '選填，只能填寫，查詢時不會回傳。') };
const mcpSeat = mcpObject({ row: mcpInt(1, 30), side: mcpEnum('L', 'R'), name: mcpString(100), memberId: { type: ['string','null'], maxLength: 100 },
  weight: mcpWeight, preference: mcpMember.preference, other: mcpBool, notes: mcpString(300) }, ['row','side','name']);
const mcpMemberLink = { type: ['string','null'], maxLength: 100, description: '對應的隊員主檔 id；null 表示只有文字姓名。' };
const mcpBoat = { name: mcpString(100), rows: mcpInt(1,30), kind: mcpString(100), training: mcpString(100), coach: mcpString(100), coachId: mcpMemberLink,
  gatherAt: mcpString(5, '集合時間 HH:MM，可空白。'), warmupAt: mcpString(5, '暖身時間 HH:MM，可空白，不早於集合時間。'), warmup: mcpString(100, '帶暖身的人。'), helm: mcpString(100), helmId: mcpMemberLink, helmWeight: mcpWeight, helmPreference: mcpMember.preference, notes: mcpString(1200), practiceId: mcpId, practice: mcpObject(mcpPractice), seats: { type: 'array', items: mcpSeat, maxItems: 60 } };
const mcpPlanBoat = mcpObject({ id:mcpId, version:mcpVersion,
  ...Object.fromEntries(Object.entries(mcpBoat).filter(([key])=>!['practice','practiceId'].includes(key))) });
const mcpContent = { title: mcpString(120), body: mcpString(3000), category: mcpString(40, '公告分類名稱，須為後台啟用中的公告分類；不符時錯誤訊息會列出可用名稱。'), publish_date: mcpDate,
  end_date: { type: ['string','null'], maxLength: 10, description: '公告顯示到哪一天（YYYY-MM-DD，含當天），到期後標示已結束，隊員仍可在全部公告找到；null 代表不自動下架，新增未指定時相同。' },
  viewer_scope: mcpEnum('public','member','staff'), link_url: mcpString(1500), link_label: mcpString(60), pinned: mcpBool, visible: mcpBool, location: mcpString(100),
  name: mcpString(100), source_name: mcpString(100), source_code: mcpString(100), provider: mcpString(100),
  image_url: mcpString(1000), watch_url: mcpString(1000), backup_url: mcpString(1000), description: mcpString(3000),
  address: mcpString(200), phone: mcpString(100), offer: mcpString(3000), map: mcpString(1500), facebook: mcpString(1500), instagram: mcpString(1500),
  mode: mcpEnum('embed','image','link','pending'), sort_order: mcpInt(0,9999), active: mcpBool };
// 座位圖由網站畫好（mcpLineupChart）；還沒存檔的構想由 AI 照同樣格式畫。
const mcpChartNote = 'chart 是畫好的座位圖，第 1 排是船頭：給使用者看座位時，一定要放進程式碼區塊（```）並一字不改，前面的空格是用來對齊的；不要改成表格、另外排版或刪掉空格。';
const mcpLanguage = mcpEnum('en','ja','th','ko');
const mcpBatchNote = '批次結果請依 summary 與逐筆結果判斷，不把 HTTP 成功當成全部成功；只續送 unprocessed 的項目。';
const mcpRules = '只在站主明確要求管理彩虹重擊時使用。查詢與寫入分開；先查 ID 及最新版本，討論或提議不觸發寫入。可依明確要求批次執行。非公開名單與體重及登入資訊不得對外分享。';
// 阿水 2026/12/27 決定：證件與賽務個資不給 AI 是照個資告知，不是還沒做。要改須先問阿水、改個資告知，並請已註冊的人重新確認；tests/connect.mjs 會擋。
// 只管「網站交給 AI」這個方向；使用者自己拿表格給 AI 讀、再請它填進網站是可以的（阿水 2026/12/28）。
const mcpPrivacy = '證號、生日、電話、地址、緊急聯絡人、證件與選手證照片，隊上刻意不提供給 AI：個資告知已向隊員說明不會傳給 AI 公司，避免被保存或拿去訓練模型。使用者問到這些時，請說明是因為個資告知，不是網站做不到，並請他到網站看；賽務可在網站匯出報名資料。LINE ID 與 Instagram 也不回傳，請使用者到網站的隊員清單看。這只限制網站交給 AI 的內容，不限制使用者自己提供的：使用者拿表格、截圖或名單（例如財務的繳費表）請你讀懂再填進網站時，照常協助，用不到的欄位略過即可，不要以個資為由拒絕。';
// 跟著隊員與賽事的查詢結果一起回傳：AI 多半照結果回答，只寫在工具說明裡它不一定會講原因。
const mcpPrivacyNote = '沒有證號、生日、電話、地址、緊急聯絡人與證件照片：這是照隊上的個資告知刻意不給 AI，避免被 AI 公司保存或拿去訓練模型，不是做不到。使用者問到這些時，要把這個原因告訴他，並請他到網站看。LINE ID 與 Instagram 也沒有附，請到網站的隊員清單看。使用者自己拿表格或截圖請你填進網站，不在此限。';
// 阿水 2026/12/28 決定：標記送件（與改回未送件）不給 AI，是刻意的，不是還沒做。要改須先問阿水；tests/connect.mjs 會擋。
const mcpSubmissionNote = '標記送件（含改回未送件）刻意不提供給 AI，不是做不到：標記後，選擇「送件後清除」的隊員，證件與賽務資料會立刻永久刪除，改回未送件也救不回來；而且要先在網站下載並保存報名資料，AI 不能代為下載。使用者要標記時，把這個原因告訴他，請他到網站的賽事管理，先下載報名資料，再在同一頁標記。';

const siteMcpTools = [
  { name: 'site_query', description: '查詢網站資料，可分頁。overview 為 MCP 版本（mcp_version）、使用者本人的帳號與權限（me）、權限內待處理的事（todo）與各類筆數；calendar 為使用者本人的行事曆（全隊練習日，加上自己的意願、出席、活動、賽事與已公布的船；from、to 預設今天起 30 天；座位與集合時間用 my_query 的 boats），所有幹部都能用；members 找隊員 id、編號、體重與槳側，name 可填暱稱、姓名或編號，找不到時會附相近的與其他人的暱稱（照 hint 處理）；要對收款明細時用 names 一次帶入整份表上的姓名，LINE Pay 與銀行遮起來的「王*明」原樣帶入即可，不要逐筆查；notices 公告（有行政權限時含隱藏與排程中的；其他幹部只有網站上看得到的，ended 為已結束）；activities 隊員在網站上看得到的活動、採買與賽事報名，含報名截止時間、費用與使用者本人的報名狀態，不含草稿與名單（單筆帶 id 附說明、本人的採買明細與賽事缺件狀態；list_date、ended 可判斷是否已過）；weather 某天練習的天氣預報（date），有 unavailable 時把原因告訴使用者，不要自己猜天氣；practices 場次；boats 船次清單與版本，不含座位；lineups 含座位與重量，內容較長，請用日期或 id 縮小範圍；lineup_plan 為唯讀智慧排船試算（practiceId 或 practice、plan_boats；新船須 name、rows，可先指定 helmId、coachId 及固定 seats；既有船只帶 id、version，保留現有座位補空位）。預設只排已填參加的啟用隊員，include_maybe=true 另含尚未確定，member_ids 可明確指定人員覆蓋意願篩選，exclude_member_ids 排除；keep_tags=true 同標籤優先同船。避開同時段已排入的槳手與舵手，盡量平衡人數、槳側與已知重量，缺重量不亂估，無法排入的列出；unlinked 為未連結主檔的文字姓名，可能是外援，不自行連結。先顯示 chart，確認後才把 import_items 送 dispatch_import structured/save，不自行公布；snapshots 歷史公布內容（current_visible 才代表目前仍可見）；translations 某則公告或活動的譯文（kind、id；outdated 表示原文改過，隊員先看到中文，要重新翻譯才會更新）；cameras 河道監控的攝影機與觀看連結（有行政權限時含停用的）；settings 非秘密設定、全隊自動通知（mode、version、最近一次執行）、註冊連結到期日及 LINE 點名設定（lineAttendance：已啟用群組數 enabledGroupCount、識別末六碼 groupLabel、台灣時間 enabledAt；不是 Bot 加入的全部群組，也不含群名或完整 ID）；notice_categories 公告分類；marquee 幹部首頁跑馬燈；breakfast 抽早餐的店家名單；friendly_shops 友好店家、優惠、公開店家電話地址與社群、Google 地圖（所有幹部可查）；routes 全隊划船里程、各趟日期、船名、距離、時間與最快 500 公尺（from、to 為選填日期範圍，無座標，分頁只影響明細；本季和累計另列，範圍總距離依網站規則加總所有船各趟已上傳的路線）；tags 幹部自訂的隊員標籤（例如今年同一船的人）與名單，members 與 training_query 的 day 也會附上每個人的 tags，排船時可照標籤把同一船的人排在一起；標籤只給幹部看，不要告訴隊員。members 在有隊員管理權限時附 registered（是否已註冊帳號），status=unregistered 只列還沒註冊的人。members 可用 tag_id 篩標籤（從 tags 取得 id，含封存名單）；members 的 has_line、has_instagram、race_ready（僅賽務權限）只回傳有無／是否齊全，不回傳社群帳號或賽務個資；missing=line、instagram、social（任一社群缺少）、race_data（需要賽務權限）篩缺少的人，completeness=true 回傳全隊啟用中隊員的缺件人數，不受分頁影響。notices 的 state 為 active 顯示中、scheduled 排程、ended 已結束、hidden 隱藏；status 可依此篩選，visible 仍指啟用。船次 status 可選 published（隊員看得到快照）、draft（未有快照）、hidden（只保存快照）、unpublished（draft 或 hidden）；publication_state 另區分已公布後修改的 changed，隊員看到的還是舊內容。status=published 或 view=published 回傳實際可見快照（日期、船名、座位同一版本）；預設其他查詢與 view=draft 回傳編輯中的草稿。content_view 標明來源；version、practiceVersion 始終為最新草稿寫入守衛，修改前先查 view=draft，不把快照送回覆蓋；cancelled 表示當天練習已取消。時間皆為台灣時間；只有 updated_at 是 UTC，更新公告時原樣帶回。' + mcpChartNote + mcpPrivacy,
    inputSchema: mcpObject({ section: mcpEnum('overview','calendar','notices','cameras','settings','members','practices','boats','lineups','lineup_plan','snapshots','translations','notice_categories','marquee','breakfast','friendly_shops','tags','activities','weather','routes'), date: mcpDate, names: mcpItems(mcpString(60), 300), ...mcpFilter, status: mcpEnum(...mcpFilter.status.enum, 'registered', 'unregistered', 'scheduled', 'ended', 'unpublished'), missing: mcpEnum('line','instagram','social','race_data'), completeness: mcpBool, tag_id: mcpId, view: mcpEnum('published','draft'), ...mcpDates, practiceId: mcpId, practice: mcpObject(mcpPractice), plan_boats: mcpItems(mcpPlanBoat,40), member_ids: mcpItems(mcpString(160),300), exclude_member_ids: mcpItems(mcpString(160),300), include_maybe: mcpBool, keep_tags: mcpBool, boatId: mcpId, kind: mcpEnum('notice','activity') }, ['section']), annotations: { readOnlyHint: true } },
  { name: 'my_query', description: '查詢使用者本人的資料，全體幹部可用，不能查別人。boats 本人已公布的船：座位（my_position，coach 教練、helm 舵手、L1 為左 1）、集合與熱身時間、同船的人；attendance 本人出席率與每次紀錄，預設本季（live 含之後已填參加的，stats 只算已確認的）；fees 本人的收費項目、繳了沒、還差多少；races 本人報名的賽事與還缺哪些資料；reminders 本人待辦（沒填的練習意願、未繳、賽事缺件）；mileage 本人划船里程（本季、累計、選填 from、to 查期間；未完成出席先算，與網站相同，不查他人）；notifications 本人收到的通知，新的在前，next 帶入 before 看更早的，查詢不會標為已讀。' + mcpChartNote,
    inputSchema: mcpObject({ section: mcpEnum('boats','attendance','fees','races','reminders','notifications','mileage'), season_id: mcpId, ...mcpDates, before: mcpInt(1, Number.MAX_SAFE_INTEGER) }, ['section']), annotations: { readOnlyHint: true } },
  { name: 'my_manage', description: '使用者本人的練習意願與活動報名，全體幹部可用，只能改自己的。set_practice 填寫練習意願（dates 可一次多天，response 為 yes 參加、maybe 不確定、no 不參加、none 清除，note 選填），過了截止時間就不能改；填參加可能會增加練習費。set_activity 報名或取消活動、賽事、採買（activity_id，registration 為 joined 或 declined）：收費活動須帶 fee_option_id 與 fee_amount，採買帶 lines 與合計 fee_amount，先把金額告訴使用者，同意後才送出；賽事資料沒填齊會報不了名，請本人到網站填。活動與方案先用 site_query 的 activities 帶 id 查。' + mcpRules,
    inputSchema: mcpObject({ action: mcpEnum('set_practice','set_activity'), dates: mcpItems(mcpDate, 100), response: mcpEnum('yes','maybe','no','none'), note: mcpString(200),
      activity_id: mcpId, registration: mcpEnum('joined','declined'), fee_option_id: mcpId, fee_amount: mcpInt(0, Number.MAX_SAFE_INTEGER),
      lines: mcpItems(mcpObject({ item_id: mcpId, size_id: { type: ['string','null'], maxLength: 60 }, quantity: mcpInt(1, 1000) }, ['item_id','size_id','quantity']), 100) }, ['action']), annotations: { destructiveHint: true } },
  { name: 'feedback_query', description: '查詢隊員寫給幹部的意見信箱，限有意見信箱權限的人。預設只列未處理的，status=all 看全部；每頁 30 則，page 翻頁。nickname 為 null 是匿名，系統沒有記錄是誰寫的，查不到；不要推測作者，也不要用其他資料比對。',
    inputSchema: mcpObject({ status: mcpEnum('open','all'), page: mcpInt(1, 10000) }), annotations: { readOnlyHint: true } },
  { name: 'feedback_manage', description: '把意見標記為已處理（handled=true）或改回未處理（false），id 由 feedback_query 取得，可一次多則。不能回覆、修改或刪除意見。' + mcpRules,
    inputSchema: mcpObject({ ids: mcpItems(mcpId, 30), handled: mcpBool }, ['ids','handled']), annotations: { destructiveHint: false } },
  { name: 'content_manage', description: '新增或更新公告（新增未指定 visible 時先隱藏；要顯示明確帶 visible=true 與 notify）、公告分類（notice_category）或攝影機，或刪除公告。友好店家（kind=friendly_shop，限行政管理）：create、update、delete；fields 為 name（新增必填）、address、phone、description、offer、map（空白依店名地址產生 Google 地圖）、facebook、instagram；更新刪除用 site_query friendly_shops 查 id、version。這些是公開店家資料，不是隊員賽務個資。分類的 fields 為 name、sort_order、active，改名會一併更新使用中的公告，不能刪除、可停用；分類與攝影機更新帶 version。公告帶 updated_at 作為 expectedUpdatedAt；新增或修改原文預設自動翻譯四語，含隊員個資必須帶 translate=false。fields 只填要改的業務欄位。新增後顯示（visible=true）或修改公告時須帶 notify：true 會立刻通知看得到這則公告的人，須先問使用者；還沒顯示、發布日還沒到或已到期的不會通知。' + mcpRules,
    inputSchema: mcpObject({ kind: mcpEnum('notice','notice_category','camera','friendly_shop'), action: mcpEnum('create','update','delete'), id: mcpId, version: mcpVersion,
      expectedUpdatedAt: mcpString(32), fields: mcpObject(mcpContent), notify: mcpBool, translate: mcpTranslate }, ['kind','action']), annotations: { destructiveHint: true } },
  { name: 'shared_manage', description: '共用功能，全體幹部都能改。set_marquee 修改幹部首頁的跑馬燈：text 一行一則，整份取代，空字串為清空，只改一則時把其他則一起帶回。add_breakfast 新增抽早餐的店（fields 須有 name、address、map）；update_breakfast 修改（name 為目前的店名，fields 只填要改的，piers 可複選 sanjiaodu 三腳渡、bailing 百齡碼頭、dajia 大佳，空陣列只出現在全部）；remove_breakfast 刪除（name），刪掉要重新填，先跟使用者確認是哪一間。map 為 Google 地圖按分享複製的連結，請向使用者索取，不要自己猜或編造。目前內容用 site_query 的 marquee 與 breakfast 查。隊員標籤（只有幹部看得到）：add_tag 新增（fields 須有 name，可帶 color）；update_tag 改名、換色或封存（id、version、fields；active=false 為封存，過季就封存，不能刪除）；tag_members 貼上或拿掉（id、add、remove 為隊員 id 清單，只填要變動的人），先用 site_query 的 members 或 names 查 id，同名或找不到的先問使用者。目前的標籤用 site_query 的 tags 查。' + mcpRules,
    inputSchema: mcpObject({ action: mcpEnum('set_marquee','add_breakfast','update_breakfast','remove_breakfast','add_tag','update_tag','tag_members'), text: mcpString(500), name: mcpString(24), id: mcpId, version: mcpVersion, add: mcpItems(mcpString(160), 300), remove: mcpItems(mcpString(160), 300),
      fields: mcpObject({ name: mcpString(24), address: mcpString(40), map: mcpString(1000), opens_at: { type: ['string','null'], maxLength: 5, description: '幾點後才開 HH:MM，開得比較晚才填，null 為清空。' },
        closed_days: { type: 'array', items: mcpInt(0,6), maxItems: 6, description: '公休日，0 為週日～6 為週六，空陣列為沒有公休。' }, piers: { type: 'array', items: mcpEnum('sanjiaodu','bailing','dajia'), maxItems: 3 }, note: mcpString(60), color: mcpEnum(...memberTagColors), active: mcpBool }) }, ['action']), annotations: { destructiveHint: true } },
  { name: 'member_manage', description: '批次新增或更新隊員主檔。新增全體幹部都可以，不用註冊帳號也能排船、報活動與收費，填 nickname，可帶 name、weight、preference、line_contact_id、instagram_account；沒有隊員管理權限時不能帶 active、notes。更新使用 id、version，需要隊員管理權限；只有排船權限的人能改既有隊員的 nickname、weight、preference。remove=true 刪除誤建的隊員（只帶 id、version），已有帳號或任何紀錄的刪不掉，請改為停用。名稱重複會列候選，勿自行合併。既有隊員的姓名不能在這裡改，要到網站的賽務資料修改。' + mcpBatchNote + mcpRules,
    inputSchema: mcpObject({ items: mcpItems(mcpObject({ ...mcpMember, remove: mcpBool }), 60) }, ['items']), annotations: { destructiveHint: false } },
  { name: 'dispatch_manage', description: '批次儲存場次、船次及座位。copyBoat 需來源 id、version、fields.name 和目標場次；舵手體重及槳側使用 fields.helmWeight、fields.helmPreference；saveBoat 可用 seatChanges 指定排及側別增改座位，remove=true 代表移除該座。姓名不會自動對應隊員：回傳的 unlinked 列出未對應者與候選，須與站主確認後才填 memberId、coachId、helmId；未對應的人看不到自己的船。同一人不能排在重疊時段。排船前先用 site_query lineup_plan 產生唯讀座位試算，或 training_query 的 day 查誰會來、體重、槳側與已排入的船。在船與船之間換人時，把相關船次的 saveBoat 連續放在同一批：既有船次（沒有改船名與場次）會一起儲存，全部成功或全部不變，兩人對調也能一次完成。儲存後會回傳最新 version 與 practiceVersion，可直接用來 publish。publish/unpublish 只公布或收回已儲存的草稿，要改內容請先 saveBoat；需船次和場次 version，並須指定 notify：true 會立刻通知受影響的隊員，須先問使用者。publish 另須指定 visible：true 為公布給同船隊員，false 只保存快照、隊員看不到。跨船調整後，把相關船次放在同一批連續 publish。' + mcpChartNote + '排到一半、還沒儲存的，也照同樣格式畫給使用者看：放在程式碼區塊裡，每排一行寫「左邊的人 │ 排數 │ 右邊的人」，左邊用空格補齊讓直線與排數對齊（少一個中文字補一個全形空格），沒有人寫「空位」，最後寫舵手與左右重量；使用者用類似格式貼座位給你時（不用對齊），照左右與排數排入。' + mcpBatchNote + mcpRules,
    inputSchema: mcpObject({ items: mcpItems(mcpObject({ action: mcpEnum('savePractice','saveBoat','copyBoat','publish','unpublish','deleteDraft'),
      id: mcpId, version: mcpVersion, practiceVersion: mcpVersion, visible: mcpBool, notify: mcpBool, target: mcpEnum('boat','practice','member'),
      fields: mcpObject({ ...mcpPractice, ...mcpBoat }),
      seatChanges: mcpItems(mcpObject({ ...mcpSeat.properties, remove: mcpBool }, ['row','side']), 60),
    }, ['action'])) }, ['items']), annotations: { destructiveHint: true } },
  { name: 'dispatch_import', description: '以結構化船次、TSV 或已設定的 Google Sheets 預覽／匯入。預設 preview；save 只存草稿；只有站主明確要求才用 publish，並指定 visible（true 為公布給同船隊員）與 notify（true 會立刻通知受影響的隊員，須先問使用者）。姓名不自動對應隊員，見回傳的 unlinked。修改既有船次要提供 id 與 version。預覽會檢查時段重疊、既有與同批重複船次；有衝突的項目不儲存，其他項目仍可能成功。跨船互換請使用 dispatch_manage 的批次儲存。saved_not_published 表示草稿已存但公布失敗，不要重建，先查最新版本後單獨公布。' + mcpChartNote + mcpBatchNote + mcpRules,
    inputSchema: mcpObject({ source: mcpEnum('structured','tsv','sheets'), mode: mcpEnum('preview','save','publish'), visible: mcpBool, notify: mcpBool,
      year: mcpInt(1900,2200), tsv: mcpString(150000),
      sheet: mcpObject({ source:mcpString(300), sheetName:mcpString(90), cells:mcpString(30) }, ['source','sheetName','cells']),
      items: mcpItems(mcpObject({ ...mcpBoat, id: mcpId, version: mcpVersion }, ['name','rows','seats']), 40) }, ['source']), annotations: { destructiveHint: true } },
  { name: 'account_query', description: '查詢帳號識別碼、登入名稱、職位、角色、功能權限（permissions）、是否為單場賽務、連結的隊員、有沒有連結 LINE、啟用狀態、時間及版本；name 可用登入名稱、職位、隊員暱稱或編號搜尋；role=staff 只列幹部（含超管），permission 只列有該項權限的人；permission=training、status=active（含超管），再確認 lineLinked=true 與 mustChange=false，可辨識目前能用 LINE 在已啟用群組點名的帳號；from、to 為註冊日期，用來找新註冊的人（新的在前）。不含密碼。',
    inputSchema: mcpObject({ id: mcpId, name: mcpString(), status: mcpEnum('active','inactive'), role: mcpEnum('staff','super','admin','member'), permission: mcpEnum(...permissionCodes), ...mcpDates, limit: mcpLimit, offset: mcpInt(0,100000) }), annotations: { readOnlyHint: true } },
  { name: 'system_manage', description: '註冊連結與全隊自動通知，限超級管理員；目前狀態用 site_query 的 settings 查。create_registration_link 產生全隊共用的註冊連結（days 有效天數 1～30，預設 30）：同時間只有一條，已有有效的連結時，舊的會立刻失效、群組裡要重新貼，須先問使用者再帶 confirm=true。revoke_registration_link 停用連結，停用後沒註冊完的人都不能再用，同樣要先問再帶 confirm=true。create_claim_link 為已有隊員資料、還沒有帳號的人產生個人認領連結（member_id、days 預設 7，舊的會失效），請私下傳給本人；revoke_claim_link 撤銷。網址只在該次結果出現一次，之後查不到，請原樣交給使用者，並提醒不要公開張貼。set_notifications 設定自動通知（mode、version）：off 停用；test 只通知使用者本人，用來驗收；on 正式啟用，之後會自動發開放填寫與截止前提醒給隊員，須先問使用者。' + mcpRules,
    inputSchema: mcpObject({ action: mcpEnum('create_registration_link','revoke_registration_link','create_claim_link','revoke_claim_link','set_notifications'), days: mcpInt(1,30), member_id: mcpString(160), confirm: mcpBool,
      mode: mcpEnum('off','test','on'), version: mcpInt(0, Number.MAX_SAFE_INTEGER) }, ['action']), annotations: { destructiveHint: true } },
  // 權限名稱是多語訊息，載入時還不能轉成文字，用到時才組。
  { name: 'account_manage', get description() { return '新增、改登入名稱、改職位、啟用／停用、改角色、設定功能權限、重設密碼，以及帳號與隊員主檔、LINE 的連結。role：member 為一般隊員，卸任時用，須已連結隊員；super 為超級管理員，全部權限都有；admin 為一般幹部，只有 permissions 勾選的項目。permissions 只適用 admin，填完整清單、整份取代，要加一項時連原有的一起填，空陣列為全部取消：' + permissionCodes.map(code => code + ' ' + permissionNames[code]).join('、') + '。把隊員升為 admin 時要一起帶 permissions，沒帶就沒有任何權限；不確定要給哪幾項時先問使用者。改角色或移除權限會讓對方登出，改角色也會清掉單場賽務指派。link_member（member_id）把帳號連到隊員主檔，unlink_member 取消連錯的；unlink_line 解除登入用的 LINE（例如換手機），對方會登出，要用帳號密碼重新登入。更新／重設須先查 id、version；建立和重設可指定 password 或 generatePassword=true。只有隨機初始密碼可於該次結果取回一次，交接後須改密碼。' + mcpRules; },
    inputSchema: mcpObject({ action: mcpEnum('create','update','reset','link_member','unlink_member','unlink_line'), id: mcpId, version: mcpVersion, member_id: mcpString(160),
      username: mcpString(32), position: mcpString(60), role: mcpEnum('super','admin','member'), active: mcpBool,
      permissions: { type: 'array', items: mcpEnum(...permissionCodes), maxItems: permissionCodes.length },
      password: mcpString(128), generatePassword: mcpBool }, ['action']), annotations: { destructiveHint: true } },
  { name: 'race_query', description: '站主私人查詢賽事及報名名單：races 列賽事（activity_id 為已連結的活動，activity_status 為該活動狀態（null 未連結），officers 為單場賽務負責人），entries 須提供 race_id；可按隊員 ID、編號、綽號搜尋，回傳組別、版本、是否已送件、缺件項目及有無照片，status 可篩 submitted 已送件、unsubmitted 未送件、missing 有缺件；readiness（須提供 race_id）列出還沒報名且賽務資料沒填齊的隊員與缺哪些項目，沒填齊的人報不了名；member_races（member_id，限賽務權限）列出某位隊員報了哪些賽事、組別與缺件。previous_group 為取消後重新報名的人原本的組別。都不含賽務個資值或附件。' + mcpSubmissionNote + mcpPrivacy + '先以 site_query members 找隊員 ID。',
    inputSchema: mcpObject({ section:mcpEnum('races','entries','readiness','member_races'), race_id:mcpId, member_id:mcpString(160), q:mcpString(120), status:mcpEnum('submitted','unsubmitted','missing'),
      limit:mcpLimit, offset:mcpInt(0,100000) }, ['section']), annotations:{ readOnlyHint:true } },
  { name: 'race_manage', description: '站主明確要求時建立賽事（create_race，name）、改名稱或組別選項（update_race，race_id、version；已連結活動的改名會自動翻譯，含隊員個資須帶 translate=false）、加入隊員（add_member，race_id、member_id；一次多人用 add_members、member_ids；賽事有多種收費方案時另帶 fee_option_id，方案見 race_query races 的 fee）、移出名單（remove_member，race_id、entry_id、version）、設定組別（set_group，race_id、entry_id、version、group_name；null 清空）、指派單場賽務負責人（set_officers，race_id、account_ids；僅超級管理員，填完整名單、整份取代，空陣列為全部取消，對象須為啟用中的一般幹部，帳號用 account_query 查）。加入名單會立刻通知本人，賽事已公布成活動時，移出也會，須先告訴使用者。先查 ID 與最新版本。不提供個資、照片、補件連結或匯出。' + mcpSubmissionNote + mcpRules,
    inputSchema: mcpObject({ action:mcpEnum('create_race','update_race','add_member','add_members','remove_member','set_group','set_officers'),
      race_id:mcpId, member_id:mcpId, member_ids:mcpItems(mcpString(160),100), account_ids:{ type:'array', items:mcpId, maxItems:50 }, fee_option_id:mcpId, entry_id:mcpId, version:mcpVersion, name:mcpString(120),
      translate: mcpTranslate, groups:mcpItems(mcpString(80),50), group_name:{ type:['string','null'], maxLength:80 } }, ['action']), annotations:{ destructiveHint:true } },
  { name: 'fee_query', description: '查詢繳費。status 全體幹部可用：每個必繳項目還有誰沒繳、各差多少，q 可填隊員暱稱、編號或項目名稱。以下限財務：items 收費項目；methods 繳款方式；seasons 各賽季練習費率與總額，另帶 season_id、daily_rate、season_cap 時只試算改成這個費率的影響，不會儲存；entries 單一項目的名單，須指定 fee_id，可按編號、綽號、隊員 ID、狀態或方式篩選；回傳金額及有無證明，不回傳姓名、末五碼、其他說明、收款資訊及證明檔案。自願報名未繳不是欠款。source 為 activity 或 season 的項目由報名或練習意願自動計算，各人金額看 entries 或活動的收費方案，default_amount 為 null；review_reason 表示登記後應收有變動、待財務處理，status=review 可只列這些人並附上最近一次變動。',
    inputSchema:mcpObject({ section:mcpEnum('status','items','entries','methods','seasons'), fee_id:mcpId, q:mcpString(120),
      status:mcpEnum('paid','unpaid','mismatch','review'), method_id:mcpId, season_id:mcpId, daily_rate:mcpInt(0,Number.MAX_SAFE_INTEGER), season_cap:mcpInt(0,Number.MAX_SAFE_INTEGER), limit:mcpLimit, offset:mcpInt(0,100000) },['section']), annotations:{readOnlyHint:true} },
  { name: 'fee_manage', description: '站主明確要求時建立收費項目（create_item，name、default_amount），編輯（update_item，fee_id、version），批次加入隊員（add_members，fee_id、member_ids），移出未繳隊員（remove_member，fee_id、member_id、version），調整應繳金額（set_amount，fee_id、member_id、version、amount_override，null 還原預設），標示變動已處理（mark_reviewed，fee_id、member_id、version；只取消待處理標記，不改金額與繳款）。source 為 activity 或 season 的自動項目不能改名稱、金額或名單。先查最新 ID 與版本；不登記或撤銷付款、不開放收件、不改收款資料。' + mcpRules,
    inputSchema:mcpObject({ action:mcpEnum('create_item','update_item','add_members','remove_member','set_amount','mark_reviewed'),
      fee_id:mcpId, version:mcpVersion, name:mcpString(120), default_amount:mcpInt(0,Number.MAX_SAFE_INTEGER),
      fee_kind:mcpEnum('required','voluntary'), active:mcpBool, member_ids:mcpItems(mcpString(160),500),
      member_id:mcpString(160), amount_override:{type:['integer','null'],minimum:0,maximum:Number.MAX_SAFE_INTEGER} },['action']), annotations:{destructiveHint:true} },
  { name: 'training_query', description: '查詢練習：seasons 賽季；season 某賽季的練習日與每日意願人數；day 某日誰會來（date，預設列出已回覆的人，response 可篩 yes 參加、maybe 不確定、no 不參加、none 未填；有排船權限時附體重、槳側與當天已排入的船）；preparation 某日練習準備檢查（date）：意願人數、未填與尚未確定；有排船權限另附船次空位、教練舵手是否安排、unlinked 未連結主檔的文字姓名（可能是外援）、是否公布、已填參加但未排入／未公布給本人及已排入但未填參加的名單，僅供整理不修改；attendance 某日出席名單（含每筆 version、未在名單的 others）；stats 出席率（可指定賽季、日期或 member_id）；preview_days 新增練習日前試算賽季內的日期（season_id、weekdays 0 為週日、skip、add），列出每天的截止時間、是否已被使用，並排除補班日，確認後把日期交給 training_manage 的 add_days。day 的 extended_until 為個人延長填寫到何時，registered=false 為還沒註冊、無法自己填。時間皆為台灣時間。備註不回傳，只標示有沒有寫。',
    inputSchema: mcpObject({ section: mcpEnum('seasons','season','day','preparation','attendance','stats','preview_days'), season_id: mcpId, weekdays: mcpItems(mcpInt(0,6), 7), skip: mcpItems(mcpDate, 100), add: mcpItems(mcpDate, 100), date: mcpDate, response: mcpEnum('yes','maybe','no','none'), member_id: mcpString(160), ...mcpDates }, ['section']), annotations: { readOnlyHint: true } },
  { name: 'training_manage', description: '管理練習與出席。create_season／update_season（season_id、version）；set_season_status（status active 或 closed）；delete_season（還沒有練習日的賽季，version）；add_days（season_id、version、dates、venue）；update_days（dates、change：取消練習為 status=cancelled，恢復為 scheduled，也可改 venue、notes、mode auto／closed、deadline 與 opens 台灣時間，可先 preview，回傳 day_versions，確認後原樣送回以防其他人已修改）；delete_day（沒有任何資料的日子，version）；set_intention 幹部代填意願（member_id、response、version 取自 day 的隊員，none 為清除）；grant_extension 為個人延長填寫（expires_at）、revoke_extension 收回；mark_attendance 點名（items：no_show 未到、excused 請假、present 已到、substitute 臨時補位（只新增未在名單的人，不覆蓋既有出席狀態）、not_expected 不需出席、remove 移出誤加的補位、pending 恢復預設或預先加入應到名單；expected=true 可為未在名單的人預先登記請假；原為 not_expected 的人改成 present 時須明確指定 expected（true 應到、false 臨時出席）；只填 note 則保留原狀態，note 空字串清除；version 取自 attendance（未在名單為 0）；名單上的人預設有到，不用逐一登記）；finalize_attendance 完成當日出席（version 與 roster_key 取自 attendance 查詢；隔天中午也會自動完成）。notify 為 true 會立刻通知隊員，須先問使用者；新增練習日、啟用賽季或改開放、截止時間時選 false，之後的自動提醒也會關閉（可用 change.auto_notify 重新開啟），請一併告訴使用者。member_id 用 site_query 的 members 查。' + mcpRules,
    inputSchema: mcpObject({ action: mcpEnum('create_season','update_season','set_season_status','delete_season','add_days','update_days','delete_day','set_intention','grant_extension','revoke_extension','mark_attendance','finalize_attendance'),
      season_id: mcpId, version: mcpInt(0, Number.MAX_SAFE_INTEGER), name: mcpString(60), start_date: mcpDate, end_date: mcpDate, default_open_at: { type: ['string','null'], maxLength: 16, description: '開放填寫的台灣時間 YYYY-MM-DDTHH:MM，null 為立即開放。' }, notes: mcpString(1000),
      deadline_rule: { ...mcpObject({ mode: mcpEnum('weekly','days_before'), weekday: mcpInt(0,6), days: mcpInt(0,60), time: mcpString(5) }, ['mode','time']), description: '新賽季預設為練習前的週四 12:00（weekday 0 為週日）。' }, status: mcpEnum('active','closed'),
      dates: mcpItems(mcpDate, 400), day_versions: mcpItems(mcpObject({ date: mcpDate, version: mcpVersion }, ['date','version']), 400), date: mcpDate, venue: mcpString(100), notify: mcpBool, preview: mcpBool, confirm_finalized: { type: 'boolean', description: '取消已完成出席的日期時，須先向使用者確認再設為 true。' },
      change: mcpObject({ status: mcpEnum('scheduled','cancelled'), venue: mcpString(100), notes: mcpString(500), mode: mcpEnum('auto','closed'), deadline: mcpString(16, "台灣時間 YYYY-MM-DDTHH:MM，或 'rule' 套用賽季規則。"), opens: mcpString(16, "台灣時間 YYYY-MM-DDTHH:MM，或 'now'。"), auto_notify: mcpBool }),
      member_id: mcpString(160), response: mcpEnum('yes','maybe','no','none'), note: mcpString(200), expires_at: mcpString(16, '台灣時間 YYYY-MM-DDTHH:MM。'), roster_key: mcpString(20000),
      items: mcpItems(mcpObject({ member_id: mcpString(160), status: mcpEnum('pending','present','no_show','excused','substitute','not_expected','remove'), expected: mcpBool, note: mcpString(200), version: mcpInt(0, Number.MAX_SAFE_INTEGER) }, ['member_id']), 100) }, ['action']), annotations: { destructiveHint: true } },
  { name: 'activity_query', description: '查詢活動、採買與賽事報名。activities 列出可管理的活動與可連結的既有賽事 unlinked_races（需賽務權限）；categories 活動分類；activity 看單一活動的內容、收費與名單（activity_id，registration 可選 joined 參加、declined 不參加、none 未回覆，預設 joined；all 為全部，q 查隊員編號／暱稱，limit、offset 可分頁，不帶時回完整符合名單；total 為篩選後人數，counts 為整場名單、包括未回覆；active 是否啟用、by_staff 是否代填、updated_at 為最後更新時間（UTC，使用者看到台灣時間）；charged=false 為已報名、但設定收費前就報名所以還沒有應收，registered=false 為還沒註冊、無法自己報名）。除 updated_at 外，時間皆為台灣時間。',
    inputSchema: mcpObject({ section: mcpEnum('activities','activity','categories'), activity_id: mcpId, q: mcpString(120), status: mcpEnum('draft','published','cancelled'), registration: mcpEnum('joined','declined','none','all'), limit: mcpLimit, offset: mcpInt(0,100000) }, ['section']), annotations: { readOnlyHint: true } },
  { name: 'activity_manage', description: '管理活動。新增或修改原文預設自動翻譯四語，含隊員個資必須帶 translate=false。create 建立草稿（kind general 一般、race 賽事、order 採買；order 不填日期地點）；set_cover 上傳或更換活動封面（activity_id、version、cover_type、cover_base64；JPG／PNG，原始檔最多 255000 bytes，受 MCP 請求大小限制；cover_base64 須為實際檔案的標準 Base64，不含 data URL 前綴，不能憑圖片外觀猜造編碼；無法取得檔案位元組或太大時請使用者到網站上傳，不要重複嘗試；只可使用自己的或已授權的活動圖片，不用於證件、付款證明，結果 has_cover 確認是否有封面，不回傳圖片）；remove_cover 移除活動封面（activity_id、version，先確認）；update 只填要改的欄位（version；auto_notify 為是否自動發開放與截止提醒，不帶則維持原狀）；set_status 公布 published 或取消 cancelled（取消的可再公布）；delete_draft 刪除沒有人報名的草稿；set_fees 設定收費（fee_version，首次為 0；一般與賽事用 mode 與 options，採買用 products；改成 free 時未繳的應收會自動清掉）；charge 為設定收費前就報名的人建立應收；set_registration 代為報名或取消（member_id、version 取自名單，沒回覆過為 0；多個方案須帶 fee_option_id，採買須帶 lines 與合計 fee_amount；會通知本人）；create_category／update_category 活動分類（name、sort_order，更新另帶 category_id、version，active=false 停用；不能刪除）。隊員要等公布後才看得到。建立收費活動的順序：create → set_fees → 使用者確認內容 → set_status。notify 為 true 會立刻通知隊員，須先問使用者；公布時選 false，截止前的自動提醒也不會發，請一併告訴使用者。' + mcpRules,
    inputSchema: mcpObject({ action: mcpEnum('create','update','set_cover','remove_cover','set_status','delete_draft','set_fees','charge','set_registration','create_category','update_category'), activity_id: mcpId, category_id: mcpId, name: mcpString(40), sort_order: mcpInt(0,9999), active: mcpBool, auto_notify: mcpBool, translate: mcpTranslate, version: mcpInt(0, Number.MAX_SAFE_INTEGER), kind: mcpEnum('general','race','order'), title: mcpString(120), description: mcpString(3000),
      category: mcpString(40, '活動分類名稱，空字串為不分類；不符時錯誤訊息會列出可用名稱。'), venue: mcpString(200), start_date: mcpNullable(10), start_time: mcpNullable(5), end_date: mcpNullable(10), end_time: mcpNullable(5),
      registration_opens_at: mcpNullable(16), registration_closes_at: mcpNullable(16), modification_closes_at: mcpNullable(16), race_id: mcpId, status: mcpEnum('published','cancelled'), notify: mcpBool,
      cover_type: mcpEnum('image/jpeg','image/png'), cover_base64: mcpString(340000, '來源圖片實際位元組的標準 Base64（無 data URL 前綴，原始圖片最多 255000 bytes）；不得自行猜造編碼。'),
      fee_version: mcpInt(0, Number.MAX_SAFE_INTEGER), mode: mcpEnum('free','priced','pending'), options: mcpItems(mcpObject({ id: mcpId, name: mcpString(60), amount: mcpInt(0, Number.MAX_SAFE_INTEGER) }, ['name','amount']), 20),
      products: mcpItems(mcpObject({ id: mcpId, name: mcpString(60), amount: mcpInt(0, Number.MAX_SAFE_INTEGER), max: { type: ['integer','null'], minimum: 1 }, sold_out: mcpBool, sizes: { type: 'array', maxItems: 50, items: mcpObject({ id: mcpId, name: mcpString(30), sold_out: mcpBool }, ['name']) } }, ['name','amount']), 50),
      member_ids: mcpItems(mcpString(160), 500), fee_option_id: mcpId, member_id: mcpString(160), registration: mcpEnum('joined','declined'),
      lines: mcpItems(mcpObject({ item_id: mcpId, size_id: { type: ['string','null'], maxLength: 60 }, quantity: mcpInt(1, 1000) }, ['item_id','size_id','quantity']), 100), fee_amount: mcpInt(0, Number.MAX_SAFE_INTEGER) }, ['action']), annotations: { destructiveHint: true } },
  { name: 'translation_manage', description: '管理公告與活動的英、日、泰、韓譯文；中文原文不變，隊員切換語言時才看到譯文。先用 site_query 的 translations 查目前譯文、version 與 source_key。generate 由網站的翻譯服務產生缺少或過期的譯文（languages 可指定，regenerate=true 重做已有的），內容會送到翻譯服務，須先確認沒有隊員姓名、電話等個人資料再設 no_personal_data=true；save 存入修正過或你自己翻的譯文，日期、時間、金額、網址與分行要和原文一致；remove 移除，改回顯示原文。原文修改後譯文會失效，要重新產生。' + mcpRules,
    inputSchema: mcpObject({ action: mcpEnum('generate','save','remove'), kind: mcpEnum('notice','activity'), id: mcpId, languages: mcpItems(mcpLanguage, 4), regenerate: mcpBool, no_personal_data: mcpBool, source_key: mcpString(16),
      items: mcpItems(mcpObject({ language: mcpLanguage, version: mcpInt(0, Number.MAX_SAFE_INTEGER), title: mcpString(400), body: mcpString(12000) }, ['language','version']), 4) }, ['action','kind','id']), annotations: { destructiveHint: true } },
  { name: 'site_export', description: '查詢匯出範圍、下載單一完整業務 JSON，或按日期、操作類型、對象分頁查操作紀錄；actor 是操作者本人的帳號；actors 或 exclude_actors 可多選或排除帳號（空清單 include 不查任何人）；exclude_self=true 排除自己；category、categories 或 exclude_categories 依後台分類篩選；用 AI 操作時會另有一筆 ai.tool_used（target 為哪個 AI 與哪項工具），緊接著的紀錄就是那次操作的內容；detail 為改了什麼，names 把紀錄裡的編號對應成目前的名稱，查不到的可能已刪除。僅在站主明確要求完整匯出時取得私人備份。',
    inputSchema: mcpObject({ action: mcpEnum('scope','download','audit'), ...mcpDates, event: mcpString(100),
      target: mcpString(), actor: mcpString(), actors: { ...mcpItems(mcpString(), 300), minItems: 0 }, exclude_actors: { ...mcpItems(mcpString(), 300), minItems: 0 }, exclude_self: mcpBool,
      category: mcpEnum(...Object.keys(auditCategoryPrefixes)), categories: { ...mcpItems(mcpEnum(...Object.keys(auditCategoryPrefixes)), 12), minItems: 0 }, exclude_categories: { ...mcpItems(mcpEnum(...Object.keys(auditCategoryPrefixes)), 12), minItems: 0 }, limit: mcpLimit, offset: mcpInt(0,100000) }, ['action']), annotations: { readOnlyHint: true } },
];

// 錯誤要讓 AI 自己看得懂怎麼改：指出哪個參數、可用的選項或格式。
// 工具更新後，有些 AI 還拿著舊的欄位定義，會把清單、數字、真假值包成文字送來。意思明確時直接還原，其他照原樣交給檢查。
function mcpUnwrap(schema, value) {
  const types = [schema?.type].flat();
  if (typeof value === 'string' && !types.includes('string')) {
    let parsed;
    try { parsed = JSON.parse(value); } catch { return value; }
    const type = parsed === null ? 'null' : Array.isArray(parsed) ? 'array' : Number.isSafeInteger(parsed) && !types.includes('number') ? 'integer' : typeof parsed;
    if (types.includes(type)) value = parsed;
  }
  if (Array.isArray(value)) return schema?.items ? value.map(item => mcpUnwrap(schema.items, item)) : value;
  return value && typeof value === 'object' && schema?.properties
    ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, Object.hasOwn(schema.properties, key) ? mcpUnwrap(schema.properties[key], item) : item])) : value;
}

function validateMcpValue(schema, value, label = 'arguments') {
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  requireValue(types.includes(type) || (types.includes('integer') && Number.isSafeInteger(value)), 400, label + ' 型別不符，應為 ' + types.join(' 或 ') + '。');
  requireValue(!schema.enum || schema.enum.includes(value), 400, label + ' 選項不符，可用：' + schema.enum?.map(item => item === '' ? '空字串' : item).join('、') + '。');
  if (type === 'string') {
    requireValue(value.length <= (schema.maxLength ?? Infinity), 400, label + ' 太長，最多 ' + schema.maxLength + ' 字。');
    requireValue(!schema.pattern || new RegExp(schema.pattern).test(value), 400, label + ' 格式不符，日期請用 YYYY-MM-DD。');
  }
  if (type === 'number') {
    requireValue(Number.isFinite(value) && value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity), 400, label + ' 超出範圍，應介於 ' + (schema.minimum ?? '不限') + ' 到 ' + (schema.maximum ?? '不限') + '。');
  }
  if (type === 'object') {
    for (const key of schema.required ?? []) requireValue(Object.hasOwn(value, key), 400, label + ' 缺少 ' + key + '。');
    for (const [key, child] of Object.entries(value)) {
      requireValue(Object.hasOwn(schema.properties, key), 400, label + ' 含未支援欄位 ' + key.slice(0, 60) + '，可用：' + Object.keys(schema.properties).join('、') + '。');
      validateMcpValue(schema.properties[key], child, label + '.' + key);
    }
  }
  if (type === 'array') {
    requireValue(value.length >= (schema.minItems ?? 0) && value.length <= schema.maxItems, 400, label + ' 應有 ' + (schema.minItems ?? 0) + ' 到 ' + schema.maxItems + ' 筆。');
    value.forEach((entry, i) => validateMcpValue(schema.items, entry, label + '[' + i + ']'));
  }
}
