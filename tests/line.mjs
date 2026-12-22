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
const profileCalls = [];
let profileFails = false;
let profilePicture = 'https://profile.line-scdn.net/abc123/def';
globalThis.fetch = async (url, init) => {
  if (String(url).includes('open-meteo')) {
    if (weatherFails) return new Response('x', { status: 500 });
    const n = new URL(url).searchParams.get('latitude').split(',').length;
    return Response.json(Array.from({ length: n }, (_, i) => ({ location_id: i,
      current: { time: '2026-12-17T23:45', temperature_2m: 21 + i, apparent_temperature: 20, wind_speed_10m: 5, wind_gusts_10m: 9, weather_code: 61, is_day: 0 },
      hourly: { time: ['2026-12-17T23:00', '2026-12-18T00:00'], precipitation_probability: [40, 65] } })));
  }
  if (String(url).startsWith('https://api.line.me/v2/bot/profile/')) {
    profileCalls.push(String(url));
    if (profileFails) return new Response('x', { status: 500 });
    return Response.json({ displayName: '  小明LINE  ', pictureUrl: profilePicture, statusMessage: '不該存' });
  }
  sent.push({ url, init }); return new Response('{}');
};
const event = (text, source = { type: 'user', userId: 'U1' }) => JSON.stringify({ events: [{ type: 'message', replyToken: 'r1', source, message: { type: 'text', text } }] });
for (const [text, expect] of [['測試', 1], ['路人閒聊', 1]]) {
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
assert.match(await ask('隊員 測試甲'), /^#001 測試甲$/);
assert.match(await ask('查隊員 2'), /^#002 測試乙$/);
assert.match(await ask('隊員 #1'), /#001/);
assert.match(await ask('隊員 停用'), /找不到/);
assert.match(await ask('隊員'), /請輸入編號或暱稱/);
const askGroup = async text => { const q = event(text, { type: 'group', groupId: 'G1', userId: 'U9' }); sent.length = 0; await call(q, sign(q)); return sent.length ? JSON.parse(sent[0].init.body).messages[0].text : null; };
assert.equal(await askGroup('隊員們好啊'), null, '閒聊不觸發');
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

const day = offset => new Date(Date.now() + 8 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
const addPractice = db.prepare("INSERT INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) VALUES (?,?,?,?,?,?,'')");
const addBoat = db.prepare("INSERT INTO dispatch_boats(id,practice_id,name_key,details,seats,snapshot_id) VALUES (?,?,?,'{}','[]',?)");
const addPublication = db.prepare("INSERT INTO dispatch_publications(id,boat_id,created_at,visible,data) VALUES (?,?,'t',?,?)");
const makeBoat = (id, practice, name, seatNames, visible = 1) => {
  addPractice.run('p' + id, practice.date, practice.venue, practice.venue, '19:00', '21:00');
  const seats = seatNames.map((seatName, i) => ({ side: i % 2 ? 'R' : 'L', row: Math.floor(i / 2) + 1, name: seatName, weight: 60 + i, preference: i % 2 ? 'R' : 'L', other: seatName === '他船人' }));
  const boat = { id, practiceId: 'p' + id, name, kind: '標準龍舟', training: '耐力', rows: 10, coach: '合成教練', warmup: '合成熱身', helm: '合成舵手', helmWeight: 70, helmPreference: 'both', seats };
  addBoat.run(id, 'p' + id, name, 's' + id);
  addPublication.run('s' + id, id, visible, JSON.stringify({ boat, practice: { id: 'p' + id, ...practice, starts: '19:00', ends: '21:00', notes: '' } }));
};
for (let i = 1; i <= 7; i++) makeBoat('b' + i, { date: day(i), venue: '合成碼頭' + i }, '船' + i, ['隊員甲' + i, '隊員乙', '他船人', null].filter(Boolean));
makeBoat('past', { date: day(-1), venue: '昨日碼頭' }, '過去船', ['隊員過去']);
makeBoat('hidden', { date: day(2), venue: '隱藏碼頭' }, '隱藏船', ['隊員隱藏'], 0);
db.prepare("INSERT INTO site_settings(key,value) VALUES ('dispatch.namesPublic','1')").run();

let msgs = async text => { const q = event(text); sent.length = 0; await call(q, sign(q)); return JSON.parse(sent[0].init.body).messages; };
let m = await msgs('排船');
assert.equal(m[0].contents.contents.length, 5, '每頁 5 艘');
assert.match(m[1].text, /共 7 艘船（第 1\/2 頁）/);
assert.equal(m[1].quickReply.items[0].action.text, '排船 第2頁');
const all1 = JSON.stringify(m[0]);
assert.match(all1, /隊員甲1/); assert.match(all1, /合成碼頭1/); assert.doesNotMatch(all1, /過去船|隱藏船|昨日碼頭/);
assert.ok(JSON.stringify(m[0]).length < 50000, 'Flex 小於 50KB：' + JSON.stringify(m[0]).length);
assert.match(all1, /他船/); assert.match(all1, /舵手 合成舵手（70 kg・均可）/); assert.match(all1, /左重/);
m = await msgs('排船 第2頁');
assert.equal(m[0].contents.contents.length, 2); assert.equal(m[1].quickReply, undefined);
m = await msgs('排船 第9頁'); assert.match(m[0].text, /只有 2 頁/);
const d = day(3).slice(5).replace('-', '/');
m = await msgs('排船 ' + d);
assert.equal(m[0].contents.contents.length, 1); assert.match(JSON.stringify(m[0]), /船3/);
m = await msgs('排船 ' + day(-1));
assert.match(JSON.stringify(m[0]), /過去船/, '指定日期可查過去');
m = await msgs('排船 隊員甲4');
assert.equal(m[0].contents.contents.length, 1); assert.match(JSON.stringify(m[0]), /fff0a8/, '命中座位標示');
m = await msgs('排船 隊員乙'); assert.match(m[1].text, /「隊員乙」共 7 艘/);
m = await msgs('排船 不存在的人'); assert.match(m[0].text, /沒有符合「不存在的人」/);
m = await msgs('排船 13/45'); assert.match(m[0].text, /日期格式看不懂/);
db.exec("UPDATE site_settings SET value='0' WHERE key='dispatch.namesPublic'");
m = await msgs('排船'); assert.doesNotMatch(JSON.stringify(m[0]), /隊員甲1|隊員乙/); assert.match(JSON.stringify(m[0]), /尚未開放名單/);
m = await msgs('排船 隊員乙'); assert.match(m[0].text, /尚未開放排船名單/);
assert.equal(await askGroup('排船表好難看'), null, '一般聊天不觸發');

db.exec("UPDATE site_settings SET value='1' WHERE key='dispatch.namesPublic'");
makeBoat('mine', { date: day(1), venue: '合成碼頭M' }, '我的船', ['測試甲', '別人']);
const as = async (text, source) => { const q = event(text, source); sent.length = 0; await call(q, sign(q)); return sent.length ? JSON.parse(sent[0].init.body).messages : null; };
const u1 = { type: 'user', userId: 'U1' }, u2 = { type: 'user', userId: 'U2' }, group = { type: 'group', groupId: 'G1', userId: 'U1' };
assert.match((await as('綁定 1 測試甲', group))[0].text, /只能在私人聊天/);
assert.match((await as('綁定', u1))[0].text, /綁定 編號 暱稱/);
assert.match((await as('綁定 1 錯的暱稱', u1))[0].text, /編號與暱稱不符/);
assert.match((await as('綁定 3 停用者', u1))[0].text, /編號與暱稱不符/, '停用隊員不能綁定');
assert.match((await as('綁定 99 測試甲', u1))[0].text, /編號與暱稱不符/);
assert.match((await as('排船 自己', u1))[0].text, /還沒綁定/);
assert.match((await as('綁定 1 測試甲', u1))[0].text, /綁定完成：#001 測試甲/);
assert.match((await as('綁定 2 測試乙', u1))[0].text, /你已綁定 #001/, '已綁定者不能覆蓋');
assert.match((await as('綁定 #1 測試甲', u2))[0].text, /已綁定其他 LINE 帳號/, '一名隊員只能綁一個 LINE');
assert.match((await as('我的綁定', u1))[0].text, /#001 測試甲/);
{
  const row = db.prepare('SELECT display_name,picture_url FROM line_bindings WHERE member_id=(SELECT id FROM dispatch_members WHERE serial_no=1)').get();
  assert.equal(row.display_name, '小明LINE', '綁定時記錄 LINE 名稱（去空白）');
  assert.equal(row.picture_url, 'https://profile.line-scdn.net/abc123/def');
  assert.ok(profileCalls.every(url => url.endsWith('/U1')), '只查本人的 profile');
  assert.ok(!JSON.stringify(row).includes('不該存'), '不存狀態訊息');
}
assert.match((await as('綁定狀態', u2))[0].text, /尚未綁定/);
let mine = await as('排船 自己', u1);
assert.equal(mine[0].contents.contents.length, 1); assert.match(JSON.stringify(mine[0]), /我的船[\s\S]*fff0a8/);
assert.match(mine[1].text, /你的共 1 艘/);
assert.match((await as('排船 自己', group))[0].contents.contents[0].header.contents[2].text, /我的船/, '群組內已綁定者也可查自己');
assert.match((await as('排船 自己', u2))[0].text, /還沒綁定/);
assert.match((await as('解除綁定', group))[0].text, /只能在私人聊天/);
assert.match((await as('解除綁定', u2))[0].text, /沒有綁定/);
assert.match((await as('解除綁定', u1))[0].text, /已解除與 #001 測試甲/);
profileFails = true;
assert.match((await as('綁定 1 測試甲', u2))[0].text, /綁定完成/, '解除後其他人可綁定；取不到 LINE 資料也不影響綁定');
{
  const row = db.prepare('SELECT display_name,picture_url FROM line_bindings WHERE member_id=(SELECT id FROM dispatch_members WHERE serial_no=1)').get();
  assert.equal(row.display_name, null);
  assert.equal(row.picture_url, null);
}
profileFails = false;
profilePicture = 'https://evil.example/x.png';
await as('我的綁定', u2);
assert.equal(db.prepare('SELECT picture_url FROM line_bindings WHERE member_id=(SELECT id FROM dispatch_members WHERE serial_no=1)').get().picture_url, null, '非 LINE 圖床網址不儲存');
profilePicture = 'https://obs.line-scdn.net/0hAbc/x?type=1';
await as('我的綁定', u2);
assert.equal(db.prepare('SELECT picture_url FROM line_bindings WHERE member_id=(SELECT id FROM dispatch_members WHERE serial_no=1)').get().picture_url, 'https://obs.line-scdn.net/0hAbc/x?type=1', 'LINE 其他圖床子網域可儲存');
profilePicture = 'https://profile.line-scdn.net/abc123/def';
assert.match((await as('排船 自己', u1))[0].text, /還沒綁定/);

const member1 = () => db.prepare("SELECT nickname,name,weight,preference,notes,version FROM dispatch_members WHERE id='m1'").get();
const v0 = member1().version;
assert.match((await as('改體重 70', group))[0].text, /只能在私人聊天/);
// Bot 綁定只核對公開資訊，不能修改資料；須以 LINE 註冊的網站帳號為準。
assert.match((await as('改體重 70', u2))[0].text, /先用 LINE 註冊網站帳號/, 'Bot 綁定者不能修改');
assert.equal(member1().version, v0);
for (const [account, member, sub, active] of [['web2', 'm1', 'U2', 1], ['web1', 'm2', 'U1', 0]]) {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'隊員','member',?,'x',0,?)").run(account, account, active, member);
  db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES (?,?,'t')").run(account, sub);
}
assert.match((await as('改體重 70', u1))[0].text, /先用 LINE 註冊網站帳號/, '停用帳號不能修改');
db.exec("UPDATE accounts SET active=1 WHERE id='web1'");
assert.match((await as('改體重', u2))[0].text, /改體重 65/);
assert.match((await as('改體重 70.5 kg', u2))[0].text, /已更新體重：#001 測試甲・70.5 kg・右槳/);
assert.equal(member1().weight, 70.5);
for (const bad of ['abc', '0', '600', '-5']) assert.match((await as('改體重 ' + bad, u2))[0].text, /體重須介於/, bad);
assert.equal(member1().weight, 70.5, '無效輸入不改資料');
assert.match((await as('改槳側 左', u2))[0].text, /左槳/);
assert.equal(member1().preference, 'L');
assert.match((await as('改槳側 均可', u2))[0].text, /均可/);
assert.match((await as('改槳側 隨便', u2))[0].text, /槳側請輸入/);
assert.equal(member1().preference, 'both');
assert.match((await as('改暱稱 新甲', u2))[0].text, /已更新暱稱：#001 新甲/);
assert.equal(member1().nickname, '新甲'); assert.equal(member1().name, '真名', '真名不受影響'); assert.equal(member1().notes, '');
assert.match((await as('隊員 新甲', u2))[0].text, /#001 新甲/);
assert.match((await as('改體重 清除', u2))[0].text, /體重未知/);
assert.equal(member1().weight, null);
assert.ok(member1().version > v0, '版本遞增');
assert.ok(db.prepare("SELECT 1 FROM audit_log WHERE actor='line' AND action='dispatch.member'").get(), '有稽核紀錄');
assert.equal(await as('改裝車好貴', group), null, '一般聊天不觸發');

// 沒有空格的寫法與說明
const full = s => s.replace(/[0-9\/]/g, c => c === '/' ? '／' : String.fromCharCode(c.charCodeAt(0) + 0xFEE0));
assert.equal((await as('排船' + d, u1))[0].type, 'flex', '排船12/25');
assert.equal((await as('排船　' + full(d), u1))[0].type, 'flex', '全形空格與全形數字');
assert.match((await as('排船今天', u1))[0].text ?? JSON.stringify((await as('排船今天', u1))[0]), /排船|找不到|今天/);
assert.match((await as('綁定2測試乙', u1))[0].text, /綁定完成：#002 測試乙/, '綁定12阿水');
assert.match((await as('改體重65', u1))[0].text, /已更新體重：#002 測試乙・65 kg/);
assert.match((await as('改體重 66kg', u1))[0].text, /66 kg/);
assert.match((await as('改槳側右', u1))[0].text, /右槳/);
assert.match((await as('改暱稱新乙', u1))[0].text, /已更新暱稱：#002 新乙/);
assert.match((await as('隊員2', u1))[0].text, /#002 新乙/);
assert.match((await as('查隊員2', u1))[0].text, /#002 新乙/);
assert.equal(await as('改暱稱好麻煩', group), null, '群組閒聊不觸發');
assert.equal(await as('綁定好麻煩', group), null);
assert.equal(await as('改體重好難', group), null);
assert.equal(await as('隊員們好啊', group), null);
assert.equal(await as('排船表好難看', group), null);
assert.match((await as('今天好累', u1))[0].text, /傳「說明」/, '私聊看不懂時提示');
assert.equal(await as('今天好累', group), null, '群組不插話');
for (const word of ['說明', 'help', '指令']) {
  const message = (await as(word, group))[0];
  assert.equal(message.type, 'flex');
  assert.equal(message.contents.type, 'carousel');
  assert.equal(message.contents.contents.length, 3, '說明三張卡片');
  const help = JSON.stringify(message);
  assert.ok(help.length < 50000);
  assert.ok(help.includes('"uri":"https://rainbow-punch.e64009117.workers.dev/"') && help.includes('"uri":"https://www.instagram.com/rainbowpunch.tw/"'), '說明含官網與 Instagram 按鈕');
  for (const key of ['排船 12/25', '排船 阿水', '排船 自己', '公告', '天氣', '隊員 阿水', '綁定 12 阿水', '只需要綁定一次', '我的繳費', '改體重', '改槳側', '改暱稱', '我的綁定', '解除綁定']) assert.ok(help.includes(key), word + ' 說明含 ' + key);
}

// 我的繳費
const uNew = { type: 'user', userId: 'U9' };
assert.match((await as('我的繳費', group))[0].text, /只能在私人聊天/);
assert.equal(await as('繳費', group), null, '群組單說「繳費」不觸發');
assert.match((await as('我的繳費', uNew))[0].text, /尚未綁定[\s\S]*綁定 編號 暱稱[\s\S]*\/fees/);
assert.match((await as('我的繳費', u1))[0].text, /沒有應繳項目/);
const m2 = db.prepare('SELECT id FROM dispatch_members WHERE serial_no=2').get().id;
const feeNow = '2026-12-01T00:00:00Z';
const addFee = (id, name, amount, kind, active, created) => db.prepare('INSERT INTO fee_items(id,name,default_amount,active,version,created_at,updated_at,fee_kind) VALUES (?,?,?,?,1,?,?,?)').run(id, name, amount, active, created, feeNow, kind);
addFee('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '年費', 300, 'required', 1, '2026-12-01T00:00:03Z');
addFee('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '端午報名', 500, 'voluntary', 1, '2026-12-01T00:00:02Z');
addFee('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', '停用項目', 100, 'required', 0, '2026-12-01T00:00:01Z');
db.prepare("INSERT INTO fee_entries(fee_id,member_id,amount_override,version,created_at,updated_at,paid_at,paid_amount,payment_method_name,payment_note,bank_last5,proof_key) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',?,NULL,1,?,?,?,300,'銀行轉帳','秘密備註','54321','proof/secret.jpg')").run(m2, feeNow, feeNow, feeNow);
db.prepare("INSERT INTO fee_entries(fee_id,member_id,amount_override,version,created_at,updated_at) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',?,450,1,?,?)").run(m2, feeNow, feeNow);
db.prepare("INSERT INTO fee_entries(fee_id,member_id,amount_override,version,created_at,updated_at) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',?,NULL,1,?,?)").run(m2, feeNow, feeNow);
{
  const closed = (await as('我的繳費', u1))[0];
  const json = JSON.stringify(closed);
  assert.equal(closed.type, 'flex');
  assert.match(closed.altText, /1 項未繳/);
  assert.ok(json.includes('年費') && json.includes('端午報名') && !json.includes('停用項目'), '只列啟用項目');
  assert.ok(json.includes('應繳 NT$450') && json.includes('自願・報名') && json.includes('必繳'), '金額採個人覆寫值並標示類型');
  assert.ok(json.includes('✓ 已繳') && json.includes('未繳'));
  assert.ok(json.includes('尚未開放繳費登記'));
  assert.ok(!json.includes('"uri"'), '未開放登記時沒有任何連結按鈕');
  for (const secret of ['秘密備註', '54321', 'proof', '銀行轉帳']) assert.ok(!json.includes(secret), '不外洩：' + secret);
  db.prepare("INSERT INTO site_settings(key,value) VALUES ('fee_registration_enabled','1')").run();
  const open = (await as('我的繳費', u1))[0];
  const openJson = JSON.stringify(open);
  assert.ok(!openJson.includes('尚未開放'));
  assert.ok(openJson.includes('https://rainbow-punch.e64009117.workers.dev/fees?member=2&fee=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'), '未繳項目帶入編號與收費項目');
  assert.ok(!openJson.includes('fee=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'), '已繳項目不放登記連結');
  assert.ok(openJson.includes('"label":"開啟繳費網頁"'));
  assert.ok(openJson.length < 50000);
  assert.equal((await as('繳費', u1))[0].type, 'flex', '私聊可只說「繳費」');
  assert.equal((await as('繳費狀態', u1))[0].type, 'flex');
  for (let i = 4; i <= 14; i++) {
    addFee('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa' + String(i).padStart(2, '0'), '項目' + i, 10, 'required', 1, '2026-11-01T00:00:' + String(i).padStart(2, '0') + 'Z');
    db.prepare("INSERT INTO fee_entries(fee_id,member_id,version,created_at,updated_at) VALUES (?,?,1,?,?)").run('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa' + String(i).padStart(2, '0'), m2, feeNow, feeNow);
  }
  const many = JSON.stringify((await as('我的繳費', u1))[0]);
  assert.ok(many.includes('另有項目未列出'));
  assert.ok(many.split('應繳 NT$').length - 1 === 10, '最多列 10 項');
  assert.ok(many.length < 50000);
  assert.match((await as('我的繳費', u1))[0].altText, /12 項未繳/, '摘要統計所有啟用項目，包含未列出的項目');
  // 先把前 10 筆設為已繳，剩餘未顯示的項目仍必須算入摘要。
  db.prepare("UPDATE fee_entries SET paid_at=? WHERE member_id=? AND fee_id IN (SELECT id FROM fee_items WHERE active=1 ORDER BY created_at DESC,id LIMIT 10)").run(feeNow, m2);
  const hiddenUnpaid = (await as('我的繳費', u1))[0];
  assert.match(hiddenUnpaid.altText, /3 項未繳/, '前 10 項全繳仍不得宣稱全部已繳');
  assert.match(hiddenUnpaid.contents.header.contents[1].text, /3 項未繳/);
  db.prepare('UPDATE dispatch_members SET active=0 WHERE id=?').run(m2);
  const inactive = (await as('我的繳費', u1))[0];
  assert.equal(inactive.type, 'text');
  assert.match(inactive.text, /已停用/);
  assert.doesNotMatch(inactive.text, /年費|端午報名|\/fees/);
  assert.match((await as('我的綁定', u1))[0].text, /已綁定/, '停用不自動清除綁定，仍可解除綁定');
  db.prepare('UPDATE dispatch_members SET active=1 WHERE id=?').run(m2);
  assert.equal((await as('我的繳費', u1))[0].type, 'flex', '重新啟用即恢復查詢');
}
assert.ok(JSON.stringify((await as('說明', u1))[0]).includes('我的繳費'), '說明包含我的繳費');
console.log('LINE webhook tests passed');
