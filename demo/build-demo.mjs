// 用法：DEMO_SUPER_PASSWORD=… DEMO_ADMIN_PASSWORD=… node demo/build-demo.mjs
// 輸出 dist-demo/（可用 DEMO_OUT 指定）。DEMO_SITE_ORIGIN、DEMO_SEED_TAG、DEMO_TODAY 選填。
import { execFileSync } from 'node:child_process';
import { cpSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { buildSeed } from './seed.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { DEMO_SUPER_PASSWORD: superPassword, DEMO_ADMIN_PASSWORD: adminPassword, DEMO_TODAY: today,
  DEMO_SITE_ORIGIN: origin, DEMO_SEED_TAG: tag = 'v1', DEMO_OUT: out = 'dist-demo' } = process.env;
if (!superPassword || !adminPassword) throw new Error('請以環境變數提供 DEMO_SUPER_PASSWORD 與 DEMO_ADMIN_PASSWORD。');
if (!/^[a-z0-9_]{1,30}$/.test(tag)) throw new Error('DEMO_SEED_TAG 只能用小寫英數與底線。');

// 不帶 WORKERS_CI，確保不會觸發遠端 migration。
execFileSync('bash', ['scripts/build.sh'], { cwd: root, stdio: 'inherit', env: { ...process.env, WORKERS_CI: '' } });
const target = resolve(root, out);
if (target !== resolve(root, 'dist')) {
  rmSync(target, { recursive: true, force: true });
  cpSync(resolve(root, 'dist'), target, { recursive: true });
}
const entry = resolve(target, 'server/index.js');
let source = readFileSync(entry, 'utf8');
const replaceOnce = (pattern, value) => {
  if ((source.match(new RegExp(pattern.source, 'gm')) ?? []).length !== 1) throw new Error('建置結果格式已變更：' + pattern);
  source = source.replace(pattern, () => value);
};
const plain = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const { sql, objects } = await buildSeed(plain.default, { superPassword, adminPassword, today });
// 展示帳密本來即公開；限制顯示字元，避免插入 HTML/JS 特殊字元。
if (![superPassword, adminPassword].every(value => /^[A-Za-z0-9_-]{8,128}$/.test(value))) throw new Error('展示密碼請使用 8–128 位英數、底線或連字號。');
source = source.replace('__DEMO_SUPER_PASSWORD__', superPassword).replace('__DEMO_ADMIN_PASSWORD__', adminPassword);
if (origin) replaceOnce(/^const publicSiteOrigin = '[^']*';$/m,
  'const publicSiteOrigin = ' + JSON.stringify(new URL(origin).origin) + ';');
replaceOnce(/^export default \{$/m, 'const baseWorker = {');
source += '\nconst demoObjects = ' + JSON.stringify(objects) + ';\n' +
  readFileSync(new URL('worker-wrapper.js', import.meta.url), 'utf8');
writeFileSync(entry, source);
const seedName = `9000_demo_seed_${tag}.sql`;
const seedPath = resolve(target, 'drizzle', seedName);
const sitesSeedPath = resolve(root, 'drizzle', seedName);
// Sites 封裝器從原始碼根目錄 drizzle/ 複製 SQL 至 dist/.openai/drizzle/。
if (process.env.DEMO_SITES === '1') {
  if (!existsSync(sitesSeedPath)) writeFileSync(sitesSeedPath, sql);
  writeFileSync(seedPath, readFileSync(sitesSeedPath)); // 已套用的 migration 保持不變
} else writeFileSync(seedPath, sql);
console.log(`展示版已建置於 ${pathToFileURL(target).pathname}（附件 ${Object.keys(objects).length} 個）。`);
