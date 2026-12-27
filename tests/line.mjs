import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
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
    return Response.json({});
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

const insert = db.prepare("INSERT INTO notices(id,title,body,category,publish_date,link_url,link_label,pinned,visible,created_at,created_by,updated_at,updated_by,audience,viewer_scope) VALUES (?,?,?,?,?,?,?,?,?,'t','t','t','t',?,?)");
const rows = [
  ['1', '合成置頂', '置頂內容', '隊務公告', '2026-01-01', 'https://example.invalid/a', '報名', 1, 1, 'shared'],
  ['2', '合成一般', '一般內容', '練習通知', '2026-01-02', null, null, 0, 1, 'official'],
  ['3', '合成隱藏', '不應出現', '其他', '2026-01-03', null, null, 0, 0, 'shared'],
  ['4', '合成未來', '不應出現', '其他', '2999-01-01', null, null, 0, 1, 'shared'],
  ['5', '合成競選', '不應出現', '其他', '2026-01-04', null, null, 0, 1, 'campaign'],
];
for (const row of rows) insert.run(...row, 'public');
// 隊內與幹部公告不得出現在 Bot（匿名、群組都一樣）。
insert.run('6', '合成隊內', '不應出現', '其他', '2026-01-05', null, null, 1, 1, 'shared', 'member');
insert.run('7', '合成幹部', '不應出現', '其他', '2026-01-05', null, null, 1, 1, 'shared', 'staff');
let b = event('公告');
sent.length = 0;
await call(b, sign(b));
let texts = JSON.parse(sent[0].init.body).messages.map(m => m.text).join('\n');
assert.match(texts, /合成置頂[\s\S]*置頂內容[\s\S]*報名：https:\/\/example.invalid\/a/);
assert.ok(texts.indexOf('合成置頂') < texts.indexOf('合成一般'), '置頂排前');
assert.doesNotMatch(texts, /不應出現|合成隱藏|合成未來|合成競選|合成隊內|合成幹部/);
assert.match(texts, /完整公告：https:\/\/rainbow-punch[^\s]*\/notices$/);
// 群組與已綁定 Bot 的使用者同樣只拿到公開公告。
const inGroup = event('公告', { type: 'group', groupId: 'G1', userId: 'U9' });
sent.length = 0;
await call(inGroup, sign(inGroup));
assert.match(sent[0].init.body, /合成置頂/);
assert.doesNotMatch(sent[0].init.body, /合成隊內|合成幹部/);
for (let i = 10; i < 16; i++) insert.run(String(i), '多則' + i, '內容', '其他', '2026-02-0' + (i - 9), null, null, 0, 1, 'shared', 'public');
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
// 不能用 Bot 查詢其他隊員。
for (const text of ['隊員 測試甲', '查隊員 2', '隊員 #1', '隊員']) {
  const answer = await ask(text);
  assert.match(answer, /用 LINE 登入或註冊[\s\S]*\/home/, text);
  assert.doesNotMatch(answer, /測試甲|測試乙|#00/, text);
}
const askGroup = async text => { const q = event(text, { type: 'group', groupId: 'G1', userId: 'U9' }); sent.length = 0; await call(q, sign(q)); return sent.length ? JSON.parse(sent[0].init.body).messages[0].text : null; };
assert.equal(await askGroup('隊員們好啊'), null, '閒聊不觸發');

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
let m;
const d = day(3).slice(5).replace('-', '/');
// 沒有連結帳號：任何排船指令都不回船次內容，舊的公開設定也不影響。
for (const text of ['排船', '我的船次', '我的排船', '排船 ' + d, '排船 隊員甲4']) {
  m = await msgs(text);
  assert.doesNotMatch(JSON.stringify(m), /船\d|合成碼頭|隊員甲|隊員乙|合成教練| kg/, text);
}
assert.equal(await askGroup('排船表好難看'), null, '一般聊天不觸發');

makeBoat('mine', { date: day(1), venue: '合成碼頭M' }, '我的船', ['測試甲', '別人']);
const as = async (text, source) => { const q = event(text, source); sent.length = 0; await call(q, sign(q)); return sent.length ? JSON.parse(sent[0].init.body).messages : null; };
const u1 = { type: 'user', userId: 'U1' }, u2 = { type: 'user', userId: 'U2' }, group = { type: 'group', groupId: 'G1', userId: 'U1' };
// 舊的「綁定 編號 暱稱」已停用：不寫入任何綁定，也不核對編號與暱稱。
for (const source of [u1, group]) for (const text of ['綁定 1 測試甲', '綁定1測試甲', '綁定', '綁定 99 不存在']) {
  const answer = (await as(text, source))[0].text;
  assert.match(answer, /已停用[\s\S]*\/home/, text);
  assert.doesNotMatch(answer, /測試甲|#001|不符/);
}
assert.equal(db.prepare('SELECT count(*) n FROM line_bindings').get().n, 0);
// 既有的舊綁定紀錄保留，但不帶來任何身分。
db.exec("INSERT INTO line_bindings(line_user_id,member_id,bound_at,display_name) VALUES ('U2','m1','t','舊綁定')");
const personalCommands = ['我的資料', '隊員', '我的繳費', '我的賽事', '我的提醒', '改體重 70', '改槳側 左', '改暱稱 冒名'];
for (const text of personalCommands) {
  const answer = (await as(text, u2))[0].text;
  assert.match(answer, /還不認得你[\s\S]*\/home/, text);
  assert.doesNotMatch(answer, /測試甲|#001|65\.5/, text);
}
assert.match((await as('我的綁定', u2))[0].text, /LINE 綁定：尚未完成/);
for (const text of ['排船', '排船 自己', '我的排船', '排船 ' + d]) {
  assert.match((await as(text, group))[0].text, /只能在私人聊天/, '群組不回船次：' + text);
  assert.match((await as(text, u2))[0].text, /還不認得你/, text);
}
for (const source of [u2, group]) assert.match((await as('解除綁定', source))[0].text, /聯絡超級管理員/);
assert.equal(db.prepare("SELECT count(*) n FROM line_bindings WHERE line_user_id='U2'").get().n, 1, '舊紀錄保留');

const member1 = () => db.prepare("SELECT nickname,name,weight,preference,notes,version FROM dispatch_members WHERE id='m1'").get();
const v0 = member1().version;
for (const [account, member, sub, active] of [['web2', 'm1', 'U2', 1], ['web1', 'm2', 'U1', 0]]) {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'隊員','member',?,'x',0,?)").run(account, account, active, member);
  db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES (?,?,'t')").run(account, sub);
}
for (const text of personalCommands) assert.match((await as(text, u1))[0].text, /帳號已停用/, '停用帳號：' + text);
assert.match((await as('我的綁定', u1))[0].text, /帳號已停用/);
assert.equal(member1().version, v0);
db.exec("UPDATE accounts SET active=1 WHERE id='web1'");
assert.match((await as('改體重', u2))[0].text, /改體重 65/);
assert.match((await as('改體重 70.5 kg', u2))[0].text, /已更新體重。\n#001 測試甲\n體重：70.5 kg\n槳側：右槳/);
assert.equal(member1().weight, 70.5);
for (const bad of ['abc', '0', '600', '-5', '清除']) assert.match((await as('改體重 ' + bad, u2))[0].text, /體重須介於/, bad);
assert.equal(member1().weight, 70.5, '無效輸入不改資料');
assert.match((await as('改槳側 左', u2))[0].text, /左槳/);
assert.equal(member1().preference, 'L');
assert.match((await as('改槳側 均可', u2))[0].text, /均可/);
assert.match((await as('改槳側 隨便', u2))[0].text, /槳側請輸入/);
assert.equal(member1().preference, 'both');
assert.match((await as('改暱稱 新甲', u2))[0].text, /已更新暱稱。\n#001 新甲/);
assert.equal(member1().nickname, '新甲'); assert.equal(member1().name, '真名', '真名不受影響'); assert.equal(member1().notes, '');
assert.match((await as('隊員', u2))[0].text, /我的資料\n#001 新甲\n體重：70.5 kg\n槳側：均可[\s\S]*\/members/);
assert.match((await as('隊員 測試乙', u2))[0].text, /我的資料\n#001/, '指定他人也只回本人');
assert.match((await as('隊員 2', { type: 'group', groupId: 'G1', userId: 'U2' }))[0].text, /只能在私人聊天/);
assert.ok(member1().version > v0, '版本遞增');
const editAudit = db.prepare("SELECT actor,target,detail FROM audit_log WHERE action='member.self_updated' ORDER BY id DESC").get();
assert.deepEqual({ ...editAudit }, { actor: 'web2', target: 'm1', detail: '{"fields":["nickname"],"source":"line"}' }, '稽核記本人帳號與來源，不記內容');
assert.equal(await as('改裝車好貴', group), null, '一般聊天不觸發');

// 沒有空格的寫法與說明
const full = s => s.replace(/[0-9\/]/g, c => c === '/' ? '／' : String.fromCharCode(c.charCodeAt(0) + 0xFEE0));
// 只回本人所在、已公布的船：以快照中的隊員 id 判斷，同名不算；不含同船名單與體重。
const own = db.prepare("SELECT data FROM dispatch_publications WHERE id='sb3'").get().data;
const linked = JSON.parse(own); linked.boat.seats[0].memberId = 'm2';
assert.match((await as('排船' + d, u1))[0].text, /沒有你的已公布船次/, '尚未對應的姓名不會自動認定');
db.prepare("UPDATE dispatch_publications SET data=? WHERE id='sb3'").run(JSON.stringify(linked));
for (const text of ['排船' + d, '排船　' + full(d), '排船', '我的船次']) {
  const answer = (await as(text, u1))[0].text;
  assert.match(answer, /船3[\s\S]*左槳第 1 排/, text);
  assert.doesNotMatch(answer, /隊員甲|隊員乙|合成教練| kg|船4/, text);
}
assert.match((await as('排船今天', u1))[0].text, /沒有你的已公布船次/);
assert.match((await as('排船 測試甲', u1))[0].text, /只能查詢自己的船次/);
assert.match((await as('排船 13/45', u1))[0].text, /日期格式看不懂/);
db.prepare("UPDATE dispatch_publications SET visible=0 WHERE id='sb3'").run();
assert.match((await as('排船', u1))[0].text, /目前沒有你的已公布船次/, '不公開的快照不顯示');
assert.match((await as('綁定2測試乙', u1))[0].text, /不需要再綁定/, '已連結網站帳號');
assert.match((await as('改體重65', u1))[0].text, /已更新體重。\n#002 測試乙\n體重：65 kg/);
assert.match((await as('改體重 66kg', u1))[0].text, /66 kg/);
assert.match((await as('改槳側右', u1))[0].text, /右槳/);
assert.match((await as('改暱稱新乙', u1))[0].text, /已更新暱稱。\n#002 新乙/);
assert.match((await as('隊員2', u1))[0].text, /#002 新乙/);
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
  for (const key of ['公告', '天氣', '抽早餐', '我的綁定', '點名說明', '只需要註冊一次', '/home', '/members', '/fees']) assert.ok(help.includes(key), word + ' 說明含 ' + key);
  // 個人查詢與修改改到網站，說明不再教這些指令
  for (const key of ['我的船次', '我的排船', '我的賽事', '我的補件', '我的練習', '我的活動', '我的出席', '我的行事曆', '我的提醒', '改體重', '改槳側', '改暱稱']) assert.ok(!help.includes(key), word + ' 說明不含 ' + key);
}

// 抽早餐：群組與私訊都能用，不需要帳號，不碰資料庫
{
  const run = async (text, source, target = worker) => {
    const noDatabase = { ...env, DB: { prepare: () => assert.fail('抽早餐不應查資料庫') } };
    sent.length = 0;
    const body = event(text, source);
    assert.equal((await target.fetch(new Request('https://x.test/line/webhook', { method: 'POST', body, headers: { 'x-line-signature': sign(body) } }), noDatabase)).status, 200);
    return sent.length ? JSON.parse(sent[0].init.body).messages : null;
  };
  const realNow = Date.now;
  const drawn = async (iso, times = 300) => {
    Date.now = () => Date.parse(iso);
    try { const cards = new Map(); for (let i = 0; i < times; i++) { const [card] = await run('抽早餐', group); cards.set(card.altText.replace('抽早餐：', ''), card); } return cards; } finally { Date.now = realNow; }
  };
  const stranger = { type: 'user', userId: 'U-stranger' };
  for (const source of [group, { type: 'room', roomId: 'R1', userId: 'U2' }, stranger]) for (const text of ['抽早餐', '早餐吃什麼', ' 抽早餐 ']) {
    const messages = await run(text, source);
    assert.deepEqual([messages.length, messages[0].type], [1, 'flex'], source.type + text);
  }
  const friday = await drawn('2026-12-25T07:00:00+08:00');
  assert.equal(friday.size, 11, '沒有公休的日子全部都抽得到');
  const card = friday.get('五年九班').contents;
  assert.deepEqual(card.body.contents.map(item => item.text), ['五年九班', '德惠街20-1號', '7:30 後才開', '出發前看一下地圖的營業時間']);
  const [map, row, ...more] = card.footer.contents;
  assert.deepEqual([map.style, map.action, more], ['primary', { type: 'uri', label: '開啟地圖', uri: 'https://maps.app.goo.gl/xFkHthYkg2JsBu7p9' }, []], '第一排');
  assert.deepEqual([row.layout, row.contents.map(({ style, flex, action }) => [style, flex, action.label])], ['horizontal', [['secondary', 1, '傳給朋友'], ['secondary', 1, '再抽一次']]], '第二排等寬並排，不多一排');
  assert.deepEqual(row.contents[1].action, { type: 'message', label: '再抽一次', text: '抽早餐' });
  // 分享文字與網頁版相同，每間店的網址都在 LINE 上限內。
  const web = JSON.parse(readFileSync(new URL('../i18n/breakfast.json', import.meta.url), 'utf8'));
  for (const [name, { contents }] of friday) {
    const share = contents.footer.contents[1].contents[0].action.uri;
    assert.ok(share.length <= 1000 && /^[\x21-\x7e]+$/.test(share), name + ' 網址長度 ' + share.length);
    assert.ok(share.startsWith('https://line.me/R/share?text='));
    assert.equal(new URL(share).searchParams.get('text'), [web['breakfast.share_place'][0].replace('{name}', name), `📍 ${contents.body.contents[1].text} ${contents.footer.contents[0].action.uri}`, web['breakfast.share_from'][0]].join('\n'), name);
  }
  assert.deepEqual(friday.get('起床重睡 Breakfast').contents.body.contents.map(item => item.text), ['起床重睡 Breakfast', '大南路299號', '出發前看一下地圖的營業時間'], '沒有「幾點後才開」就不寫');
  const wednesday = ['小菠蘿3號店', '嚐聚，葫蘆 早午餐', '新四海永和豆漿大王'];
  for (const iso of ['2026-12-30T00:00:00+08:00', '2026-12-30T23:59:00+08:00']) {
    const cards = await drawn(iso);
    assert.deepEqual([cards.size, wednesday.filter(name => cards.has(name))], [8, []], '週三公休的不抽，以台灣日期為準');
  }
  const { default: allClosed } = await import('data:text/javascript;base64,' + Buffer.from(source.toString().replace(/closedDays: \[[\d, ]*\]/g, 'closedDays: [0, 1, 2, 3, 4, 5, 6]')).toString('base64'));
  for (const where of [group, stranger]) assert.deepEqual(await run('抽早餐', where, allClosed), [{ type: 'text', text: '名單上的早餐店今天都公休，明天再來抽。' }]);
  for (const chat of ['早餐', '早餐吃什麼？', '等等早餐吃什麼', '抽早餐啦', '我要抽早餐', '抽 早餐', '早餐吃什麼好呢', '練完去吃早餐']) assert.equal(await as(chat, group), null, '閒聊不插話：' + chat);
  assert.match((await as('練完去吃早餐', u1))[0].text, /傳「說明」/, '私訊看不懂時照舊提示');
  const [general, ...rest] = (await as('說明', group))[0].contents.contents.map(bubble => JSON.stringify(bubble));
  assert.ok(general.includes('一般功能') && general.includes('"抽早餐"') && general.includes('練完船吃什麼，抽一間附地圖') && !rest.join('').includes('抽早餐'));
}

// 我的繳費
const uNew = { type: 'user', userId: 'U9' };
assert.match((await as('我的繳費', group))[0].text, /只能在私人聊天/);
assert.equal(await as('繳費', group), null, '群組單說「繳費」不觸發');
assert.match((await as('我的繳費', uNew))[0].text, /還不認得你[\s\S]*\/home/);
assert.match((await as('我的繳費', u1))[0].text, /沒有繳費項目[\s\S]*\/fees/);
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
  assert.match(closed.altText, /沒有待繳款項/, '自願報名未繳不算欠費');
  assert.ok(json.includes('年費') && json.includes('端午報名') && !json.includes('停用項目'), '只列啟用項目');
  assert.ok(json.includes('應繳 NT$450') && json.includes('自願・報名') && json.includes('必繳'), '金額採個人覆寫值並標示類型');
  assert.ok(json.includes('✓ 已繳') && json.includes('未登記') && !json.includes('未繳'));
  assert.ok(json.includes('尚未開放繳費登記'));
  assert.deepEqual(json.match(/"uri":"[^"]*"/g), ['"uri":"https://rainbow-punch.e64009117.workers.dev/fees"'], '未開放登記時只有繳費頁連結');
  for (const secret of ['秘密備註', '54321', 'proof', '銀行轉帳']) assert.ok(!json.includes(secret), '不外洩：' + secret);
  db.prepare("INSERT INTO site_settings(key,value) VALUES ('fee_registration_enabled','1')").run();
  const open = (await as('我的繳費', u1))[0];
  const openJson = JSON.stringify(open);
  assert.ok(!openJson.includes('尚未開放'));
  assert.ok(openJson.includes('https://rainbow-punch.e64009117.workers.dev/fees?fee=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'), '未繳項目帶入收費項目');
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
  assert.match((await as('我的繳費', u1))[0].altText, /11 項待繳/, '摘要統計所有待繳項目，包含未列出的項目');
  // 先把前 10 筆設為已繳，剩餘未顯示的項目仍必須算入摘要。
  db.prepare("UPDATE fee_entries SET paid_at=? WHERE member_id=? AND fee_id IN (SELECT id FROM fee_items WHERE active=1 ORDER BY created_at DESC,id LIMIT 10)").run(feeNow, m2);
  const hiddenUnpaid = (await as('我的繳費', u1))[0];
  assert.match(hiddenUnpaid.altText, /3 項待繳/, '前 10 項全繳仍不得宣稱沒有待繳');
  assert.match(hiddenUnpaid.contents.header.contents[1].text, /3 項待繳/);
  db.prepare('UPDATE dispatch_members SET active=0 WHERE id=?').run(m2);
  // 停用隊員與網站相同：可查看歷史資料，但不能登記。
  const inactive = JSON.stringify((await as('我的繳費', u1))[0]);
  assert.ok(inactive.includes('年費') && inactive.includes('目前是停用') && !inactive.includes('/fees?fee='));
  assert.match((await as('我的資料', u1))[0].text, /目前是停用/);
  assert.match((await as('我的綁定', u1))[0].text, /LINE 綁定：已完成\n網站帳號：web1\n隊員資料：#002 新乙（目前停用）/);
  db.prepare('UPDATE dispatch_members SET active=1 WHERE id=?').run(m2);
  assert.ok(JSON.stringify((await as('我的繳費', u1))[0]).includes('/fees?fee='), '重新啟用即恢復登記連結');
}

// 個人功能與網站 API 結果一致；登入 session 直接建立，不經 LINE。
const sessionOf = accountId => {
  const token = createHash('sha256').update(accountId).digest('hex');
  db.prepare('INSERT OR REPLACE INTO sessions VALUES (?,?,(SELECT auth_version FROM accounts WHERE id=?),?)').run(createHash('sha256').update(token).digest('hex'), accountId, accountId, Date.now() + 3600000);
  return async (path, status = 200) => {
    const response = await worker.fetch(new Request('https://x.test' + path, { headers: { Cookie: '__Host-rp_session=' + token } }), env);
    assert.equal(response.status, status, path);
    return response.json();
  };
};
const site = sessionOf('web1');
const raceId = '00000000-0000-4000-8000-000000000070';
db.prepare("INSERT INTO race_events(id,name,created_at,updated_at) VALUES (?,'合成賽事','t','t')").run(raceId);
for (const id of ['m1', m2]) db.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES (?,?,?,'t','t')").run('entry-' + id, raceId, id);
db.prepare("INSERT INTO member_profiles(member_id,contact,created_at,updated_at) VALUES (?,'0900111222','t','t')").run(m2);
{
  const { races } = await site('/api/me/races');
  const answer = (await as('我的賽事', u1))[0].text;
  assert.ok(answer.includes('合成賽事') && answer.includes('尚缺：' + races[0].missing.join('、')) && answer.includes('/race-entry'));
  assert.doesNotMatch(answer, /0900111222|新甲|測試甲/, '只有欄位名稱，不含內容或其他參賽者');
  const { reminders } = await site('/api/me/reminders');
  assert.deepEqual(reminders.map(item => item.key), ['fees', 'races']);
  const reminder = (await as('我的提醒', u1))[0].text;
  for (const { title, items, action } of reminders) for (const text of [title, ...items, action.url]) assert.ok(reminder.includes(text), text);
  assert.ok((await as('我的繳費', u1))[0].altText.includes(/（(\d+) 筆）/.exec(reminders[0].title)[1] + ' 項待繳'), '待繳筆數與網站相同');
  for (const text of ['賽事', '補件', '缺件']) { assert.equal((await as(text, u1))[0].text, answer); assert.equal(await as(text, group), null, '群組單說不觸發'); }
  await as('改體重 61.5', u1);
  assert.equal((await site('/api/me')).member.weight, 61.5, '修改後網站同步');
}

// 公告：私訊依帳號身分，群組即使是超管也只有公開公告。
db.exec("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES ('boss','boss','x','super',1,'x',0)");
db.exec("INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES ('boss','U-boss','t')");
const uBoss = { type: 'user', userId: 'U-boss' };
const scopes = [['公開', 'public'], ['隊內', 'member'], ['幹部', 'staff']];
scopes.forEach(([name, scope], i) => insert.run('scope' + i, '合成' + name + '則', '內容', '其他', '2026-03-01', null, null, 0, 1, 'shared', scope));
insert.run('scope-future', '合成未到', '內容', '其他', '2999-01-01', null, null, 0, 1, 'shared', 'member');
insert.run('scope-off', '合成停用', '內容', '其他', '2026-03-01', null, null, 0, 0, 'shared', 'staff');
insert.run('scope-theme', '合成他題', '內容', '其他', '2026-03-01', null, null, 0, 1, 'campaign', 'member');
const seen = async source => { const text = JSON.stringify(await as('公告', source)); assert.doesNotMatch(text, /未到|停用|他題/); return scopes.filter(([name]) => text.includes('合成' + name + '則')).map(([name]) => name).join(); };
assert.equal(await seen(uNew), '公開');
assert.equal(await seen({ type: 'user', userId: 'U-old-binding' }), '公開');
assert.equal(await seen(u1), '公開,隊內');
assert.equal(await seen(uBoss), '公開,隊內,幹部');
assert.equal((await site('/api/notices')).notices.length, 2, '與網站一致');
for (const type of ['group', 'room']) for (const userId of ['U1', 'U-boss', undefined]) assert.equal(await seen({ type, groupId: 'G1', roomId: 'R1', userId }), '公開', type + userId);
db.exec("UPDATE accounts SET must_change=1 WHERE id='boss'");
assert.equal(await seen(uBoss), '公開', '尚未修改初始密碼');
db.exec("UPDATE accounts SET must_change=0,active=0 WHERE id='boss'");
assert.equal(await seen(uBoss), '公開', '停用帳號');
db.exec("UPDATE accounts SET active=1 WHERE id='boss'");

// 有帳號、沒有主檔。
for (const text of personalCommands) assert.match((await as(text, uBoss))[0].text, /還沒有連結隊員資料/, text);
assert.match((await as('我的綁定', uBoss))[0].text, /網站帳號：boss\n隊員資料：尚未連結/);

// 群組不回個人資料，也不透露發話者是誰。
for (const userId of ['U1', 'U-boss', undefined]) for (const text of [...personalCommands, '我的綁定', '我的補件', '綁定狀態']) {
  const answer = JSON.stringify(await as(text, { type: 'group', groupId: 'G1', userId }));
  assert.match(answer, /只能在私人聊天/, text);
  assert.doesNotMatch(answer, /新乙|#002|web1|boss|61\.5|合成賽事|年費|待繳/, text);
}
assert.ok(!JSON.stringify(await as('我的綁定', u1)).includes('U1'), '不顯示 LINE user ID');

// 解除 LINE 或改綁後立即失效。
db.exec("UPDATE account_line_logins SET line_sub='U-moved' WHERE line_sub='U1'");
for (const text of personalCommands) assert.match((await as(text, u1))[0].text, /還不認得你/, text);
assert.equal(await seen(u1), '公開');
assert.match((await as('我的資料', { type: 'user', userId: 'U-moved' }))[0].text, /#002 新乙/);
db.exec("DELETE FROM account_line_logins WHERE line_sub='U-moved'");
assert.match((await as('我的資料', { type: 'user', userId: 'U-moved' }))[0].text, /還不認得你/);
assert.equal(profileCalls.length, 0, '不再另外呼叫 LINE Profile API');
assert.ok(sent.every(({ url }) => url === 'https://api.line.me/v2/bot/message/reply'), '只使用免費的 Reply API');
console.log('LINE webhook tests passed');
