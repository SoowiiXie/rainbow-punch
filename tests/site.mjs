// 公開首頁、共用頁首頁尾、公告顯示範圍，以及競選主題移除後的相容行為。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dist/server/index.js';

const fixture = new DatabaseSync(':memory:');
const migrations = new URL('../drizzle/', import.meta.url);
for (const name of readdirSync(migrations).sort()) fixture.exec(readFileSync(new URL(name, migrations), 'utf8'));
const DB = {
  prepare(query) {
    const statement = fixture.prepare(query);
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      first() { return statement.get(...values); },
      all() { return { results: statement.all(...values) }; },
      run() { return { meta: { changes: statement.run(...values).changes } }; },
    };
  },
  batch(statements) {
    fixture.exec('BEGIN');
    try {
      const results = statements.map(s => s.run());
      fixture.exec('COMMIT');
      return results;
    } catch (error) {
      fixture.exec('ROLLBACK');
      throw error;
    }
  },
};

const env = { DB, RP_MCP_OWNER_EMAIL: 'owner@example.com' };
const identity = { 'oai-authenticated-user-id': 'fixture-owner', 'oai-authenticated-user-email': env.RP_MCP_OWNER_EMAIL };
const request = (path, options) => worker.fetch(new Request('https://test.example' + path, options), env);
async function rpc(name, args, authorized = true) {
  const res = await request('/mcp', {
    method: 'POST', headers: { 'content-type': 'application/json', ...(authorized ? identity : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  const data = await res.json();
  return data.result ? JSON.parse(data.result.content[0].text) : { status: res.status };
}
async function html(path) { const res = await request(path); assert.equal(res.status, 200); return res.text(); }

// ---- 競選主題已移除（7-9）：沒有路由、設定、後台入口與素材 ----
const official = '一起划槳，一起前進。';
const settings = JSON.stringify({ default_home_theme: 'campaign', campaign_enabled: true, version: 2, updated_at: null });
fixture.prepare("INSERT INTO site_settings(key,value) VALUES ('home_theme',?)").run(settings);
for (const path of ['/', '/official', '/?theme=campaign', '/official?theme=campaign']) assert.match(await html(path), new RegExp(official), '舊設定與舊參數都不影響首頁：' + path);
assert.equal((await request('/campaign')).status, 404);
for (const file of ['campaign-team.webp', 'jiang-wan-an.webp', 'campaign-open-paddle.webp', 'rainbow-encore-logo.png']) assert.equal((await request('/campaign/' + file)).status, 404, file);
for (const path of ['/brand/rainbow-punch-logo.png', '/brand/loading-dragon-boat.svg', '/brand/dragon-boat-icon.svg', '/team-logo.png', '/campaign/dragon-boat-icon.svg']) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get('Content-Type'), /^image\//);
}
assert.equal((await request('/brand/')).status, 404);
assert.equal(readdirSync(new URL('../web/', import.meta.url)).sort().join(), 'app,brand');
assert.deepEqual(await rpc('theme_manage', { action: 'get' }), { status: 200 }, 'MCP 沒有主題工具');
assert.equal('default_home_theme' in await rpc('site_query', { section: 'settings' }), false);
assert.equal(fixture.prepare("SELECT value FROM site_settings WHERE key='home_theme'").get().value, settings, '歷史設定不刪除');

// ---- 公告：舊的競選版公告不顯示；MCP 仍接受並忽略 audience ----
const form = { viewer_scope: 'public', body: '測試', category: '新生招募', publish_date: '2025-01-01', visible: true, link_label: '報名' };
for (const fields of [{ title: 'WithLink', link_url: 'https://example.com/form' }, { title: 'Relay', audience: 'campaign' }, { title: 'SharedActivity', category: '聚餐活動' }]) {
  const result = await rpc('content_manage', { kind: 'notice', action: 'create', fields: { ...form, ...fields } });
  assert.ok(result.id, JSON.stringify(result));
}
fixture.prepare("INSERT INTO notices(id,title,body,category,publish_date,pinned,visible,created_at,created_by,updated_at,updated_by,audience,viewer_scope) VALUES ('old','CampaignOnly','舊','其他','2025-01-01',0,1,'t','t','t','t','campaign','public')").run();
assert.deepEqual((await (await request('/api/notices?theme=campaign')).json()).notices.map(n => n.title).sort(), ['Relay', 'SharedActivity', 'WithLink']);
const edit = fixture.prepare("SELECT * FROM notices WHERE title='WithLink'").get();
assert.equal((await rpc('content_manage', { kind: 'notice', action: 'update', id: edit.id, expectedUpdatedAt: edit.updated_at, fields: { link_label: '更新報名' } })).ok, true);
const home = await html('/official');
assert.equal((home.match(/id="notices"/g) ?? []).length, 1);
assert.equal(home.split('https://example.com/form').length - 1, 1);
assert.match(home, /<section id="notices"[\s\S]*SharedActivity/);
assert.doesNotMatch(home, /CampaignOnly/);
for (const [path, own] of [['/', '/'], ['/official', '/official']]) {
  const head = (await html(path)).split('</head>')[0];
  assert.match(head, /<title>彩虹重擊 Rainbow Punch<\/title>/);
  assert.match(head, /property="og:title" content="彩虹重擊 Rainbow Punch"/);
  assert.match(head, /property="og:image" content="https:\/\/rainbow-punch\.e64009117\.workers\.dev\/team-logo\.png"/);
  assert.ok(head.includes('property="og:url" content="https://rainbow-punch.e64009117.workers.dev' + own + '"'));
}

// ---- 導覽 ----
for (const [page, active] of [[home, '/official'], [await html('/'), '/official'], [await html('/river'), '/river'], [await html('/dispatch?theme=campaign'), '/home'], [await html('/central'), '/central']]) {
  const nav = page.match(/<nav aria-label="網站導覽">([\s\S]*?)<\/nav>/)?.[1] ?? '';
  assert.equal((nav.match(/nav-active-icon/g) ?? []).length, 1);
  const activeLink = nav.split(new RegExp('href="' + active + '" aria-current="page"[^>]*>'))[1]?.split('</a>')[0] ?? '';
  assert.match(activeLink, /^<span class="nav-current-mark"><svg class="nav-icon"/, active);
  assert.match(activeLink, /<img class="nav-active-icon" src="\/brand\/loading-dragon-boat\.svg\?v=2" alt="">/, active);
  // 訪客只看得到首頁、登入／註冊、河道與外部連結；其餘入口隱藏。
  const visible = nav.match(/<a [\s\S]*?<\/a>/g).filter(link => !/^<a [^>]* hidden/.test(link)).map(link => link.match(/href="([^"?]+)/)[1]);
  assert.deepEqual(visible.slice(1, 3), ['/home', '/river']);
  assert.equal(visible.length, 5);
  assert.match(nav, /data-viewer="only-guest">登入／註冊<\/span><span data-viewer="member" hidden>隊員專區/);
}

// 隊員固定選單：訪客隱藏、後台沒有；同類頁面標示在同一格。
for (const [path, current] of [['/home', '/home:page'], ['/training', '/calendar:true'], ['/race-entry', '/activities:true'], ['/dispatch', '/dispatch:page'], ['/members', '']]) {
  const bar = (await html(path)).match(/<nav class="member-bar"([^>]*)>([\s\S]*?)<\/nav>/);
  assert.match(bar[1], /data-viewer="member" hidden/, path);
  assert.deepEqual([...bar[2].matchAll(/href="([^"]+)"/g)].map(match => match[1]), ['/home', '/calendar', '/activities', '/dispatch', '/fees']);
  assert.equal([...bar[2].matchAll(/href="([^"]+)" aria-current="(\w+)"/g)].map(match => match[1] + ':' + match[2]).join(), current, path);
}
assert.doesNotMatch(await html('/central'), /member-bar/);

// ---- 首頁服務卡片 ----
const services = home.match(/<section id="team-links"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? '';
const cards = [...services.matchAll(/<a class="portal-card" href="([^"]+)"( data-viewer="(\w+)"( hidden)?)>([\s\S]*?)<\/a>/g)];
assert.deepEqual(cards.map(([, href, , level, hidden, content]) => [href, content.match(/<h3>(.*?)<\/h3>/)[1], level, Boolean(hidden)]), [['/home', '隊員首頁', 'guest', false], ['/fees', '隊員繳費', 'member', true], ['/dispatch', '排船系統', 'member', true], ['/river', '河道即時影像', 'guest', false], ['/central', '隊務管理', 'staff', true]]);
for (const card of cards) assert.match(card[5], /class="portal-icon" aria-hidden="true"><svg class="nav-icon"/);
assert.match(services, /href="https:\/\/line\.me\/R\/ti\/p\/@838rusyp"[^>]*>[\s\S]*<h3>LINE Bot<\/h3>/);

// ---- 沒有競選內容與吉祥物；隊徽與 AI 協作署名保留 ----
const pages = ['/', '/official', '/river', '/home', '/central', '/fees', '/dispatch', '/activities', '/training', '/attendance', '/calendar', '/members', '/race-entry'];
for (const path of pages) {
  const content = await html(path);
  assert.doesNotMatch(content, /槳晚安|起步槳|中長槳|力量槳|伯洋槳|歐噴槳|龍舟三槳|stickershop|競選|中央黨部|智慧交通局|智慧河道|campaign|data-theme/, path);
  assert.match(content, /\/brand\/rainbow-punch-logo\.png/); assert.match(content, /aria-label="開發協作"/);
}
for (const path of ['/site.css', '/admin.js', '/home.js', '/members.js', '/navigation.js']) assert.doesNotMatch(await html(path), /campaign|競選|吉祥物/, path);

for (const role of ['admin', 'super']) {
  const token = (role === 'admin' ? 'a' : 'b').repeat(64);
  fixture.prepare('INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES(?,?,?,?,1,?,0)').run(role, role, role, role, 'fixture');
  fixture.prepare('INSERT INTO sessions VALUES(?,?,0,?)').run(createHash('sha256').update(token).digest('hex'), role, Date.now() + 60000);
  assert.equal((await request('/api/admin/theme', { headers: { Cookie: '__Host-rp_session=' + token } })).status, 404);
}
console.log('通過：公開首頁、公告、導覽與卡片、分享資訊、競選主題移除與舊資料相容、隊徽與協作署名。');

// 後台各模組的按鈕與表單都要登記在 shared/admin-router.js，漏了會變成按下去沒有反應。
{
  const { readFileSync: read, readdirSync: list } = await import('node:fs');
  const base = new URL('../', import.meta.url);
  const router = read(new URL('shared/admin-router.js', base), 'utf8');
  const files = [...list(new URL('modules/', base)).map(name => 'modules/' + name + '/admin-actions.js'), 'auth/admin-actions.js'];
  for (const file of files) {
    let source; try { source = read(new URL(file, base), 'utf8'); } catch { continue; }
    for (const [, action] of source.matchAll(/^ {6}case '([\w-]+)':/gm)) assert.ok(router.includes("'" + action + "':"), file + ' 的 ' + action + ' 沒有登記');
  }
}
