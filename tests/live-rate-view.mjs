// 即時出席率的畫面元件：只測顯示與動畫順序，數字都是假的；算法與 API 由訓練模組另外測。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';

const root = new URL('../', import.meta.url);
// ---- 畫面：滾動後停在最後結果、連續更新以最後一次為準、減少動態直接換、讀屏只唸結果 ----
function widget({ reduced = false } = {}) {
  const parts = Object.fromEntries(['number', 'ring', 'delta', 'parts', 'spoken'].map(name => [name, { textContent: '', hidden: true, attributes: {}, setAttribute(key, value) { this.attributes[key] = value; }, toggleAttribute() {} }]));
  const spoken = []; let text = '';
  Object.defineProperty(parts.spoken, 'textContent', { get: () => text, set: value => { text = value; spoken.push(value); } });
  let frames = [], now = 0;
  const context = { document: { querySelectorAll: () => [{ querySelector: selector => parts[selector.match(/live-(\w+)/)[1]] }] }, matchMedia: () => ({ matches: reduced }), requestAnimationFrame: run => { frames.push(run); return frames.length; }, cancelAnimationFrame: () => { frames = []; }, setTimeout: () => 1, clearTimeout() {}, console };
  vm.runInNewContext(browserI18n() + readFileSync(new URL('modules/training/live-rate.js', root), 'utf8'), context);
  const tick = ms => { now += ms; const list = frames; frames = []; for (const run of list) run(now); };
  return { rate: vm.runInNewContext('rpLiveRate', context), parts, spoken, tick, pending: () => frames.length };
}
const value = (percent, days = 10) => ({ present: 5, planned: 3, count: 8, days, percent });
let ui = widget();
ui.rate.seed(value(80));
assert.deepEqual([ui.parts.number.textContent, ui.parts.delta.hidden, ui.pending()], ['80.0%', true, 0], '載入時不跑動畫');
ui.spoken.length = 0;
ui.rate.update(value(81.8, 11));
ui.tick(0); ui.tick(300);
assert.ok(parseFloat(ui.parts.number.textContent) > 80 && parseFloat(ui.parts.number.textContent) < 81.8); assert.equal(ui.parts.delta.textContent, '＋1.8%');
assert.equal(ui.spoken.length, 0, '滾動途中不唸');
ui.rate.update(value(76.9, 13)); // 還沒跑完就再改一次
assert.equal(ui.parts.delta.hidden, false);
ui.tick(0); ui.tick(700);
assert.deepEqual([ui.parts.number.textContent, ui.parts.delta.textContent, ui.parts.ring.attributes['stroke-dasharray'], ui.pending()], ['76.9%', '−4.9%', '76.9 100', 0]);
assert.deepEqual(ui.spoken, ['本季出席率 76.9%，已出席 5 日＋會到 3 日，共 13 日']);
const stale = ui.rate.mark(); ui.rate.update(value(80)); ui.tick(0); ui.tick(700); ui.rate.seed(value(10), stale);
assert.equal(ui.parts.number.textContent, '80.0%', '較舊的載入結果不會蓋掉剛存的');
ui.rate.update(undefined); assert.equal(ui.parts.number.textContent, '80.0%');
ui.rate.update({ ...value(null, 0), present: 0, planned: 0, count: 0 }); assert.equal(ui.parts.number.textContent, '—');
ui = widget({ reduced: true }); ui.rate.seed(value(80)); ui.rate.update(value(81.8, 11));
assert.deepEqual([ui.parts.number.textContent, ui.pending()], ['81.8%', 0], '減少動態時直接換');
console.log('通過：即時出席率畫面的滾動、連續更新、減少動態、讀屏只唸結果與較舊資料不覆蓋。');
