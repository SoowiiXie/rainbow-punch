import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { browserI18n } from './i18n-context.mjs';
import worker from '../dist/server/index.js';

const conditions = await readFile(new URL('../modules/river/conditions.js', import.meta.url), 'utf8');
const source = conditions + await readFile(new URL('../modules/river/weather.js', import.meta.url), 'utf8');
const points = [[25.0757,121.5444],[25.0809,121.5173],[25.0874,121.513]];
const panels = points.map(([lat,lon]) => {
  const fields = new Map();
  return { dataset:{ weatherLat:lat, weatherLon:lon }, querySelector(key) {
    if (!fields.has(key)) fields.set(key,{ textContent:'', hidden:true });
    return fields.get(key);
  } };
});
const weather = (location_id, temperature_2m) => ({
  location_id, current:{ time:'2026-12-17T23:45', temperature_2m, apparent_temperature:null, wind_speed_10m:0, wind_gusts_10m:7, weather_code:0, is_day:0 },
  hourly:{ time:['2026-12-17T23:00','2026-12-18T00:00'], precipitation_probability:[40,5] },
});
const timers = new Map();
const events = {};
const calls = [];
const document = { hidden:false, querySelectorAll:()=>panels, addEventListener:(event,cb)=>{events[event]=cb} };
let sequence = 0;
let now = 0;
let result;
runInNewContext(browserI18n() + source + '\nstartRiverWeather(document);', {
  document, window:{ addEventListener:(event,cb)=>{events[event]=cb} },
  URL, URLSearchParams, AbortController,
  Date:class extends Date { static now(){ return now; } },
  setTimeout:(cb,delay)=>{timers.set(++sequence,{ cb,delay });return sequence;},
  clearTimeout:id=>timers.delete(id),
  fetch:(url,opts)=>{calls.push({ url,opts });return new Promise(resolve=>{result=resolve});},
});
const flush = () => new Promise(resolve=>setImmediate(resolve));
const field = (index,name) => panels[index].querySelector('[data-weather-' + name + ']').textContent;
const period = 15*60*1000;
assert.equal(calls.length,1);
assert.equal(calls[0].url.searchParams.get('latitude'),'25.0757,25.0809,25.0874');
assert.equal(calls[0].url.searchParams.get('timezone'),'Asia/Taipei');
assert.equal(calls[0].opts.credentials,'omit');
events.pageshow();
events.visibilitychange();
assert.equal(calls.length,1);
result({ok:true,json:async()=>points.map((_,index)=>weather(index,15+index))});
await flush();
assert.deepEqual(points.map((_,i)=>field(i,'temp')),['15 °C','16 °C','17 °C']);
assert.equal(field(0,'icon'),'🌙');
assert.equal(field(0,'feels'),'—');
assert.equal(field(0,'wind'),'0 km/h');
assert.equal(field(0,'gust'),'7 km/h');
assert.equal(field(0,'rain'),'5%');
assert.match(field(0,'rain-label'),/23:00–00:00/);
assert.match(field(0,'status'),/23:45/);
assert.equal([...timers.values()][0].delay,period);
document.hidden=true;
events.visibilitychange();
assert.equal(timers.size,0);
document.hidden=false;
now=period-1000;
events.visibilitychange();
assert.equal(calls.length,1);
assert.equal([...timers.values()][0].delay,1000);
now=period;
[...timers.values()][0].cb();
assert.equal(calls.length,2);
result({ok:false});
await flush();
assert.match(field(0,'status'),/23:45.*更新失敗/);
assert.equal(field(0,'temp'),'15 °C');
assert.equal([...timers.values()][0].delay,period);
events.pagehide();
assert.equal(timers.size,0);

const names=['dajia','pb113','pb048','unknown'];
const cameras=names.map(id=>({id,name:id,location:'合成碼頭',mode:'link',watch_url:'https://example.invalid/watch'}));
const DB={prepare(){return {bind(){return this},first(){return null},all(){return {results:cameras}}}}};
for (const path of ['/river']){
  const response=await worker.fetch(new Request('https://test.example'+path),{DB});
  assert.equal(response.status,200);
  assert.match(response.headers.get('Content-Security-Policy'), /connect-src 'self' wss:\/\/test\.example https:\/\/api.open-meteo.com/);
  const shell=await response.text();
  assert.match(shell,/data-river-loading/);
  assert.match(shell,/loading-dragon-boat\.svg\?v=2/);
  assert.doesNotMatch(shell,/data-weather-lat=/);
  const fragment=await worker.fetch(new Request('https://test.example/api/river/cards'),{DB});
  assert.equal(fragment.status,200);
  const {html}=await fragment.json();
  assert.equal((html.match(/data-weather-lat=/g)||[]).length,3);
  for(const [i,[lat,lon]] of points.entries()) {
    const card=html.split('<h3>'+names[i]+'</h3>')[1].split('</article>')[0];
    assert.ok(card.includes('data-weather-lat="'+lat+'" data-weather-lon="'+lon+'"'));
    assert.match(card,/外部觀看/);
  }
  assert.match(html,/Open-Meteo（CC BY 4.0）/);
}
{
  // 地點分頁：名稱、順序都來自攝影機資料，後台文字要跳脫；沒有 JavaScript 時分頁列不出現、所有地點都在。
  const rows = [
    { id: 'near', name: '甲支', location: '甲碼頭', mode: 'link', watch_url: 'https://example.invalid/out', description: '離碼頭約 70 公尺 <img src=x>' },
    { id: 'same', name: '乙"碼頭', location: '乙"碼頭', mode: 'image', image_url: 'https://example.invalid/i', watch_url: 'https://example.invalid/w', description: '拍河面' },
    { id: 'later', name: '丙支', location: '甲碼頭', mode: 'pending' },
  ];
  const listOf = async cameras => (await (await worker.fetch(new Request('https://test.example/api/river/cards'), { DB: { prepare: () => ({ bind() { return this; }, first: () => null, all: () => ({ results: cameras }) }) } })).json()).html;
  const html = await listOf(rows);
  assert.match(html, /^<div class="river-tabs" role="tablist"[^>]* hidden>/);
  assert.deepEqual([...html.matchAll(/role="tab" id="river-tab-\d" href="([^"]+)"[^>]*>([^<]+)</g)].map(match => [decodeURIComponent(match[1]), match[2]]), [['/river?place=甲碼頭', '甲碼頭'], ['/river?place=乙"碼頭', '乙&quot;碼頭']]);
  assert.doesNotMatch(html, /<section[^>]* hidden/, '沒有 JavaScript 時全部顯示');
  assert.deepEqual([...html.matchAll(/<article[^>]* id="([^"]+)"/g)].map(match => match[1]), ['camera-near', 'camera-later', 'camera-same']);
  assert.match(html, /離碼頭約 70 公尺 &lt;img/);
  assert.doesNotMatch(html.split('id="camera-near"')[1].split('</article>')[0], /river-media-placeholder/, '只能外部看的卡片不留空白框');
  assert.doesNotMatch(await listOf([rows[0], rows[2]]), /river-tabs/, '只有一個地點時不顯示分頁');

  // 開哪一頁：網址的地點、#camera- 連結、對不到時第一頁；切換後網址跟著變，不增加上一頁紀錄。
  const script = await readFile(new URL('../modules/river/public.js', import.meta.url), 'utf8');
  const element = (fields = {}) => { const attributes = new Map(); return { dataset: {}, events: {}, hidden: false, focused: 0, ...fields, setAttribute(key, value) { attributes.set(key, value); }, getAttribute: key => attributes.get(key), hasAttribute: key => attributes.has(key), removeAttribute(key) { attributes.delete(key); }, addEventListener(name, run) { this.events[name] = run; }, focus() { this.focused++; }, scrollIntoView() { this.scrolled = true; } }; };
  const open = address => {
    const places = [['甲碼頭', ['camera-near', 'camera-later']], ['百齡', ['camera-same']]].map(([place, ids]) => {
      const cards = ids.map(id => element({ id }));
      return element({ dataset: { place }, cards, contains: card => cards.includes(card), querySelectorAll: selector => selector === '.river-card' ? cards : [] });
    });
    const tabs = places.map((_, index) => element({ id: 'river-tab-' + index, closest() { return this; } }));
    const tablist = element({ children: tabs, hidden: true });
    const list = element({ querySelector: selector => selector === '.river-tabs' ? tablist : null, getBoundingClientRect: () => ({ top: -300 }),
      querySelectorAll: selector => selector === '.river-location' ? places : selector.includes('data-here') ? places.flatMap(place => place.cards).filter(card => card.hasAttribute('data-here')) : [] });
    const page = { get href() { return this.url.href; }, get hash() { return this.url.hash; }, get search() { return this.url.search; }, url: new URL('https://test.example' + address) };
    const windowEvents = {};
    runInNewContext(script + '\nstartRiverPlaces(list);', { list, URL, URLSearchParams, location: page, history: { state: null, replaceState(state, title, url) { page.url = new URL(url); } }, window: { addEventListener: (name, run) => { windowEvents[name] = run; } }, document: { querySelector: () => null } });
    return { places, tabs, tablist, list, page, windowEvents, shown: () => places.filter(place => !place.hidden).map(place => place.dataset.place).join() };
  };
  for (const [address, expected] of [['/river', '甲碼頭'], ['/river?place=' + encodeURIComponent('百齡'), '百齡'], ['/river?place=', '甲碼頭'], ['/river?place=nowhere', '甲碼頭'], ['/river#camera-same', '百齡'], ['/river?place=' + encodeURIComponent('百齡') + '#camera-later', '甲碼頭'], ['/river#camera-gone', '甲碼頭']]) assert.equal(open(address).shown(), expected, address);
  const linked = open('/river?view=full#camera-same');
  assert.deepEqual([linked.places[1].cards[0].scrolled, linked.places[1].cards[0].focused, decodeURIComponent(linked.page.href)], [true, 1, 'https://test.example/river?view=full&place=百齡#camera-same']);
  const page = open('/river');
  assert.deepEqual([page.tablist.hidden, page.page.href, page.tabs.map(tab => tab.getAttribute('aria-selected')).join()], [false, 'https://test.example/river', 'true,false']);
  page.tablist.events.click({ target: page.tabs[1], preventDefault() {} });
  assert.deepEqual([page.shown(), decodeURIComponent(page.page.search), page.list.scrolled], ['百齡', '?place=百齡', true]);
  page.tablist.events.keydown({ target: page.tabs[1], key: 'ArrowRight', preventDefault() {} });
  assert.deepEqual([page.shown(), page.tabs[0].focused, page.tabs.map(tab => tab.tabIndex).join()], ['甲碼頭', 1, '0,-1']);
  page.page.url = new URL('https://test.example/river#camera-same'); page.windowEvents.hashchange();
  assert.equal(page.shown(), '百齡', '在頁面上點 #camera- 連結也會切換');
}
const pageWithoutCameraRead = await worker.fetch(new Request('https://test.example/river'), { DB: {
  prepare(query) {
    assert.doesNotMatch(query, /river_cameras/);
    return { bind() { return this; }, first() { return null; } };
  },
} });
assert.equal(pageWithoutCameraRead.status, 200);
assert.match(await pageWithoutCameraRead.text(), /data-river-loading/);
const fallback=await worker.fetch(new Request('https://test.example/river?view=full'),{DB});
assert.match(await fallback.text(),/data-weather-lat=/);
console.log('Verified camera routing, batching and units, midnight precipitation, visible-only scheduling, stale fallback and matching CSP.');

// 隊員首頁使用的單日預報：有時段只看該時段，沒有時段看全天；只查一個地點。
const forecastSource = conditions + await readFile(new URL('../modules/river/forecast.js', import.meta.url), 'utf8');
async function forecast(body, args, ok = true) {
  let asked;
  const run = runInNewContext(browserI18n() + forecastSource + '\nriverDayForecast;', { URL, URLSearchParams, AbortSignal, fetch: async (url, options) => { asked = { url, options }; return { ok, json: async () => body }; } });
  return [await run({ latitude: 25.0915, longitude: 121.511 }, '2027-01-09', ...args).then(value => value && { ...value }), asked];
}
const hours = Array.from({ length: 24 }, (_, hour) => '2027-01-09T' + String(hour).padStart(2, '0') + ':00');
const hourly = { time: hours, weather_code: hours.map((_, hour) => hour === 10 ? 61 : hour === 20 ? 95 : 1), temperature_2m: hours.map((_, hour) => 10 + hour * 0.5), precipitation_probability: hours.map((_, hour) => hour), wind_gusts_10m: hours.map((_, hour) => hour * 2) };
let [timed, asked] = await forecast({ hourly }, ['09:00', '10:30']);
assert.deepEqual(timed, { icon: '🌧️', description: '小雨', temperature: '15–16 °C', rain: 11, gust: 22 });
assert.deepEqual([asked.url.searchParams.get('start_date'), asked.url.searchParams.get('end_date'), asked.url.searchParams.has('daily'), asked.options.credentials], ['2027-01-09', '2027-01-09', false, 'omit']);
[timed, asked] = await forecast({ daily: { weather_code: [3], temperature_2m_min: [14.4], temperature_2m_max: [19.6], precipitation_probability_max: [null], wind_gusts_10m_max: [30] } }, []);
assert.deepEqual([timed, asked.url.searchParams.has('hourly')], [{ icon: '☁️', description: '陰天', temperature: '14–20 °C', rain: null, gust: 30 }, false]);
assert.equal((await forecast({ daily: {} }, []))[0], null, '沒有預報資料');
await assert.rejects(forecast({}, [], false));
console.log('Verified single-day practice forecast.');
