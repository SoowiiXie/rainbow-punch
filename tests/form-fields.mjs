// 表單欄位靜態檢查：前端表單欄位名必須在後端程式出現過。
// 2026/12/19 補件送出沒存，就是欄位名稱寫錯、API 測試直接送資料抓不到；這支檢查在推版前擋下同類錯誤。
// 只查字面欄位名（name="..." 與 input('...')／select('...') 等）；動態組出來的名稱不在範圍。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const skip = /^(dist|tests|scripts|node_modules|\.wrangler)\//; // .wrangler 是本機預覽的暫存，含整份程式，掃進去就什麼都找得到
const front = [];
const back = [];
for (const entry of readdirSync(root, { recursive: true })) {
  const path = String(entry).replaceAll('\\', '/');
  if (!path.endsWith('.js') || skip.test(path)) continue;
  const text = readFileSync(new URL(path, root), 'utf8');
  if (/(client|admin|page|public)\.js$/.test(path) || path.startsWith('shared/')) front.push([path, text]);
  else back.push(text);
}
const backend = back.join('\n');
// 不是送給後端的欄位：meta 標籤、只在前端讀取的勾選框，以及 details 的互斥展開群組名。
const frontendOnly = new Set(['apple-mobile-web-app-title', 'theme-color', 'color-scheme', 'viewport', 'fee_member_ids', 'account-group']);
const fields = new Map();
for (const [path, text] of front) {
  for (const match of text.matchAll(/name="([a-z][a-z0-9_-]*)"|\b(?:input|select|textarea|field)\('([a-z][a-z0-9_-]*)'/g)) {
    const name = match[1] ?? match[2];
    if (!frontendOnly.has(name)) fields.set(name, [...(fields.get(name) ?? []), path]);
  }
}
assert.ok(fields.size > 50, '表單欄位掃描異常：只找到 ' + fields.size + ' 個');
const missing = [...fields].filter(([name]) => !new RegExp('\\b' + name + '\\b').test(backend));
assert.deepEqual(missing.map(([name, paths]) => name + '（' + [...new Set(paths)].join('、') + '）'), [],
  '前端表單欄位在後端找不到，可能是名稱寫錯、送出後會被忽略');
console.log('通過：' + fields.size + ' 個前端表單欄位名稱都在後端出現。');
