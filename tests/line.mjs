import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const source = readFileSync(new URL('../dist/server/index.js', import.meta.url));
const { default: worker } = await import('data:text/javascript;base64,' + source.toString('base64'));
const db = new DatabaseSync(':memory:');
for (const name of readdirSync(new URL('../drizzle/', import.meta.url)).sort()) {
  if (name.startsWith('0059_')) {
    // 已部署過舊版的升級：只移除舊 Bot 表及專屬稽核；新登入、聯絡 ID、其他稽核必須原樣保留。
    db.exec(`INSERT INTO dispatch_members(id,serial_no,name,nickname,preference,active,notes,line_contact_id) VALUES ('legacy',999,'合成','合成','L',1,'','contact');
      INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES ('legacy-account','legacy-account','','member',1,'x',0,'legacy');
      INSERT INTO line_bindings(line_user_id,member_id,bound_at) VALUES ('legacy-bot','legacy','t');
      INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES ('legacy-account','legitimate-login','t');
      INSERT INTO audit_log(actor,occurred_at,action,target) VALUES ('test','t','line_binding.removed','legacy'),('test','t','account.updated','legacy-account');`);
  }
  db.exec(readFileSync(new URL('../drizzle/' + name, import.meta.url), 'utf8'));
  if (name.startsWith('0059_')) {
    assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name='line_bindings'").get().n,0);
    assert.equal(db.prepare("SELECT line_sub FROM account_line_logins WHERE account_id='legacy-account'").get().line_sub,'legitimate-login');
    assert.equal(db.prepare("SELECT line_contact_id FROM dispatch_members WHERE id='legacy'").get().line_contact_id,'contact');
    assert.deepEqual(db.prepare("SELECT action FROM audit_log WHERE actor='test'").all().map(row=>row.action),['account.updated']);
    db.exec("DELETE FROM account_line_logins WHERE account_id='legacy-account'; DELETE FROM accounts WHERE id='legacy-account'; DELETE FROM dispatch_members WHERE id='legacy'; DELETE FROM audit_log WHERE actor='test';");
  }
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
const groupSummaryCalls = [];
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
  const summary = /^https:\/\/api\.line\.me\/v2\/bot\/group\/([^/]+)\/summary$/.exec(String(url));
  if (summary) { const id = decodeURIComponent(summary[1]); groupSummaryCalls.push(id); return Response.json({groupId:id,groupName:'合成群組'}); }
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
assert.match(texts, /完整公告：https:\/\/rainbow-punch[^\s]*\/notices\?openExternalBrowser=1$/);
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
const askGroup = async text => { const q = event(text, { type: 'group', groupId: 'G1', userId: 'U9' }); sent.length = 0; await call(q, sign(q)); return sent.length ? JSON.parse(sent[0].init.body).messages[0].text : null; };
for (const text of ['隊員們好啊', '排船表好難看']) assert.equal(await askGroup(text), null, '閒聊不觸發');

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

const as = async (text, source) => { const q = event(text, source); sent.length = 0; await call(q, sign(q)); return sent.length ? JSON.parse(sent[0].init.body).messages : null; };
const u1 = { type: 'user', userId: 'U1' }, u2 = { type: 'user', userId: 'U2' }, group = { type: 'group', groupId: 'G1', userId: 'U1' };
// 舊的「綁定 編號 暱稱」已停用：不寫入任何綁定，也不核對編號與暱稱。
for (const source of [u1, group]) for (const text of ['綁定 1 測試甲', '綁定1測試甲', '綁定', '綁定 99 不存在']) {
  const answer = (await as(text, source))[0].text;
  assert.match(answer, /已停用[\s\S]*\/home/, text);
  assert.doesNotMatch(answer, /測試甲|#001|不符/);
}
assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name='line_bindings'").get().n, 0);
// 查詢與修改都在網站：私訊舊指令只回一句連結，任何身分都相同，不查資料也不寫入；群組不回應。
const moved = { '/members': ['我的資料', '個人資料', '隊員', '隊員 測試乙', '查隊員 2', '隊員清單', '改體重', '改體重 70', '改體重65', '改槳側 左', '改暱稱 冒名', '改暱稱冒名'], '/dispatch': ['排船', '排船 12/25', '排船12/25', '排船　１２／２５', '我的船次', '我的排船'],
  '/fees': ['我的繳費', '繳費', '繳費狀態'], '/race-entry': ['我的賽事', '我的補件', '我的缺件', '賽事', '補件', '缺件'], '/training': ['我的練習', '練習'], '/activities': ['我的活動', '活動'],
  '/attendance': ['我的出席', '出席', '出席率'], '/calendar': ['我的行事曆', '行事曆'], '/home': ['我的提醒', '提醒', '待辦'] };
const movedAre = async source => {
  for (const [path, words] of Object.entries(moved)) for (const text of words) assert.deepEqual(await as(text, source), [{ type: 'text', text: '請到網站查看：https://rainbow-punch.e64009117.workers.dev' + path + '?openExternalBrowser=1' }], text);
};
{
  const { DB } = env;
  env.DB = { prepare: query => { assert.equal(query,'SELECT value FROM site_settings WHERE key=?','除群組發現外舊指令不查資料庫'); return { bind: key => { assert.match(key,/^line\.group:/); return DB.prepare(query).bind(key); } }; } };
  await movedAre(u2);
  for (const type of ['group', 'room']) for (const text of Object.values(moved).flat()) assert.equal(await as(text, { type, groupId: 'G1', roomId: 'R1', userId: 'U1' }), null, type + ' 不回應：' + text);
  env.DB = DB;
}
assert.match((await as('我的綁定', u2))[0].text, /LINE 綁定：尚未完成/);
for (const source of [u2, group]) assert.match((await as('解除綁定', source))[0].text, /聯絡超級管理員/);


const member1 = () => db.prepare("SELECT nickname,name,weight,preference,notes,version FROM dispatch_members WHERE id='m1'").get();
const v0 = member1().version;
for (const [account, member, sub, active] of [['web2', 'm1', 'U2', 1], ['web1', 'm2', 'U1', 0]]) {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'隊員','member',?,'x',0,?)").run(account, account, active, member);
  db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES (?,?,'t')").run(account, sub);
}
assert.match((await as('我的綁定', u1))[0].text, /帳號已停用/);
assert.match((await as('綁定', u1))[0].text, /不需要再綁定[\s\S]*帳號已停用/, '已綁定但停用的帳號不被引導重新註冊');
assert.equal(member1().version, v0);
db.exec("UPDATE accounts SET active=1 WHERE id='web1'");
await movedAre(u2);
await movedAre(u1);
assert.equal(member1().version, v0, '舊的修改指令不再寫入');
assert.equal(db.prepare("SELECT count(*) n FROM audit_log WHERE action='member.self_updated'").get().n, 0);
assert.match((await as('綁定2測試乙', u1))[0].text, /不需要再綁定/, '已連結網站帳號');
assert.equal(await as('改暱稱好麻煩', group), null, '群組閒聊不觸發');
assert.equal(await as('綁定好麻煩', group), null);
assert.match((await as('今天好累', u1))[0].text, /傳「說明」/, '私聊看不懂時提示');
assert.equal(await as('今天好累', group), null, '群組不插話');
for (const word of ['說明', 'help', '指令']) {
  const message = (await as(word, group))[0];
  assert.equal(message.type, 'flex');
  assert.equal(message.contents.type, 'carousel');
  assert.equal(message.contents.contents.length, 4, '說明四張卡片');
  const help = JSON.stringify(message);
  assert.ok(help.length < 50000);
  assert.ok(help.includes('"uri":"https://rainbow-punch.e64009117.workers.dev/?openExternalBrowser=1"') && help.includes('"uri":"https://www.instagram.com/rainbowpunch.tw/"'), '說明含官網與 Instagram 按鈕');
  for (const key of ['公告', '天氣', '抽早餐', '我的綁定', '點名說明', '點名狀態', '阿水、小海未到', '取消遞補', '不需要另外綁定', '已有網站帳號', '原帳號密碼', '註冊或認領連結', '群組公告只顯示公開資訊', '啟用點名／停用點名', '停用全部點名', '被點名的隊員不必綁定 LINE 或加入該群組', '/home', '/members', '/fees', '/central?admin=training']) assert.ok(help.includes(key), word + ' 說明含 ' + key);
  assert.ok(!help.includes('綁定 編號 暱稱'), '說明不再提舊綁定指令');
  assert.ok(!help.includes('而且只回公開資訊'), '群組說明不再忽略點名功能');
  // 個人查詢與修改改到網站，說明不再教這些指令
  for (const key of ['我的船次', '我的排船', '我的賽事', '我的補件', '我的練習', '我的活動', '我的出席', '我的行事曆', '我的提醒', '改體重', '改槳側', '改暱稱']) assert.ok(!help.includes(key), word + ' 說明不含 ' + key);
}

// 抽早餐：群組與私訊都能用，不需要帳號，只讀早餐名單
{
  let stored = null; // 還沒改過名單：用預設的 11 間
  const run = async (text, source, target = worker) => {
    const listOnly = { ...env, DB: { prepare: query => { assert.match(query, /^SELECT value FROM site_settings WHERE key=\?$/, '抽早餐只讀名單'); return { bind: key => { if (key.startsWith('line.group:')) return {first:async()=>({value:JSON.stringify({state:'joined',membershipAt:'2000-01-01T00:00:00.000Z',nameCheckedAt:'2999-01-01T00:00:00.000Z'})})}; assert.equal(key, 'breakfast.places'); return { first: async () => stored }; } }; } } };
    sent.length = 0;
    const body = event(text, source);
    assert.equal((await target.fetch(new Request('https://x.test/line/webhook', { method: 'POST', body, headers: { 'x-line-signature': sign(body) } }), listOnly)).status, 200);
    return sent.length ? JSON.parse(sent[0].init.body).messages : null;
  };
  const realNow = Date.now;
  const drawn = async (iso, times = 300) => {
    Date.now = () => Date.parse(iso);
    try { const cards = new Map(); for (let i = 0; i < times; i++) { const [card] = await run('抽早餐', group); cards.set(card.altText.replace('抽早餐：', ''), card); } return cards; } finally { Date.now = realNow; }
  };
  const stranger = { type: 'user', userId: 'U-stranger' };
  stored = { value: JSON.stringify([{ name: '合成早餐', address: '合成路1號', map: 'https://maps.app.goo.gl/x', opensAt: null, closedDays: [], note: '' }]) };
  assert.equal((await run('抽早餐', group))[0].altText, '抽早餐：合成早餐', '幹部改過名單就用新的');
  stored = null;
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

const uNew = { type: 'user', userId: 'U9' };
assert.match((await as('我的綁定', u1))[0].text, /LINE 綁定：已完成\n網站帳號：web1\n隊員資料：#002 測試乙/);
db.exec("UPDATE dispatch_members SET active=0 WHERE id='m2'");
assert.match((await as('我的綁定', u1))[0].text, /（目前停用）/);
db.exec("UPDATE dispatch_members SET active=1 WHERE id='m2'");

// 公告範圍與網站一致；登入 session 直接建立，不經 LINE。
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
assert.match((await as('我的綁定', uBoss))[0].text, /網站帳號：boss\n隊員資料：尚未連結/);

// 群組不回個人資料，也不透露發話者是誰。
for (const userId of ['U1', 'U-boss', undefined]) for (const text of ['我的綁定', '綁定狀態']) {
  const answer = JSON.stringify(await as(text, { type: 'group', groupId: 'G1', userId }));
  assert.match(answer, /只能在私人聊天/, text);
  assert.doesNotMatch(answer, /測試乙|#002|web1|boss/, text);
}
assert.ok(!JSON.stringify(await as('我的綁定', u1)).includes('U1'), '不顯示 LINE user ID');

// 解除 LINE 或改綁後立即失效。
db.exec("UPDATE account_line_logins SET line_sub='U-moved' WHERE line_sub='U1'");
assert.match((await as('我的綁定', u1))[0].text, /還不認得你/);
assert.equal(await seen(u1), '公開');
assert.match((await as('我的綁定', { type: 'user', userId: 'U-moved' }))[0].text, /#002 測試乙/);
db.exec("DELETE FROM account_line_logins WHERE line_sub='U-moved'");
assert.match((await as('我的綁定', { type: 'user', userId: 'U-moved' }))[0].text, /還不認得你/);
assert.equal(profileCalls.length, 0, '不再另外呼叫 LINE Profile API');
assert.ok(sent.every(({ url }) => url === 'https://api.line.me/v2/bot/message/reply'), '回覆只使用免費的 Reply API');
assert.ok(groupSummaryCalls.includes('G1'),'會查群組摘要');
console.log('LINE webhook tests passed');
