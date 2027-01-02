import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export const repo = fileURLToPath(new URL('../../', import.meta.url));

export function options(flags) {
  const values = {};
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const name = args[i].replace(/^--/, '');
    if (!args[i].startsWith('--') || !(name in flags)) throw new Error('不認識的參數：' + args[i]);
    values[name] = flags[name] ? args[++i] : true;
  }
  return values;
}

export function readConfig(path) {
  const config = JSON.parse(readFileSync(path, 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  const database = config.d1_databases?.find(item => item.binding === 'DB');
  const bucket = config.r2_buckets?.find(item => item.binding === 'ATTACHMENTS');
  if (!database || !bucket) throw new Error(path + ' 缺少 DB 或 ATTACHMENTS 綁定。');
  return { database, bucket: bucket.bucket_name };
}

// WRANGLER_BIN 可指定已安裝的 wrangler；否則用 npx 下載第 4 版。
export function wrangler(args, { capture = false } = {}) {
  const bin = process.env.WRANGLER_BIN;
  const npx = ['--yes', 'wrangler@4', ...args];
  // Windows 的 npx 是 .cmd，不能直接 execFile；改由 node 執行 npm 內附的 npx-cli.js，避免經過 shell。
  const [command, commandArgs] = bin ? [bin, args] : process.platform === 'win32'
    ? [process.execPath, [join(dirname(process.execPath), 'node_modules/npm/bin/npx-cli.js'), ...npx]] : ['npx', npx];
  return execFileSync(command, commandArgs, {
    encoding: 'utf8', stdio: ['ignore', capture ? 'pipe' : 'ignore', 'inherit'], maxBuffer: 64 * 1024 * 1024 });
}

// Wrangler 沒有 r2 object list CLI；用同一套 Wrangler 的公開 Node API 查詢實際 bucket。
export function checkBucketEmpty(config, where) {
  const args = ['--yes', '--package=wrangler@4', 'node', join(repo, 'scripts/backup/r2-empty.mjs'), config, where];
  const [command, commandArgs] = process.platform === 'win32'
    ? [process.execPath, [join(dirname(process.execPath), 'node_modules/npm/bin/npx-cli.js'), ...args]] : ['npx', args];
  execFileSync(command, commandArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

export function insideRepo(path) {
  return (resolve(path) + sep).startsWith(resolve(repo) + sep);
}

export const sha256 = path => createHash('sha256').update(readFileSync(path)).digest('hex');

export function openDump(path) {
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  db.exec(readFileSync(path, 'utf8'));
  return db;
}

export function tableCounts(db) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all();
  return Object.fromEntries(tables.map(({ name }) => [name, db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n]));
}

// D1 匯出檔依建表順序交錯資料，直接匯入會因外鍵指向尚未建立的表而失敗；改為父表優先重排。
export function orderedDump(db) {
  const schema = db.prepare("SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all();
  const tables = new Map(schema.filter(item => item.type === 'table').map(item => [item.name, item.sql]));
  const ordered = [], seen = new Set();
  const visit = name => {
    if (seen.has(name) || !tables.has(name)) return;
    seen.add(name);
    for (const key of db.prepare(`PRAGMA foreign_key_list("${name}")`).all()) visit(key.table);
    ordered.push(name);
  };
  [...tables.keys()].forEach(visit);
  const literal = value => value === null ? 'NULL' : typeof value === 'number' || typeof value === 'bigint' ? String(value)
    : typeof value === 'string' ? "'" + value.replaceAll("'", "''") + "'" : "X'" + Buffer.from(value).toString('hex') + "'";
  const statements = [];
  for (const name of ordered) {
    statements.push(tables.get(name));
    for (const row of db.prepare(`SELECT * FROM "${name}"`).all()) {
      statements.push(`INSERT INTO "${name}" (${Object.keys(row).map(column => `"${column}"`).join(',')}) VALUES (${Object.values(row).map(literal).join(',')})`);
    }
  }
  // AUTOINCREMENT 的下一號（刪過最後一筆時會大於現有最大值）。
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE name='sqlite_sequence'").get()) {
    statements.push('DELETE FROM sqlite_sequence');
    for (const row of db.prepare('SELECT name,seq FROM sqlite_sequence').all()) {
      statements.push(`INSERT INTO sqlite_sequence(name,seq) VALUES (${literal(row.name)},${literal(row.seq)})`);
    }
  }
  statements.push(...schema.filter(item => item.type !== 'table').map(item => item.sql));
  return statements.map(line => line + ';').join('\n') + '\n';
}

// 僅回傳仍有效且未排入刪除的 R2 物件；略過鍵另記錄於 manifest。
export function referencedObjects(db, skipped = []) {
  // 7-2 之前的備份沒有活動表。
  const hasActivities = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='activities'").get();
  const hasLegacyRaceAttachments = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='race_attachments'").get();
  const hasMatch = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='match_photos'").get(); // 0045 起
  const rows = db.prepare(`
    SELECT object_key AS key, content_type AS type, size, status, 'member_race_attachments' AS source FROM member_race_attachments
    ${hasLegacyRaceAttachments ? "UNION ALL SELECT object_key, content_type, size, status, 'race_attachments' FROM race_attachments" : ''}
    UNION ALL SELECT proof_key, proof_content_type, proof_size, 'active', 'fee_entries' FROM fee_entries WHERE proof_key IS NOT NULL${hasActivities ? "\n    UNION ALL SELECT cover_key, cover_type, cover_size, 'active', 'activities' FROM activities WHERE cover_key IS NOT NULL" : ''}${hasMatch ? "\n    UNION ALL SELECT object_key, content_type, size, CASE WHEN account_id IS NULL THEN 'deleted' ELSE 'active' END, 'match_photos' FROM match_photos" : ''}`).all();
  const removed = new Map();
  for (const row of rows) {
    if (row.status !== 'active') removed.set(row.key, { key: row.key, source: row.source, reason: 'deleted' });
  }
  // 舊備份可能尚無刪除佇列；新備份一律以佇列優先，即使另有 active 引用。
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='race_file_deletions'").get()) {
    for (const row of db.prepare('SELECT object_key AS key FROM race_file_deletions').all()) {
      removed.set(row.key, { key: row.key, source: 'race_file_deletions', reason: 'pendingDeletion' });
    }
  }
  skipped.push(...removed.values());
  const objects = new Map();
  for (const { status, ...row } of rows) {
    if (status === 'active' && !removed.has(row.key)) objects.set(row.key, { ...row, expectedMissing: false });
  }
  return [...objects.values()];
}
