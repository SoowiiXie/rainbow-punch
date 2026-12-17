#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
dist_root="$project_root/dist"

rm -rf "$dist_root"
mkdir -p "$dist_root/server" "$dist_root/.openai"
cat "$project_root"/worker/{index,manage,themes,dispatch,sheets,river,export,mcp-schema,mcp,pages}.js > "$dist_root/server/index.js"
cat "$project_root/web/dispatch-table.js" >> "$dist_root/server/index.js"
node - "$project_root" "$dist_root/server/index.js" <<'NODE'
const { readFileSync, appendFileSync, readdirSync } = require('node:fs');
const [root, output] = process.argv.slice(2);
for (const [binding, path] of Object.entries({ styles: 'site.css', adminScript: 'admin.js', dispatchScript: 'dispatch.js',
  tableScript: 'dispatch-table.js', riverScript: 'river.js', navigationScript: 'navigation.js' })) {
  const source = readFileSync(root + '/web/' + path, 'utf8');
  const script = binding === 'riverScript'
    ? source + '\n' + readFileSync(root + '/web/river-weather.js', 'utf8') + '\nvoid loadRiverPage();\n'
    : source;
  appendFileSync(output, '\nconst ' + binding + ' = ' + JSON.stringify(script) + ';\n');
}
const campaignDirectory = root + '/web/campaign/';
const imageTypes = { png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp' };
const campaignAssets = Object.fromEntries(readdirSync(campaignDirectory).map(name => {
  const type = imageTypes[name.split('.').pop()];
  if (!type) throw new Error('Unsupported campaign asset: ' + name);
  return [name, { type, base64: readFileSync(campaignDirectory + name, 'base64') }];
}));
appendFileSync(output, '\nconst campaignAssets = ' + JSON.stringify(campaignAssets) + ';\n');
NODE
cp "$project_root/.openai/hosting.json" "$dist_root/.openai/hosting.json"
cp -R "$project_root/drizzle" "$dist_root/drizzle"

echo "Built $dist_root"

if [[ "${WORKERS_CI:-}" == 1 && "${WORKERS_CI_BRANCH:-}" == cloudflare-test ]]; then
  node --input-type=module <<'CLOUDFLARE_SMOKE'
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\/\/[^\n]*\n/, ''));
const database = config.d1_databases[0];
assert.equal(config.name, 'rainbow-punch-test');
assert.equal(database.database_name, 'rainbow-punch-test');
assert.equal(database.database_id, 'f9957d79-3ca9-4d7e-9f19-8f8cb5d07dab');

const base = 'https://rainbow-punch-test.e64009117.workers.dev';
const id = randomUUID();
const username = 'smoke-' + randomBytes(8).toString('hex');
const password = randomBytes(24).toString('base64url');
const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex');
const packed = ['pbkdf2-sha256', '100000', salt.toString('hex'), hash].join('$');
const created = new Date().toISOString();
const venue = '合成場地 ' + username;
let cookie;

function d1(statement, step) {
  try {
    execFileSync('npx', ['--yes', 'wrangler', 'd1', 'execute', database.database_name,
      '--remote', '--command', statement], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000 });
  } catch {
    throw new Error('測試 D1 ' + step + '失敗。');
  }
}

async function call(path, expected, body) {
  const headers = new Headers({ Origin: base });
  if (cookie) headers.set('Cookie', cookie);
  if (body) headers.set('Content-Type', 'application/json');
  const response = await fetch(base + path, {
    headers, redirect: 'error', signal: AbortSignal.timeout(12000),
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  });
  assert.equal(response.status, expected, path + ' 未回傳預期的 HTTP 狀態');
  if (path === '/api/session' && body) {
    cookie = response.headers.get('Set-Cookie')?.split(';')[0];
    assert.ok(cookie, '登入後未建立測試工作階段。');
  }
  return response.json();
}

try {
  d1(`INSERT INTO accounts (id,username,position,role,active,password_hash,must_change,created_at,updated_at)
      VALUES ('${id}','${username}','合成測試','super',1,'${packed}',0,'${created}','${created}');`, '建立合成帳號');
  await call('/api/admin/export', 401);
  await call('/api/session', 200, { username, password });
  const input = {
    name: '合成船次', rows: 2, helm: '合成舵手', helmWeight: 70,
    practice: { date: '2026-12-17', venue, starts: '09:00', ends: '10:00' },
    seats: [
      { side: 'L', row: 1, name: '合成左槳', weight: 70.5, preference: 'L' },
      { side: 'R', row: 1, name: '合成右槳', weight: 75, preference: 'R' },
    ],
  };
  const imported = await call('/api/admin/dispatch/import', 200, { items: [input] });
  const boatId = imported.results[0]?.id;
  assert.ok(boatId, '合成排船未寫入。');
  const backup = await call('/api/admin/export', 200);
  assert.equal(backup.boats.find(boat => boat.id === boatId)?.weights?.total, 215.5);
  assert.ok(backup.accounts.some(account => account.id === id), '匯出未包含合成帳號資料。');
  assert.ok(!JSON.stringify(backup).includes(packed), '匯出包含帳號驗證資料。');
  console.log('Cloudflare 正式執行環境驗證通過：合成帳號登入、排船匯入、重量及完整 JSON 匯出。');
} finally {
  d1(`DELETE FROM dispatch_boats WHERE practice_id IN (SELECT id FROM dispatch_practices WHERE venue='${venue}');
      DELETE FROM dispatch_practices WHERE venue='${venue}';
      DELETE FROM audit_log WHERE actor='${username}';
      DELETE FROM sessions WHERE account_id='${id}';
      DELETE FROM accounts WHERE id='${id}';`, '清除合成資料');
  console.log('已清除合成帳號、登入狀態及測試船次。');
}
CLOUDFLARE_SMOKE
fi
