// 公測合成資料：產生可重複執行的 SQL，並可透過 wrangler 預覽、建立與清除。用法見同目錄 README.md。
//
// 批次識別：所有合成列的 id 都在保留的 UUID 區段 ffff2026-0006-4000-80TT-…（TT 為資料種類）。
// 一般資料用 crypto.randomUUID()，不會落在這個區段；清除只看 id，不看姓名或暱稱。
import { spawnSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { demoImage } from './covers.mjs';
import { demoImages, homeDemoSql, homeDemoClearSql, homeDemoObjectsSql, clearItems, demoFees } from './home-demo.mjs';

const batch = 'ffff2026-0006-4000-80';
const kinds = { member: '01', account: '02', race: '03', entry: '04', fee: '05', practice: '06', boat: '07', publication: '08', notice: '09', season: '10', day: '11', category: '12', activity: '13', option: '14' };
export const syntheticId = (kind, n) => batch + kinds[kind] + '-' + String(n).padStart(12, '0');
const idSql = (kind, expression) => `'${batch}${kinds[kind]}-'||printf('%012d',${expression})`;
const glob = kind => `GLOB '${batch}${kinds[kind]}-*'`;
const quote = value => value === null ? 'NULL' : "'" + String(value).replaceAll("'", "''") + "'";

// 指定用途的測試帳號（syn-member-NNN）；其餘已註冊者都是一般隊員。
export const testAccounts = [
  [1, 'member', '一般隊員：資料完整、已繳費', []],
  [2, 'member', '一般隊員：賽事缺件、有待繳款項、通知較多', []],
  [3, 'admin', '無權限幹部', []],
  [4, 'admin', '排船幹部', ['dispatch']],
  [5, 'admin', '賽務幹部', ['race']],
  [6, 'admin', '財務幹部', ['finance']],
  [7, 'admin', '行政幹部', ['administration']],
  [8, 'admin', '隊員管理幹部', ['member_management']],
  [9, 'admin', '多權限幹部', ['dispatch', 'race', 'finance']],
  [10, 'admin', '單場賽務幹部', []],
  [11, 'member', '停用帳號', []],
  [12, 'member', '停用隊員', []],
  [13, 'admin', '教練（訓練＋排船）', ['training', 'dispatch']],
  [14, 'admin', '活動幹部', ['activity']],
];
// 公測前給幹部看的展示帳號：沿用已註冊、有船次、待繳款項與完整賽務資料的合成隊員，只改帳號名稱、密碼與權限。
// 帳號名稱與密碼由環境變數提供，不寫在 Repository。
export const demoAccounts = [
  [18, 'super', '隊長', []],
  [21, 'admin', '訓練及賽務', ['training', 'dispatch', 'race']],
  [16, 'admin', '財務', ['finance']],
  [23, 'admin', '行政及活動', ['administration', 'activity']],
];
const isStaff = '(i BETWEEN 3 AND 10 OR i IN (13,14))';

export function passwordHashOf(password) {
  const salt = randomBytes(16);
  return `pbkdf2-sha256$100000$${salt.toString('hex')}$${pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex')}`;
}

// A 開頭 10 碼；加權和不為 10 的倍數即檢查碼不成立，不可能是真實證號。seedSql 內以相同算式產生。
export function syntheticNationalId(i) {
  const body = '20000' + String(i).padStart(3, '0');
  const sum = 1 + [...body].reduce((total, digit, index) => total + Number(digit) * (8 - index), 0);
  return 'A' + body + ((10 - sum % 10) + 1) % 10;
}

const requirePassword = (value, name) => {
  if (!(typeof value === 'string' && value.length >= 8 && value.length <= 128)) throw new Error('請以環境變數 ' + name + ' 提供 8–128 字元的測試密碼。');
  return passwordHashOf(value);
};

export function seedSql({ registered = 80, unregistered = 20, password, staffPassword = password, now = new Date().toISOString() }) {
  if (![registered, unregistered].every(n => Number.isInteger(n) && n >= 0 && n <= 500)) throw new Error('人數須為 0–500 的整數。');
  const memberHash = registered ? requirePassword(password, 'SYNTHETIC_PASSWORD') : '';
  const staffHash = registered ? requirePassword(staffPassword, 'SYNTHETIC_STAFF_PASSWORD') : '';
  const t = quote(now);
  const day = offset => new Date(Date.parse(now) + (8 + offset * 24) * 3600000).toISOString().slice(0, 10);
  const numbers = count => `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<${count})`;
  // 只用已存在的合成隊員建立業務資料，因此人數較少時也能執行。
  const members = "(SELECT id,CAST(substr(id,-12) AS INTEGER) AS i,nickname,weight,preference FROM dispatch_members WHERE id " + glob('member') + ')';
  const accounts = "(SELECT id,CAST(substr(id,-12) AS INTEGER) AS i FROM accounts WHERE id " + glob('account') + ')';
  const roles = testAccounts.flatMap(([i, , , codes]) => codes.map(code => `(${i},'${code}')`)).join(',');
  const seats = (from, to) => `(SELECT json_group_array(json_object('side',CASE (i-${from})%2 WHEN 0 THEN 'L' ELSE 'R' END,'row',(i-${from})/2+1,'name',nickname,'nameKey',nickname,'memberId',id,'paddler','member:'||id,'weight',weight,'preference',preference,'other',json('false'),'notes','')) FROM (SELECT * FROM ${members} WHERE i BETWEEN ${from} AND ${to} ORDER BY i))`;
  // 甲船與已結案的歷史船由 041 任教練、042 任舵手（對應隊員 ID）；其餘只有姓名，用來測試未對應的情況。
  const nicknameOf = i => '模擬' + '小阿大老胖甜酷快萌圓'[i % 10] + '海風浪槳豆糖虎熊魚星'[Math.floor(i / 10) % 10];
  const crew = linked => linked && registered + unregistered >= 42 ? { coach: nicknameOf(41), coachId: syntheticId('member', 41), helm: nicknameOf(42), helmId: syntheticId('member', 42) } : { coach: '模擬教練', helm: '模擬舵手' };
  const boatDetails = (name, linked) => quote(JSON.stringify({ name, rows: 10, kind: '標準龍舟', training: '耐力', ...crew(linked), warmup: '模擬熱身', helmWeight: 70, helmPreference: 'both', notes: '' }));
  const practice = (n, date) => `INSERT INTO dispatch_practices (id,date,venue,venue_key,starts,ends,notes) SELECT ${quote(syntheticId('practice', n))},${quote(date)},'【模擬】碼頭','【模擬】碼頭','09:00','10:30','合成測試資料' WHERE 1 ON CONFLICT(id) DO NOTHING;`;
  const boat = (n, practiceNo, name, from, to, linked = false) => `INSERT INTO dispatch_boats (id,practice_id,name_key,details,seats) SELECT ${quote(syntheticId('boat', n))},${quote(syntheticId('practice', practiceNo))},${quote(name)},${boatDetails(name, linked)},${seats(from, to)} WHERE 1 ON CONFLICT(id) DO NOTHING;`;
  const publish = (n, boatNo) => [
    `INSERT INTO dispatch_publications (id,boat_id,created_at,visible,data) SELECT ${quote(syntheticId('publication', n))},b.id,${t},1,json_object('boat',json_patch(json_patch(b.details,json_object('id',b.id,'practiceId',b.practice_id,'version',b.version)),json_object('seats',json(b.seats))),'practice',json_object('id',p.id,'date',p.date,'venue',p.venue,'starts',p.starts,'ends',p.ends,'notes',p.notes)) FROM dispatch_boats b JOIN dispatch_practices p ON p.id=b.practice_id WHERE b.id=${quote(syntheticId('boat', boatNo))} AND b.snapshot_id IS NULL ON CONFLICT(id) DO NOTHING;`,
    `UPDATE dispatch_boats SET snapshot_id=${quote(syntheticId('publication', n))},version=version+1 WHERE id=${quote(syntheticId('boat', boatNo))} AND snapshot_id IS NULL AND version=1;`];
  const notice = (n, scope, title, body, pinned = 0) => `(${quote(syntheticId('notice', n))},${quote('【模擬】' + title)},${quote(body)},'隊務公告',${quote(day(0))},${pinned},1,${t},'synthetic',${t},'synthetic','shared','${scope}')`;
  const race = (n, name) => `(${quote(syntheticId('race', n))},${quote('【模擬】' + name)},${t},${t})`;
  const enroll = (raceNo, where) => `INSERT INTO race_entries (id,race_id,member_id,interest_status,group_name,created_at,updated_at) SELECT ${idSql('entry', raceNo * 1000 + '+i')},${quote(syntheticId('race', raceNo))},id,'interested',CASE i%4 WHEN 0 THEN NULL WHEN 1 THEN '公開組' WHEN 2 THEN '混合組' ELSE '女子組' END,${t},${t} FROM ${members} WHERE ${where} ON CONFLICT DO NOTHING;`;
  const fee = (n, name, amount, kind, active) => `(${quote(syntheticId('fee', n))},${quote('【模擬】' + name)},${amount},'${kind}',${active},${t},${t})`;
  const charge = (feeNo, amount, limit, paid) => `INSERT INTO fee_entries (fee_id,member_id,amount_override,created_at,updated_at,paid_at,paid_amount,payment_method_id,payment_method_name,payment_note) SELECT ${quote(syntheticId('fee', feeNo))},id,CASE WHEN i%10=0 THEN ${amount / 2} END,${t},${t},CASE WHEN ${paid} THEN ${t} END,CASE WHEN ${paid} THEN ${amount}-CASE WHEN i%9=4 THEN 100 ELSE 0 END END,CASE WHEN ${paid} THEN (SELECT id FROM fee_methods WHERE id='other') END,CASE WHEN ${paid} THEN '其他' END,CASE WHEN ${paid} THEN '合成登記，沒有證明檔' END FROM ${members} WHERE i<=${limit} ON CONFLICT DO NOTHING;`;
  // 賽季由建立日前三週到之後 60 天：未來最近 8 個週六日（1–8）與過去最近 2 個（9 已完成出席、10 尚未完成）；截止為同一週的週三 23:59。日期已被其他賽季使用時略過。
  const isWeekend = date => [0, 6].includes(new Date(date).getUTCDay());
  const weekends = Array.from({ length: 60 }, (_, index) => day(index + 1)).filter(isWeekend).slice(0, 8);
  const [recent, finished] = Array.from({ length: 14 }, (_, index) => day(-index - 1)).filter(isWeekend);
  const deadline = date => new Date(Date.parse(date + 'T23:59:00+08:00') - (new Date(date).getUTCDay() === 6 ? 3 : 4) * 86400000).toISOString();
  const practiceDay = (date, index) => `INSERT INTO practice_days (id,season_id,practice_date,venue,closes_at,created_at,updated_at) SELECT ${quote(syntheticId('day', index + 1))},${quote(syntheticId('season', 1))},${quote(date)},'【模擬】碼頭',${quote(deadline(date))},${t},${t} WHERE 1 ON CONFLICT DO NOTHING;`;
  // 001 全部填參加、002 全部未填、012 停用不填；其餘四種狀態都有，未註冊者大多未填。
  const answer = "CASE WHEN m.i=1 THEN 'yes' WHEN m.i IN (2,12) OR (m.i+d.n)%5=0 THEN NULL WHEN m.i>" + registered + " AND m.i%5>0 THEN NULL WHEN (m.i+d.n)%5<3 THEN 'yes' WHEN (m.i+d.n)%5=3 THEN 'no' ELSE 'maybe' END";
  // 活動：1 一般活動報名中、2 已發布的賽事（連結第 3 場賽事）、3 草稿、4 已取消。名單先寫報名狀態，再推導賽事名單，與網站規則相同。
  const moment = (offset, time) => quote(new Date(day(offset) + 'T' + time + ':00+08:00').toISOString());
  const activity = (n, kind, title, offset, status, closes) => `(${quote(syntheticId('activity', n))},'${kind}',${quote(syntheticId('category', n === 2 ? 2 : 1))},${quote('【模擬】' + title)},'合成測試資料，不是真實活動。','【模擬】集合地點',${quote(day(offset))},'10:00','12:00','${status}',${moment(closes, '23:59')},${status === 'cancelled' ? t : 'NULL'},${t},${t})`;
  // 收費：1 單一費用、5 三種方案、6 免費、2（賽事）費用待定；3、4 未設定。方案依編號輪流選擇。
  const plans = { 1: [['餐費', 600]], 5: [['雙人房', 3000], ['四人房', 2400], ['僅白天', 800]] };
  const planCase = (n, value) => plans[n] ? `CASE WHEN m.i%5=0 THEN NULL ${plans[n].map((plan, index) => `WHEN m.i%${plans[n].length}=${index} THEN ${value(plan, index)}`).join(' ')} END` : 'NULL';
  const planId = (n, index) => quote(syntheticId('option', n * 10 + index));
  // 自動應收：與網站規則相同，由報名與意願推導；部分標為已登記，供財務對帳展示。
  const autoCharge = (source, paid) => `INSERT INTO fee_entries (fee_id,member_id,amount_override,created_at,updated_at,paid_at,paid_amount,payment_method_id,payment_method_name,payment_note) SELECT fee_id,member_id,amount,${t},${t},CASE WHEN ${paid} THEN ${t} END,CASE WHEN ${paid} THEN amount END,CASE WHEN ${paid} THEN (SELECT id FROM fee_methods WHERE id='other') END,CASE WHEN ${paid} THEN '其他' END,CASE WHEN ${paid} THEN '合成登記，沒有證明檔' END FROM (${source}) WHERE amount>0 ON CONFLICT DO NOTHING;`;
  const register = (n, where) => `INSERT INTO activity_registrations (activity_id,member_id,status,fee_option_id,fee_option_name,fee_amount,responded_at,updated_at,updated_by_account_id) SELECT ${quote(syntheticId('activity', n))},m.id,CASE WHEN m.i%5=0 THEN 'declined' ELSE 'joined' END,${planCase(n, (plan, index) => planId(n, index))},${planCase(n, plan => quote(plan[0]))},${planCase(n, plan => plan[1])},${t},${t},(SELECT a.id FROM accounts a WHERE a.member_id=m.id) FROM ${members} m WHERE ${where} AND EXISTS (SELECT 1 FROM activities WHERE id=${quote(syntheticId('activity', n))}) ON CONFLICT DO NOTHING;`;
  const position = 'CASE i ' + testAccounts.filter(([, role]) => role === 'admin').map(([i, , title]) => `WHEN ${i} THEN '【模擬】${title}'`).join(' ') + " ELSE '模擬隊員' END";

  return [
    // 隊員主檔：暱稱由 10×10 個字組成，超過 100 人時補上編號。
    `${numbers(registered + unregistered)} INSERT INTO dispatch_members (id,name,nickname,weight,preference,active,notes,line_contact_id,instagram_account,serial_no,updated_at) SELECT ${idSql('member', 'i')},'【模擬】隊員'||printf('%03d',i),'模擬'||substr('小阿大老胖甜酷快萌圓',i%10+1,1)||substr('海風浪槳豆糖虎熊魚星',i/10%10+1,1)||CASE WHEN i>99 THEN i ELSE '' END,CASE WHEN i>${registered} AND i%4=0 THEN NULL ELSE 48+(i*37)%45+(i%2)*0.5 END,CASE i%10 WHEN 0 THEN '' WHEN 3 THEN 'both' WHEN 5 THEN 'L>R' WHEN 7 THEN 'R>L' ELSE CASE i%2 WHEN 1 THEN 'L' ELSE 'R' END END,CASE i WHEN 12 THEN 0 ELSE 1 END,'',CASE WHEN i%3>0 THEN 'synthetic-line-'||printf('%03d',i) END,CASE WHEN i%2=1 THEN 'synthetic.ig.'||printf('%03d',i) END,(SELECT COALESCE(MAX(serial_no),0) FROM dispatch_members)+ROW_NUMBER() OVER (ORDER BY i),${t} FROM n WHERE i<=${registered + unregistered} AND NOT EXISTS (SELECT 1 FROM dispatch_members m WHERE m.id=${idSql('member', 'i')});`,
    // 賽務資料（選手證照片須自行上傳，因此合成隊員都還不能報名賽事）：五分之三除照片外完整、五分之一缺緊急聯絡電話與證號、五分之一完全沒填。
    `INSERT INTO member_profiles (member_id,contact,emergency_contact_name,emergency_contact_phone,birthday,nationality,sex,national_id,notes,created_at,updated_at) SELECT id,'0000-000-'||printf('%03d',i),'【模擬】聯絡人'||printf('%03d',i),CASE WHEN i%5<>2 THEN '0000-111-'||printf('%03d',i) END,(1975+i%28)||'-0'||(1+i%9)||'-15',CASE i%10 WHEN 3 THEN 'JP' WHEN 8 THEN 'MY' ELSE 'TW' END,CASE i%2 WHEN 0 THEN 'male' ELSE 'female' END,CASE WHEN i%5<>2 AND i<1000 THEN 'A20000'||printf('%03d',i)||((11-(17+i/100*3+i/10%10*2+i%10)%10)%10) END,'合成測試資料',${t},${t} FROM ${members} WHERE i%5>0 ON CONFLICT(member_id) DO NOTHING;`,
    ...(registered ? [
      `INSERT INTO accounts (id,username,position,role,member_id,active,password_hash,must_change,created_at,updated_at) SELECT ${idSql('account', 'i')},'syn-member-'||printf('%03d',i),${position},CASE WHEN ${isStaff} THEN 'admin' ELSE 'member' END,id,CASE i WHEN 11 THEN 0 ELSE 1 END,CASE WHEN ${isStaff} THEN ${quote(staffHash)} ELSE ${quote(memberHash)} END,0,${t},${t} FROM ${members} WHERE i<=${registered} ON CONFLICT(id) DO NOTHING;`,
      `INSERT INTO account_line_logins (account_id,line_sub,line_name,line_picture,linked_at) SELECT id,'SYNTHETIC-U'||printf('%03d',i),'模擬 LINE '||printf('%03d',i),CASE WHEN i%3>0 THEN '/brand/dragon-boat-icon.svg' END,${t} FROM ${accounts} WHERE i<=${registered} ON CONFLICT DO NOTHING;`,
      `WITH r(i,code) AS (VALUES ${roles}) INSERT INTO account_roles (account_id,role_code) SELECT a.id,r.code FROM r JOIN ${accounts} a ON a.i=r.i JOIN accounts staff ON staff.id=a.id AND staff.role='admin' WHERE 1 ON CONFLICT DO NOTHING;`,
      `INSERT INTO notifications (account_id,type,title,body,target_url,event_key,created_at,read_at) ${numbers(25)} SELECT a.id,CASE a.i*100+n.i WHEN 101 THEN 'practice.signup_opened' WHEN 102 THEN 'dispatch.published' WHEN 103 THEN 'activity.published' ELSE 'synthetic.sample' END,'【模擬】通知 '||n.i,'合成測試資料。',CASE a.i*100+n.i WHEN 101 THEN '/training' WHEN 102 THEN '/dispatch' WHEN 103 THEN '/activities' ELSE '/home' END,'synthetic:'||n.i,${t},CASE WHEN n.i%3=1 THEN ${t} END FROM n JOIN ${accounts} a ON a.i=2 OR (a.i=1 AND n.i<=3) WHERE 1 ON CONFLICT DO NOTHING;`,
    ] : []),
    `INSERT INTO notices (id,title,body,category,publish_date,pinned,visible,created_at,created_by,updated_at,updated_by,audience,viewer_scope) SELECT * FROM (VALUES ${notice(1, 'public', '公開公告（系統公測）', '這是系統公測用的測試公告，不是正式消息。')},${notice(2, 'member', '隊內公告（系統公測）', '登入的隊員與幹部看得到。', 1)},${notice(3, 'staff', '幹部公告（系統公測）', '只有幹部看得到。')}) WHERE 1 ON CONFLICT(id) DO NOTHING;`,
    `INSERT INTO race_events (id,name,created_at,updated_at) SELECT * FROM (VALUES ${race(1, '春季邀請賽')},${race(2, '端午龍舟賽')}) WHERE 1 ON CONFLICT(id) DO NOTHING;`,
    enroll(1, `i<=30 OR i BETWEEN ${registered + 1} AND ${registered + 5}`),
    enroll(2, 'i=2 OR i BETWEEN 21 AND 50'),
    `INSERT INTO race_officers (race_id,account_id,assigned_by,created_at) SELECT ${quote(syntheticId('race', 2))},id,'synthetic',${t} FROM ${accounts} WHERE i=10 ON CONFLICT DO NOTHING;`,
    `INSERT INTO fee_items (id,name,default_amount,fee_kind,active,created_at,updated_at) SELECT * FROM (VALUES ${fee(1, '年度隊費', 1200, 'required', 1)},${fee(2, '聚餐自願報名', 600, 'voluntary', 1)},${fee(3, '已停用項目', 300, 'required', 0)}) WHERE 1 ON CONFLICT(id) DO NOTHING;`,
    charge(1, 1200, 60, 'i%3=1'), charge(2, 600, 20, 'i%4=1'), charge(3, 300, 5, '0'),
    practice(1, weekends[0]), practice(2, weekends[2]), practice(3, finished), practice(4, recent),
    boat(1, 1, '模擬甲船', 1, 20, true), boat(2, 1, '模擬乙船', 21, 38), boat(3, 2, '模擬草稿船', 1, 16), boat(4, 3, '模擬歷史船', 1, 20, true), boat(5, 4, '模擬待登記船', 1, 20),
    ...publish(1, 1), ...publish(2, 2), ...publish(4, 4), ...publish(5, 5),
    `INSERT INTO seasons (id,name,start_date,end_date,status,deadline_rule_json,notes,created_at,updated_at) SELECT ${quote(syntheticId('season', 1))},'【模擬】公測賽季',${quote(day(-21))},${quote(day(60))},'active','{"mode":"weekly","weekday":3,"time":"23:59"}','合成測試資料',${t},${t} WHERE 1 ON CONFLICT(id) DO NOTHING;`,
    ...weekends.map(practiceDay), practiceDay(finished, 8), practiceDay(recent, 9),
    // 出席：第 9 日已完成（應到 1–20 與教練、舵手，含未到、請假與 1 名臨時出席）；第 10 日留給測試登記。只在還沒有人登記過時寫入。
    `INSERT INTO practice_attendance (practice_day_id,member_id,expected,status,source,created_at,updated_at,updated_by_account_id) SELECT d.id,m.id,CASE m.i WHEN 30 THEN 0 ELSE 1 END,CASE WHEN m.i IN (7,14) THEN 'no_show' WHEN m.i=9 THEN 'excused' ELSE 'present' END,CASE m.i WHEN 30 THEN 'manual' ELSE 'roster' END,${t},${t},(SELECT id FROM accounts WHERE id=${quote(syntheticId('account', 13))}) FROM practice_days d JOIN ${members} m ON m.i<=20 OR m.i IN (30,41,42) WHERE d.id=${quote(syntheticId('day', 9))} AND d.attendance_version=0 ON CONFLICT DO NOTHING;`,
    `UPDATE practice_days SET attendance_finalized_at=${t},attendance_finalized_by=(SELECT id FROM accounts WHERE id=${quote(syntheticId('account', 13))}),attendance_version=1 WHERE id=${quote(syntheticId('day', 9))} AND attendance_version=0;`,
    `INSERT INTO practice_intentions (practice_day_id,member_id,response,note,responded_at,updated_at,updated_by_account_id) SELECT id,member_id,response,CASE WHEN i%11=3 AND response='yes' THEN '【模擬】只能到十點' ELSE '' END,${t},${t},account_id FROM (SELECT d.id,m.id AS member_id,m.i,${answer} AS response,(SELECT a.id FROM accounts a WHERE a.member_id=m.id) AS account_id FROM ${members} m JOIN (SELECT id,CAST(substr(id,-12) AS INTEGER) AS n FROM practice_days WHERE id ${glob('day')}) d) WHERE response IS NOT NULL ON CONFLICT DO NOTHING;`,
    `INSERT INTO activity_categories (id,name,sort_order,created_at,updated_at) SELECT * FROM (VALUES (${quote(syntheticId('category', 1))},'【模擬】聯誼',90,${t},${t}),(${quote(syntheticId('category', 2))},'【模擬】比賽',91,${t},${t})) WHERE 1 ON CONFLICT DO NOTHING;`,
    `INSERT INTO activities (id,kind,category_id,title,description,venue,start_date,start_time,end_time,status,registration_closes_at,cancelled_at,created_at,updated_at) SELECT * FROM (VALUES ${activity(1, 'general', '新春聚餐', 20, 'published', 15)},${activity(2, 'race', '自主報名賽事', 45, 'published', 30)},${activity(3, 'general', '草稿活動', 30, 'draft', 25)},${activity(4, 'general', '已取消活動', 10, 'cancelled', 5)},${activity(5, 'general', '兩天一夜隊遊', 35, 'published', 25)},${activity(6, 'general', '免費體驗課', 25, 'published', 20)}) WHERE 1 ON CONFLICT(id) DO NOTHING;`,
    `INSERT INTO race_events (id,name,activity_id,created_at,updated_at) SELECT ${quote(syntheticId('race', 3))},title,id,${t},${t} FROM activities WHERE id=${quote(syntheticId('activity', 2))} ON CONFLICT(id) DO NOTHING;`,
    `INSERT INTO fee_items (id,name,default_amount,fee_kind,active,created_at,updated_at) SELECT * FROM (VALUES ${fee(11, '新春聚餐', 0, 'required', 1)},${fee(15, '兩天一夜隊遊', 0, 'required', 1)},${fee(21, '公測賽季 練習費', 0, 'required', 1)}) WHERE 1 ON CONFLICT(id) DO NOTHING;`,
    `INSERT INTO fee_activities (activity_id,mode,fee_id,created_at,updated_at) SELECT * FROM (VALUES ${[[1, 'priced', 11], [2, 'pending'], [5, 'priced', 15], [6, 'free']].map(([n, mode, feeNo]) => `(${quote(syntheticId('activity', n))},'${mode}',${feeNo ? quote(syntheticId('fee', feeNo)) : 'NULL'},${t},${t})`).join(',')}) WHERE 1 ON CONFLICT DO NOTHING;`,
    `INSERT INTO fee_activity_options (id,activity_id,name,amount,sort_order,created_at,updated_at) SELECT * FROM (VALUES ${Object.entries(plans).flatMap(([n, list]) => list.map(([name, amount], index) => `(${planId(n, index)},${quote(syntheticId('activity', n))},${quote(name)},${amount},${index},${t},${t})`)).join(',')}) WHERE 1 ON CONFLICT DO NOTHING;`,
    // 002 都不回覆；賽事只讓資料完整者（i%5 為 1、3、4）報名。
    register(1, 'm.i BETWEEN 3 AND 40 AND m.i<>12'), register(2, 'm.i BETWEEN 13 AND 40 AND m.i%5 IN (0,1,3,4)'), register(4, 'm.i BETWEEN 1 AND 10 AND m.i<>2'), register(5, 'm.i BETWEEN 3 AND 30 AND m.i<>12'), register(6, 'm.i BETWEEN 15 AND 25'),
    `INSERT INTO activity_registration_changes (activity_id,member_id,registration_version,next_status,fee_option_name,fee_amount,source,changed_at,actor_account_id) SELECT activity_id,member_id,version,status,fee_option_name,fee_amount,'member',${t},updated_by_account_id FROM activity_registrations WHERE activity_id ${glob('activity')} AND version=1 ON CONFLICT DO NOTHING;`,
    `INSERT INTO race_entries (id,race_id,member_id,interest_status,created_at,updated_at) SELECT ${idSql('entry', "3000+CAST(substr(g.member_id,-12) AS INTEGER)")},r.id,g.member_id,'interested',${t},${t} FROM activity_registrations g JOIN race_events r ON r.activity_id=g.activity_id WHERE r.id=${quote(syntheticId('race', 3))} AND g.status='joined' ON CONFLICT DO NOTHING;`,
    // 練習費：展示用的暫定規則，每日 200、每季上限 1,000。001 已登記繳款，002 未填意願所以是 0，可用來展示逐日累加。
    `INSERT INTO fee_seasons (season_id,fee_id,daily_rate,season_cap,created_at,updated_at) SELECT id,${quote(syntheticId('fee', 21))},200,1000,${t},${t} FROM seasons WHERE id=${quote(syntheticId('season', 1))} ON CONFLICT DO NOTHING;`,
    autoCharge(`SELECT f.fee_id,g.member_id,g.fee_amount AS amount,CAST(substr(g.member_id,-12) AS INTEGER) AS i FROM fee_activities f JOIN activities a ON a.id=f.activity_id AND a.status='published' JOIN activity_registrations g ON g.activity_id=a.id AND g.status='joined' WHERE f.activity_id ${glob('activity')} AND f.fee_id ${glob('fee')}`, 'i%3=0'),
    autoCharge(`SELECT f.fee_id,i.member_id,MIN(count(*)*f.daily_rate,f.season_cap) AS amount,CAST(substr(i.member_id,-12) AS INTEGER) AS i FROM fee_seasons f JOIN practice_days d ON d.season_id=f.season_id AND d.status='scheduled' JOIN practice_intentions i ON i.practice_day_id=d.id AND i.response='yes' WHERE f.season_id=${quote(syntheticId('season', 1))} AND f.active=1 GROUP BY i.member_id`, 'i%4=1'),
    `INSERT INTO fee_entry_changes (fee_id,member_id,previous_amount,next_amount,reason,detail,paid,changed_at) SELECT e.fee_id,e.member_id,0,e.amount_override,CASE WHEN e.fee_id=${quote(syntheticId('fee', 21))} THEN 'intention' ELSE 'registration' END,NULL,0,${t} FROM fee_entries e WHERE e.fee_id IN (${[11, 15, 21].map(n => quote(syntheticId('fee', n))).join(',')}) AND e.amount_override>0 AND NOT EXISTS (SELECT 1 FROM fee_entry_changes h WHERE h.fee_id=e.fee_id AND h.member_id=e.member_id);`,
  ].join('\n') + '\n';
}

// 展示帳號：可重複執行，每次重設密碼、權限並登出既有登入。只動合成區段的帳號；名稱已被其他帳號使用時該筆不變。
export function demoStaffSql({ usernames, passwords, now = new Date().toISOString() }) {
  const valid = (list, check) => Array.isArray(list) && list.length === demoAccounts.length && list.every(check);
  if (!valid(usernames, name => /^[a-z][a-z0-9_-]{2,31}$/.test(name)) || new Set(usernames).size !== usernames.length) throw new Error('請以 SYNTHETIC_DEMO_USERS 提供 4 個不同的帳號名稱（逗號分隔，依序為隊長、訓練及賽務、財務、行政及活動）。');
  if (!valid(passwords, value => value.length >= 12 && value.length <= 128) || new Set(passwords).size !== passwords.length) throw new Error('請以 SYNTHETIC_DEMO_PASSWORDS 提供對應的 4 組不同密碼（逗號分隔，各 12 字元以上，請用隨機產生）。');
  return demoAccounts.flatMap(([n, role, title, codes], index) => {
    const id = quote(syntheticId('account', n)), name = quote(usernames[index]), t = quote(now);
    const ready = `EXISTS (SELECT 1 FROM accounts WHERE id=${id} AND username=${name})`;
    return [
      `UPDATE accounts SET username=${name},position=${quote('【模擬】展示：' + title)},role='${role}',active=1,must_change=0,password_hash=${quote(passwordHashOf(passwords[index]))},auth_version=auth_version+1,version=version+1,updated_at=${t} WHERE id=${id} AND member_id=${quote(syntheticId('member', n))} AND NOT EXISTS (SELECT 1 FROM accounts o WHERE o.username=${name} AND o.id<>${id});`,
      `INSERT INTO audit_log (actor,occurred_at,action,target,detail) SELECT 'synthetic',${t},'account.permissions_changed',${name},${quote(JSON.stringify({ role, after: codes }))} WHERE changes()=1;`,
      `DELETE FROM account_roles WHERE account_id=${id} AND ${ready};`,
      ...(codes.length ? [`INSERT INTO account_roles (account_id,role_code) SELECT ${id},value FROM json_each(${quote(JSON.stringify(codes))}) WHERE ${ready};`] : []),
      `DELETE FROM sessions WHERE account_id=${id} AND ${ready};`,
    ];
  }).join('\n') + '\n';
}

// 被真實帳號認領或連結的合成隊員不清除，避免動到真實帳號；preview 會列出，須先人工處理。
const claimed = `(SELECT member_id FROM accounts WHERE member_id ${glob('member')} AND id NOT ${glob('account')})`;
const removable = column => `${column} ${glob('member')} AND ${column} NOT IN ${claimed}`;

// 意見只存暱稱，沒有帳號：具名且暱稱屬於合成隊員的才清除。匿名的分不出是誰寫的，一律保留。
const syntheticFeedback = `nickname IN (SELECT nickname FROM dispatch_members WHERE ${removable('id')}) AND nickname NOT IN (SELECT nickname FROM dispatch_members WHERE NOT (${removable('id')}))`;

const pattern = kind => glob(kind).slice(6, -1);
const itemPatterns = () => Object.fromEntries(['fee', 'activity', 'race', 'category', 'season', 'day'].map(kind => [kind, pattern(kind)]));

// 合成項目連同計費規則、應收與相關紀錄全部移除（clearItems）；合成隊員在其他項目的紀錄也移除。真實隊員、帳號與正式項目的紀錄不動。
// 帳號與隊員的其餘關聯（登入、LINE、權限、通知、推播訂閱、認領與補件連結、賽務指派、Grinder）由外鍵 CASCADE 清除。
// 外鍵是 SET NULL 的要在刪帳號與隊員之前清：刪完就認不出是誰的。新增資料表時 tests/cleanup.mjs 會檢查有沒有漏。
export function cleanupSql() {
  return [
    `DELETE FROM notifications WHERE target_url GLOB '*${batch}*' OR event_key GLOB '*${batch}*' OR event_key IN (SELECT 'message:'||id FROM match_pairs WHERE low_id ${glob('account')} OR high_id ${glob('account')});`,
    `DELETE FROM match_photos WHERE account_id ${glob('account')};`,
    `DELETE FROM row_routes WHERE uploaded_by_account_id ${glob('account')};`,
    `DELETE FROM feedback WHERE ${syntheticFeedback};`,
    `DELETE FROM race_file_deletions WHERE ${removable('member_id')};`,
    `DELETE FROM login_limits WHERE scope GLOB '*:${batch}02-*' OR scope IN (SELECT 'account:'||username FROM accounts WHERE id ${glob('account')});`,
    ...clearItems(itemPatterns()),
    ...['fee_entry_changes', 'fee_entries', 'activity_order_lines', 'activity_registration_changes', 'activity_registrations', 'practice_attendance', 'practice_intentions', 'member_race_attachments'].map(table => `DELETE FROM ${table} WHERE ${removable('member_id')};`),
    `DELETE FROM dispatch_publications WHERE id ${glob('publication')} OR boat_id ${glob('boat')};`,
    `DELETE FROM dispatch_boats WHERE id ${glob('boat')};`,
    `DELETE FROM dispatch_practices WHERE id ${glob('practice')} AND NOT EXISTS (SELECT 1 FROM dispatch_boats b WHERE b.practice_id=dispatch_practices.id);`,
    `DELETE FROM notices WHERE id ${glob('notice')};`,
    `DELETE FROM accounts WHERE id ${glob('account')};`,
    `DELETE FROM dispatch_members WHERE ${removable('id')};`,
  ].join('\n') + '\n';
}

// 急用：立即停用所有合成幹部並登出。資料保留，之後仍可 cleanup；重跑 seed 不會重新啟用。
export const disableStaffSql = () => `DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE id ${glob('account')} AND role<>'member');\nDELETE FROM push_subscriptions WHERE account_id IN (SELECT id FROM accounts WHERE id ${glob('account')} AND role<>'member');\nUPDATE accounts SET active=0,auth_version=auth_version+1,version=version+1 WHERE id ${glob('account')} AND role<>'member' AND active=1;\n`;

// 清除前要先從 R2 刪除的檔案：照片（含已刪除、待刪除與舊賽事附件）、繳款證明、活動封面、Grinder 照片。重複刪除沒有副作用。
// D1 一次最多合併 5 段 SELECT，所以分兩組。
export const objectsSql = `SELECT object_key FROM (SELECT object_key FROM member_race_attachments WHERE ${removable('member_id')} UNION ALL SELECT object_key FROM race_file_deletions WHERE ${removable('member_id')} UNION ALL SELECT object_key FROM race_attachments WHERE entry_id IN (SELECT id FROM race_entries WHERE race_id ${glob('race')} OR (${removable('member_id')}))) UNION SELECT object_key FROM (SELECT proof_key AS object_key FROM fee_entries WHERE proof_key IS NOT NULL AND (fee_id IN ${demoFees(itemPatterns())} OR (${removable('member_id')})) UNION ALL SELECT cover_key FROM activities WHERE cover_key IS NOT NULL AND id ${glob('activity')} UNION ALL SELECT object_key FROM match_photos WHERE account_id ${glob('account')});`;

// 不是這一批、因此不會清除的內容：列出名稱，由人判斷是不是測試時手動建立的。
export const leftoverSql = 'SELECT ' + Object.entries({
  公告: ['title', 'notices', 'notice'], 活動與採買: ['title', 'activities', 'activity'], 活動分類: ['name', 'activity_categories', 'category'], 賽事: ['name', 'race_events', 'race'], 收費項目: ['name', 'fee_items', 'fee'],
  賽季: ['name', 'seasons', 'season'], 練習日: ['practice_date', 'practice_days', 'day'], 船次的場次: ["date||' '||venue", 'dispatch_practices', 'practice'],
}).map(([label, [name, table, kind]]) => `(SELECT group_concat(${name},'、') FROM ${table} WHERE id NOT ${glob(kind)}) AS "${label}"`).concat(
  `(SELECT group_concat(route_date||' '||label,'、') FROM row_routes WHERE uploaded_by_account_id IS NULL OR uploaded_by_account_id NOT ${glob('account')}) AS "划船路線"`,
  `(SELECT count(*) FROM feedback WHERE nickname IS NULL OR NOT (${syntheticFeedback})) AS "意見（則）"`,
  `(SELECT count(*) FROM registration_links WHERE revoked_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')) AS "有效的全隊註冊連結"`,
  `(SELECT count(*) FROM dispatch_members WHERE id NOT ${glob('member')}) AS "隊員（人）"`,
  `(SELECT count(*) FROM accounts WHERE id NOT ${glob('account')}) AS "帳號（個）"`,
).join(',') + ';\n';

// 單列結果：前半為合成資料筆數，「需注意」為不會清除或須人工判斷者。
export function previewSql() {
  const count = (label, from) => `(SELECT count(*) FROM ${from}) AS "${label}"`;
  const items = [
    ...Object.entries({ 隊員: 'member', 帳號: 'account', 賽事: 'race', 收費項目: 'fee', 場次: 'practice', 船次: 'boat', 公告: 'notice' })
      .map(([label, kind]) => count(label, `${{ member: 'dispatch_members', account: 'accounts', race: 'race_events', fee: 'fee_items', practice: 'dispatch_practices', boat: 'dispatch_boats', notice: 'notices' }[kind]} WHERE id ${glob(kind)}`)),
    count('賽事名單', `race_entries WHERE member_id ${glob('member')}`), count('繳費紀錄', `fee_entries WHERE member_id ${glob('member')}`),
    count('LINE身分', `account_line_logins WHERE account_id ${glob('account')}`), count('通知', `notifications WHERE account_id ${glob('account')}`),
    count('推播訂閱', `push_subscriptions WHERE account_id ${glob('account')}`), count('登入中', `sessions WHERE account_id ${glob('account')}`),
    count('R2檔案', `(${objectsSql.slice(0, -1)})`),
    count('啟用中的合成幹部', `accounts WHERE id ${glob('account')} AND role<>'member' AND active=1`),
    count('需注意：真實帳號連結的合成隊員（保留）', `accounts WHERE member_id ${glob('member')} AND id NOT ${glob('account')}`),
    count('需注意：真實隊員在合成賽事（名單會清除）', `race_entries WHERE race_id ${glob('race')} AND member_id NOT ${glob('member')}`),
    count('需注意：真實隊員在合成收費（應收會清除）', `fee_entries WHERE fee_id ${glob('fee')} AND member_id NOT ${glob('member')}`),
    count('需注意：其他船次在合成場次（場次保留）', `dispatch_boats WHERE practice_id ${glob('practice')} AND id NOT ${glob('boat')}`),
    count('需注意：合成隊員排入其他船次（座位文字保留）', `dispatch_boats WHERE id NOT ${glob('boat')} AND instr(seats||details,'${batch}01-')>0`),
    count('需注意：測試幹部新增的公告（保留）', `notices WHERE created_by IN (SELECT username FROM accounts WHERE id ${glob('account')}) AND id NOT ${glob('notice')}`),
    count('賽季', `seasons WHERE id ${glob('season')}`), count('練習日', `practice_days WHERE id ${glob('day')}`), count('練習意願', `practice_intentions WHERE member_id ${glob('member')}`), count('出席紀錄', `practice_attendance WHERE member_id ${glob('member')}`),
    count('活動', `activities WHERE id ${glob('activity')}`), count('活動分類', `activity_categories WHERE id ${glob('category')}`), count('活動報名', `activity_registrations WHERE member_id ${glob('member')}`), count('收費活動設定', `fee_activities WHERE activity_id ${glob('activity')}`), count('練習費設定', `fee_seasons WHERE season_id ${glob('season')}`), count('應收異動', `fee_entry_changes WHERE member_id ${glob('member')}`),
    count('需注意：真實隊員報名合成活動（報名會清除）', `activity_registrations WHERE activity_id ${glob('activity')} AND member_id NOT ${glob('member')}`),
    count('需注意：真實隊員在合成練習日的出席（會清除）', `practice_attendance WHERE practice_day_id ${glob('day')} AND member_id NOT ${glob('member')}`),
    count('需注意：合成隊員在其他練習日的出席（會清除）', `practice_attendance WHERE practice_day_id NOT ${glob('day')} AND member_id ${glob('member')}`),
    count('需注意：真實隊員填寫合成練習日（意願會清除）', `practice_intentions WHERE practice_day_id ${glob('day')} AND member_id NOT ${glob('member')}`),
    count('划船路線', `row_routes WHERE uploaded_by_account_id ${glob('account')}`), count('Grinder 加入', `match_profiles WHERE account_id ${glob('account')}`), count('具名意見', `feedback WHERE ${syntheticFeedback}`),
    count('需注意：真實隊員對合成隊員的有興趣與配對（會清除）', `match_swipes WHERE account_id NOT ${glob('account')} AND target_id ${glob('account')}`),
  ];
  return 'SELECT ' + items.join(',') + ';\n';
}

// ---- 指令列 ----
function wrangler(args, input) {
  const result = spawnSync('npx', ['--yes', 'wrangler@4', ...args], { encoding: 'utf8', env: { ...process.env, CI: '1' }, maxBuffer: 1 << 26, input });
  if (result.status !== 0) throw new Error('wrangler 失敗：' + (result.stderr || result.stdout).slice(-1500));
  return result.stdout;
}

async function main([command, ...rest]) {
  const has = name => rest.includes(name);
  const option = (name, fallback) => has(name) ? Number(rest[rest.indexOf(name) + 1]) : fallback;
  const target = ['--local', '--remote'].find(has);
  const images = command === 'home-demo' ? await Promise.all(demoImages.map((_, index) => demoImage(index))) : [];
  const make = { seed: () => seedSql({ registered: option('--registered', 80), unregistered: option('--unregistered', 20), password: process.env.SYNTHETIC_PASSWORD, staffPassword: process.env.SYNTHETIC_STAFF_PASSWORD }), 'demo-staff': () => demoStaffSql({ usernames: process.env.SYNTHETIC_DEMO_USERS?.split(','), passwords: process.env.SYNTHETIC_DEMO_PASSWORDS?.split(',') }), cleanup: cleanupSql, 'home-demo': () => homeDemoSql({ sizes: images.map(image => image.length) }), 'home-demo-clear': homeDemoClearSql, 'disable-staff': disableStaffSql, preview: previewSql }[command];
  if (!make) throw new Error('用法：members.mjs preview|seed|demo-staff|home-demo|home-demo-clear|disable-staff|cleanup [--local|--remote] [--apply] [--registered 80] [--unregistered 20]');
  if (!target) { process.stdout.write(make()); return; }
  const query = sql => JSON.parse(wrangler(['d1', 'execute', 'DB', target, '--json', '--command', sql]))[0].results;
  const show = title => { console.log('\n' + title); for (const [label, value] of Object.entries(query(previewSql())[0])) console.log('  ' + label + '：' + value);
    console.log('\n不是這一批、不會清除（請確認有沒有測試時手動建立的）'); for (const [label, value] of Object.entries(query(leftoverSql)[0])) console.log('  ' + label + '：' + (value ?? '無')); };
  show('目前的合成資料');
  if (command === 'preview') return;
  if (!has('--apply')) { console.log('\n預覽模式，沒有寫入。確認後加上 --apply 執行 ' + command + '。'); return; }
  const objects = { cleanup: objectsSql, 'home-demo-clear': homeDemoObjectsSql }[command];
  if (objects) for (const { object_key } of query(objects)) { wrangler(['r2', 'object', 'delete', 'rainbow-punch-attachments/' + object_key, target]); console.log('已刪除 R2 檔案 1 個'); }
  const directory = mkdtempSync(join(tmpdir(), 'rp-synthetic-'));
  try {
    for (const [index, image] of images.entries()) {
      const file = join(directory, index + '.png');
      writeFileSync(file, image);
      wrangler(['r2', 'object', 'put', 'rainbow-punch-attachments/' + demoImages[index], '--file', file, '--content-type', 'image/png', target]);
    }
    const file = join(directory, command + '.sql');
    writeFileSync(file, make(), { mode: 0o600 });
    wrangler(['d1', 'execute', 'DB', target, '--yes', '--file', file]);
  } finally { rmSync(directory, { recursive: true, force: true }); }
  show('執行後');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main(process.argv.slice(2));
