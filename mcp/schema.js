const mcpObject = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const mcpString = (maxLength = 150, description) => ({ type: 'string', maxLength, ...(description ? { description } : {}) });
const mcpEnum = (...values) => ({ type: 'string', enum: values });
const mcpInt = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
const mcpBool = { type: 'boolean' };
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
  weight: mcpWeight, preference: mcpEnum('', 'L', 'R', 'both', 'L>R', 'R>L'), active: mcpBool, notes: mcpString(1200) };
const mcpSeat = mcpObject({ row: mcpInt(1, 30), side: mcpEnum('L', 'R'), name: mcpString(100), memberId: { type: ['string','null'], maxLength: 100 },
  weight: mcpWeight, preference: mcpMember.preference, other: mcpBool, notes: mcpString(300) }, ['row','side','name']);
const mcpMemberLink = { type: ['string','null'], maxLength: 100, description: '對應的隊員主檔 id；null 表示只有文字姓名。' };
const mcpBoat = { name: mcpString(100), rows: mcpInt(1,30), kind: mcpString(100), training: mcpString(100), coach: mcpString(100), coachId: mcpMemberLink,
  gatherAt: mcpString(5, '集合時間 HH:MM，可空白。'), warmupAt: mcpString(5, '暖身時間 HH:MM，可空白，不早於集合時間。'), warmup: mcpString(100, '帶暖身的人。'), helm: mcpString(100), helmId: mcpMemberLink, helmWeight: mcpWeight, helmPreference: mcpMember.preference, notes: mcpString(1200), practiceId: mcpId, practice: mcpObject(mcpPractice), seats: { type: 'array', items: mcpSeat, maxItems: 60 } };
const mcpContent = { title: mcpString(120), body: mcpString(3000), category: mcpString(40, '公告分類名稱，須為後台啟用中的公告分類；不符時錯誤訊息會列出可用名稱。'), publish_date: mcpDate,
  end_date: { type: ['string','null'], maxLength: 10, description: '公告顯示到哪一天（YYYY-MM-DD，含當天），到期後標示已結束，隊員仍可在全部公告找到；null 代表不自動下架，新增未指定時相同。' },
  audience: mcpString(20), viewer_scope: mcpEnum('public','member','staff'), link_url: mcpString(1500), link_label: mcpString(60), pinned: mcpBool, visible: mcpBool, location: mcpString(100),
  name: mcpString(100), source_name: mcpString(100), source_code: mcpString(100), provider: mcpString(100),
  image_url: mcpString(1000), watch_url: mcpString(1000), backup_url: mcpString(1000), description: mcpString(600),
  mode: mcpEnum('embed','image','link','pending'), sort_order: mcpInt(0,9999), active: mcpBool };
const mcpRules = '只在站主明確要求管理彩虹重擊時使用。查詢與寫入分開；先查 ID 及最新版本，討論或提議不觸發寫入。可依明確要求批次執行。非公開名單與體重及登入資訊不得對外分享。';

const siteMcpTools = [
  { name: 'site_query', description: '查詢網站概要、公告、攝影機、非秘密設定、隊員、場次、船次、排船重量或歷史發布快照。回傳結果可分頁。',
    inputSchema: mcpObject({ section: mcpEnum('overview','notices','cameras','settings','members','practices','boats','lineups','snapshots'), ...mcpFilter, ...mcpDates, practiceId: mcpId, boatId: mcpId }, ['section']), annotations: { readOnlyHint: true } },
  { name: 'content_manage', description: '新增或更新公告／攝影機，或刪除公告。公告帶 updated_at 作為 expectedUpdatedAt；攝影機帶 version。fields 只填要改的業務欄位。' + mcpRules,
    inputSchema: mcpObject({ kind: mcpEnum('notice','camera'), action: mcpEnum('create','update','delete'), id: mcpId, version: mcpVersion,
      expectedUpdatedAt: mcpString(32), fields: mcpObject(mcpContent) }, ['kind','action']), annotations: { destructiveHint: true } },
  { name: 'member_manage', description: '批次新增或更新隊員主檔。更新使用 id、version；名稱重複會列候選，勿自行合併。既有隊員的姓名不能在這裡改，要到網站的賽務資料修改。' + mcpRules,
    inputSchema: mcpObject({ items: mcpItems(mcpObject(mcpMember), 60) }, ['items']), annotations: { destructiveHint: false } },
  { name: 'dispatch_manage', description: '批次儲存場次、船次及座位。copyBoat 需來源 id、version、fields.name 和目標場次；舵手體重及槳側使用 fields.helmWeight、fields.helmPreference；saveBoat 可用 seatChanges 指定排及側別增改座位，remove=true 代表移除該座。姓名不會自動對應隊員：回傳的 unlinked 列出未對應者與候選，須與站主確認後才填 memberId、coachId、helmId；未對應的人看不到自己的船。同一人不能排在重疊時段。publish/unpublish 需船次和場次 version；publish 須明確指定 visible：true 為公布給同船隊員並通知受影響的人，false 只保存快照、隊員看不到。跨船調整後，把相關船次放在同一批連續 publish。' + mcpRules,
    inputSchema: mcpObject({ items: mcpItems(mcpObject({ action: mcpEnum('savePractice','saveBoat','copyBoat','publish','unpublish','deleteDraft'),
      id: mcpId, version: mcpVersion, practiceVersion: mcpVersion, visible: mcpBool, target: mcpEnum('boat','practice','member'),
      fields: mcpObject({ ...mcpPractice, ...mcpBoat }),
      seatChanges: mcpItems(mcpObject({ ...mcpSeat.properties, remove: mcpBool }, ['row','side']), 60),
    }, ['action'])) }, ['items']), annotations: { destructiveHint: true } },
  { name: 'dispatch_import', description: '以結構化船次、TSV 或已設定的 Google Sheets 預覽／匯入。預設 preview；save 只存草稿；只有站主明確要求才用 publish，並指定 visible（true 為公布給同船隊員）。姓名不自動對應隊員，見回傳的 unlinked。修改既有船次要提供 id 與 version。' + mcpRules,
    inputSchema: mcpObject({ source: mcpEnum('structured','tsv','sheets'), mode: mcpEnum('preview','save','publish'), visible: mcpBool,
      year: mcpInt(1900,2200), tsv: mcpString(150000),
      sheet: mcpObject({ source:mcpString(300), sheetName:mcpString(90), cells:mcpString(30) }, ['source','sheetName','cells']),
      items: mcpItems(mcpObject({ ...mcpBoat, id: mcpId, version: mcpVersion }, ['name','rows','seats']), 40) }, ['source']), annotations: { destructiveHint: true } },
  { name: 'account_query', description: '查詢職位帳號識別碼、登入名稱、職位、角色、啟用狀態、時間及版本。一般查詢不含密碼。',
    inputSchema: mcpObject({ id: mcpId, name: mcpString(), status: mcpEnum('active','inactive'), limit: mcpLimit, offset: mcpInt(0,100000) }), annotations: { readOnlyHint: true } },
  { name: 'account_manage', description: '新增、改登入名稱、改職位、啟用／停用、改角色或重設密碼。更新／重設須先查 id、version；建立和重設可指定 password 或 generatePassword=true。只有隨機初始密碼可於該次結果取回一次，交接後須改密碼。' + mcpRules,
    inputSchema: mcpObject({ action: mcpEnum('create','update','reset'), id: mcpId, version: mcpVersion,
      username: mcpString(32), position: mcpString(60), role: mcpEnum('super','admin'), active: mcpBool,
      password: mcpString(128), generatePassword: mcpBool }, ['action']), annotations: { destructiveHint: true } },
  { name: 'race_query', description: '站主私人查詢賽事及報名名單：races 列賽事，entries 須提供 race_id；可按隊員 ID、編號、綽號搜尋，回傳組別、版本、是否已送件、缺件項目及有無照片，status 可篩 submitted 已送件、unsubmitted 未送件、missing 有缺件；readiness（須提供 race_id）列出還沒報名且賽務資料沒填齊的隊員與缺哪些項目，沒填齊的人報不了名。都不含賽務個資值或附件，也不能用 AI 標記送件。先以 site_query members 找隊員 ID。',
    inputSchema: mcpObject({ section:mcpEnum('races','entries','readiness'), race_id:mcpId, q:mcpString(120), status:mcpEnum('submitted','unsubmitted','missing'),
      limit:mcpLimit, offset:mcpInt(0,100000) }, ['section']), annotations:{ readOnlyHint:true } },
  { name: 'race_manage', description: '站主明確要求時建立賽事（create_race，name）、改名稱或組別選項（update_race，race_id、version）、加入單一隊員（add_member，race_id、member_id；賽事有多種收費方案時另帶 fee_option_id，方案見 race_query races 的 fee）、移出名單（remove_member，race_id、entry_id、version）、設定組別（set_group，race_id、entry_id、version、group_name；null 清空）。先查 ID 與最新版本。不提供個資、照片、補件連結、匯出或賽務授權寫入。' + mcpRules,
    inputSchema: mcpObject({ action:mcpEnum('create_race','update_race','add_member','remove_member','set_group'),
      race_id:mcpId, member_id:mcpId, fee_option_id:mcpId, entry_id:mcpId, version:mcpVersion, name:mcpString(120),
      groups:mcpItems(mcpString(80),50), group_name:{ type:['string','null'], maxLength:80 } }, ['action']), annotations:{ destructiveHint:true } },
  { name: 'fee_query', description: '站主私人查詢收費項目、名單和繳款方式。entries 須指定 fee_id，可按編號、綽號、隊員 ID、狀態或方式篩選；回傳金額及有無證明，不回傳姓名、末五碼、其他說明、收款資訊及證明檔案。自願報名未繳不是欠款。source 為 activity 或 season 的項目由報名或練習意願自動計算，review_reason 表示登記後應收有變動、待財務處理。',
    inputSchema:mcpObject({ section:mcpEnum('items','entries','methods'), fee_id:mcpId, q:mcpString(120),
      status:mcpEnum('paid','unpaid','mismatch'), method_id:mcpId, limit:mcpLimit, offset:mcpInt(0,100000) },['section']), annotations:{readOnlyHint:true} },
  { name: 'fee_manage', description: '站主明確要求時建立收費項目（create_item，name、default_amount），編輯（update_item，fee_id、version），批次加入隊員（add_members，fee_id、member_ids），移出未繳隊員（remove_member，fee_id、member_id、version），調整應繳金額（set_amount，fee_id、member_id、version、amount_override，null 還原預設）。source 為 activity 或 season 的自動項目不能改名稱、金額或名單。先查最新 ID 與版本；不登記或撤銷付款、不開放收件、不改收款資料。' + mcpRules,
    inputSchema:mcpObject({ action:mcpEnum('create_item','update_item','add_members','remove_member','set_amount'),
      fee_id:mcpId, version:mcpVersion, name:mcpString(120), default_amount:mcpInt(0,Number.MAX_SAFE_INTEGER),
      fee_kind:mcpEnum('required','voluntary'), active:mcpBool, member_ids:mcpItems(mcpString(160),500),
      member_id:mcpString(160), amount_override:{type:['integer','null'],minimum:0,maximum:Number.MAX_SAFE_INTEGER} },['action']), annotations:{destructiveHint:true} },
  { name: 'training_query', description: '查詢練習：seasons 賽季；season 某賽季的練習日與每日意願人數；day 某日誰會來（date，預設列出已回覆的人，response 可篩 yes 參加、maybe 不確定、no 不參加、none 未填）；attendance 某日出席名單；stats 出席率（可指定賽季、日期或 member_id）。時間皆為台灣時間。備註不回傳，只標示有沒有寫。',
    inputSchema: mcpObject({ section: mcpEnum('seasons','season','day','attendance','stats'), season_id: mcpId, date: mcpDate, response: mcpEnum('yes','maybe','no','none'), member_id: mcpString(160), ...mcpDates }, ['section']), annotations: { readOnlyHint: true } },
  { name: 'training_manage', description: '管理練習與出席。create_season／update_season（season_id、version）；set_season_status（status active 或 closed）；add_days（season_id、version、dates、venue）；update_days（dates、change：取消練習為 status=cancelled，恢復為 scheduled，也可改 venue、notes、mode auto／closed、deadline 與 opens 台灣時間，可先 preview）；delete_day（沒有任何資料的日子，version）；set_intention 幹部代填意願（member_id、response，none 為清除）；grant_extension 為個人延長填寫（expires_at）、revoke_extension 收回；mark_attendance 點名（items：no_show 未到、excused 請假、present 已到、substitute 臨時補位；名單上的人預設有到，不用逐一登記）；finalize_attendance 完成當日出席（version 與 roster_key 取自 attendance 查詢；隔天中午也會自動完成）。notify 為 true 會立刻通知隊員，須先問使用者；新增練習日、啟用賽季或改開放、截止時間時選 false，之後的自動提醒也會關閉（可用 change.auto_notify 重新開啟），請一併告訴使用者。member_id 用 site_query 的 members 查。' + mcpRules,
    inputSchema: mcpObject({ action: mcpEnum('create_season','update_season','set_season_status','add_days','update_days','delete_day','set_intention','grant_extension','revoke_extension','mark_attendance','finalize_attendance'),
      season_id: mcpId, version: mcpInt(0, Number.MAX_SAFE_INTEGER), name: mcpString(60), start_date: mcpDate, end_date: mcpDate, default_open_at: { type: ['string','null'], maxLength: 16, description: '開放填寫的台灣時間 YYYY-MM-DDTHH:MM，null 為立即開放。' }, notes: mcpString(1000),
      deadline_rule: { ...mcpObject({ mode: mcpEnum('weekly','days_before'), weekday: mcpInt(0,6), days: mcpInt(0,60), time: mcpString(5) }, ['mode','time']), description: '新賽季預設為練習前的週四 12:00（weekday 0 為週日）。' }, status: mcpEnum('active','closed'),
      dates: mcpItems(mcpDate, 40), date: mcpDate, venue: mcpString(100), notify: mcpBool, preview: mcpBool, confirm_finalized: { type: 'boolean', description: '取消已完成出席的日期時，須先向使用者確認再設為 true。' },
      change: mcpObject({ status: mcpEnum('scheduled','cancelled'), venue: mcpString(100), notes: mcpString(500), mode: mcpEnum('auto','closed'), deadline: mcpString(16, "台灣時間 YYYY-MM-DDTHH:MM，或 'rule' 套用賽季規則。"), opens: mcpString(16, "台灣時間 YYYY-MM-DDTHH:MM，或 'now'。"), auto_notify: mcpBool }),
      member_id: mcpString(160), response: mcpEnum('yes','maybe','no','none'), note: mcpString(200), expires_at: mcpString(16, '台灣時間 YYYY-MM-DDTHH:MM。'), roster_key: mcpString(20000),
      items: mcpItems(mcpObject({ member_id: mcpString(160), status: mcpEnum('present','no_show','excused','substitute'), note: mcpString(200) }, ['member_id','status']), 100) }, ['action']), annotations: { destructiveHint: true } },
  { name: 'activity_query', description: '查詢活動、採買與賽事報名。activities 列出可管理的活動；activity 看單一活動的內容、收費與名單（activity_id，registration 可選 joined 參加、declined 不參加、none 未回覆，預設 joined）。時間皆為台灣時間。',
    inputSchema: mcpObject({ section: mcpEnum('activities','activity'), activity_id: mcpId, q: mcpString(120), status: mcpEnum('draft','published','cancelled'), registration: mcpEnum('joined','declined','none'), limit: mcpLimit, offset: mcpInt(0,100000) }, ['section']), annotations: { readOnlyHint: true } },
  { name: 'activity_manage', description: '管理活動。create 建立草稿（kind general 一般、race 賽事、order 採買；order 不填日期地點）；update 只填要改的欄位（version）；set_status 公布 published 或取消 cancelled（取消的可再公布）；delete_draft 刪除沒有人報名的草稿；set_fees 設定收費（fee_version，首次為 0；一般與賽事用 mode 與 options，採買用 products；改成 free 時未繳的應收會自動清掉）；charge 為設定收費前就報名的人建立應收；set_registration 代為報名或取消（member_id、version 取自名單，沒回覆過為 0；多個方案須帶 fee_option_id，採買須帶 lines 與合計 fee_amount；會通知本人）。隊員要等公布後才看得到。建立收費活動的順序：create → set_fees → 使用者確認內容 → set_status。notify 為 true 會立刻通知隊員，須先問使用者；公布時選 false，截止前的自動提醒也不會發，請一併告訴使用者。' + mcpRules,
    inputSchema: mcpObject({ action: mcpEnum('create','update','set_status','delete_draft','set_fees','charge','set_registration'), activity_id: mcpId, version: mcpInt(0, Number.MAX_SAFE_INTEGER), kind: mcpEnum('general','race','order'), title: mcpString(120), description: mcpString(3000),
      category: mcpString(40, '活動分類名稱，空字串為不分類；不符時錯誤訊息會列出可用名稱。'), venue: mcpString(200), start_date: mcpNullable(10), start_time: mcpNullable(5), end_date: mcpNullable(10), end_time: mcpNullable(5),
      registration_opens_at: mcpNullable(16), registration_closes_at: mcpNullable(16), modification_closes_at: mcpNullable(16), race_id: mcpId, status: mcpEnum('published','cancelled'), notify: mcpBool,
      fee_version: mcpInt(0, Number.MAX_SAFE_INTEGER), mode: mcpEnum('free','priced','pending'), options: mcpItems(mcpObject({ id: mcpId, name: mcpString(60), amount: mcpInt(0, Number.MAX_SAFE_INTEGER) }, ['name','amount']), 20),
      products: mcpItems(mcpObject({ id: mcpId, name: mcpString(60), amount: mcpInt(0, Number.MAX_SAFE_INTEGER), max: { type: ['integer','null'], minimum: 1 }, sold_out: mcpBool, sizes: { type: 'array', maxItems: 50, items: mcpObject({ id: mcpId, name: mcpString(30), sold_out: mcpBool }, ['name']) } }, ['name','amount']), 50),
      member_ids: mcpItems(mcpString(160), 500), fee_option_id: mcpId, member_id: mcpString(160), registration: mcpEnum('joined','declined'),
      lines: mcpItems(mcpObject({ item_id: mcpId, size_id: { type: ['string','null'], maxLength: 60 }, quantity: mcpInt(1, 1000) }, ['item_id','size_id','quantity']), 100), fee_amount: mcpInt(0, Number.MAX_SAFE_INTEGER) }, ['action']), annotations: { destructiveHint: true } },
  { name: 'site_export', description: '查詢匯出範圍、下載單一完整業務 JSON，或按日期、操作類型、對象分頁查操作紀錄。僅在站主明確要求完整匯出時取得私人備份。',
    inputSchema: mcpObject({ action: mcpEnum('scope','download','audit'), ...mcpDates, event: mcpString(100),
      target: mcpString(), actor: mcpString(), limit: mcpLimit, offset: mcpInt(0,100000) }, ['action']), annotations: { readOnlyHint: true } },
];

function validateMcpValue(schema, value, label = 'arguments') {
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  requireValue(types.includes(type) || (types.includes('integer') && Number.isSafeInteger(value)), 400, label + ' 型別不符。');
  requireValue(!schema.enum || schema.enum.includes(value), 400, label + ' 選項不符。');
  if (type === 'string') {
    requireValue(value.length <= (schema.maxLength ?? Infinity) &&
      (!schema.pattern || new RegExp(schema.pattern).test(value)), 400, label + ' 格式或長度不符。');
  }
  if (type === 'number') {
    requireValue(Number.isFinite(value) && value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity), 400, label + ' 超出範圍。');
  }
  if (type === 'object') {
    for (const key of schema.required ?? []) requireValue(Object.hasOwn(value, key), 400, label + ' 缺少 ' + key + '。');
    for (const [key, child] of Object.entries(value)) {
      requireValue(Object.hasOwn(schema.properties, key), 400, label + ' 含未支援欄位。');
      validateMcpValue(schema.properties[key], child, label + '.' + key);
    }
  }
  if (type === 'array') {
    requireValue(value.length >= (schema.minItems ?? 0) && value.length <= schema.maxItems, 400, label + ' 長度不符。');
    value.forEach((entry, i) => validateMcpValue(schema.items, entry, label + '[' + i + ']'));
  }
}

