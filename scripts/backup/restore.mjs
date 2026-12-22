// 還原到「全新空白」的 D1 與 R2。未加 --apply 只驗證備份檔。
// node scripts/backup/restore.mjs --from <備份目錄> --config <指向新資源的 wrangler 設定> (--remote | --local) [--apply]
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { options, readConfig, wrangler, sha256, openDump, tableCounts, orderedDump, repo } from './common.mjs';

const args = options({ from: true, config: true, remote: false, local: false, apply: false });
if (!args.from) throw new Error('需要 --from。');
const from = resolve(args.from);
const manifest = JSON.parse(readFileSync(join(from, 'manifest.json'), 'utf8'));
if (sha256(join(from, manifest.d1.file)) !== manifest.d1.sha256) throw new Error('d1.sql 校驗不符。');
for (const item of manifest.objects) if (sha256(join(from, item.file)) !== item.sha256) throw new Error('附件校驗不符：' + item.file);
const counts = tableCounts(openDump(join(from, manifest.d1.file)));
if (JSON.stringify(counts) !== JSON.stringify(manifest.d1.counts)) throw new Error('資料表筆數與清單不符。');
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
process.umask(0o077);
const ordered = join(from, 'restore.sql');
writeFileSync(ordered, orderedDump(openDump(join(from, manifest.d1.file))));
try {
  wrangler(['d1', 'execute', target.database.database_name, where, '--yes', '--config', config, '--file', ordered]);
} finally { rmSync(ordered); }
for (const item of manifest.objects) {
  wrangler(['r2', 'object', 'put', target.bucket + '/' + item.key, '--file', join(from, item.file),
    '--content-type', item.type, where, '--config', config]);
}
// 舊登入階段與限流紀錄不需要帶回。
wrangler(['d1', 'execute', target.database.database_name, where, '--yes', '--config', config,
  '--command', 'DELETE FROM sessions; DELETE FROM login_limits;']);
console.log('還原完成。請設定 secrets 後部署，步驟見 docs/backup-restore.md。');
