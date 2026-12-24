// 隊員首頁展示資料（2026/12/25 隊長 Demo）：在既有的合成隊員上，補一個賽季、六個活動、公告、出席與應收。用法見同目錄 README.md。
// 編號一律是保留區段內的 9xx，所以 cleanup 會一起清除，homeDemoClearSql() 可以只清除這一批。
// 只寫入業務資料；首頁的摘要、費用、出席率與日曆都由網站即時計算。直接寫 SQL，不經過 notify()，不會推播或傳 LINE。
const batch = 'ffff2026-0006-4000-80';
const id = (kind, n) => `'${batch}${kind}-${String(n).padStart(12, '0')}'`;
const all = kind => `GLOB '${batch}${kind}-*'`;
const demo = kind => `GLOB '${batch}${kind}-0000000009??'`;
const q = value => value === null || value === undefined ? 'NULL' : typeof value === 'number' ? value : "'" + String(value).replaceAll("'", "''") + "'";
const utc = (date, time) => new Date(date + 'T' + time + ':00+08:00').toISOString();
const venue = '【模擬】百齡碼頭'; // 名稱含「百齡」，首頁才能對應河道監控的天氣地點
// 主要展示帳號 001（一般隊員），備用 018（展示隊長）；兩人的意願、報名與出席相同。
export const demoImages = ['race-attachments/synthetic-demo-0.png', ...[1, 2, 3, 4, 5, 6].map(n => 'activity-covers/synthetic-demo-' + n + '.png')];

// 前六日已完成出席；之後可填意願，1/9、1/10 因隊遊停練。截止為練習前的週三 23:59。
const past = ['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13', '2026-12-19', '2026-12-20'];
const future = ['2026-12-26', '2026-12-27', '2027-01-02', '2027-01-03', '2027-01-09', '2027-01-10', '2027-01-16', '2027-01-17', '2027-01-23', '2027-01-24', '2027-01-30', '2027-01-31'];
const cancelled = ['2027-01-09', '2027-01-10'];
const closes = date => new Date(Date.parse(utc(date, '23:59')) - (new Date(date).getUTCDay() === 6 ? 3 : 4) * 86400000).toISOString();

// 編號、類型、名稱、說明、地點、開始、結束、報名截止、方案（null 為免費、[] 為待定）、報名者條件
const activities = [
  [901, 'general', '新年迎新茶會', '練習結束後的輕鬆聚會，認識新夥伴。合成展示資料，不是真實活動。', '【模擬】隊務教室', ['2027-01-02', '14:00'], [null, '17:00'], '2026-12-31', null, 'i IN (1,18) OR i BETWEEN 3 AND 40 AND i%3>0'],
  [902, 'general', '冬季聚餐', '賽季中的隊員聚餐。合成展示資料，不是真實活動。', '【模擬】餐廳', ['2027-01-08', '19:00'], [null, '21:30'], '2027-01-04', [['餐費', 600]], 'i IN (1,18) OR i BETWEEN 3 AND 45 AND i%4>0'],
  [903, 'general', '兩天一夜隊遊', '依房型選擇收費方案，報名後費用會自動出現在首頁。合成展示資料，不是真實活動。', '【模擬】湖畔營地', ['2027-01-09', '09:00'], ['2027-01-10', '16:00'], '2027-01-04', [['雙人房', 3000], ['四人房', 2400], ['僅白天', 800]], 'i BETWEEN 3 AND 36 AND i%5>1'],
  [904, 'general', '陸上體能工作坊', '核心與划槳動作練習，請穿運動服裝。合成展示資料，不是真實活動。', '【模擬】運動中心', ['2027-01-13', '19:30'], [null, '21:00'], '2027-01-11', [['場地費', 300]], 'i BETWEEN 3 AND 30 AND i%3=1'],
  [905, 'race', '春季龍舟錦標賽', '報名前會檢查參賽資料是否齊全。合成展示資料，不是真實賽事。', '【模擬】競賽水域', ['2027-03-20', '08:00'], [null, '17:00'], '2027-01-31', [['報名費', 500]], 'i BETWEEN 13 AND 40 AND i%5 IN (1,3,4)'],
  [906, 'race', '端午盃龍舟賽', '費用待主辦單位公布後再通知。合成展示資料，不是真實賽事。', '【模擬】競賽水域', ['2027-06-09', '08:00'], [null, '17:00'], '2027-03-31', [], 'i BETWEEN 13 AND 34 AND i%5 IN (3,4)'],
];
// 901 預先翻譯，903 留到現場翻譯。
const notices = [
  [901, 1, '練習通知', '元旦連假練習提醒', '1/2（六）早上 6:45 在百齡碼頭集合熱身，7:00 準時下水，8:30 上岸。\n請自備飲用水、毛巾與替換衣物；天氣較冷，請穿著保暖。\n尚未填寫練習意願的隊員，請在 12/30（三）23:59 前完成。'],
  [902, 0, '練習通知', '1/9、1/10 停練公告', '1/9（六）與 1/10（日）適逢兩天一夜隊遊，練習暫停兩天，1/16（六）恢復。'],
  [903, 0, '練習通知', '1/16 課程異動', '1/16（六）7:00 的水上訓練改為陸上體能課程，8:30 結束，集合地點不變。請穿著運動鞋並攜帶瑜伽墊。'],
  [904, 0, '隊務公告', '練習費繳費提醒', '本季練習費依填寫「參加」的日數計算，每次 200 元，累計上限 1,000 元。這是展示用的暫定規則，請到「我的繳費」查看金額。'],
];
const personal = [ // 類型、標題、內容、網址、已讀
  ['practice.signup_opened', '練習意願開放填寫', '「冬季展示賽季」已開放，請填寫練習意願。', '/training', 1],
  ['fee.registered', '繳費登記已完成', '「冬季聚餐」。這是登記紀錄，不代表財務已核對入帳。', '/fees', 1],
  ['activity.published', '新活動開放報名', '「兩天一夜隊遊」 1/9（六）09:00，1/4（一）23:59 報名截止。', '/activities?id=' + id('13', 903).slice(1, -1), 0],
  ['practice.cancelled', '練習取消', '1/9（六）、1/10（日）停練，1/16（六）恢復。', '/training', 0],
  ['dispatch.published', '船次已公布', '12/26（六） 07:00–08:30「模擬甲船」已公布，請查看座位。', '/dispatch?date=2026-12-26', 0],
];

// sizes：demoImages 各檔案的位元組數，須與實際上傳的檔案相同。
export function homeDemoSql({ sizes, now = new Date().toISOString() }) {
  if (sizes?.length !== demoImages.length || !sizes.every(size => Number.isInteger(size) && size > 0)) throw new Error('需要展示圖片的檔案大小。');
  const t = q(now), S = id('10', 901);
  const rows = (table, columns, list) => `INSERT INTO ${table} (${columns}) VALUES ${list.map(row => '(' + row.join(',') + ')').join(',')} ON CONFLICT DO NOTHING;`;
  // 只對應合成隊員：i 為編號，acc 為帳號。
  const members = `(SELECT m.id,m.nickname,m.weight,CAST(substr(m.id,-12) AS INTEGER) AS i,(SELECT a.id FROM accounts a WHERE a.member_id=m.id) AS acc FROM dispatch_members m WHERE m.id ${all('01')} AND m.active=1)`;
  const days = `(SELECT id,CAST(substr(id,-3) AS INTEGER)-900 AS n FROM practice_days WHERE id ${demo('11')} AND status='scheduled')`;
  const other = "(SELECT id FROM fee_methods WHERE id='other')";
  const charge = (source, paid) => `INSERT INTO fee_entries (fee_id,member_id,amount_override,created_at,updated_at,paid_at,paid_amount,payment_method_id,payment_method_name,payment_note) SELECT fee_id,member_id,amount,${t},${t},CASE WHEN ${paid} THEN ${t} END,CASE WHEN ${paid} THEN amount END,CASE WHEN ${paid} THEN ${other} END,CASE WHEN ${paid} THEN '其他' END,CASE WHEN ${paid} THEN '合成登記，沒有證明檔' END FROM (${source}) WHERE amount>0 ON CONFLICT DO NOTHING;`;
  const number = "CAST(substr(g.member_id,-12) AS INTEGER) AS i";
  const priced = activities.filter(([, , , , , , , , plans]) => plans?.length);
  const option = (n, k) => id('14', 900 + (n - 900) * 10 + k);
  const pick = (n, plans, value) => plans?.length ? `CASE i%${plans.length} ${plans.map((plan, k) => `WHEN ${k} THEN ${value(plan, k)}`).join(' ')} END` : 'NULL';
  const seat = `json_object('gatherAt','06:40','warmupAt','06:45','warmup',(SELECT nickname FROM dispatch_members WHERE id=${id('01', 41)}),'coach',(SELECT nickname FROM dispatch_members WHERE id=${id('01', 41)}),'coachId',${id('01', 41)},'helm',(SELECT nickname FROM dispatch_members WHERE id=${id('01', 42)}),'helmId',${id('01', 42)},'helmWeight',(SELECT weight FROM dispatch_members WHERE id=${id('01', 42)}))`;
  const publish = n => [ // 與網站公布相同：建立新的快照，再把船指向它；舊快照保留。
    `INSERT INTO dispatch_publications (id,boat_id,created_at,visible,data) SELECT ${id('08', 900 + n)},b.id,${t},1,json_object('boat',json_patch(json_patch(b.details,json_object('id',b.id,'practiceId',b.practice_id,'version',b.version)),json_object('seats',json(b.seats))),'practice',json_object('id',p.id,'date',p.date,'venue',p.venue,'starts',p.starts,'ends',p.ends,'notes',p.notes)) FROM dispatch_boats b JOIN dispatch_practices p ON p.id=b.practice_id WHERE b.id=${id('07', n)} ON CONFLICT DO NOTHING;`,
    `UPDATE dispatch_boats SET snapshot_id=${id('08', 900 + n)},version=version+1 WHERE id=${id('07', n)} AND snapshot_id=${id('08', n)};`];

  return [
    rows('seasons', 'id,name,start_date,end_date,status,deadline_rule_json,notes,created_at,updated_at', [[S, "'【模擬】冬季展示賽季'", "'2026-12-05'", "'2027-01-31'", "'active'", `'{"mode":"weekly","weekday":3,"time":"23:59"}'`, "'合成展示資料'", t, t]]),
    rows('practice_days', 'id,season_id,practice_date,venue,notes,status,closes_at,created_at,updated_at', [...past, ...future].map((date, index) => [id('11', 901 + index), S, q(date), q(venue), cancelled.includes(date) ? "'【模擬】隊遊停練'" : "''", cancelled.includes(date) ? "'cancelled'" : "'scheduled'", q(closes(date)), t, t])),
    // 出席：001、018 六日到五日（12/13 請假）；其他人有少量未到與請假。
    `INSERT INTO practice_attendance (practice_day_id,member_id,expected,status,source,created_at,updated_at,updated_by_account_id) SELECT d.id,m.id,1,CASE WHEN m.i IN (1,18) THEN CASE d.n WHEN 4 THEN 'excused' ELSE 'present' END WHEN (m.i*7+d.n*3)%11=0 THEN 'no_show' WHEN (m.i*7+d.n*3)%11=5 THEN 'excused' ELSE 'present' END,'manual',${t},${t},(SELECT id FROM accounts WHERE id=${id('02', 21)}) FROM ${days} d JOIN ${members} m ON m.i<=42 WHERE d.n<=6 AND (SELECT attendance_version FROM practice_days WHERE id=d.id)=0 ON CONFLICT DO NOTHING;`,
    `UPDATE practice_days SET attendance_finalized_at=${t},attendance_finalized_by=(SELECT id FROM accounts WHERE id=${id('02', 21)}),attendance_version=1 WHERE id ${demo('11')} AND practice_date<='2026-12-20' AND attendance_version=0;`,
    // 意願：001、018 為參加、不參加、參加、尚未確定、（停練兩日）、參加，其餘未填，練習費因此是 3 次 600 元。002 全部未填。
    `INSERT INTO practice_intentions (practice_day_id,member_id,response,note,responded_at,updated_at,updated_by_account_id) SELECT day,member,r,'',${t},${t},acc FROM (SELECT d.id AS day,m.id AS member,m.acc,CASE WHEN m.i IN (1,18) THEN CASE d.n WHEN 7 THEN 'yes' WHEN 8 THEN 'no' WHEN 9 THEN 'yes' WHEN 10 THEN 'maybe' WHEN 13 THEN 'yes' END WHEN d.n=7 AND m.i<=42 THEN 'yes' ELSE CASE (m.i+d.n)%5 WHEN 1 THEN 'yes' WHEN 2 THEN 'yes' WHEN 3 THEN 'no' WHEN 4 THEN 'maybe' END END AS r FROM ${days} d JOIN ${members} m ON m.i<=80 AND m.i<>2 WHERE d.n>6) WHERE r IS NOT NULL ON CONFLICT DO NOTHING;`,
    // 001 的參賽資料補齊，可以現場完成賽事報名。
    `UPDATE member_profiles SET nationality=COALESCE(nationality,'TW'),sex=COALESCE(sex,'female'),updated_at=${t} WHERE member_id=${id('01', 1)} AND (nationality IS NULL OR sex IS NULL);`,
    rows('member_race_attachments', 'id,member_id,object_key,filename,content_type,size,uploaded_by,created_at,updated_at', [[`'${batch}15-000000000901'`, id('01', 1), q(demoImages[0]), "'synthetic-demo.png'", "'image/png'", sizes[0], "'synthetic'", t, t]]),
    // 船次：沿用 12/26 的甲、乙船與 1/2 草稿，改到有天氣資料的地點，甲船對應教練 041、舵手 042 後重新公布。
    `UPDATE dispatch_practices SET venue=${q(venue)},venue_key=${q(venue)},starts='07:00',ends='08:30',version=version+1 WHERE id IN (${id('06', 1)},${id('06', 2)}) AND venue='【模擬】碼頭';`,
    `UPDATE dispatch_boats SET details=json_patch(details,${seat}) WHERE id=${id('07', 1)} AND snapshot_id=${id('08', 1)};`,
    ...publish(1), ...publish(2),
    // 活動、賽事與收費方案
    rows('activity_categories', 'id,name,sort_order,created_at,updated_at', [[id('12', 901), "'【模擬】隊內活動'", 90, t, t], [id('12', 902), "'【模擬】龍舟賽事'", 91, t, t]]),
    rows('activities', 'id,kind,category_id,title,description,venue,start_date,start_time,end_date,end_time,cover_key,cover_type,cover_size,status,registration_closes_at,created_at,updated_at', activities.map(([n, kind, title, text, place, start, end, close]) => [id('13', n), q(kind), id('12', kind === 'race' ? 902 : 901), q('【模擬】' + title), q(text), q(place), q(start[0]), q(start[1]), q(end[0]), q(end[1]), q(demoImages[n - 900]), "'image/png'", sizes[n - 900], "'published'", q(utc(close, '23:59')), t, t])),
    rows('race_events', 'id,name,activity_id,created_at,updated_at', activities.filter(item => item[1] === 'race').map(([n, , title]) => [id('03', n), q('【模擬】' + title), id('13', n), t, t])),
    rows('fee_items', 'id,name,default_amount,fee_kind,active,created_at,updated_at', [...priced.map(([n, , title]) => [id('05', n), q('【模擬】' + title), 0, "'required'", 1, t, t]), [id('05', 910), "'【模擬】冬季展示賽季 練習費'", 0, "'required'", 1, t, t]]),
    rows('fee_activities', 'activity_id,mode,fee_id,created_at,updated_at', activities.map(([n, , , , , , , , plans]) => [id('13', n), plans?.length ? "'priced'" : plans ? "'pending'" : "'free'", plans?.length ? id('05', n) : 'NULL', t, t])),
    rows('fee_activity_options', 'id,activity_id,name,amount,sort_order,created_at,updated_at', priced.flatMap(([n, , , , , , , , plans]) => plans.map(([name, amount], k) => [option(n, k), id('13', n), q(name), amount, k, t, t]))),
    ...activities.map(([n, , , , , , , , plans, where]) => `INSERT INTO activity_registrations (activity_id,member_id,status,fee_option_id,fee_option_name,fee_amount,responded_at,updated_at,updated_by_account_id) SELECT ${id('13', n)},id,'joined',${pick(n, plans, (plan, k) => option(n, k))},${pick(n, plans, plan => q(plan[0]))},${pick(n, plans, plan => plan[1])},${t},${t},acc FROM ${members} WHERE (${where}) AND (i<>18 OR ${n}<903) ON CONFLICT DO NOTHING;`),
    `INSERT INTO activity_registration_changes (activity_id,member_id,registration_version,next_status,fee_option_name,fee_amount,source,changed_at,actor_account_id) SELECT activity_id,member_id,version,status,fee_option_name,fee_amount,'member',${t},updated_by_account_id FROM activity_registrations WHERE activity_id ${demo('13')} AND version=1 ON CONFLICT DO NOTHING;`,
    `INSERT INTO race_entries (id,race_id,member_id,interest_status,created_at,updated_at) SELECT '${batch}04-'||printf('%012d',CAST(substr(r.id,-3) AS INTEGER)*1000+CAST(substr(g.member_id,-12) AS INTEGER)),r.id,g.member_id,'interested',${t},${t} FROM activity_registrations g JOIN race_events r ON r.activity_id=g.activity_id WHERE r.id ${demo('03')} AND g.status='joined' ON CONFLICT DO NOTHING;`,
    // 應收：與網站相同的公式，由報名與意願推導；重跑時不覆蓋現場操作後的金額。
    rows('fee_seasons', 'season_id,fee_id,daily_rate,season_cap,created_at,updated_at', [[S, id('05', 910), 200, 1000, t, t]]),
    charge(`SELECT f.fee_id,g.member_id,g.fee_amount AS amount,${number} FROM fee_activities f JOIN activity_registrations g ON g.activity_id=f.activity_id AND g.status='joined' WHERE f.fee_id ${demo('05')}`, 'i IN (1,18) OR i%3=0'),
    charge(`SELECT f.fee_id,g.member_id,MIN(count(*)*f.daily_rate,f.season_cap) AS amount,${number} FROM fee_seasons f JOIN practice_days d ON d.season_id=f.season_id AND d.status='scheduled' JOIN practice_intentions g ON g.practice_day_id=d.id AND g.response='yes' WHERE f.season_id=${S} GROUP BY g.member_id`, 'i%4=1 AND i>1'),
    `INSERT INTO fee_entry_changes (fee_id,member_id,previous_amount,next_amount,reason,paid,changed_at) SELECT e.fee_id,e.member_id,0,e.amount_override,CASE WHEN e.fee_id=${id('05', 910)} THEN 'intention' ELSE 'registration' END,0,${t} FROM fee_entries e WHERE e.fee_id ${demo('05')} AND e.amount_override>0 AND NOT EXISTS (SELECT 1 FROM fee_entry_changes h WHERE h.fee_id=e.fee_id AND h.member_id=e.member_id);`,
    // 公告；901 送出四種語言的翻譯要求，由網站既有的 15 分鐘排程呼叫 Workers AI。
    rows('notices', 'id,title,body,category,publish_date,pinned,visible,created_at,created_by,updated_at,updated_by,audience,viewer_scope', notices.map(([n, pinned, category, title, body]) => [id('09', n), q('【模擬】' + title), q(body), q(category), "'2026-12-23'", pinned, 1, t, "'synthetic'", t, "'synthetic'", "'shared'", "'member'"])),
    `INSERT INTO content_translations (notice_id,language,source_title,source_body,status,next_attempt_at,created_at,updated_at) SELECT n.id,l.value,n.title,n.body,'pending',${t},${t},${t} FROM notices n JOIN json_each('["en","ja","th","ko"]') l WHERE n.id=${id('09', 901)} ON CONFLICT DO NOTHING;`,
    ...personal.map(([type, title, body, url, read], index) => `INSERT INTO notifications (account_id,type,title,body,target_url,event_key,created_at,read_at) SELECT id,${q(type)},${q('【模擬】' + title)},${q(body)},${q(url)},'synthetic:home:${index + 1}',${t},${read ? t : 'NULL'} FROM accounts WHERE id IN (${id('02', 1)},${id('02', 18)}) ON CONFLICT DO NOTHING;`),
  ].join('\n') + '\n';
}

// 清除展示項目：賽季、活動、賽事、收費項目連同計費規則、應收、報名、意願、出席與相關通知一律移除，不論對象是合成或真實隊員，
// 不留下會繼續計費的規則。真實隊員的主檔、帳號與其他項目的紀錄不動。pattern 為各類編號的 GLOB 樣式；members.mjs 的 cleanup 共用。
export function clearItems({ fee, activity, race, category, season, day }) {
  const like = pattern => `GLOB '${pattern}'`;
  const fees = demoFees({ fee, activity, season });
  const days = `(SELECT id FROM practice_days WHERE id ${like(day)} OR season_id ${like(season)})`;
  return [
    ...['fee_entry_changes', 'fee_entries'].map(table => `DELETE FROM ${table} WHERE fee_id IN ${fees};`),
    `UPDATE fee_items SET name='synthetic:clear:'||id WHERE id IN ${fees};`, // 規則移除後就認不出現場新增的收費項目，先標記
    `DELETE FROM activity_order_lines WHERE activity_id ${like(activity)};`,
    `DELETE FROM fee_activity_item_sizes WHERE item_id IN (SELECT id FROM fee_activity_items WHERE activity_id ${like(activity)});`,
    ...['activity_registration_changes', 'activity_registrations', 'fee_activity_options', 'fee_activity_items', 'fee_activities'].map(table => `DELETE FROM ${table} WHERE activity_id ${like(activity)};`),
    `DELETE FROM race_entries WHERE race_id ${like(race)};`,
    `DELETE FROM race_events WHERE id ${like(race)};`,
    `UPDATE race_events SET activity_id=NULL WHERE activity_id ${like(activity)};`,
    `DELETE FROM activities WHERE id ${like(activity)};`,
    `DELETE FROM activity_categories WHERE id ${like(category)} AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.category_id=activity_categories.id);`,
    ...['practice_attendance', 'practice_intentions'].map(table => `DELETE FROM ${table} WHERE practice_day_id IN ${days};`),
    `DELETE FROM practice_days WHERE id ${like(day)} OR season_id ${like(season)};`,
    `DELETE FROM fee_seasons WHERE season_id ${like(season)};`,
    `DELETE FROM seasons WHERE id ${like(season)};`,
    `DELETE FROM fee_items WHERE name GLOB 'synthetic:clear:*';`,
    `DELETE FROM notifications WHERE ${[activity, race, season, day].flatMap(pattern => ['target_url', 'event_key'].map(column => `${column} GLOB '*${pattern}*'`)).join(' OR ')};`,
  ];
}
// 展示收費項目，含現場在展示賽季或活動新增的收費規則所建立的項目。
export const demoFees = ({ fee, activity, season }) => `(SELECT id FROM fee_items WHERE id GLOB '${fee}' UNION SELECT fee_id FROM fee_activities WHERE fee_id IS NOT NULL AND activity_id GLOB '${activity}' UNION SELECT fee_id FROM fee_seasons WHERE season_id GLOB '${season}')`;

const only = kind => `${batch}${kind}-0000000009??`;
const patterns = { fee: only('05'), activity: only('13'), race: only('03'), category: only('12'), season: only('10'), day: only('11') };
// 只清除這一批時要先從 R2 刪除的檔案。
export const homeDemoObjectsSql = `SELECT cover_key AS object_key FROM activities WHERE cover_key IS NOT NULL AND id ${demo('13')} UNION ALL SELECT object_key FROM member_race_attachments WHERE object_key='${demoImages[0]}' UNION ALL SELECT proof_key FROM fee_entries WHERE proof_key IS NOT NULL AND fee_id IN ${demoFees(patterns)};`;
// 保留合成隊員、帳號與船次，只移除這一批。
export const homeDemoClearSql = () => [
  ...clearItems(patterns),
  `DELETE FROM notices WHERE id ${demo('09')};`,
  `DELETE FROM notifications WHERE event_key GLOB 'synthetic:home:*';`,
  `DELETE FROM member_race_attachments WHERE object_key='${demoImages[0]}';`,
].join('\n') + '\n';
