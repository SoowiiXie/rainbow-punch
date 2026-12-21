import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const source = readFileSync(new URL('../dist/server/index.js', import.meta.url));
const { default: worker } = await import('data:text/javascript;base64,' + source.toString('base64'));
const db = new DatabaseSync(':memory:');
for (const name of readdirSync(new URL('../drizzle/', import.meta.url)).sort()) {
  db.exec(readFileSync(new URL('../drizzle/' + name, import.meta.url), 'utf8'));
}
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args) };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = statements => {
  db.exec('BEGIN');
  try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
};
const secret = 'test-secret';
const env = { LINE_CHANNEL_SECRET: secret, LINE_CHANNEL_ACCESS_TOKEN: 'test-token', DB: { prepare: statement, batch } };
const call = (body, signature, e = env) => worker.fetch(new Request('https://x.test/line/webhook', {
  method: 'POST', body, headers: signature === undefined ? {} : { 'x-line-signature': signature } }), e);
const sign = body => createHmac('sha256', secret).update(body).digest('base64');

assert.equal((await call('{}', 'x', {})).status, 404, '未設定憑證回 404');
const verify = JSON.stringify({ events: [] });
assert.equal((await call(verify, sign(verify))).status, 200, '驗證請求');
assert.equal((await call(verify, 'bad')).status, 401, '簽章錯誤');
assert.equal((await call(verify)).status, 401, '缺少簽章');

const sent = [];
let weatherFails = false;
globalThis.fetch = async (url, init) => {
  if (String(url).includes('open-meteo')) {
    if (weatherFails) return new Response('x', { status: 500 });
    const n = new URL(url).searchParams.get('latitude').split(',').length;
    return Response.json(Array.from({ length: n }, (_, i) => ({ location_id: i,
      current: { time: '2026-12-17T23:45', temperature_2m: 21 + i, apparent_temperature: 20, wind_speed_10m: 5, wind_gusts_10m: 9, weather_code: 61, is_day: 0 },
      hourly: { time: ['2026-12-17T23:00', '2026-12-18T00:00'], precipitation_probability: [40, 65] } })));
  }
  sent.push({ url, init }); return new Response('{}');
};
const event = text => JSON.stringify({ events: [{ type: 'message', replyToken: 'r1', message: { type: 'text', text } }] });
for (const [text, expect] of [['測試', 1], ['路人閒聊', 0]]) {
  sent.length = 0;
  const body = event(text);
  assert.equal((await call(body, sign(body))).status, 200);
  assert.equal(sent.length, expect, text);
}
const body = event('ping');
sent.length = 0;
await call(body, sign(body));
assert.equal(sent[0].url, 'https://api.line.me/v2/bot/message/reply');
assert.equal(sent[0].init.headers.Authorization, 'Bearer test-token');
assert.equal(JSON.parse(sent[0].init.body).replyToken, 'r1');

const insert = db.prepare("INSERT INTO notices(id,title,body,category,publish_date,link_url,link_label,pinned,visible,created_at,created_by,updated_at,updated_by,audience) VALUES (?,?,?,?,?,?,?,?,?,'t','t','t','t',?)");
const rows = [
  ['1', '合成置頂', '置頂內容', '隊務公告', '2026-01-01', 'https://example.invalid/a', '報名', 1, 1, 'shared'],
  ['2', '合成一般', '一般內容', '練習通知', '2026-01-02', null, null, 0, 1, 'official'],
  ['3', '合成隱藏', '不應出現', '其他', '2026-01-03', null, null, 0, 0, 'shared'],
  ['4', '合成未來', '不應出現', '其他', '2999-01-01', null, null, 0, 1, 'shared'],
  ['5', '合成競選', '不應出現', '其他', '2026-01-04', null, null, 0, 1, 'campaign'],
];
for (const row of rows) insert.run(...row);
let b = event('公告');
sent.length = 0;
await call(b, sign(b));
let texts = JSON.parse(sent[0].init.body).messages.map(m => m.text).join('\n');
assert.match(texts, /合成置頂[\s\S]*置頂內容[\s\S]*報名：https:\/\/example.invalid\/a/);
assert.ok(texts.indexOf('合成置頂') < texts.indexOf('合成一般'), '置頂排前');
assert.doesNotMatch(texts, /不應出現|合成隱藏|合成未來|合成競選/);
assert.match(texts, /完整公告：https:\/\/rainbow-punch/);
for (let i = 10; i < 16; i++) insert.run(String(i), '多則' + i, '內容', '其他', '2026-02-0' + (i - 9), null, null, 0, 1, 'shared');
sent.length = 0;
await call(b, sign(b));
const messages = JSON.parse(sent[0].init.body).messages;
assert.ok(messages.length <= 5 && /另有 \d+ 則公告/.test(messages.at(-1).text), '超過上限時說明剩餘數量');
db.exec('DELETE FROM notices');
sent.length = 0;
await call(b, sign(b));
assert.match(JSON.parse(sent[0].init.body).messages[0].text, /沒有有效公告/);

const addMember = db.prepare("INSERT INTO dispatch_members(id,serial_no,name,nickname,weight,preference,active,notes) VALUES (?,?,'真名',?,?,?,?,'')");
for (const m of [['m1', 1, '測試甲', 65.5, 'R', 1], ['m2', 2, '測試乙', null, 'L', 1], ['m3', 3, '停用者', 70, 'R', 0]]) addMember.run(...m);
const ask = async text => { const q = event(text); sent.length = 0; await call(q, sign(q)); return sent.length ? JSON.parse(sent[0].init.body).messages[0].text : null; };
assert.match(await ask('隊員 測試甲'), /#001 測試甲・65.5 kg・右槳/);
assert.match(await ask('查隊員 2'), /#002 測試乙・體重未知・左槳/);
assert.match(await ask('隊員 #1'), /#001/);
assert.match(await ask('隊員 停用'), /找不到/);
assert.match(await ask('隊員'), /請輸入編號或暱稱/);
assert.equal(await ask('隊員們好啊'), null, '閒聊不觸發');
assert.doesNotMatch(await ask('隊員 測試'), /停用者|social/);

const camera = (id, watch) => ({ id, location: '合成碼頭', name: '合成' + id, source_name: 's', source_code: 'c', provider: 'p', image_url: '', watch_url: watch, mode: 'link', active: true, sort_order: 1, description: '' });
env.RIVER_INITIAL_CAMERAS = JSON.stringify([camera('pb113', 'https://example.invalid/watch'), camera('dajia', 'https://example.invalid/dajia'), camera('other', 'https://example.invalid/x')]);
const askRaw = async text => { const q = event(text); sent.length = 0; await call(q, sign(q)); return JSON.parse(sent[0].init.body).messages[0]; };
let flex = await askRaw('天氣');
assert.equal(flex.type, 'flex');
assert.equal(flex.contents.contents.length, 2, '只列有氣象座標的地點');
const first = flex.contents.contents[0];
assert.equal(first.action.uri, 'https://example.invalid/dajia', '卡片直接開外部攝影機');
assert.equal(first.footer.contents[0].action.uri, 'https://example.invalid/dajia');
assert.match(JSON.stringify(first), /小雨[\s\S]*21 °C[\s\S]*65%/);
assert.equal(flex.contents.contents[1].action.uri, 'https://example.invalid/watch');
weatherFails = true;
flex = await askRaw('天氣');
assert.match(JSON.stringify(flex), /氣象資訊暫時無法取得/);
assert.equal(flex.contents.contents[0].action.uri, 'https://example.invalid/dajia', '氣象失敗仍可開攝影機');
console.log('LINE webhook tests passed');
