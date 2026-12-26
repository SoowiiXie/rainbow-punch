// 站主私人完整備份（唯讀）：D1 全部資料表、資料庫所列 R2 附件、設定清單。
// node scripts/backup/full-backup.mjs --out <Repository 外的新目錄> (--remote | --local) [--config wrangler.jsonc]
import { mkdirSync, writeFileSync, copyFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { options, readConfig, wrangler, insideRepo, sha256, openDump, tableCounts, referencedObjects, repo } from './common.mjs';

const args = options({ out: true, config: true, remote: false, local: false });
if (!args.out || Boolean(args.remote) === Boolean(args.local)) throw new Error('需要 --out，以及 --remote 或 --local 擇一。');
const out = resolve(args.out);
if (insideRepo(out)) throw new Error('備份含個資與密碼雜湊，不可放在 Repository 內。');
if (existsSync(out) && readdirSync(out).length) throw new Error('輸出目錄必須是空的。');
const config = resolve(args.config ?? join(repo, 'wrangler.jsonc'));
const where = args.remote ? '--remote' : '--local';
const { database, bucket } = readConfig(config);
process.umask(0o077);
mkdirSync(join(out, 'r2'), { recursive: true });

const dump = join(out, 'd1.sql');
wrangler(['d1', 'export', database.database_name, where, '--output=' + dump, '--skip-confirmation', '--config', config]);
const db = openDump(dump);
const counts = tableCounts(db);

// 附件鍵值取自資料庫。
const saved = [], missing = [], mismatched = [], skipped = [];
let index = 0;
for (const { key, type, size, source, expectedMissing } of referencedObjects(db, skipped)) {
  const file = `r2/${String(++index).padStart(5, '0')}`; // 不用物件鍵當檔名，避免路徑問題
  try {
    wrangler(['r2', 'object', 'get', bucket + '/' + key, '--file', join(out, file), where, '--config', config]);
    const actual = statSync(join(out, file)).size;
    if (actual !== size) mismatched.push({ key, source, databaseSize: size, actualSize: actual });
    saved.push({ key, type, source, file, size: actual, sha256: sha256(join(out, file)) });
  } catch {
    missing.push({ key, source, expected: expectedMissing });
  }
}

let secretNames = null;
if (args.remote) {
  try { secretNames = JSON.parse(wrangler(['secret', 'list', '--config', config], { capture: true })).map(item => item.name); }
  catch { console.warn('無法讀取 secret 名稱，請對照 docs/backup-restore.md 手動確認。'); }
}
copyFileSync(config, join(out, 'wrangler.config.json'));
let commit = null;
try { commit = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* 非 git 目錄 */ }
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ createdAt: new Date().toISOString(), mode: where.slice(2),
  commit, database: database.database_name, bucket, d1: { file: 'd1.sql', sha256: sha256(dump), counts },
  objects: saved, missing, mismatched, skipped, secretNames }, null, 2));
const unexpected = missing.filter(item => !item.expected);
console.log(`資料表 ${Object.keys(counts).length} 個、附件 ${saved.length} 個、略過待刪／已刪 ${skipped.length} 個、缺 ${missing.length} 個（非預期 ${unexpected.length}）、大小不符 ${mismatched.length} 個。輸出：${out}`);
if (unexpected.length || mismatched.length) process.exitCode = 1;
