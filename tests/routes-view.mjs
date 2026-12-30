// 划船路線的前端計算與頁面：解析 GPX／TCX、不帶心率、自動剪掉騎車、減點、最快 500 公尺、地圖範圍、登入限制與圖磚來源。軌跡全部由程式產生。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dist/server/index.js';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';
import { gpx, syntheticTrack, tcx } from '../scripts/synthetic/track.mjs';

const root = new URL('../', import.meta.url);
const track = new Function(readFileSync(new URL('modules/routes/track.js', root), 'utf8') + '\nreturn rpTrack;')();
const close = (actual, expected, tolerance, message) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}：${actual}，應接近 ${expected}`);

// ---- 解析 ----
const source = syntheticTrack({ date: '2026-12-20', start: '07:12' });
const points = track.parse(gpx(source));
assert.equal(points.length, source.length);
assert.equal(new Date(points[0][2]).toISOString(), '2026-12-19T23:12:00.000Z');
assert.ok(points.every(point => point.length === 3), '只留座標與時間');
assert.deepEqual(track.parse(tcx(source)), points, 'TCX 與 GPX 結果相同');
assert.deepEqual(track.parse(gpx(source).replace(/<(\/?)(trkpt|time)/g, '<$1g:$2')), points, '有命名空間前綴也能讀');
assert.deepEqual(track.parse("<gpx><trkpt lon='121.5' lat='25.1'><time>2026-12-20T00:00:00</time></trkpt><trkpt lon='121.5001' lat='25.1'><time>2026-12-20T08:00:05+08:00</time></trkpt></gpx>").map(point => point[2]), [Date.parse('2026-12-20T00:00:00Z'), Date.parse('2026-12-20T00:00:05Z')], '單引號、沒寫時區視為 UTC、有時區照算');
for (const [text, code] of [['', 'format'], ['\u000e.FIT', 'format'], ['<html></html>', 'format'], ['{}', 'format'], [tcx(source, { gps: false }), 'no_gps'], [gpx(source, { gps: false }), 'no_gps'], ['<gpx></gpx>', 'no_gps'], [gpx(source, { time: false }), 'no_time']]) {
  assert.throws(() => track.parse(text), { message: code });
}
const [first, second] = points;
const lines = list => '<gpx>' + list.map(([lat, lon, time]) => `<trkpt lat="${lat}" lon="${lon}"><time>${new Date(time).toISOString()}</time></trkpt>`).join('') + '</gpx>';
assert.equal(track.parse(lines([first, second, second, first, [95, 121, second[2] + 1000], [second[0], second[1], second[2] + 2000]])).length, 3, '略過時間重複、倒退與不合理的座標');

// ---- 自動修剪：騎車回家、途中停紅綠燈、到家後手錶還在跑 ----
assert.deepEqual(track.trimRide(points), [0, points.length - 1], '只有划船就不剪');
const riding = track.parse(gpx(syntheticTrack({ date: '2026-12-20', ride: true })));
const [start, end] = track.trimRide(riding);
assert.equal(start, 0);
close(end, points.length - 1, 30, '在開始騎車的地方剪掉');
const reversed = riding.map(([lat, lon], index) => [lat, lon, riding[0][2] + (riding.at(-1)[2] - riding[riding.length - 1 - index][2])]).map((point, index) => [...riding[riding.length - 1 - index].slice(0, 2), point[2]]);
const [headStart, headEnd] = track.trimRide(reversed);
close(headStart, riding.length - points.length, 30, '騎車來碼頭的開頭也會剪掉');
assert.equal(headEnd, reversed.length - 1);
const jumped = source.map((point, index) => index === 1000 ? { ...point, lat: point.lat + 0.01 } : point);
assert.deepEqual(track.parse(gpx(jumped)), points.filter((_, index) => index !== 1000), '略過 GPS 跳點，不會當成騎車或多算距離');
assert.equal(track.parse(gpx(source.map((point, index) => index ? point : { ...point, lat: 24 }))).length, points.length - 5, '第一點定位錯誤時，後面的仍留著');

// ---- 送出的內容 ----
const sent = track.compact(points);
assert.ok(sent.length <= 2000);
assert.deepEqual(sent[0], [Number(points[0][0].toFixed(5)), Number(points[0][1].toFixed(5)), 0]);
assert.equal(sent.at(-1)[2], (points.at(-1)[2] - points[0][2]) / 1000, '保留最後一點');
assert.ok(sent.every((point, index) => point.length === 3 && (!index || point[2] > sent[index - 1][2]) && point.slice(0, 2).every(value => /^\d+(\.\d{1,5})?$/.test(String(value)))), '秒數遞增、最多 5 位小數');
assert.equal(track.compact(points.slice(0, 50)).length, 50, '點不多就不減');
close(track.compact(points.slice(500)).at(0)[2], 0, 0, '剪掉開頭後從 0 秒算起');

// ---- 距離、最快 500 公尺與地圖 ----
close(track.metres([25, 121.5], [25.01, 121.5]), 1112, 2, '緯度 0.01 度');
const steady = Array.from({ length: 401 }, (_, index) => [25 + index * 3 / 111195, 121.5, index]); // 每秒 3 公尺
close(track.fastest(steady).seconds, 500 / 3, 0.5, '等速時的 500 公尺');
const burst = steady.map(([lat, lon], index) => [lat, lon, index < 100 ? index : index < 300 ? 100 + (index - 100) * 0.75 : 250 + index - 300]);
close(track.fastest(burst).seconds, 125, 1, '中間加速的那一段');
assert.equal(track.fastest(steady.slice(0, 100)), null, '不滿 500 公尺');
const { tiles, place } = track.fit(sent, 400, 440);
assert.ok(sent.map(place).every(([x, y]) => x >= 30 && x <= 370 && y >= 30 && y <= 410), '整條路線都在畫面內');
assert.ok(tiles.length <= 16 && tiles.every(tile => tile.size > 127 && tile.size <= 257), '圖磚數量有限且不放大');
assert.ok(Math.min(...tiles.map(tile => tile.x)) <= 0 && Math.max(...tiles.map(tile => tile.x + tile.size)) >= 400, '鋪滿畫面');
const inTile = tiles.find(tile => { const [x, y] = place([25.09058, 121.51298]); return x >= tile.x && x < tile.x + tile.size && y >= tile.y && y < tile.y + tile.size; });
const n = 2 ** inTile.zoom;
assert.deepEqual([inTile.column, inTile.row], [Math.floor((121.51298 + 180) / 360 * n), Math.floor((1 - Math.asinh(Math.tan(25.09058 * Math.PI / 180)) / Math.PI) / 2 * n)], '圖磚編號與標準公式相同');
assert.ok(track.fit([[25, 121.5, 0], [25, 121.5, 1]], 400, 440).tiles.length < 20, '只有一個位置也不會抓一大堆圖磚');

// ---- 頁面：登入才看得到；圖磚網域只在這一頁開放；入口在抽早餐下面 ----
const db = new DatabaseSync(':memory:');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
const statement = (query, args = []) => {
  const run = () => { const handle = db.prepare(query); return handle.columns().length ? { results: handle.all(...args), meta: { changes: 0 } } : { results: [], meta: { changes: Number(handle.run(...args).changes) } }; };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const env = { DB: { prepare: statement, batch: async list => list.map(item => item.run()) }, RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
// 預選的船：自己的優先，再比重疊時間
const at = time => Date.parse(`2026-12-20T${time}:00+08:00`);
const fleet = [{ id: 'a', starts: '07:00', ends: '08:00' }, { id: 'b', starts: '07:30', ends: '09:00' }, { id: 'c', starts: '10:00', ends: '11:00', mine: true }];
const picked = (boats, from, to) => track.pickBoat(boats, '2026-12-20', at(from), at(to))?.id;
assert.equal(picked(fleet, '07:10', '08:40'), 'c', '自己的船優先');
assert.equal(picked(fleet.slice(0, 2), '07:10', '08:40'), 'b', '沒有自己的船時，選重疊最久的');
assert.equal(picked([...fleet, { id: 'd', starts: '07:00', ends: '09:00', mine: true }], '07:10', '08:40'), 'd', '自己有兩艘時選重疊的那艘');
assert.equal(picked(fleet.slice(0, 2), '12:00', '13:00'), undefined, '都沒重疊時由使用者選');
assert.equal(picked([], '07:00', '08:00'), undefined);

// 取代：模擬伺服器規則，沒列到的重疊路線就回 409
const overlapping = ['a', 'b'], attempts = [];
const post = async body => {
  attempts.push([...body.replace ?? []]);
  const left = overlapping.find(id => !(body.replace ?? []).includes(id));
  if (left) throw Object.assign(new Error('409'), { code: 'routes.already_uploaded', existing: { id: left } });
  return { id: 'new' };
};
const asked = [];
assert.deepEqual(await track.submit(post, async ({ id }) => asked.push(id)), { id: 'new' });
assert.deepEqual([asked, attempts], [['a', 'b'], [[], ['a'], ['a', 'b']]], '跨到兩筆時，每筆只問一次，最後一起送');
attempts.length = 0;
assert.equal(await track.submit(post, async ({ id }) => id === 'a'), null, '第二筆取消就不送出');
assert.deepEqual(attempts, [[], ['a']]);
await assert.rejects(track.submit(async () => { throw Object.assign(new Error('x'), { code: 'routes.not_found' }); }, () => assert.fail('其他錯誤不問')), /x/);

db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES ('00000000-0000-4000-8000-000000000001','member','','member',1,?,0)").run(passwordHashOf('synthetic-pass'));
const get = (path, cookie) => worker.fetch(new Request('https://test.invalid' + path, { headers: cookie ? { Cookie: cookie } : {} }), env);
const cookie = (await worker.fetch(new Request('https://test.invalid/api/session', { method: 'POST', headers: { Origin: 'https://test.invalid', 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'member', password: 'synthetic-pass' }) }), env)).headers.get('Set-Cookie').split(';')[0];
const guest = await (await get('/routes')).text();
assert.match(guest, /href="\/home\?next=\/routes"/);
assert.doesNotMatch(guest, /routes-app|routes\.js/);
for (const path of ['/routes', '/breakfast', '/friendly-shops', '/feedback']) {
  assert.match(await (await get(path)).text(), /data-login-needed/, '從外部連結進來、其實已登入時會重新載入');
  assert.doesNotMatch(await (await get(path, cookie)).text(), /data-login-needed/);
}
const page = await get('/routes', cookie);
assert.match(page.headers.get('Content-Security-Policy'), /img-src [^;]*https:\/\/wmts\.nlsc\.gov\.tw/);
const html = await page.text();
assert.match(html, /src="\/routes\.js" defer/);
assert.match(html.replace(/<svg[^]*?<\/svg>/g, ''), /<a href="\/breakfast">[^<]*<\/a><a href="\/friendly-shops">[^<]*<\/a><a href="\/routes" aria-current="page">划船路線<\/a>/);
for (const path of ['/home', '/official', '/breakfast', '/friendly-shops', '/calendar']) assert.doesNotMatch((await get(path, cookie)).headers.get('Content-Security-Policy'), /nlsc/, path + ' 不開放圖磚網域');
const client = readFileSync(new URL('modules/routes/client.js', root), 'utf8') + readFileSync(new URL('modules/routes/track.js', root), 'utf8');
assert.doesNotMatch(client, /HeartRate|gpxtpx|Cadence|FormData/, '程式不讀心率、槳頻，也不上傳原始檔');
console.log('通過：軌跡解析、錯誤原因、自動修剪、減點、最快 500 公尺、地圖範圍、登入限制與圖磚來源。');
