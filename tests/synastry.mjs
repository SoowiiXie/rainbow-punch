import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const load = path => readFileSync(new URL('../modules/synastry/' + path, import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(load('astronomy-engine.js') + '\n' + load('calculate.js'), context);
const api = vm.runInContext('rpSynastry', context);
const j2000 = api.calculate({ date: '2000-01-01', time: '12:00', offset: 0, latitude: 0, longitude: 0 });
assert.equal(j2000.points.length, 12);
assert.ok(Math.abs(j2000.points[0].angle - 280.37) < 0.05);
assert.ok(Math.abs(j2000.points[1].angle - 223.32) < 0.05);
assert.ok(Math.abs(j2000.ascendant - 11.37) < 0.1);
assert.equal(j2000.points[4].house, 11);
assert.equal(api.calculate({ date: '2000-01-01', time: '20:00', offset: 8 }).points[0].angle, j2000.points[0].angle);
const unknown = api.calculate({ date: '2000-01-01', offset: 0, latitude: 0, longitude: 0 });
assert.equal(unknown.approximate, true);
assert.equal(unknown.ascendant, null);
assert.equal(unknown.points.length, 10);
assert.ok(unknown.points.every(point => point.house === null));
assert.equal(api.distance(359, 1), 2);
assert.equal(api.distance(1, 359), 2);
const a = { points: [{ body: 'Sun', angle: 359 }, { body: 'Moon', angle: 119 }] };
const b = { points: [{ body: 'Venus', angle: 1 }] };
assert.equal(api.compare(a, b).find(x => x.a === 'Sun').orb, 2);
assert.equal(api.compare(a, b).find(x => x.a === 'Moon').kind, 120);
assert.equal(api.compare(a).length, 1);
assert.throws(() => api.calculate({ date: '2021-02-29', offset: 8 }), /date/);
assert.throws(() => api.calculate({ date: '2020-02-29', time: '24:00', offset: 8 }), /time/);
assert.throws(() => api.calculate({ date: '2000-01-01', time: '12:00', offset: 8, latitude: 91, longitude: 0 }), /coordinates/);
console.log('通過：十顆星體、時區、上升與宮位、未知時間、主要相位及無效輸入。');

// 縣市選單使用實際前端事件：兩組出生地彼此獨立，選擇後仍可手動調整。
const element = (value = '') => ({ value, listeners: {}, replaceChildren() { this.innerHTML = ''; }, addEventListener(type, listener) { this.listeners[type] = listener; } });
const person = () => {
  const fields = { date: element(), time: element(), place: element(), latitude: element(), longitude: element(), offset: element('8') };
  const details = { open: false }, fieldset = { disabled: false };
  return { fields, details, querySelector(selector) {
    if (selector === 'details') return details;
    if (selector === 'fieldset') return fieldset;
    return fields[selector.match(/data-field="(\w+)"/)?.[1]];
  } };
};
const first = person(), second = person();
const mode = element('single'), form = element(), result = element(), record = element(), remember = element(), note = element(), saveStatus = element();
let saved = null; const requests = [];
const fetch = async (path, options) => { requests.push([path, options.method]); if (options.method === 'PUT') { const body = JSON.parse(options.body); saved = { time: body.time, offset: body.offset, latitude: body.latitude, longitude: body.longitude }; } else if (options.method === 'DELETE') saved = null; return { ok: true, json: async () => ({ birthday: '2000-01-01', profile: saved }) }; };
const root = { innerHTML: '', querySelectorAll: () => [first, second], querySelector(selector) {
  return { '[data-mode]': mode, '[data-person="a"]': first, '[data-person="b"]': second, '[data-result]': result, '[data-record]': record, '[data-remember]': remember, '[data-match-note]': note, '[data-save-status]': saveStatus, form }[selector];
} };
vm.runInNewContext(load('client.js'), { document: { querySelector: () => root }, t: key => key, fetch, rpSynastry: api });
await new Promise(resolve => setImmediate(resolve));
assert.equal(first.fields.date.value, '2000-01-01');
assert.equal(second.hidden, true);
assert.equal(remember.disabled, false);
const counties = [...root.innerHTML.matchAll(/<option value="([a-z_]+)">synastry\.place_/g)].map(match => match[1]);
assert.equal(counties.length, 44);
assert.equal(new Set(counties).size, 22);
for (const key of new Set(counties)) {
  first.fields.place.value = key;
  first.fields.place.listeners.change();
  assert.ok(Number(first.fields.latitude.value) > 22 && Number(first.fields.latitude.value) < 27);
  assert.ok(Number(first.fields.longitude.value) > 118 && Number(first.fields.longitude.value) < 122);
}
first.fields.place.value = 'taipei';
first.fields.place.listeners.change();
assert.equal(first.fields.latitude.value, '25.038');
assert.equal(first.fields.longitude.value, '121.564');
assert.equal(first.details.open, true);
assert.equal(second.fields.latitude.value, '');
second.fields.place.value = 'lienchiang';
second.fields.place.listeners.change();
assert.equal(second.fields.latitude.value, '26.16');
first.fields.latitude.value = '25.1';
first.fields.latitude.listeners.input();
assert.equal(first.fields.place.value, '');
assert.equal(first.fields.longitude.value, '121.564');
assert.equal(second.fields.place.value, 'lienchiang');
assert.equal(second.fields.offset.value, '8');
console.log('通過：22 縣市、雙人獨立帶入、手動修改及離島。');

// 存自己的資料，換生日只能試算；取消勾選直接清除。
first.fields.time.value = '12:00';
remember.checked = true;
await form.listeners.submit({ preventDefault() {} });
assert.equal(saved.time, '12:00');
assert.equal(saved.latitude, 25.1);
first.fields.date.value = '2001-01-01';
await form.listeners.submit({ preventDefault() {} });
assert.equal(requests.filter(([,method]) => method === 'PUT').length, 1);
assert.equal(saveStatus.textContent, 'synastry.trial_only');
remember.checked = false;
await remember.listeners.change();
assert.equal(saved, null);
assert.equal(first.fields.time.value, '');
assert.equal(first.fields.latitude.value, '');
assert.equal(first.fields.date.value, '2001-01-01');
assert.equal(requests.at(-1)[1], 'DELETE');
console.log('通過：預設本人生日、個人星盤、試算抽換、勾選儲存及取消清除。');
