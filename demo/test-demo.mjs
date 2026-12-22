// 驗證展示版建置：資料可重複套用、不覆蓋非展示資料庫、主要功能有資料。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { memoryD1 } from './seed.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const passwords = { demo_super: randomBytes(9).toString('hex'), demo_officer: randomBytes(9).toString('hex') };
execFileSync(process.execPath, ['demo/build-demo.mjs'], { cwd: root, stdio: 'inherit', env: { ...process.env,
  DEMO_SUPER_PASSWORD: passwords.demo_super, DEMO_ADMIN_PASSWORD: passwords.demo_officer,
  DEMO_SITE_ORIGIN: 'https://demo.example', DEMO_OUT: 'dist-demo' } });
const { default: worker } = await import(pathToFileURL(root + 'dist-demo/server/index.js'));
const seed = readFileSync(root + 'dist-demo/drizzle/9000_demo_seed_v1.sql', 'utf8');

const real = memoryD1();
real.sqlite.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes,serial_no) VALUES ('keep','x','x','',1,'',1)").run();
assert.throws(() => real.sqlite.exec(seed), /CHECK constraint/);
assert.equal(real.sqlite.prepare('SELECT COUNT(*) AS n FROM dispatch_members').get().n, 1);

const { sqlite, DB } = memoryD1();
sqlite.exec(seed);
sqlite.exec(seed);
assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(), []);
assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM dispatch_members').get().n, 44);
const env = { DB, RP_MCP_RELAY_URL: 'https://relay.invalid/_sites/mcp', RP_MCP_RELAY_PRIVATE_KEY: 'x' };
const base = 'https://demo.example';
let cookie = '';
async function call(path, { method = 'GET', body, form, status = 200 } = {}) {
  const headers = { Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) };
  const response = await worker.fetch(new Request(base + path, { method, headers,
    body: form ?? (body ? JSON.stringify(body) : undefined) }), env);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(response.status, status, path + ' ' + bytes.toString().slice(0, 200));
  const set = response.headers.get('Set-Cookie');
  if (set) cookie = set.split(';')[0];
  return { bytes, text: bytes.toString(), data: response.headers.get('Content-Type')?.includes('json') ? JSON.parse(bytes) : null };
}

for (const path of ['/', '/river', '/dispatch', '/members', '/fees']) await call(path);
assert.ok((await call('/api/dispatch')).data.boats.some(boat => boat.seats.length === 20));
assert.equal((await call('/api/notices')).data.notices.length, 5);
assert.equal((await call('/api/river')).data.cameras.length, 3);
assert.ok((await call('/api/fees?member=4')).data.items.length === 4);

for (const username of ['demo_officer', 'demo_super']) {
  cookie = '';
  await call('/api/session', { method: 'POST', body: { username, password: passwords[username] } });
  const { races } = (await call('/api/admin/races')).data;
  assert.equal(races.length, username === 'demo_super' ? 3 : 2);
}
const profiles = (await call('/api/admin/member-profiles')).data.members;
const withPhoto = profiles.find(member => member.latest_image_attachment_id);
const photoPath = `/api/admin/member-profiles/${withPhoto.member_id}/attachments/${withPhoto.latest_image_attachment_id}?inline=1`;
assert.equal((await call(photoPath)).bytes.subarray(1, 4).toString(), 'PNG');

const proof = sqlite.prepare('SELECT fee_id,member_id FROM fee_entries WHERE proof_key IS NOT NULL LIMIT 1').get();
assert.equal((await call(`/api/admin/fees/${proof.fee_id}/entries/${proof.member_id}/proof`)).bytes.subarray(1, 4).toString(), 'PNG');

// 無 R2 時上傳要明確失敗，不可假裝成功。
const unpaid = sqlite.prepare("SELECT e.fee_id,m.serial_no,COALESCE(e.amount_override,f.default_amount) AS amount FROM fee_entries e JOIN fee_items f ON f.id=e.fee_id JOIN dispatch_members m ON m.id=e.member_id WHERE e.paid_at IS NULL LIMIT 1").get();
const form = new FormData();
for (const [key, value] of Object.entries({ fee_id: unpaid.fee_id, member: unpaid.serial_no, method_id: 'line_pay', amount: unpaid.amount, expected_amount: unpaid.amount }))
  form.set(key, String(value));
form.set('proof', new File([readFileSync(new URL('../web/campaign/rainbow-punch-logo.png', import.meta.url))], 'p.png', { type: 'image/png' }));
form.set('file', form.get('proof'));
const failed = await call('/api/fees', { method: 'POST', form, status: 503 });
assert.match(failed.text, /展示版未啟用檔案上傳/);
assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM fee_entries WHERE proof_key LIKE ?').get('fee%').n, 0);
console.log('通過：展示版合成資料可重複套用、非展示資料庫受保護、登入與主要功能有資料、附件可看、上傳明確停用。');
