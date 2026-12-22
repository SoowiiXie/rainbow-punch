import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, sep } from 'node:path';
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
  return execFileSync(bin ?? 'npx', bin ? args : ['--yes', 'wrangler@4', ...args], {
    encoding: 'utf8', stdio: ['ignore', capture ? 'pipe' : 'ignore', 'inherit'], maxBuffer: 64 * 1024 * 1024 });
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
  statements.push(...schema.filter(item => item.type !== 'table').map(item => item.sql));
  return statements.map(line => line + ';').join('\n') + '\n';
}
