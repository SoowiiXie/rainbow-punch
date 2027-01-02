// 僅檢查應打包的程式根目錄；scripts/、tests/ 不是 Worker 原始碼。
import { readdirSync, readFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';
const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('scripts/source-manifest.json', root), 'utf8'));
const entries = [...manifest.server, ...Object.values(manifest.assets).flat(), ...manifest.i18nRuntime];
const registered = new Set(entries);
function* files(dir) {
  for (const entry of readdirSync(new URL(dir + '/', root), { withFileTypes: true })) {
    const path = dir + '/' + entry.name;
    if (entry.isDirectory()) yield* files(path);
    else if (entry.isFile() && /\.(?:js|mjs|cjs)$/.test(path)) yield path;
  }
}
const missing = ['auth','mcp','modules','shared','worker','web'].flatMap(dir => [...files(dir)]).filter(path => !registered.has(path));
assert.deepEqual(missing, [], '原始碼未登記 scripts/source-manifest.json：\n' + missing.join('\n'));
for (const path of registered) assert.ok(statSync(new URL(path, root)).isFile(), '登記項目不是檔案：' + path);
console.log('原始碼登記完整。');
