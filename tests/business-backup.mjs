// 每週自動 JSON 備份 Worker 的回歸測試（合成資料，不連線）。
// 新增資料表或欄位時這裡會先失敗：要備份就加進 scripts/backup/business-worker.mjs 並重新部署；不備份就加進下面的清單。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const source = readFileSync(new URL('../scripts/backup/business-worker.mjs', import.meta.url), 'utf8');
const { default: worker, tables } = await import('data:text/javascript;base64,' + Buffer.from(source + '\nexport { tables };').toString('base64'));

// 備份的表裡，刻意不備份的欄位
const skippedColumns = {
  notices: 'audience', accounts: 'password_hash must_change auth_version member_id avatar', audit_log: 'detail',
  dispatch_members: 'name notes line_contact_id instagram_account',
  fee_entries: 'proof_key proof_filename proof_content_type proof_size',
};
// 刻意不備份的表：賽務與個資、登入與連線、LINE，以及尚未列入每週備份的功能
const skippedTables = `account_line_logins account_password_resets account_roles activities activity_categories activity_order_lines activity_registration_changes
  activity_registrations ai_connections content_translations fee_activities fee_activity_item_sizes fee_activity_items fee_activity_options fee_entry_changes fee_methods
  fee_seasons feedback line_bindings line_registrations login_limits match_access match_hidden match_pairs match_people match_photos match_profiles match_settings match_swipes
  member_claim_links member_profiles member_race_attachments notice_categories notifications practice_attendance practice_days practice_intention_exceptions practice_intentions
  privacy_acknowledgements push_subscriptions race_attachments race_entries race_events race_field_values race_fields race_file_deletions race_links race_officers registration_links
  row_routes seasons sessions`.split(/\s+/);

const db = new DatabaseSync(':memory:');
const drizzle = new URL('../drizzle/', import.meta.url);
for (const name of readdirSync(drizzle).filter(name => name.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(name, drizzle), 'utf8'));
const hint = '：要備份就加進 scripts/backup/business-worker.mjs，不備份就加進 tests/business-backup.mjs 的清單';
const existing = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(row => row.name).sort();
assert.deepEqual(existing, [...tables.map(([, table]) => table), ...skippedTables].sort(), '資料表清單不符' + hint);
for (const [, table, columns] of tables) {
  const actual = db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name).sort();
  assert.deepEqual(actual, [...columns.split(','), ...(skippedColumns[table]?.split(' ') ?? [])].sort(), table + ' 欄位不符' + hint);
}

db.exec('DELETE FROM river_cameras; DELETE FROM site_settings;');
const insert = (table, row) => db.prepare(`INSERT INTO ${table} (${Object.keys(row)}) VALUES (${Object.keys(row).map(() => '?')})`).run(...Object.values(row));
const at = '2026-12-27T00:00:00.000Z';
for (const id of ['m1', 'm2']) insert('dispatch_members', { id, name: '不可外流' + id, nickname: '合成' + id, active: 1, notes: '不可外流', preference: '左', serial_no: '90' + id.slice(1) });
insert('fee_items', { id: 'f1', name: '合成隊費', default_amount: 500, created_at: at, updated_at: at });
insert('fee_entries', { fee_id: 'f1', member_id: 'm1', version: 1, created_at: at, updated_at: at, paid_at: at, paid_amount: 500, payment_method_name: '合成轉帳', payment_note: '合成備註「引號」\n第二行', bank_last5: '01234',
  proof_key: 'proof-secret', proof_filename: 'proof-secret.jpg', proof_content_type: 'image/jpeg', proof_size: 10 });
insert('fee_entries', { fee_id: 'f1', member_id: 'm2', version: 1, created_at: at, updated_at: at });
insert('site_settings', { key: 'dispatch.sheet', value: JSON.stringify({ id: 'sheet', secret: '不可外流' }) });
insert('site_settings', { key: 'other', value: '不可外流' });

const key = 'a'.repeat(64);
let executed = [], change = null;
const statement = query => ({ run: () => { executed.push(query); const results = db.prepare(query).all().map(row => ({ ...row })); return { success: true, results: change?.(query, results) ?? results }; } });
const env = { BACKUP_KEY_HASH: createHash('sha256').update(key).digest('hex'), DB: { prepare: statement, batch: async list => list.map(item => item.run()) } };
const call = (path, options = {}) => worker.fetch(new Request('https://backup.invalid' + path, { headers: { 'x-rainbow-backup-key': key }, ...options }), env);
const v2 = '/api/service-backup-v2.json', v1 = '/api/service-backup.json';

const response = await call(v2), text = await response.text(), snapshot = JSON.parse(text);
assert.equal(response.status, 200);
assert.equal(response.headers.get('cache-control'), 'no-store');
assert.equal(snapshot.format, 'rainbow-punch-business-safe-v2');
assert.equal(snapshot.complete, true);
assert.deepEqual(Object.keys(snapshot.tables), tables.map(([name]) => name));
for (const [name, table, , , where] of tables) {
  const count = db.prepare(`SELECT count(*) AS n FROM ${table}${where ? ' WHERE ' + where : ''}`).get().n;
  assert.equal(snapshot.counts[name], count); assert.equal(snapshot.tables[name].length, count);
}
const [paid, unpaid] = snapshot.tables.feeEntries;
assert.deepEqual([paid.member_id, paid.paid_amount, paid.bank_last5, paid.payment_note], ['m1', 500, '01234', '合成備註「引號」\n第二行'], '末五碼與備註要完整保留');
assert.deepEqual([unpaid.member_id, unpaid.paid_at, unpaid.bank_last5], ['m2', null, null]);
assert.doesNotMatch(text, /proof|不可外流/);
assert.equal(await (await call(v2)).text(), text, '內容沒變時輸出必須相同，才不會重複存檔');
assert.ok(executed.every(query => query.startsWith('SELECT ')), '只能讀取');

// 舊網址維持原格式，讓尚未更新的 Apps Script 繼續成功
const old = await (await call(v1)).json();
assert.equal(old.format, 'rainbow-punch-business-safe-v1');
assert.deepEqual(Object.keys(old.tables), 'notices cameras members practices boats publications accounts auditLog settings'.split(' '));

for (const path of [v1, v2]) {
  assert.equal((await call(path, { headers: {} })).status, 401);
  assert.equal((await call(path, { headers: { 'x-rainbow-backup-key': 'b'.repeat(64) } })).status, 401);
  assert.equal((await call(path, { method: 'POST' })).status, 405);
  assert.equal((await call(path + '?table=accounts')).status, 404);
}
assert.equal((await call('/api/constructor')).status, 404);
change = (query, results) => /FROM fee_entries ORDER/.test(query) ? results.slice(1) : results;
assert.equal((await call(v2)).status, 503, '筆數不符不得當成完整備份');
console.log('Business backup worker: PASS');
