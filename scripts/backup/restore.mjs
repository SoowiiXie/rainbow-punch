// 還原到「全新空白」的 D1 與 R2。未加 --apply 只驗證備份檔。
// node scripts/backup/restore.mjs --from <備份目錄> --config <指向新資源的 wrangler 設定> (--remote | --local) [--apply]
import { readFileSync, writeFileSync, rmSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { options, readConfig, wrangler, sha256, openDump, tableCounts, orderedDump, referencedObjects, checkBucketEmpty, repo } from './common.mjs';

const args = options({ from: true, config: true, remote: false, local: false, apply: false });
if (!args.from) throw new Error('需要 --from。');
const from = resolve(args.from);
const manifest = JSON.parse(readFileSync(join(from, 'manifest.json'), 'utf8'));
const problems = [];
const check = (path, expected, label) => {
  if (!existsSync(path)) problems.push('缺少檔案：' + label);
  else if (sha256(path) !== expected) problems.push('校驗不符：' + label);
};
check(join(from, manifest.d1.file), manifest.d1.sha256, manifest.d1.file);
for (const item of manifest.objects) check(join(from, item.file), item.sha256, item.file + '（' + item.key + '）');
if (problems.length) throw new Error('備份驗證失敗\n' + problems.join('\n'));
const dump = openDump(join(from, manifest.d1.file));
const counts = tableCounts(dump);
if (JSON.stringify(counts) !== JSON.stringify(manifest.d1.counts)) problems.push('資料表筆數與清單不符。');
// 以資料庫內容反查附件，清單漏列也要發現。
const saved = new Map(manifest.objects.map(item => [item.key, item]));
const required = referencedObjects(dump);
for (const { key, size, expectedMissing } of required) {
  const item = saved.get(key);
  if (!item) { if (!expectedMissing) problems.push('資料庫引用的附件不在備份中：' + key); }
  else if (statSync(join(from, item.file)).size !== size) problems.push('附件大小與資料庫紀錄不符：' + key);
}
const violations = dump.prepare('PRAGMA foreign_key_check').all();
if (violations.length) problems.push('外鍵關聯不一致 ' + violations.length + ' 筆。');
if (problems.length) throw new Error('備份驗證失敗\n' + problems.join('\n'));
console.log(`備份檔驗證通過：資料表 ${Object.keys(counts).length} 個、附件 ${manifest.objects.length} 個。`);
if (!args.apply) process.exit(0);

if (!args.config || Boolean(args.remote) === Boolean(args.local)) throw new Error('--apply 需要 --config，以及 --remote 或 --local 擇一。');
const config = resolve(args.config);
const where = args.remote ? '--remote' : '--local';
const target = readConfig(config);
const production = readConfig(join(repo, 'wrangler.jsonc'));
if (args.remote && (target.database.database_id === production.database.database_id || target.bucket === production.bucket)) {
  throw new Error('目標是正式資源，拒絕覆寫。請建立新的 D1 與 R2。');
}
const existing = JSON.parse(wrangler(['d1', 'execute', target.database.database_name, where, '--json', '--config', config,
  '--command', "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'"], { capture: true }));
if (existing[0].results[0].n !== 0) throw new Error('目標資料庫不是空的。');
checkBucketEmpty(config, where); // D1 與 R2 都確認空白才寫入
process.umask(0o077);
const ordered = join(from, 'restore.sql');
writeFileSync(ordered, orderedDump(openDump(join(from, manifest.d1.file))));
try {
  wrangler(['d1', 'execute', target.database.database_name, where, '--yes', '--config', config, '--file', ordered]);
} finally { rmSync(ordered); }
for (const { key } of required) {
  const item = saved.get(key); // 舊 manifest 即使含待刪附件，也不寫回 R2。
  wrangler(['r2', 'object', 'put', target.bucket + '/' + item.key, '--file', join(from, item.file),
    '--content-type', item.type, where, '--config', config]);
}
// 舊登入階段與限流紀錄不需要帶回。
wrangler(['d1', 'execute', target.database.database_name, where, '--yes', '--config', config,
  '--command', 'DELETE FROM sessions; DELETE FROM login_limits;']);
console.log('還原完成。請設定 secrets 後部署，步驟見 docs/backup-restore.md。');
