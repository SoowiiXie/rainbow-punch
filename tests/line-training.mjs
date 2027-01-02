// 2.0 第七階段 7-8：LINE Bot 群組點名。合成事件與固定時鐘，不連 LINE。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const RealDate = Date;
let clock = RealDate.parse('2027-01-09T07:30:00+08:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
const root = new URL('../', import.meta.url);
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(row => ({ ...row })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
let beforeBatch = null;
const batch = statements => { const hook = beforeBatch; if (statements.length > 2) { beforeBatch = null; hook?.(); } db.exec('BEGIN'); try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };
const secret = 'test-secret';
const env = { LINE_CHANNEL_SECRET: secret, LINE_CHANNEL_ACCESS_TOKEN: 'test-token', DB: { prepare: statement, batch } };
let replies = [];
let replyFailure = 0;
const summaryCalls = [];
let summaryFails = false;
globalThis.fetch = async (url, init) => {
  const summary = /^https:\/\/api\.line\.me\/v2\/bot\/group\/([^/]+)\/summary$/.exec(url);
  if (summary) {
    const id = decodeURIComponent(summary[1]); summaryCalls.push(id);
    assert.equal(init.headers.Authorization, 'Bearer test-token');
    return summaryFails ? new Response('{}', {status:503}) : Response.json({groupId:id,groupName:id===G ? '合成點名群' : '合成另一群'});
  }
  assert.equal(url, 'https://api.line.me/v2/bot/message/reply', '回覆只用 Reply API，不推播');
  if (replyFailure === 1) return new Response('{}', { status: 500 });
  if (replyFailure === 2) throw new Error('合成網路中斷');
  replies.push(...JSON.parse(init.body).messages); return new Response('{}');
};
async function say(text, source, extra = {}) {
  const body = JSON.stringify({ events: [{ type: 'message', replyToken: 'r', source, message: { type: 'text', text }, ...extra }] });
  replies = [];
  const response = await worker.fetch(new Request('https://x.test/line/webhook', { method: 'POST', body, headers: { 'x-line-signature': createHmac('sha256', secret).update(body).digest('base64') } }), env);
  assert.equal(response.status, 200);
  return replies.length ? JSON.stringify(replies) : null;
}
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const row = (query, ...args) => ({ ...db.prepare(query).get(...args) });
const count = (query, ...args) => row('SELECT count(*) n FROM ' + query, ...args).n;

// ---- 合成資料：1、2 在船上；3、4 同暱稱；5 沒有暱稱；6 的暱稱是「1」；7 停用；8 沒有排入 ----
for (const [n, nickname, active] of [[1, '阿水'], [2, '小海'], [3, '阿明'], [4, '阿明'], [5, ''], [6, '1'], [7, '退隊', 0], [8, '沒排到']]) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,61.5,'L',?,'',?)").run('m' + n, '合成真名' + n, nickname, active ?? 1, n);
for (const [name, role, member, permission, active = 1, change = 0] of [['coach', 'admin', 'm2', 'training'], ['nolink', 'admin', null, 'training'], ['dispatch', 'admin', null, 'dispatch'], ['member', 'member', 'm1'], ['boss', 'super', null], ['off', 'admin', null, 'training', 0], ['fresh', 'admin', null, 'training', 1, 1]]) {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,?,'x',?,?)").run(name, 'user-' + name, role, active, change, member);
  db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES (?,?,'t')").run(name, 'U-' + name);
  if (permission) db.prepare("INSERT INTO account_roles(account_id,role_code) VALUES (?,?)").run(name, permission);
}
db.prepare("INSERT INTO seasons(id,name,start_date,end_date,status,deadline_rule_json,created_at,updated_at) VALUES (?,'合成賽季','2027-01-01','2027-03-31','active','{}','t','t')").run(uuid(90));
const day = (n, date, status = 'scheduled') => db.prepare("INSERT INTO practice_days(id,season_id,practice_date,venue,status,closes_at,created_at,updated_at) VALUES (?,?,?,'合成碼頭',?,?,'t','t')").run(uuid(100 + n), uuid(90), date, status, new RealDate(date + 'T00:00:00+08:00').toISOString());
day(1, '2027-01-09'); day(2, '2027-01-10', 'cancelled'); day(3, '2027-01-16'); day(4, '2027-01-17');
const boat = (id, date, members) => {
  db.prepare("INSERT INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) VALUES (?,?,'大佳','大佳','09:00','10:30','')").run('p' + id, date);
  db.prepare("INSERT INTO dispatch_boats(id,practice_id,name_key,details,seats,snapshot_id) VALUES (?,?,?,'{}','[]',?)").run(id, 'p' + id, id, 's' + id);
  const seats = members.map((n, index) => ({ side: 'L', row: index + 1, name: '某人', memberId: 'm' + n, weight: 61.5, preference: 'L' }));
  db.prepare("INSERT INTO dispatch_publications VALUES (?,?,'t',1,?)").run('s' + id, id, JSON.stringify({ boat: { id, name: id, rows: 5, seats }, practice: { id: 'p' + id, date, venue: '大佳', starts: '09:00', ends: '10:30', notes: '' } }));
};
boat('甲船', '2027-01-09', [1, 2, 3, 4, 5, 6]); boat('乙船', '2027-01-16', [2]);
const G = 'C' + 'a'.repeat(26) + 'aabbcc', other = 'C' + 'b'.repeat(32);
const group = (name, groupId = G) => ({ type: 'group', groupId, userId: name && 'U-' + name });
const dm = name => ({ type: 'user', userId: 'U-' + name });
const mark = (n, d = 1) => { const found = db.prepare('SELECT status,expected,version FROM practice_attendance WHERE practice_day_id=? AND member_id=?').get(uuid(100 + d), 'm' + n); return found ? { ...found } : null; };
const privacy = answer => assert.doesNotMatch(answer ?? '', /合成真名|61\.5|某人|甲船|左槳|U-|user-|繳費/, '群組回覆不含不必要的資料');

const meta = id => JSON.parse(row("SELECT value FROM site_settings WHERE key=?", 'line.group:'+id).value);
const groupEvent = async (type, groupId, when, isRedelivery = false, extra = {}) => {
  const body = JSON.stringify({ events:[{type, source:{type:'group',groupId}, timestamp:when, deliveryContext:{isRedelivery}, ...extra}] });
  replies = [];
  assert.equal((await worker.fetch(new Request('https://x.test/line/webhook',{method:'POST',body,headers:{'x-line-signature':createHmac('sha256',secret).update(body).digest('base64')}}),env)).status,200);
  assert.deepEqual(replies,[]);
};
// ---- 群組發現與本人權限 ----
const legacy = 'C'+'c'.repeat(32);
db.prepare("INSERT INTO site_settings(key,value) VALUES (?,?)").run('line.attendance_group:'+legacy,'2027-01-01T00:00:00.000Z');
assert.match(await say('點名狀態',dm('boss')), /尚未確認：1 個[\s\S]*未取得群名[\s\S]*尚未確認/);
db.prepare("DELETE FROM site_settings WHERE key=?").run('line.attendance_group:'+legacy);
for (const name of ['coach','nolink','boss']) {
  const status = await say('我的綁定',dm(name));
  assert.match(status,/網站身分：[\s\S]*LINE 點名操作：有權限/);
  assert.match(status,name==='boss' ? /群組點名設定：有權限/ : /群組點名設定：無權限/);
}
for (const name of ['member','dispatch','off','fresh','unknown']) {
  assert.match(await say('我的綁定',dm(name)),/LINE 點名操作：無權限[\s\S]*群組點名設定：無權限/);
  assert.match(await say('點名狀態',dm(name)),/沒有點名操作權限/);
}
assert.equal(await say('點名狀態',group('member')),null);
assert.equal(meta(G).state,'joined');
assert.equal(meta(G).name,'合成點名群');
assert.equal(meta(G).joinedAt,null,'既有群組的首次發現不是實際入群日期');
assert.match(await say('點名狀態',group('coach')),/尚未啟用/);
assert.doesNotMatch(await say('點名狀態',dm('coach')), /合成點名群|aabbcc/);
assert.match(await say('點名狀態',dm('boss')),/合成點名群[\s\S]*aabbcc[\s\S]*已知在群/);
assert.doesNotMatch(await say('點名狀態',dm('boss')),new RegExp(G));
assert.equal(summaryCalls.filter(id=>id===G).length,1,'群名不重複查詢');
assert.doesNotMatch(JSON.stringify(meta(G)),/U-|點名狀態|userId|message/);
const silent = 'C'+'d'.repeat(32), failed = 'C'+'e'.repeat(32);
const joinedAt = Date.now();
await groupEvent('join',silent,joinedAt);
assert.equal(meta(silent).joinedAt,new Date(joinedAt).toISOString());
assert.equal(meta(silent).name,'合成另一群');
summaryFails = true;
await groupEvent('message',failed,Date.now(),false,{message:{type:'image',id:'synthetic-image'}});
assert.equal(meta(failed).name,null);
assert.equal(await say('聊天',group('coach',failed)),null);
assert.equal(summaryCalls.filter(id=>id===failed).length,1,'暫時失敗不連續呼叫');
summaryFails = false;
assert.doesNotMatch(JSON.stringify(meta(failed)),/synthetic-image|U-/);

// ---- 群組設定：預設停用，只有超管能開關 ----
for (const name of ['coach', 'boss', 'member', 'unknown', null]) for (const word of ['阿水未到', '阿水請假', '阿水到了']) assert.equal(await say(word, group(name)), null, '未啟用的群組不回覆');
for (const name of ['coach', 'nolink', 'dispatch', 'member', 'off', 'fresh', 'unknown', null]) assert.match(await say('啟用點名', group(name)), /只有超級管理員/);
assert.match(await say('啟用點名', dm('boss')), /請在要設定的群組內/);
assert.match(await say('啟用點名', { type: 'room', roomId: 'R1', userId: 'U-boss' }), /請在要設定的群組內/);
assert.match(await say('點名說明', group('boss')), /沒有啟用點名/);
assert.equal(await say('點名說明', group('coach')), null);
assert.equal(await say('啟用點名', group('boss'), { deliveryContext: { isRedelivery: true } }), null, '重送不改設定');
assert.equal(count("site_settings WHERE key GLOB 'line.attendance_group:*'"), 0);
let answer = await say('啟用點名', group('boss'));
assert.match(answer, /已啟用[\s\S]*不需要另外向歐噴槳綁定[\s\S]*被點名的隊員不必綁定 LINE 或加入該群組/); privacy(answer);
assert.match(await say('啟用點名', group('boss')), /已經啟用/);
assert.match(await say('點名狀態',group('coach')),/尚未完成[\s\S]*應到：6 人[\s\S]*預設有到：6 人/);
assert.deepEqual(row("SELECT actor,action,target FROM audit_log ORDER BY id DESC"), { actor: 'user-boss', action: 'line.attendance_enabled', target: '…aabbcc' });
assert.equal(await say('阿水未到', group('coach', other)), null, '只對啟用的群組有效');
assert.equal(await say('阿水未到', { type: 'room', roomId: G, userId: 'U-coach' }), null);

// ---- 操作者 ----
for (const name of ['member', 'dispatch', 'off', 'fresh', 'unknown', null]) {
  answer = await say('阿水未到', group(name));
  assert.match(answer, /訓練管理[\s\S]*已綁定 LINE[\s\S]*沒有登記[\s\S]*\/home/, String(name)); assert.doesNotMatch(answer, /阿水|#001/);
  for (const chat of ['我請假', '披薩到了', '不存在未到']) assert.equal(await say(chat, group(name)), null, '一般聊天不插話：' + chat);
}
for (const name of ['coach', 'boss', 'member']) assert.match(await say('阿水未到', dm(name)), /只能在超級管理員啟用的群組/);
assert.equal(count('practice_attendance'), 0);
for (const chat of ['阿水未到嗎', '阿水請假因為感冒', '聽說阿水今天\n未到', '未到', '到了', '已到', '請假']) assert.equal(await say(chat, group('coach')), null, chat);
assert.equal(await say('披薩到了', group('coach')), null);
assert.equal(count('practice_attendance'), 0, '不是完整指令就不寫入');

// ---- 批次點名：混合狀態、同名／不存在／重複略過，合法項目共用一次交易 ----
answer = await say('阿水、小海未到', group('coach'));
assert.match(answer,/已變更 2 位[\s\S]*#001 阿水[\s\S]*#002 小海/);
assert.deepEqual([mark(1).status,mark(2).status],['no_show','no_show']);
answer = await say('阿水已到\n小海請假\n沒排到遞補', group('coach'));
assert.match(answer,/已變更 3 位/); privacy(answer);
assert.deepEqual([mark(1).status,mark(2).status,mark(8).status,mark(8).expected],['present','excused','present',0]);
assert.match(await say('阿水已到\n小海請假\n沒排到遞補', group('coach')),/已變更 0 位[\s\S]*已確認 3 位/);
answer = await say('阿明未到;#1未到;阿水請假;#2已到;不存在請假',group('coach'));
assert.match(answer,/已變更 1 位[\s\S]*未登記 4 筆[\s\S]*重複指令/);
assert.deepEqual([mark(1).status,mark(2).status],['present','present']);
assert.match(await say('小海取消遞補',group('coach')),/僅能撤銷誤加/);
assert.match(await say('沒排到取消遞補',group('coach')),/已撤銷[\s\S]*已移出臨時名單/); assert.equal(mark(8),null);
assert.match(await say('沒排到撤銷遞補',group('coach')),/已確認[\s\S]*沒有待撤銷/);
assert.equal(await say('阿水、小海未到',group('coach'),{deliveryContext:{isRedelivery:true}}),null);
assert.match(await say('阿水、小海未到',group('member')),/沒有登記/); assert.equal(mark(1).status,'present');
const enableKey = 'line.attendance_group:'+G;
const originalSetting = row('SELECT value FROM site_settings WHERE key=?',enableKey).value;
beforeBatch=()=>db.prepare('DELETE FROM site_settings WHERE key=?').run(enableKey);
assert.match(await say('阿水、小海未到',group('coach')),/已變更 0 位[\s\S]*未登記 2 筆/);
assert.deepEqual([mark(1).status,mark(2).status],['present','present']);
db.prepare('INSERT INTO site_settings(key,value) VALUES (?,?)').run(enableKey,originalSetting);
db.exec('DELETE FROM practice_attendance');

// 100 人上限、回覆分頁與資料完整性，合成隊員不影響原有名單。
for(let n=101;n<=200;n++) db.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes,serial_no) VALUES (?,? ,?,'L',1,'',?)").run('m'+n,'合成真名'+n,'合成長暱稱'+n,n);
const many=Array.from({length:100},(_,i)=>'#'+(101+i)+'遞補').join('\n');
answer=await say(many,group('coach'));
assert.match(answer,/已變更 100 位/); privacy(answer);
assert.equal(count("practice_attendance WHERE expected=0 AND status='present'"),100);
assert.ok(replies.length<=5 && replies.every(message=>message.text.length<=5000));
assert.match(answer,/#200/);
assert.match(await say(many+'\n#1未到',group('coach')),/一次最多 100 位/);
assert.equal(mark(1),null);
db.exec("DELETE FROM practice_attendance; DELETE FROM dispatch_members WHERE serial_no>=101");

// ---- 未到、請假、到了（已到） ----
const audits = () => count("audit_log WHERE action GLOB 'training.*'");
assert.match(await say('阿水到了', group('coach')), /#001 阿水 沒有未到或請假的登記/);
assert.equal(mark(1), null, '正常到場不需登記');
answer = await say('阿水未到', group('coach'));
assert.match(answer, /已登記：#001 阿水　未到（1\/9（六））/); privacy(answer);
assert.deepEqual(mark(1), { status: 'no_show', expected: 1, version: 1 });
assert.match(await say('點名狀態',group('coach')),/應到：6 人[\s\S]*預設有到：5 人[\s\S]*未到：1 人/);
privacy(await say('點名狀態',group('coach')));
const log = row('SELECT actor,action,target,detail FROM audit_log ORDER BY id DESC');
assert.deepEqual([log.actor, log.action, log.target, JSON.parse(log.detail).via], ['user-coach', 'training.attendance_marked', '2027-01-09', 'line']);
let before = audits();
assert.match(await say('阿水未到', group('coach')), /已經是「未到」，沒有變更/);
assert.equal(await say('阿水未到', group('coach'), { deliveryContext: { isRedelivery: true } }), null);
assert.deepEqual([audits(), mark(1).version], [before, 1], '重複不增加版本與稽核');
assert.match(await say('＃１　請假', group('nolink')), /#001 阿水　請假/, '全形與編號；沒有連結主檔的教練仍可點名');
assert.match(await say('阿水 到了', group('boss')), /#001 阿水　已到/);
assert.deepEqual([mark(1).status, mark(1).expected], ['present', 1]);
await say('阿水未到', group('coach'));
assert.match(await say('阿水已到', group('coach')), /#001 阿水　已到/, '「已到」和「到了」相同');
assert.equal(mark(1).status, 'present');
assert.match(await say('點名說明', group('coach')), /阿水到了、阿水已到（更正未到或請假）/);
await say('阿水未到', group('coach'), { deliveryContext: { isRedelivery: true } });
assert.equal(mark(1).status, 'present', '較晚重送的舊訊息不會蓋掉更正');

// ---- 辨識 ----
answer = await say('阿明未到', group('coach'));
assert.match(answer, /不只一位[\s\S]*#12 未到/); assert.doesNotMatch(answer, /#003|#004/);
assert.match(await say('4號未到', group('coach')), /#004 阿明/);
assert.match(await say('1未到', group('coach')), /不只一位/, '純數字同時符合編號與暱稱時不猜');
assert.match(await say('#1未到', group('coach')), /#001 阿水/);
answer = await say('5未到', group('coach')); assert.match(answer, /#005 隊員#005/); privacy(answer);
assert.match(await say('合成真名2未到', group('coach')), /找不到這位隊員/, '不比對真實姓名');
assert.match(await say('99未到', group('coach')), /找不到這位隊員/);
for (const word of ['未到', '請假', '到了']) { answer = await say('沒排到' + word, group('coach')); assert.match(answer, /沒有登記。[\s\S]*不在當日/); privacy(answer); }
answer = await say('退隊請假', group('coach')); assert.match(answer, /沒有登記。[\s\S]*停用/);
assert.deepEqual([mark(3), mark(7), mark(8)], [null, null, null]);
// 遞補：沒填參加的人臨時來，加入名單並算有出席；已在名單上的人不寫入，停用的人不能加。
assert.match(await say('小海遞補', group('coach')), /已經在今天的名單上/); assert.equal(mark(2), null);
answer = await say('沒排到補位', group('coach')); assert.match(answer, /已登記：[^\n]*沒排到　遞補，算有出席（1\/9（六））/); privacy(answer);
const joined = row("SELECT a.status,a.expected,a.source,(SELECT count(*) FROM practice_intentions i WHERE i.member_id=a.member_id AND i.practice_day_id=a.practice_day_id) intentions FROM practice_attendance a JOIN dispatch_members m ON m.id=a.member_id WHERE m.nickname='沒排到'");
assert.deepEqual({ ...joined }, { status: 'present', expected: 0, source: 'manual', intentions: 0 });
assert.match(await say('沒排到遞補', group('coach')), /沒有變更/);
assert.match(await say('不存在遞補', group('coach')), /找不到這位隊員/); assert.match(await say('退隊遞補', group('coach')), /停用/);
for (const chat of ['阿水遞補嗎', '遞補']) assert.equal(await say(chat, group('coach')), null, chat);
db.exec("DELETE FROM practice_attendance WHERE member_id=(SELECT id FROM dispatch_members WHERE nickname='沒排到')");

// ---- 權限移除、同時異動 ----
db.exec("DELETE FROM account_roles WHERE account_id='coach'");
assert.match(await say('小海未到', group('coach')), /沒有登記/);
db.prepare("INSERT INTO account_roles(account_id,role_code) VALUES ('coach','training')").run();
beforeBatch = () => db.exec("UPDATE accounts SET auth_version=auth_version+1,active=0 WHERE id='coach'");
assert.match(await say('小海未到', group('coach')), /沒有登記/, '寫入當下才停用也會被擋');
assert.equal(mark(2), null);
db.exec("UPDATE accounts SET active=1 WHERE id='coach'"); beforeBatch = null;
db.exec("UPDATE account_line_logins SET line_sub='U-moved' WHERE account_id='coach'");
assert.match(await say('小海未到', group('coach')), /沒有登記/, '改綁後舊 LINE 立即失效');
db.exec("UPDATE account_line_logins SET line_sub='U-coach' WHERE account_id='coach'");

// ---- 日期：台灣日期、沒有練習、取消 ----
at('2027-01-08T23:30'); assert.match(await say('點名狀態',group('coach')), /沒有練習日/); assert.match(await say('小海未到', group('coach')), /1\/8（五）沒有練習日/);
at('2027-01-10T00:10'); assert.match(await say('點名狀態',group('coach')), /練習已取消/); for (const word of ['未到', '請假', '到了']) assert.match(await say('小海' + word, group('coach')), /練習已取消/);
at('2027-01-17T09:00'); assert.match(await say('小海未到', group('coach')), /不在當日名單/, '有練習日但沒有排入');
assert.equal(mark(2), null);

// ---- 完成後更正 ----
at('2027-01-09T12:00');
db.exec(`UPDATE practice_days SET attendance_finalized_at='2027-01-09T04:00:00.000Z',attendance_finalized_by='coach',attendance_version=attendance_version+1 WHERE id='${uuid(101)}'`);
db.prepare("INSERT INTO practice_attendance(practice_day_id,member_id,expected,status,note,source,created_at,updated_at) VALUES (?,'m2',1,'present','','roster','t','t')").run(uuid(101));
answer = await say('小海未到', group('coach'));
assert.match(answer, /已更正：#002 小海　未到[\s\S]*更正紀錄/); privacy(answer);
assert.equal(row('SELECT action FROM audit_log ORDER BY id DESC').action, 'training.attendance_corrected');
before = audits();
assert.match(await say('小海未到', group('coach')), /沒有變更/); assert.equal(audits(), before);
const beforeSubstitute = mark(2);
assert.match(await say('小海遞補', group('coach')), /已經在今天的名單上[\s\S]*未到[\s\S]*沒有變更[\s\S]*已到/);
assert.deepEqual(mark(2), beforeSubstitute, '已登記未到不可被遞補覆蓋');
assert.equal(audits(), before);
assert.match(await say('小海到了', group('coach')), /已更正：#002 小海　已到/);
db.prepare("UPDATE practice_attendance SET status='not_expected',expected=0 WHERE practice_day_id=? AND member_id='m2'").run(uuid(101));
const notExpected = mark(2);
assert.match(await say('小海到了', group('coach')), /不需出席[\s\S]*沒有變更[\s\S]*網站/);
assert.match(await say('小海遞補', group('coach')), /不需出席[\s\S]*沒有變更/);
assert.deepEqual(mark(2), notExpected, '不需出席的紀錄不可被 LINE 默默更改');
db.prepare("UPDATE practice_attendance SET status='present',expected=1 WHERE practice_day_id=? AND member_id='m2'").run(uuid(101));
for (const [failure, command, wanted] of [[1,'小海未到','no_show'],[2,'小海請假','excused']]) {
  replyFailure = failure;
  assert.equal(await say(command, group('coach')), null, 'LINE 回覆失敗');
  assert.equal(mark(2).status, wanted, '業務資料已正確存入');
  const saved = mark(2), logged = audits();
  replyFailure = 0;
  assert.match(await say(command, group('coach')), /已確認[\s\S]*沒有變更/, '重送相同指令確認已存在的狀態');
  assert.deepEqual(mark(2), saved); assert.equal(audits(), logged);
}
await say('小海已到', group('coach'));
assert.match(await say('沒排到到了', group('coach')), /沒有登記/, '完成後也不會因「到了」新增人員');
assert.match(await say('點名狀態',group('coach')),/已完成/);
assert.equal(mark(8), null);

assert.match(await say('沒排到遞補',group('coach')),/已更正[\s\S]*遞補/);
assert.match(await say('沒排到取消遞補',group('coach')),/已更正[\s\S]*改為不需出席/);
assert.deepEqual([mark(8).status,mark(8).expected],['not_expected',0]);
assert.match(await say('沒排到取消遞補',group('coach')),/沒有變更/);
assert.match(await say('小海取消遞補',group('coach')),/僅能撤銷誤加/);

// ---- 停用 ----
assert.match(await say('停用點名', group('coach')), /只有超級管理員/);
assert.match(await say('停用點名', group('boss')), /已停用/);
assert.match(await say('停用點名', group('boss')), /沒有啟用/);
assert.equal(await say('小海未到', group('coach')), null);
await say('啟用點名', group('boss')); await say('啟用點名', group('boss', other));
assert.match(await say('點名說明', group('coach')), /已啟用點名[\s\S]*不需要另外向歐噴槳綁定[\s\S]*被點名的隊員不必綁定 LINE 或加入該群組/);
assert.match(await say('點名說明', dm('boss')), /目前啟用 2 個群組/);
assert.match(await say('點名說明', dm('member')), /訓練管理/);
assert.match(await say('停用全部點名', dm('coach')), /只有超級管理員/);
assert.match(await say('停用全部點名', group('boss')), /請在私人聊天/);
assert.match(await say('停用全部點名', dm('boss')), /已停用 2 個群組/);
assert.equal(count("site_settings WHERE key GLOB 'line.attendance_group:*'"), 0);

// ---- 離群自動停用、重送與重新入群後的舊事件 ----
const leave = async (groupId, when, isRedelivery = false) => {
  const body = JSON.stringify({ events: [{ type:'leave', source:{type:'group',groupId}, timestamp:when, deliveryContext:{isRedelivery} }] });
  replies = [];
  const response = await worker.fetch(new Request('https://x.test/line/webhook', { method:'POST', body, headers:{'x-line-signature':createHmac('sha256', secret).update(body).digest('base64')} }),env);
  assert.equal(response.status,200); assert.deepEqual(replies,[]);
};
await say('啟用點名', group('boss')); await say('啟用點名', group('boss', other));
const leftAt = Date.now();
await leave(G,leftAt);
assert.equal(meta(G).state,'left');
assert.match(await say('點名狀態',dm('boss')),/合成點名群[\s\S]*已離群[\s\S]*點名停用/);
assert.equal(await say('聊天',group('coach'),{timestamp:leftAt-1,deliveryContext:{isRedelivery:true}}),null);
assert.equal(meta(G).state,'left','舊訊息重送不復活群組');
assert.equal(count("site_settings WHERE key GLOB 'line.attendance_group:*'"),1,'離群只停用該群組');
const leftLog = row("SELECT actor,action,target,detail FROM audit_log ORDER BY id DESC");
assert.deepEqual([leftLog.actor,leftLog.action,leftLog.target,JSON.parse(leftLog.detail).reason],['system','line.attendance_disabled','…aabbcc','group_left']);
const leftAudits = count("audit_log WHERE action='line.attendance_disabled'");
await leave(G,leftAt,true);
assert.equal(count("audit_log WHERE action='line.attendance_disabled'"),leftAudits,'離群重送不重複寫稽核');
const rejoinedAt = Date.now();
await groupEvent('join',G,rejoinedAt);
assert.equal(meta(G).state,'joined');
assert.equal(meta(G).joinedAt,new Date(rejoinedAt).toISOString());
assert.match(await say('點名狀態',group('boss')),/尚未啟用/,'重新入群不會重新啟用');
await say('啟用點名', group('boss'));
await leave(G,leftAt,true);
assert.equal(meta(G).state,'joined');
assert.equal(count("site_settings WHERE key GLOB 'line.attendance_group:*'"),2,'已重新啟用的群組不受過期離群事件影響');
await say('停用全部點名', dm('boss'));

// ---- 舊查詢指令已改到網站，不影響點名 ----
for (const [command, path] of [['我的練習', '/training'], ['我的活動', '/activities'], ['我的出席', '/attendance'], ['我的行事曆', '/calendar'], ['我的排船', '/dispatch'], ['改暱稱 春天到了', '/members']]) {
  assert.deepEqual(JSON.parse(await say(command, dm('member'))), [{ type: 'text', text: '請到網站查看：https://rainbow-punch.e64009117.workers.dev' + path + '?openExternalBrowser=1' }], command);
  for (const name of ['member', 'boss', null]) assert.equal(await say(command, group(name)), null, '群組不回應：' + command);
}
assert.equal(row("SELECT nickname FROM dispatch_members WHERE id='m1'").nickname, '阿水');
console.log('通過：群組啟用停用、操作者權限、隊員辨識、台灣日期、例外與更正、重複與重送、群組回覆不含個資、舊查詢指令只回連結。');
