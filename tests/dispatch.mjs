import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync, verify } from 'node:crypto';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';

const root = new URL('../', import.meta.url);
const build = readFileSync(new URL('dist/server/index.js', root), 'utf8');
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(build + '\nexport { tsvMatrix, htmlMatrix, parseDispatchMatrix, dragonMarkup, sheetMatrices, weightsMarkup };').toString('base64');
const { default: worker, tsvMatrix, parseDispatchMatrix, dragonMarkup, sheetMatrices, weightsMarkup } = await import(moduleUrl);

function syntheticGrid(name, date, hour, prefix) {
  return [
    [name + date + ' 百齡碼頭'],
    ['大競速' + hour],
    ['教練', '合成教練', '', '', '', '熱身', '合成熱身'],
    ['L', '', '', '', '', 'R'],
    ['1', prefix + ' (A/B)', '77.5', '左>右', '', prefix + ' R', '80', '', '1'],
    ['2', prefix + ' II', '73', '', '', prefix + ' R2', '75', '左<右', '2'],
    ['左重', '150.5', '', '', '', '右重', '155'],
    ['舵手', '合成舵手', '70', '均可', '', '左右差', '-4.5', '總重', '375.5'],
  ].map(row => Array.from({ length: 9 }, (_, i) => row[i] ?? ''));
}
const left = syntheticGrid('測試甲船', '10/12', '09:00-10:30', '合成甲');
const right = syntheticGrid('測試乙船', '10/13', '10:00-11:30', '合成乙');
const below = syntheticGrid('測試丙船', '10/12', '09:30-10:15', '合成丙');
const join = rows => tsvMatrix(rows.map(row => row.join('\t')).join('\n'));
const single = parseDispatchMatrix(join(left), { year: '2026' });
assert.equal(single.length, 1);
assert.deepEqual(single[0].practice, { date: '2026-10-12', venue: '百齡碼頭', starts: '09:00', ends: '10:30' });
assert.equal(single[0].training, '大競速');
assert.equal(single[0].dateBasis, 'selected-year');
const explicit = parseDispatchMatrix(join(syntheticGrid('虛構跨年船', '2025/12/31','09:00-10:30','合成')), { year:'2026' });
assert.equal(explicit[0].practice.date, '2025-12-31');
assert.equal(explicit[0].dateBasis, undefined);
assert.equal(single[0].coach, '合成教練');
assert.equal(single[0].warmup, '合成熱身');
assert.equal(single[0].helm, '合成舵手');
assert.equal(single[0].helmWeight, 70);
assert.equal(single[0].helmPreference, 'both');
assert.equal(single[0].seats[0].name, '合成甲 (A/B)');
assert.equal(single[0].seats[0].preference, 'L>R');
assert.deepEqual(single[0].sourceStats, { left:150.5, right:155, difference:-4.5, total:375.5 });
const mixedRows = left.map((row, i) => ['', ...row, '', '', ...right[i]]);
const mixed = parseDispatchMatrix(join([...mixedRows, [], [], ...below.map(row => ['', ...row])]), { year: '2026' });
assert.deepEqual(mixed.map(boat => [boat.name, boat.practice.date]), [
  ['測試甲船', '2026-10-12'], ['測試乙船', '2026-10-13'], ['測試丙船', '2026-10-12'],
]);
assert.equal(mixed[0].seats.length, 4);
assert.equal(mixed[1].seats.length, 4);
assert.equal(mixed[2].seats.length, 4);
assert.equal(parseDispatchMatrix(join(left))[0].practice.date, '');
const section = parseDispatchMatrix(join(left.slice(4, 6)))[0];
assert.equal(section.seats.length, 4);
assert.match(section.warnings.join(' '), /請補充/);
const errors = structuredClone(left);
errors[4][8] = '3';
assert.match(parseDispatchMatrix(join(errors), { year: '2026' })[0].warnings.join(' '), /排數/);
errors[4][2] = '';
assert.match(parseDispatchMatrix(join(errors), { year: '2026' })[0].warnings.join(' '), /體重未知/);
errors[4][2] = '79';
assert.match(parseDispatchMatrix(join(errors), { year: '2026' })[0].warnings.join(' '), /重算不符/);
assert.match(dragonMarkup({ rows: 3, seats: [{ row: 2, side: 'L', name: '<合成>' }] }), /&lt;合成&gt;/);
assert.equal((dragonMarkup({ rows: 3, seats: [] }).match(/class="dragon-row">/g) ?? []).length, 3);
const riverBoat = { rows: 3, seats: [{ row: 2, side: 'L', name: '合成甲' }, { row: 3, side: 'R', name: '合成乙', other: true }] };
assert.match(dragonMarkup(riverBoat), /dragon-other/);
const partialWeights = { left: 0, right: 0, difference: 0, total: 0, missing: 1, helmMissing: true };
assert.match(weightsMarkup(partialWeights), /已知重量小計[\s\S]*槳手體重未知/);
assert.match(weightsMarkup(partialWeights), /舵手體重未知/);
assert.throws(() => parseDispatchMatrix(join([['單純雜訊']])), /找不到/);

const googleGrid = { sheets: [{ properties: { title: '2026 合成工作表' }, merges: [{ startRowIndex: 10, endRowIndex: 11, startColumnIndex: 2, endColumnIndex: 11 }],
  data: [{ startRow:10, startColumn:2, rowData: left.map((row, y) => ({ values: row.map((formattedValue, x) => ({
    formattedValue, ...(y === 4 && x === 1 ? { userEnteredFormat: { backgroundColorStyle: { rgbColor: { red: 1, green: 0.9, blue: 0.8 } } } } : {}),
  })) })) }] }] };
const [matrix] = sheetMatrices(googleGrid);
assert.equal(matrix.cells[0][0].colspan, 9);
assert.equal(parseDispatchMatrix(matrix.cells, { title: matrix.title })[0].seats[0].other, true);
console.log('解析通過：完整單船、左右並排、上下排列、不同日期、純座位與 Google 合成矩陣');

const sqlite = new DatabaseSync(':memory:');
sqlite.exec('PRAGMA foreign_keys=ON');
for (const file of readdirSync(new URL('drizzle/', root)).sort()) {
  sqlite.exec(readFileSync(new URL('drizzle/' + file, root), 'utf8'));
}

function statement(query, args = []) {
  const run = () => {
    const handle = sqlite.prepare(query);
    const returns = handle.columns().length > 0;
    const result = returns ? handle.all(...args) : handle.run(...args);
    const results = returns ? result.map(row => ({ ...row })) : [];
    return { results, meta: { changes: Number(returns ? 0 : result.changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
}
const env = {
  BOOTSTRAP_CODE: 'synthetic-boot',
  DB: {
    prepare: statement,
    batch(queries) {
      sqlite.exec('BEGIN');
      try {
        const results = queries.map(query => query.run());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  },
};

const cookies = {};
async function query(path, status, data, actor, capture) {
  const headers = new Headers({ 'CF-Connecting-IP': '192.0.2.1' });
  if (actor) headers.set('Cookie', cookies[actor]);
  if (data !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { headers,
    ...(data === undefined ? {} : { method: 'POST', body: JSON.stringify(data) }),
  }), env);
  if (capture && response.headers.has('Set-Cookie')) cookies[capture] = response.headers.get('Set-Cookie').split(';')[0];
  const text = await response.text();
  assert.equal(response.status, status, path + ': ' + text.slice(0, 450));
  return response.headers.get('Content-Type').includes('application/json') ? JSON.parse(text) : text;
}
const admin = '/api/admin/dispatch/';
await query('/api/setup', 201, { code: 'synthetic-boot', username: 'qa-admin', password: '測試長密碼八八八' });
await query('/api/session', 200, { username: 'qa-admin', password: '測試長密碼八八八' }, null, 'first');
await query('/api/password', 200, { current: '測試長密碼八八八', password: '甲乙丙丁戊己庚辛' }, 'first');
await query('/api/session', 401, undefined, 'first');
const superadmin = await query('/api/session', 200, { username: 'qa-admin', password: '甲乙丙丁戊己庚辛' }, null, 'super');
await query('/api/admin/accounts', 400, { username: 'qa-short', position: '合成', role: 'admin', password: 'abc' }, 'super');
const staff = await query('/api/admin/accounts', 201, { username: 'qa-staff', position: '合成訓練長', role: 'admin', password: '甲乙丙丁戊己庚辛', permissions: ['dispatch', 'member_management'] }, 'super');
await query('/api/session', 200, { username: 'qa-staff', password: '甲乙丙丁戊己庚辛' }, null, 'pending');
await query(admin + 'state', 403, undefined, 'pending');
await query('/api/password', 400, { current: '甲乙丙丁戊己庚辛', password: 'abc' }, 'pending');
await query('/api/password', 200, { current: '甲乙丙丁戊己庚辛', password: 'abcd1234' }, 'pending');
await query('/api/session', 200, { username: 'qa-staff', password: 'abcd1234' }, null, 'staff');
await query('/api/admin/accounts/' + staff.id + '/reset', 400, { password: 'abc' }, 'super');
await query('/api/admin/accounts/' + staff.id + '/reset', 200, { password: 'wxyz1234' }, 'super');
await query(admin + 'state', 401, undefined, 'staff');
await query('/api/session', 200, { username: 'qa-staff', password: 'wxyz1234' }, null, 'pending');
await query('/api/password', 200, { current: 'wxyz1234', password: 'abcd1234' }, 'pending');
await query('/api/session', 200, { username: 'qa-staff', password: 'abcd1234' }, null, 'staff');
await query('/api/session', 200, undefined, 'super');

await query(admin + 'state', 401);
await query(admin + 'privacy', 404, { namesPublic:true }, 'super');
await query(admin + 'sheet/read', 424, {}, 'staff');
const member = await query(admin + 'member', 200, { nickname:'合成甲', weight:61.5, preference:'L' }, 'staff');
sqlite.prepare('UPDATE dispatch_members SET nickname=? WHERE id=?').run('合成甲 (A/B)', member.id); // 規則上線前的暱稱：沒改就照常儲存與匯入
let result = await query(admin + 'members/import', 200, { items: [{ nickname:'合成甲 (A/B)', weight:77.5, preference:'both', update:true }, { name:'合成右側', weight:'' }] }, 'staff');
assert.equal(result.results[0].id, member.id);
// 貼上名單更新：空白儲存格不清空原值，姓名空白不當成改名。
const importedRow = () => ({ ...sqlite.prepare('SELECT nickname,weight,preference FROM dispatch_members WHERE id=?').get(member.id) });
const blanks = await query(admin + 'members/import', 200, { items: [{ name:'', nickname:'合成甲 (A/B)', weight:'', preference:'', notes:'', update:true }] }, 'staff');
assert.equal(blanks.results[0].id, member.id, JSON.stringify(blanks.results));
assert.deepEqual(importedRow(), { nickname:'合成甲 (A/B)', weight:77.5, preference:'both' });
const { id: practiceId } = await query(admin + 'practice', 200, { ...single[0].practice, notes:'PRIVATE_NOTIFICATION' }, 'staff');
const boat = { ...single[0], practiceId, rows: 3, notes: 'PRIVATE_DATA',
  seats:single[0].seats.map((seat,index)=>index===0 ? {...seat,memberId:member.id,other:true,notes:'PRIVATE_SEAT'} : seat) };
const saved = await query(admin + 'boat', 200, boat, 'staff');
assert.deepEqual(saved.weights, { left:150.5, right:155, difference:-4.5, total:375.5, missing:0, helm:70, helmMissing:false });
const id = saved.id;
await query(admin + 'boat', 400, { ...boat, name:'衝突座位', seats:[boat.seats[0], boat.seats[0]] }, 'staff');
await query(admin + 'boat', 400, { ...boat, name:'超出座位', rows:1 }, 'staff');
await query(admin + 'boat', 409, { ...boat, name:'衝突隊員', seats:[boat.seats[0]] }, 'staff');
result = await query(admin + 'import', 200, { items:[boat, { ...mixed[1], rows:5 }, { ...mixed[2], rows:6 }] }, 'staff');
assert.equal(result.results[0].status, 409);
assert.ok(result.results[1].id);
assert.ok(result.results[2].id);
result = await query(admin + 'import', 200, { items:[{ ...boat, update: true }] }, 'staff');
assert.equal(result.results[0].id, id);
let state = await query(admin + 'state', 200, undefined, 'staff');
const currentVersion = () => state.boats.find(b => b.id === id).version;
const copied = await query(admin + 'boat', 200, { ...boat, practiceId: null,
  practice: { ...single[0].practice, starts:'10:30', ends:'11:20' },
  name:'測試副本', seats:[{ ...boat.seats[0], side:'R', row:3, weight:'', preference:'L' }] }, 'staff');
assert.equal(copied.weights.missing, 1);
assert.match(copied.warnings.join(' '), /偏好/);
await query('/api/dispatch', 401);

result = await query(admin + 'publish', 200, { id, version:currentVersion(), practiceVersion:1, visible:true }, 'staff');
assert.ok(result.results[0].snapshotId);
// 匿名與未連結隊員的帳號都讀不到船次；頁面外框不含任何排船資料。
await query('/api/dispatch?date=2026-10-12', 401);
await query('/api/dispatch', 404, undefined, 'staff');
await query('/api/me/boats', 401);
assert.deepEqual((await query('/api/me/boats', 200, undefined, 'staff')).boats, [], '船上有未對應的座位，也不會被當成未連結帳號的船次');
for (const actor of [undefined, 'staff', 'super']) assert.doesNotMatch(await query('/dispatch?date=2026-10-12', 200, undefined, actor), /合成|測試甲船|百齡|PRIVATE|77\.5|305\.5/);
const snapshotOf = async () => { const { publications, boats } = await query(admin + 'export', 200, undefined, 'staff'); return publications.find(item => item.id === boats.find(boat => boat.id === id).snapshotId).data; };
// 座位圖改以共用元件驗證（幹部後台使用同一份）。
const draftBoat = (await query(admin + 'state', 200, undefined, 'staff')).boats.find(item => item.id === id);
assert.equal(draftBoat.seats[0].weight, 77.5);
assert.equal(draftBoat.weights.total, 375.5);

state = await query(admin + 'state', 200, undefined, 'staff');
const m = state.members.find(item => item.id === member.id);
await query(admin + 'member', 200, { id:member.id, version:m.version, nickname:'合成新名', weight:99, active:false }, 'staff');
const original = state.boats.find(b => b.id === id);
assert.equal(original.seats[0].memberId, member.id);
await query(admin + 'practice', 200, { id:practiceId, version:1, ...single[0].practice, venue:'新地點' }, 'staff');
await query(admin + 'boat', 200, { ...boat, id, version:currentVersion(), name:'草稿改名', helmWeight:null, helmPreference:'',
  seats:[{ ...boat.seats[0], name:'草稿座位', memberId:member.id, weight:98 }] }, 'staff');
let effective = await snapshotOf();
assert.deepEqual([effective.boat.name, effective.practice.venue, effective.boat.seats[0].weight], ['測試甲船', '百齡碼頭', 77.5], '草稿不影響已公布的快照');
assert.equal((await query(admin + 'state', 200, undefined, 'staff')).boats.find(b => b.id === id).changed, true);
state = await query(admin + 'state', 200, undefined, 'staff');
assert.equal(state.boats.find(b => b.id === copied.id).snapshotId, null);
result = await query(admin + 'publish', 200, { id, version:currentVersion(), practiceVersion:2, visible:true }, 'staff');
assert.ok(result.results[0].snapshotId);
const exported = await query(admin + 'export', 200, undefined, 'staff');
assert.equal(exported.publications.length, 2);
assert.deepEqual(exported.publications.map(snapshot => snapshot.data.boat.seats[0].weight).sort(), [77.5, 98]);
effective = await snapshotOf();
assert.deepEqual([effective.boat.name, effective.practice.venue], ['草稿改名', '新地點']);
assert.equal(exported.publications.find(snapshot=>snapshot.data.boat.helmWeight===70).data.boat.weights.total,375.5);
assert.equal(superadmin.account.role, 'super');
console.log('D1 相容 SQLite 測試通過：四字元、主檔、場次、船次、多船入庫、權重、發布快照、權限與隱私');

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength:2048 });
env.GOOGLE_SHEETS_SERVICE_ACCOUNT = JSON.stringify({ type:'service_account', client_email:'test@synthetic.iam.gserviceaccount.com',
  private_key:privateKey.export({ type:'pkcs8', format:'pem' }) });
await query(admin + 'sheet', 200, { source:'https://docs.google.com/spreadsheets/d/syntheticSheetId123/edit', range:'合成工作表!A1:AJ100' }, 'super');
const altInput = { key:'new', label:'合成第二來源', source:'syntheticOtherSheet456', sheetName:"跨年 O'Neil", cells:'B2:AZ101' };
const alt = await query(admin + 'sheet', 200, altInput, 'super');
const alternatives = (await query(admin + 'state', 200, undefined, 'staff')).sheetSources;
assert.deepEqual(alternatives.map(source => source.label), ['預設試算表', '合成第二來源']);
assert.notEqual(alt.key, 'dispatch.sheet');
assert.doesNotMatch(JSON.stringify(alternatives), /syntheticSheet|syntheticOther|AJ100/);
await query(admin + 'sheet', 403, altInput, 'staff');
await query(admin + 'sheet/test', 403, altInput, 'staff');
await query(admin + 'sheet/read', 404, { key:'syntheticNotConfigured' }, 'staff');
const savedFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (String(url) === 'https://oauth2.googleapis.com/token') {
    const assertion = options.body.get('assertion');
    const [header, claim, signature] = assertion.split('.');
    assert.ok(verify('RSA-SHA256', Buffer.from(header + '.' + claim), publicKey, Buffer.from(signature, 'base64url')));
    assert.equal(JSON.parse(Buffer.from(claim, 'base64url')).scope, 'https://www.googleapis.com/auth/spreadsheets.readonly');
    return Response.json({ access_token:'test-access' });
  }
  assert.equal(url.host, 'sheets.googleapis.com');
  const secondary = url.pathname.endsWith('/syntheticOtherSheet456');
  assert.equal(url.searchParams.get('ranges'), secondary ? "'跨年 O''Neil'!B2:AZ101" : '合成工作表!A1:AJ100');
  assert.equal(options.headers.Authorization, 'Bearer test-access');
  return Response.json(googleGrid);
};
try {
  const read = await query(admin + 'sheet/read', 200, {}, 'staff');
  assert.equal(parseDispatchMatrix(read.matrices[0].cells, { title:read.matrices[0].title })[0].seats[0].other, true);
  const additional = await query(admin + 'sheet/read', 200, { key:alt.key }, 'staff');
  assert.ok(additional.matrices[0].cells.length);
  const probe = await query(admin + 'sheet/test', 200, altInput, 'super');
  assert.deepEqual(probe.sheets, ['2026 合成工作表']);
  assert.equal((await query(admin + 'state', 200, undefined, 'staff')).sheet, null);
  assert.equal((await query(admin + 'state', 200, undefined, 'super')).sheetSettings.length, 2);
} finally {
  globalThis.fetch = savedFetch;
}
console.log('Google 合成傳輸通過：RSA 簽章、唯讀 scope、受限範圍與合併／色彩欄位');

// ---- 地點欄位：訓練與排船共用 ----
{
  const listeners = {};
  const source = browserI18n() + "const esc = value => String(value ?? '').replaceAll('<', '&lt;').replaceAll('\"', '&quot;');\n" + readFileSync(new URL('../shared/venue-field.js', import.meta.url), 'utf8') + '\n({ venueField, practiceVenues })';
  const { venueField, practiceVenues } = vm.runInNewContext(source, { document: { addEventListener: (name, run) => { listeners[name] = run; } } });
  const read = html => ({ options: [...html.matchAll(/<span>([^<]+)<\/span>/g)].map(match => match[1]), checked: html.match(/value="([^"]+)" data-venue-choice checked/)?.[1] ?? null, input: html.match(/<input name="venue"[^>]*>/)[0] });
  const empty = read(venueField('地點', undefined, { required: true }));
  assert.deepEqual([[...practiceVenues], empty.options, empty.checked, / hidden/.test(empty.input)], [['三腳渡', '百齡碼頭', '大佳'], ['三腳渡', '百齡碼頭', '大佳', '其他'], null, true], '不預先選好任何地點');
  assert.doesNotMatch(empty.input, /" required/, '藏起來的輸入框不能設必填，否則無法送出');
  assert.deepEqual([read(venueField('地點', '百齡碼頭')).checked, / hidden/.test(read(venueField('地點', '百齡碼頭')).input)], ['百齡碼頭', true]);
  for (const old of ['大佳碼頭', ' 大佳', '日月潭"<b']) { const field = read(venueField('地點', old, { required: true })); assert.equal(field.checked, 'other', old); assert.ok(field.input.includes(`value="${old.replaceAll('<', '&lt;').replaceAll('"', '&quot;')}"`) && !/ hidden/.test(field.input), '原樣帶出，不改名也不清空'); }
  assert.deepEqual(read(venueField('地點', '', { blank: true })).options.at(-1), '不填');
  const input = { value: '', hidden: true, required: false, dataset: { required: 'true' } };
  const choose = value => { listeners.change({ target: { value, matches: () => true, closest: () => ({ querySelector: () => input }) } }); return [input.value, input.hidden, input.required]; };
  assert.deepEqual([choose('大佳'), choose('other'), choose('三腳渡'), choose('blank')], [['大佳', true, false], ['', false, true], ['三腳渡', true, false], ['', true, false]]);
  const files = ['modules/training/admin.js', 'modules/dispatch/admin.js'].map(path => readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
  for (const file of files) { assert.match(file, /venueField\(/); assert.doesNotMatch(file, /datalist|'三腳渡'/, '選項只寫在 shared/venue-field.js'); }
}
console.log('地點欄位通過：不預選、舊資料原樣帶出、選其他才輸入');
