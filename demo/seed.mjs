// 產生可重複套用的展示版合成資料 SQL 與附件。全部為虛構內容。
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { photo, receipt, pdf } from './images.mjs';

const migrations = new URL('../drizzle/', import.meta.url);

// 與 worker 相同介面的最小 D1（沿用 tests/fees.mjs 的做法）。
export function memoryD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON');
  for (const file of readdirSync(migrations).filter(name => name.endsWith('.sql') && !name.startsWith('9000_demo_seed_')).sort())
    sqlite.exec(readFileSync(new URL(file, migrations), 'utf8'));
  function statement(query, args = []) {
    const run = () => {
      const handle = sqlite.prepare(query);
      const returns = handle.columns().length > 0;
      const result = returns ? handle.all(...args) : handle.run(...args);
      return { results: returns ? result.map(row => ({ ...row })) : [],
        meta: { changes: returns ? 0 : Number(result.changes) } };
    };
    return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
  }
  return { sqlite, DB: { prepare: statement, batch(queries) {
    sqlite.exec('BEGIN');
    try { const results = queries.map(query => query.run()); sqlite.exec('COMMIT'); return results; }
    catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  } } };
}

// 依外鍵相依順序排列（父表在前）。
const tables = ['accounts', 'dispatch_members', 'member_profiles', 'dispatch_practices', 'dispatch_boats',
  'dispatch_publications', 'river_cameras', 'notices', 'race_events', 'race_fields', 'race_entries',
  'race_field_values', 'race_attachments', 'member_race_attachments', 'race_officers', 'race_links',
  'fee_methods', 'fee_items', 'fee_entries', 'line_bindings', 'account_line_logins', 'audit_log'];

const uuid = (group, n) => `00000000-0000-4000-8${group}00-${String(n).padStart(12, '0')}`;

function passwordHash(password) {
  if (typeof password !== 'string' || password.length < 8) throw new Error('展示帳號密碼至少 8 字元。');
  const salt = randomBytes(16);
  return `pbkdf2-sha256$100000$${salt.toString('hex')}$${pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex')}`;
}

function literal(value) {
  if (value === null) return 'NULL';
  if (typeof value === 'number') return String(value);
  return "'" + String(value).replace(/'/g, "''") + "'";
}

export async function buildSeed(worker, { superPassword, adminPassword, today }) {
  const day = today ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
  const dateAt = offset => new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0, 10);
  const now = dateAt(0) + 'T00:00:00.000Z';
  const { sqlite, DB } = memoryD1();
  const insert = (table, row) => sqlite.prepare(
    `INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`)
    .run(...Object.values(row));
  const objects = {};
  const addObject = (key, type, bytes) => { objects[key] = { type, base64: bytes.toString('base64') }; return bytes.length; };

  const superId = uuid(1, 1), officerId = uuid(1, 2);
  for (const [id, username, position, role, password] of [
    [superId, 'demo_super', '展示超級管理員', 'super', superPassword],
    [officerId, 'demo_officer', '展示賽務幹部', 'admin', adminPassword]]) {
    insert('accounts', { id, username, position, role, active: 1, password_hash: passwordHash(password),
      must_change: 0, created_at: now, updated_at: now });
  }

  const nicknames = ['浪花', '鼓點', '船錨', '海風', '晨光', '白帆', '水鳥', '石頭', '彩虹', '閃電', '大樹'];
  const sides = ['L', 'R', 'both', 'L>R', 'R>L', ''];
  const members = Array.from({ length: 44 }, (_, index) => ({ id: uuid(2, index + 1), n: index + 1,
    name: `展示隊員${String(index + 1).padStart(2, '0')}`,
    nickname: nicknames[index % 11] + ['', '二號', '三號', '四號'][Math.floor(index / 11)],
    weight: index % 13 === 12 ? null : 52 + (index * 7) % 34,
    preference: index < 20 ? (index % 2 ? 'R' : 'L') : index < 40 ? (index % 2 ? 'R>L' : 'L>R') : sides[index % 6] }));
  for (const m of members) insert('dispatch_members', { id: m.id, serial_no: m.n, name: m.name, nickname: m.nickname,
    weight: m.weight, preference: m.preference, active: m.n > 42 ? 0 : 1, notes: '' });

  // 賽務資料：1–10 完整、11–16 缺部分、其餘未登錄。
  for (const m of members.slice(0, 16)) {
    const full = m.n <= 10;
    insert('member_profiles', { member_id: m.id, contact: 'demo-contact-' + m.n,
      emergency_contact_name: full ? '展示聯絡人' + m.n : null,
      emergency_contact_phone: full ? 'demo-emergency-' + m.n : null,
      birthday: full || m.n % 2 ? `199${m.n % 10}-0${1 + m.n % 9}-15` : null,
      notes: m.n === 1 ? '合成賽務備註' : null, created_at: now, updated_at: now });
  }
  // 照片：1–8 圖片、9 只有 PDF，其餘缺照片。
  for (const m of members.slice(0, 9)) {
    const isPdf = m.n === 9, extension = isPdf ? 'pdf' : 'png';
    const key = `demo/photos/${m.n}.${extension}`, type = isPdf ? 'application/pdf' : 'image/png';
    const size = addObject(key, type, isPdf ? pdf() : photo(m.n));
    insert('member_race_attachments', { id: uuid(3, m.n), member_id: m.id, object_key: key,
      filename: `展示照片${m.n}.${extension}`, content_type: type, size, uploaded_by: 'demo_super',
      created_at: now, updated_at: now });
  }

  const races = [['展示端午龍舟賽', [1, 2, 3, 9, 11, 13, 17, 18, 19, 20]],
    ['展示秋季盃', [1, 4, 5, 12, 21, 22]], ['展示新秀邀請賽', []]];
  races.forEach(([name, roster], r) => {
    const raceId = uuid(4, r + 1);
    insert('race_events', { id: raceId, name, groups_json: '["公開組","混合組","女子組"]', created_at: now, updated_at: now });
    roster.forEach((n, i) => insert('race_entries', { id: uuid(5, (r + 1) * 100 + i), race_id: raceId,
      member_id: members[n - 1].id, interest_status: ['interested', 'interested', 'undecided'][i % 3],
      group_name: i % 4 === 3 ? null : ['公開組', '混合組'][i % 2], responded_at: now, created_at: now, updated_at: now }));
    if (r < 2) insert('race_officers', { race_id: raceId, account_id: officerId, assigned_by: 'demo_super', created_at: now });
  });

  sqlite.prepare("UPDATE fee_methods SET instructions=? WHERE id='bank_transfer'").run('展示用帳戶，請勿匯款');
  sqlite.prepare("UPDATE fee_methods SET instructions=? WHERE id='line_pay'").run('展示用說明，請勿付款');
  const methods = [['bank_transfer', '銀行轉帳'], ['line_pay', 'LINE Pay'], ['other', '其他']];
  [['展示年度隊費', 1500, 'required'], ['展示尾牙', 800, 'voluntary'], ['展示隊遊', 2500, 'voluntary'],
    ['展示賽事報名費', 600, 'required']].forEach(([name, amount, kind], f) => {
    const feeId = uuid(6, f + 1);
    insert('fee_items', { id: feeId, name, default_amount: amount, fee_kind: kind, created_at: now, updated_at: now });
    members.slice(0, 18).forEach((m, i) => {
      const row = { fee_id: feeId, member_id: m.id, created_at: now, updated_at: now,
        amount_override: i === 4 ? amount - 100 : null };
      if (i > 0 && (i + f) % 3 === 0) {
        const [methodId, methodName] = methods[(i + f) % 2 === 0 ? 0 : i % 5 === 0 ? 2 : 1];
        Object.assign(row, { paid_at: now, paid_amount: (row.amount_override ?? amount) - (i === 9 ? 50 : 0),
          payment_method_id: methodId, payment_method_name: methodName,
          payment_note: methodId === 'other' ? '展示：現金交付' : '',
          bank_last5: methodId === 'bank_transfer' ? '00000' : null });
        // 保留一部分「已繳但缺證明」以展示提示。
        if (i % 4 !== 3) {
          const key = `demo/proofs/${f}-${i}.png`;
          Object.assign(row, { proof_key: key, proof_filename: '展示繳費證明.png', proof_content_type: 'image/png',
            proof_size: addObject(key, 'image/png', receipt(i)) });
        }
      }
      insert('fee_entries', row);
    });
  });

  [['展示版說明', '本站為展示版，所有人名、金額與照片皆為虛構資料。', '隊務公告', 0, 1, 'shared'],
    ['本週練習集合時間', '請提早十五分鐘到碼頭熱身。', '練習通知', -2, 1, 'shared'],
    ['年度尾牙調查', '請至繳費頁查看展示項目。', '聚餐活動', -9, 0, 'shared'],
    ['新生體驗日', '歡迎攜帶換洗衣物。', '新生招募', -20, 0, 'shared'],
    ['賽事照片補件', '缺照片的隊員請向賽務索取補件連結。', '其他', -30, 0, 'official']]
    .forEach(([title, body, category, offset, pinned, audience], n) => insert('notices', { id: uuid(7, n + 1),
      title, body, category, publish_date: dateAt(offset), pinned, visible: 1, audience,
      created_at: now, created_by: 'demo_super', updated_at: now, updated_by: 'demo_super' }));

  // 鏡頭 ID 必須對應天氣地點；不放任何真實影像網址。
  [['pb113', '百齡碼頭', '百齡展示鏡頭'], ['pb048', '三腳渡', '三腳渡展示鏡頭'], ['dajia', '大佳', '大佳展示鏡頭']]
    .forEach(([id, location, name], n) => insert('river_cameras', { id, location, name, source_name: '展示版',
      source_code: id, provider: '未串接', image_url: '', watch_url: '', backup_url: '',
      description: '展示版未串接河道影像。', mode: 'pending', sort_order: n, active: 1 }));

  // LINE 綁定位置（無頭像網址，顯示佔位）。
  for (const n of [1, 2, 3]) insert('line_bindings', { line_user_id: 'demo-line-member-' + n,
    member_id: members[n - 1].id, bound_at: now, display_name: '展示 LINE ' + n });
  insert('account_line_logins', { account_id: officerId, line_sub: 'demo-line-account', line_name: '展示 LINE 幹部', linked_at: now });
  insert('site_settings', { key: 'fee_registration_enabled', value: '1' });
  insert('site_settings', { key: 'dispatch.namesPublic', value: '1' });

  // 排船走正式 API，確保快照格式與正式版一致。
  const token = 'd'.repeat(64);
  insert('sessions', { token_hash: createHash('sha256').update(token).digest('hex'), account_id: superId,
    auth_version: 0, expires_at: Date.now() + 600000 });
  const post = async (action, body) => {
    const response = await worker.fetch(new Request('https://demo.invalid/api/admin/dispatch/' + action, {
      method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json',
        Origin: 'https://demo.invalid', Cookie: '__Host-rp_session=' + token } }), { DB });
    const data = await response.json();
    const failed = data.results?.find(item => item.error);
    if (!response.ok || failed) throw new Error(action + ': ' + JSON.stringify(failed ?? data));
    return data;
  };
  for (const [p, offset] of [-21, -14, -7, 5, 12, 19].entries()) {
    const { id: practiceId } = await post('practice', { date: dateAt(offset),
      venue: ['百齡碼頭', '三腳渡', '大佳'][p % 3], starts: '09:00', ends: '11:00', notes: '展示場次' });
    for (let b = 0; b < (offset > 0 ? 2 : 1); b++) {
      const roster = members.slice(b * 20, b * 20 + 20);
      const { id } = await post('boat', { practiceId, name: ['展示一號船', '展示二號船'][b], rows: 10,
        kind: '大龍舟', training: '出發與節奏', coach: '展示教練', warmup: '展示熱身', helm: '展示舵手', helmWeight: 68,
        seats: roster.map((m, i) => ({ row: Math.floor(i / 2) + 1, side: i % 2 ? 'R' : 'L', name: m.nickname,
          memberId: m.id, weight: m.weight, preference: m.preference })) });
      const version = table => sqlite.prepare(`SELECT version FROM ${table[0]} WHERE id=?`).get(table[1]).version;
      // 最後一個場次保留草稿，展示發布操作。
      if (offset !== 19) await post('publish', { id, version: version(['dispatch_boats', id]),
        practiceVersion: version(['dispatch_practices', practiceId]), visible: true });
    }
  }

  // 守衛：只允許套用在全空資料庫或既有展示資料庫，避免誤覆蓋正式資料。
  const statements = [
    'DROP TABLE IF EXISTS demo_seed_guard',
    'CREATE TABLE demo_seed_guard(ok INTEGER NOT NULL CHECK(ok=1))',
    "INSERT INTO demo_seed_guard SELECT CASE WHEN EXISTS(SELECT 1 FROM site_settings WHERE key='demo.dataset') " +
      'OR (NOT EXISTS(SELECT 1 FROM accounts) AND NOT EXISTS(SELECT 1 FROM dispatch_members) ' +
      'AND NOT EXISTS(SELECT 1 FROM notices)) THEN 1 ELSE 0 END',
    'DROP TABLE demo_seed_guard',
    `INSERT OR REPLACE INTO site_settings(key,value) VALUES ('demo.dataset',${literal(day)})`,
    'CREATE TABLE IF NOT EXISTS demo_objects(key TEXT PRIMARY KEY NOT NULL, body BLOB NOT NULL)',
    'DELETE FROM demo_objects', 'DELETE FROM sessions', 'DELETE FROM login_limits',
    ...[...tables].reverse().map(table => 'DELETE FROM ' + table),
    "DELETE FROM site_settings WHERE key<>'demo.dataset'",
  ];
  for (const table of [...tables, 'site_settings']) {
    for (const row of sqlite.prepare('SELECT * FROM ' + table).all()) {
      statements.push(`INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.values(row).map(literal).join(',')})`);
    }
  }
  return { sql: statements.map(line => line + ';').join('\n--> statement-breakpoint\n') + '\n', objects };
}
