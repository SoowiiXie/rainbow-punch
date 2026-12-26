// 由 restore.mjs 呼叫；只列出目標 bucket 至多一個物件，不寫入任何資料。
// npx --package=wrangler@4 node scripts/backup/r2-empty.mjs <config> (--local | --remote)
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { dirname, join, delimiter, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [configPath, where] = process.argv.slice(2);
if (!configPath || !['--local', '--remote'].includes(where)) throw new Error('需要目標設定與 --local / --remote。');
const config = JSON.parse(readFileSync(configPath, 'utf8').replace(/^\s*\/\/.*$/gm, ''));
const bucket = config.r2_buckets?.find(item => item.binding === 'ATTACHMENTS');
if (!bucket?.bucket_name) throw new Error('缺少 ATTACHMENTS 綁定。');
// npm exec 把所選套件的 .bin 放進 PATH；不需要安裝專案依賴。
let modulePath;
for (const dir of (process.env.PATH || '').split(delimiter)) {
  try { modulePath = createRequire(resolve(dir, '..', 'wrangler', 'package.json')).resolve('wrangler'); break; }
  catch { /* 下一個 PATH */ }
}
if (!modulePath) throw new Error('無法載入 Wrangler API，拒絕還原。');
const wrangler = await import(pathToFileURL(modulePath).href);
const getPlatformProxy = wrangler.getPlatformProxy ?? wrangler.default?.getPlatformProxy;
const remote = where === '--remote';
// 僅綁定目標 R2，不載入正式 Worker、D1、AI、DO 或排程。
const work = mkdtempSync(join(dirname(configPath), '.rp-r2-check-'));
let proxy;
try {
  const probe = join(work, 'wrangler.json');
  writeFileSync(probe, JSON.stringify({ name: 'rp-restore-r2-check',
    compatibility_date: config.compatibility_date,
    ...(config.account_id ? { account_id: config.account_id } : {}),
    r2_buckets: [{ binding: 'ATTACHMENTS', bucket_name: bucket.bucket_name,
      ...(bucket.jurisdiction ? { jurisdiction: bucket.jurisdiction } : {}), remote }] }));
  proxy = await getPlatformProxy({ configPath: probe,
    persist: { path: join(dirname(configPath), '.wrangler', 'state', 'v3') }, remoteBindings: remote });
  const result = await proxy.env.ATTACHMENTS.list({ limit: 1 });
  if (!Array.isArray(result.objects) || typeof result.truncated !== 'boolean') throw new Error('無法確認目標 R2 bucket 為空。');
  if (result.objects.length || result.truncated) throw new Error('目標 R2 bucket 不是空的。');
} finally {
  try { await proxy?.dispose(); } finally { rmSync(work, { recursive: true, force: true }); }
}
