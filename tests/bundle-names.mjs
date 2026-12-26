// bundle 重複宣告檢查：build 把 manifest 裡的檔案直接串成同一個作用域，
// 同名 function 宣告兩次時後面的會默默蓋掉前面的，build 不會報錯。
// 這支檢查掃每個 bundle 的頂層宣告（行首的 function／const／let／var／class 與解構），重複就失敗並指出檔案。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('scripts/source-manifest.json', root), 'utf8'));
const declaration = /^(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm;
const destructuring = /^(?:const|let|var)\s*\{([^}]*)\}\s*=/gm;
const problems = [];
let checked = 0;
for (const [bundle, paths] of [['server', manifest.server], ...Object.entries(manifest.assets)]) {
  const seen = new Map();
  for (const path of paths) {
    if (!path.endsWith('.js')) continue;
    const text = readFileSync(new URL(path, root), 'utf8');
    const names = [...text.matchAll(declaration)].map(match => match[1]);
    for (const match of text.matchAll(destructuring)) {
      for (const part of match[1].split(',')) {
        const name = part.split(/[:=]/).pop().trim();
        if (/^[A-Za-z_$][\w$]*$/.test(name)) names.push(name);
      }
    }
    for (const name of names) {
      checked += 1;
      if (seen.has(name)) problems.push(bundle + '：' + name + ' 在 ' + seen.get(name) + ' 與 ' + path + ' 重複宣告');
      else seen.set(name, path);
    }
  }
}
assert.deepEqual(problems, [], 'bundle 頂層宣告重複，後面的會蓋掉前面的：\n' + problems.join('\n'));
console.log('通過：' + checked + ' 個 bundle 頂層宣告無重複。');
