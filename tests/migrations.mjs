// 0061 為共同開發前的已上線基準；往後每一筆 migration 都須讓前一版 schema 仍可使用。
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const root = new URL('../', import.meta.url);
const rules = JSON.parse(readFileSync(new URL('./contracts/migrations.json', import.meta.url)));
const names = readdirSync(new URL('drizzle/', root)).filter(name => name.endsWith('.sql')).sort();
const hash = text => createHash('sha256').update(text).digest('hex');
const source = name => readFileSync(new URL('drizzle/' + name, root));
for (const [name, digest] of Object.entries(rules.baseline)) {
  assert.ok(names.includes(name), '已部署 migration 不可刪除：' + name);
  assert.equal(hash(source(name)), digest, '已部署 migration 不可修改：' + name);
}
// GitHub push/PR 額外保護基準之後已存在於目標分支的 migrations。
const base = process.env.RP_MIGRATION_BASE;
if (base && /^[a-f0-9]{40}$/.test(base) && !/^0+$/.test(base)) {
  const changed = execFileSync('git', ['diff', '--name-status', '--no-renames', base, 'HEAD', '--', 'drizzle/'], { cwd: root, encoding: 'utf8' }).trim();
  assert.deepEqual(changed.split('\n').filter(line => line && !line.startsWith('A\t')), [], '不得改／刪既有 migration；新增下一號即可。');
}

const quote = name => "'" + name.replaceAll("'", "''") + "'";
const canonical = value => JSON.stringify(value);
function snapshot(db) {
  const tables = db.prepare("SELECT name,type FROM sqlite_schema WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  return Object.fromEntries(tables.map(({ name, type }) => {
    const columns = db.prepare('PRAGMA table_xinfo(' + quote(name) + ')').all();
    const unique = db.prepare('PRAGMA index_list(' + quote(name) + ')').all().filter(index => index.unique).map(index => ({
      columns: db.prepare('PRAGMA index_xinfo(' + quote(index.name) + ')').all().filter(c => c.key).map(c => [c.name,c.desc,c.coll]),
      partial: index.partial ? db.prepare('SELECT sql FROM sqlite_schema WHERE name=?').get(index.name)?.sql : null,
    })).map(canonical);
    const foreign = db.prepare('PRAGMA foreign_key_list(' + quote(name) + ')').all().map(({ id, ...fk }) => canonical(fk));
    const table = db.prepare('PRAGMA table_list(' + quote(name) + ')').get();
    return [name, { type, columns: Object.fromEntries(columns.map(({ cid, name: column, ...info }) => [column, info])), unique, foreign, options: [table?.wr, table?.strict] }];
  }));
}
function incompatible(before, after) {
  const problems = [];
  for (const [name, old] of Object.entries(before)) {
    const next = after[name];
    if (!next || next.type !== old.type) { problems.push('移除或變更表／view ' + name); continue; }
    if (canonical(old.options) !== canonical(next.options)) problems.push('變更表模式 ' + name);
    for (const [column, spec] of Object.entries(old.columns)) {
      if (!Object.hasOwn(next.columns, column)) problems.push('移除欄位 ' + name + '.' + column);
      else if (canonical(next.columns[column]) !== canonical(spec)) problems.push('變更欄位 ' + name + '.' + column);
    }
    for (const [column, spec] of Object.entries(next.columns)) {
      if (!Object.hasOwn(old.columns,column) && (spec.pk || (spec.notnull && !spec.hidden && (spec.dflt_value === null || /^\(?NULL\)?$/i.test(spec.dflt_value))))) problems.push('新增舊 INSERT 無法省略的欄位 ' + name + '.' + column);
    }
    if (next.unique.some(key => !old.unique.includes(key))) problems.push('新增／變更 UNIQUE ' + name);
    if (next.foreign.some(key => !old.foreign.includes(key))) problems.push('新增／變更 FOREIGN KEY ' + name);
  }
  return problems.sort();
}
const db = new DatabaseSync(':memory:');
try {
  db.exec('PRAGMA foreign_keys=ON');
  const baselineNumber = Math.max(...Object.keys(rules.baseline).map(name => Number(name.split('_')[0])));
  const numbers = names.map(name => Number(name.split('_')[0]));
  assert.ok(numbers.every(Number.isSafeInteger) && new Set(numbers).size === numbers.length, 'migration 編號無效或重複');
  let previous = baselineNumber;
  const used = new Set();
  for (const name of names) {
    const number = Number(name.split('_')[0]);
    if (number <= baselineNumber) {
      assert.ok(Object.hasOwn(rules.baseline, name), '不補舊 migration 編號：' + name);
      db.exec(source(name).toString());
      continue;
    }
    assert.equal(number, previous + 1, 'migration 必須接續編號：' + name);
    previous = number;
    const before = snapshot(db);
    db.exec(source(name).toString());
    const issues = incompatible(before, snapshot(db));
    const exception = rules.exceptions[name];
    if (exception) {
      assert.ok(typeof exception.reason === 'string' && exception.reason.trim(), '不相容 migration 需寫明已協調理由：' + name);
      assert.deepEqual(issues, [...exception.changes].sort(), name + ' 實際差異與已確認例外不符');
      used.add(name);
    } else assert.deepEqual(issues, [], name + ' 可能使舊 Worker 失效：\n' + issues.join('\n') + '\n先採相容遷移；確有必要時，由站主記錄具體例外與部署時序。');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [], name + ' 外鍵檢查失敗');
  }
  assert.deepEqual(Object.keys(rules.exceptions).filter(name => !used.has(name)), [], '未使用的 migration 例外');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  // 驗證防線本身：可省略欄位允許，drop、重命名、新增唯一限制、必要欄位必須攔下。
  const sample = new DatabaseSync(':memory:');
  sample.exec('CREATE TABLE demo(id INTEGER PRIMARY KEY, name TEXT)');
  const before = snapshot(sample);
  sample.exec("ALTER TABLE demo ADD COLUMN extra TEXT DEFAULT ''; CREATE INDEX ix_demo ON demo(name)");
  assert.deepEqual(incompatible(before, snapshot(sample)), []);
  sample.exec('ALTER TABLE demo RENAME COLUMN name TO renamed; ALTER TABLE demo ADD COLUMN required TEXT NOT NULL; CREATE UNIQUE INDEX uk_demo ON demo(renamed)');
  const changes = incompatible(before, snapshot(sample));
  assert.ok(changes.includes('移除欄位 demo.name') && changes.includes('新增舊 INSERT 無法省略的欄位 demo.required') && changes.includes('新增／變更 UNIQUE demo'));
  sample.close();
  console.log('Migration 完整性與向後 schema 相容性通過。');
} finally { db.close(); }
