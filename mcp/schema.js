const mcpObject = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const mcpString = (maxLength = 150, description) => ({ type: 'string', maxLength, ...(description ? { description } : {}) });
const mcpEnum = (...values) => ({ type: 'string', enum: values });
const mcpInt = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
const mcpBool = { type: 'boolean' };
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
  { name: 'member_manage', description: '批次新增或更新隊員主檔。更新使用 id、version；名稱重複會列候選，勿自行合併。' + mcpRules,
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
  { name: 'race_query', description: '站主私人查詢賽事及報名名單：races 列賽事，entries 須提供 race_id；可按隊員 ID、編號、綽號搜尋，回傳組別、版本、缺件項目及有無照片，不含賽務個資值或附件。先以 site_query members 找隊員 ID。',
    inputSchema: mcpObject({ section:mcpEnum('races','entries'), race_id:mcpId, q:mcpString(120),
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

