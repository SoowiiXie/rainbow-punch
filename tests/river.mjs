import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('dist/server/index.js', root));
const { default: worker } = await import('data:text/javascript;base64,' + source.toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) {
  db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
}

function statement(query, args = []) {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args) };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
}
function batch(statements) {
  db.exec('BEGIN');
  try {
    const result = statements.map(s => s.run());
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const camera = { location:'合成碼頭', name:'合成影像', source_name:'合成來源', source_code:'DEMO', provider:'合成機關',
  image_url:'https://example.invalid/snapshot', watch_url:'https://example.invalid/watch',
  mode:'image', active:true, sort_order:20, description:'合成測試說明' };
const env = { DB: { prepare: statement, batch }, BOOTSTRAP_CODE:'SYNTHETIC_ONLY', GOOGLE_SHEETS_SERVICE_ACCOUNT:'SYNTHETIC_GOOGLE_KEY',
  RIVER_INITIAL_CAMERAS: JSON.stringify([{ id:'example-camera', ...camera }, { id:'fallback-camera', ...camera, active:false }]) };
const cookies = {};
async function call(path, status, data, actor, capture) {
  const headers = new Headers({ 'CF-Connecting-IP':'192.0.2.1' });
  if (actor) headers.set('Cookie', cookies[actor]);
  if (data !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, {
    headers, ...(data === undefined ? {} : { method:'POST', body:JSON.stringify(data) }),
  }), env);
  if (capture) cookies[capture] = response.headers.get('Set-Cookie')?.split(';')[0];
  const text = await response.text();
  assert.equal(response.status, status, path + ' ' + text.slice(0, 300));
  const result = response.headers.get('Content-Type').includes('application/json') ? JSON.parse(text) : text;
  return { result, headers:response.headers };
}

await call('/api/setup', 201, { code:'SYNTHETIC_ONLY', username:'test-owner', password:'owner-initial' });
await call('/api/session', 200, { username:'test-owner', password:'owner-initial' }, null, 'first');
await call('/api/password', 200, { current:'owner-initial', password:'owner-changed' }, 'first');
await call('/api/session', 200, { username:'test-owner', password:'owner-changed' }, null, 'owner');
await call('/api/admin/accounts', 201, { username:'test-staff', position:'合成職位', password:'staff-initial', role:'admin' }, 'owner');
await call('/api/session', 200, { username:'test-staff', password:'staff-initial' }, null, 'pending');
await call('/api/password', 200, { current:'staff-initial', password:'staff-changed' }, 'pending');
await call('/api/session', 200, { username:'test-staff', password:'staff-changed' }, null, 'staff');

const initial = (await call('/api/river', 200)).result.cameras[0];
assert.equal(initial.id, 'example-camera');
assert.equal(initial.image_url, camera.image_url);
assert.ok(!Object.hasOwn(initial, 'version'));
await call('/api/admin/river', 401, camera);
await call('/api/admin/river', 400, { ...camera, watch_url:'javascript:alert(1)' }, 'staff');
await call('/api/admin/river', 400, { ...camera, mode:'embed', image_url:'https://example.invalid/embed/abcdefghijk' }, 'staff');
const embed = { ...camera, name:'合成直播', sort_order:10, mode:'embed', image_url:'https://www.youtube.com/embed/abcdefghijk?autoplay=1', backup_url:'https://example.invalid/backup' };
const { id } = (await call('/api/admin/river', 201, embed, 'staff')).result;
let { result: page, headers } = await call('/river', 200);
assert.match(page, /合成碼頭/);
assert.match(page, /data-river-image=/);
assert.match(page, /youtube.com\/embed\/abcdefghijk\?enablejsapi=1/);
assert.doesNotMatch(page, /autoplay=1/);
assert.match(headers.get('Content-Security-Policy'), /frame-src https:\/\/www.youtube.com/);
assert.equal((await call('/api/river', 200)).result.cameras[0].id, id);
await call('/api/admin/river', 200, { ...embed, id, version:1, active:false }, 'staff');
await call('/api/admin/river', 409, { ...embed, id, version:1, active:true }, 'staff');
assert.deepEqual((await call('/api/river', 200)).result.cameras.map(row => row.id), ['example-camera']);
await call('/api/admin/river', 200, { ...camera, id:'example-camera', version:1, mode:'link' }, 'staff');
const entries = (await call('/api/river', 200)).result.cameras;
assert.equal(entries[0].image_url, '');
assert.equal(entries[0].watch_url, camera.watch_url);
assert.equal(db.prepare("SELECT count(*) AS count FROM audit_log WHERE action='river.seeded'").get().count, 1);

await call('/api/admin/notices', 201, { title:'合成公告', body:'業務內容', category:'隊務公告', publish_date:'2026-12-16', visible:false, pinned:false }, 'staff');
db.prepare('INSERT INTO dispatch_members VALUES (?,?,?,?,?,?,?,?)').run('demo-member','合成隊員','測試',65,'L',1,'合成私人備註',1);
db.prepare('INSERT INTO dispatch_practices VALUES (?,?,?,?,?,?,?,?)').run('demo-practice','2026-12-16','合成碼頭','合成碼頭','10:00','11:00','',1);
const details = { name:'合成船', rows:10 };
const seats = [{ side:'L', row:1, memberId:'demo-member', name:'合成隊員', weight:65, preference:'L', notes:'合成私人備註' }];
db.prepare('INSERT INTO dispatch_boats VALUES (?,?,?,?,?,?,?)').run('demo-boat','demo-practice','合成船',JSON.stringify(details),JSON.stringify(seats),1,'demo-release');
db.prepare('INSERT INTO dispatch_publications VALUES (?,?,?,?,?)').run('demo-release','demo-boat','2026-12-16T02:00Z',0,JSON.stringify({
  boat:{ ...details, seats }, practice:{ id:'demo-practice' },
}));
db.prepare('INSERT INTO site_settings VALUES (?,?)').run('api_token','SYNTHETIC_NEVER_EXPORT');
db.prepare('INSERT INTO site_settings VALUES (?,?)').run('dispatch.sheet',JSON.stringify({id:'demo-sheet',range:'合成表!A1:B2',token:'SYNTHETIC_NEVER_EXPORT'}));
db.prepare('INSERT INTO site_settings VALUES (?,?)').run('dispatch.namesPublic','0');

await call('/api/admin/export', 401);
await call('/api/admin/export', 403, undefined, 'staff');
const exported = await call('/api/admin/export', 200, undefined, 'owner');
const data = exported.result;
assert.match(exported.headers.get('content-disposition'), /^attachment;/);
assert.equal(exported.headers.get('cache-control'), 'no-store');
assert.equal(data.schemaVersion, 3);
assert.ok(Number.isFinite(Date.parse(data.exportedAt)));
assert.equal(data.notices[0].title, '合成公告');
assert.equal(data.cameras.find(c => c.id === id).active, 0);
assert.equal(data.boats[0].seats[0].memberId, data.members[0].id);
assert.equal(data.boats[0].practiceId, data.practices[0].id);
assert.equal(data.boats[0].snapshotId, data.publications[0].id);
assert.equal(data.publications[0].data.boat.seats[0].weight, 65);
assert.deepEqual(Object.keys(data.accounts[0]).sort(), ['active','id','position','role','username']);
assert.ok(data.auditLog.some(log => log.action === 'river.updated'));
assert.deepEqual(data.settings, { 'dispatch.namesPublic':false, 'dispatch.sheet':{id:'demo-sheet',range:'合成表!A1:B2'} });
assert.doesNotMatch(JSON.stringify(data), /password_hash|token_hash|must_change|SYNTHETIC_|pbkdf2/);
const sources = JSON.parse(env.RIVER_INITIAL_CAMERAS);
sources.find(row => row.id === 'fallback-camera').mode = 'link';
env.RIVER_INITIAL_CAMERAS = JSON.stringify({ rows:sources, fallbackId:'fallback-camera' });
await call('/api/river', 200);
const corrected = (await call('/api/admin/river', 200, undefined, 'staff')).result.cameras.find(row => row.id === 'fallback-camera');
assert.equal(corrected.mode, 'link');
assert.equal(corrected.version, 2);
assert.equal(db.prepare("SELECT value FROM site_settings WHERE key='river.seed.v1'").get().value, '2');
console.log('通過：來源一次初始化、一般管理員新增修改排序停用、即時讀回、網址限制、未授權拒絕、完整匯出關聯及祕密隔離。');
