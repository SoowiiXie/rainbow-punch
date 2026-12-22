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
const theme = args => rpc('theme_manage', args);
const set = (version, fields) => theme({ action: 'update', version, ...fields });

const official = '一起划槳，一起前進。';
const { version, campaign_enabled, default_home_theme } = await theme({ action: 'get' });
assert.deepEqual([version, campaign_enabled, default_home_theme], [1, false, 'official']);
assert.match(await html('/'), new RegExp(official));
assert.match(await html('/?theme=campaign'), new RegExp(official));
assert.equal((await request('/campaign')).headers.get('Location'), '/official');
assert.equal((await request('/campaign')).headers.get('Cache-Control'), 'no-store');
assert.match(await html('/dispatch?theme=campaign'), /data-theme="official"/);
assert.equal((await rpc('theme_manage', { action:'get' }, false)).status, 401);
assert.equal((await set(1, { default_home_theme:'campaign' })).status, 400);

const form = { viewer_scope:'public', body:'測試', category:'新生招募', publish_date:'2025-01-01', visible:true, link_label:'報名' };
for (const [title, audience, link] of [
  ['CampaignOnly','campaign','campaign-form'], ['OfficialOnly','official','official-form'], ['SharedNotice',undefined,null],
]) {
  const result = await rpc('content_manage', { kind:'notice', action:'create', fields:{ ...form, title,
    ...(audience ? { audience, link_url:'https://example.com/' + link } : {}),
  } });
  assert.ok(result.id, JSON.stringify(result));
}
const edit = fixture.prepare("SELECT * FROM notices WHERE title='CampaignOnly'").get();
const changed = await rpc('content_manage', { kind:'notice', action:'update', id:edit.id,
  expectedUpdatedAt:edit.updated_at, fields:{ link_label:'更新報名' },
});
assert.equal(changed.ok,true);
assert.equal(fixture.prepare('SELECT audience FROM notices WHERE id=?').get(edit.id).audience,'campaign');

const reopened = await set(1, { campaign_enabled:true });
assert.equal(reopened.default_home_theme,'official');
const publicOfficial = await html('/official');
assert.doesNotMatch(publicOfficial, /比起正坐，更喜歡你/);
assert.doesNotMatch(publicOfficial, /paddles-title|class="crew-grid"|campaign-team\.webp/);
assert.match(publicOfficial,/property="og:image" content="[^"]*\/team-logo\.png"/);
assert.match(publicOfficial,/official-form/);
assert.doesNotMatch(publicOfficial,/CampaignOnly|campaign-form|候選人|競選職務|入黨|中央黨部|輝達|href="\/campaign"/);
const publicCampaign = await html('/campaign');
for (const [page, active, theme] of [
  [publicOfficial, '/official', 'official'],
  [publicCampaign, '/campaign', 'campaign'],
  [await html('/river'), '/river', 'official'],
  [await html('/dispatch?theme=campaign'), '/dispatch?theme=campaign', 'campaign'],
  [await html('/central'), '/central', 'official'],
]) {
  const nav = page.match(/<nav aria-label="網站導覽">([\s\S]*?)<\/nav>/)?.[1] ?? '';
  assert.equal((nav.match(/nav-active-icon/g) ?? []).length, 1);
  const activeLink = nav.split(new RegExp('href="' + active.replace(/[?/]/g, '\\$&') + '" aria-current="page"[^>]*>'))[1]?.split('</a>')[0] ?? '';
  assert.match(activeLink, /^<span class="nav-current-mark"><svg class="nav-icon"/, theme);
  assert.match(activeLink, /<img class="nav-active-icon" src="\/campaign\/loading-dragon-boat\.svg\?v=2" alt="">/, theme);
  // 訪客只看得到首頁、登入／註冊、河道與外部連結；其餘入口隱藏。
  const visible = nav.match(/<a [\s\S]*?<\/a>/g).filter(link => !/^<a [^>]* hidden/.test(link)).map(link => link.match(/href="([^"?]+)/)[1]);
  assert.deepEqual(visible.slice(1, 3), ['/home', '/river']);
  assert.equal(visible.length, 5);
  assert.match(nav, /data-viewer="only-guest">登入／註冊<\/span><span data-viewer="member" hidden>隊員首頁/);
}
for (const [home, suffix] of [[publicOfficial, ''], [publicCampaign, '?theme=campaign']]) {
  const services = home.match(/<section id="team-links"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? '';
  assert.match(services, /<h2>隊務服務<\/h2><a href="https:\/\/store\.line\.me\/stickershop\/product\/30598133\/zh-Hant" target="_blank"/);
  const cards = [...services.matchAll(/<a class="portal-card" href="([^"]+)"( data-viewer="(\w+)"( hidden)?)>([\s\S]*?)<\/a>/g)];
  assert.equal(cards.length, 5);
  assert.match(services, /href="https:\/\/line\.me\/R\/ti\/p\/@838rusyp"[^>]*>[\s\S]*歐噴槳：LINE Bot/);
  for (const [index, [url, title, line, image, viewer]] of [
    ['/home', '伯洋槳：隊員首頁', '比起水滴，更喜歡你💧', 'campaign-boyang-paddle.webp?v=2', 'guest'],
    ['/fees', '中長槳：隊員繳費', '比起坐正，更喜歡你👓', 'campaign-manager-middle-paddle.webp', 'member'],
    ['/dispatch', '力量槳：排船系統', '比起肌肉，更喜歡你💪', 'campaign-organizer-power-paddle.webp', 'member'],
    ['/river', '起步槳：河道即時影像', '比起默契，更喜歡你😍', 'campaign-spokesperson-start-paddle.webp?v=2', 'guest'],
    ['/central', '槳晚安：隊務管理', '比起牛奶，更喜歡你🍼', 'jiang-wan-an.webp?v=2', 'staff'],
  ].entries()) {
    const [, href, , level, hidden, content] = cards[index];
    assert.deepEqual([level, Boolean(hidden)], [viewer, viewer !== 'guest'], url);
    assert.equal(href, url + suffix);
    assert.ok(content.includes(`class="portal-art" src="/campaign/${image}`));
    assert.ok(content.includes(`<h3>${title}</h3><p class="portal-line">（${line}）</p>`));
  }
}
assert.match(publicCampaign, /id="crew-title">競選團隊/);
assert.match(publicCampaign, /campaign-team\.webp/);
assert.doesNotMatch(publicOfficial, /class="recruit section"|href="#recruit"/);
const campaignCopy = publicCampaign.match(/<section class="recruit section">([\s\S]*?)<\/section>/)?.[1];
assert.match(campaignCopy ?? '', /練習生招募暨入黨申請[\s\S]*一起訓練、一起比賽、一起喊安可。/);
assert.doesNotMatch(campaignCopy, /<(?:a|button)\b/);
for (const [home, formPath] of [[publicOfficial, 'official-form'], [publicCampaign, 'campaign-form']]) {
  const notices = home.match(/<section id="notices"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? '';
  assert.ok(notices.includes('https://example.com/' + formPath));
  assert.equal(home.split('https://example.com/' + formPath).length - 1, 1);
}
assert.match(publicCampaign,/CampaignOnly/);
assert.match(publicCampaign,/唯一姓槳的候選人/);
assert.match(publicCampaign,/非官方趣味頁面/);
assert.doesNotMatch(publicCampaign,/OfficialOnly/);
assert.match(await html('/dispatch?theme=campaign'), /data-theme="campaign"/);
assert.deepEqual((await (await request('/api/notices')).json()).notices.map(n=>n.title).sort(), ['OfficialOnly','SharedNotice']);
assert.deepEqual((await (await request('/api/notices?theme=campaign')).json()).notices.map(n=>n.title).sort(), ['CampaignOnly','SharedNotice']);

const activity = await rpc('content_manage', { kind:'notice', action:'create',
  fields:{ ...form, title:'SharedActivity', category:'聚餐活動' },
});
assert.ok(activity.id);
for (const path of ['/official', '/campaign']) {
  const home = await html(path);
  assert.equal((home.match(/id="notices"/g) ?? []).length, 1);
  assert.doesNotMatch(home, /id="activities"|最新活動資訊/);
  assert.match(home, /<section id="notices"[\s\S]*SharedActivity/);
}

const switched = await set(reopened.version, { default_home_theme:'campaign' });
const campaignAtRoot = await html('/');
assert.match(campaignAtRoot, /<body data-theme="campaign">/);
assert.match(campaignAtRoot, /<title>彩虹重擊 Rainbow Punch<\/title>/);
assert.match(campaignAtRoot, /property="og:title" content="彩虹重擊 Rainbow Punch"/);
assert.match(campaignAtRoot, /property="og:image" content="[^"]*\/team-logo\.png"/);
assert.match(campaignAtRoot, /property="og:url" content="https:\/\/rainbow-punch\.e64009117\.workers\.dev\/"/);
assert.doesNotMatch(campaignAtRoot.split('</head>')[0], /槳晚安|競選/);
assert.match(await html('/campaign'), /property="og:title" content="槳晚安競選總部/);
assert.equal((await set(reopened.version, { campaign_enabled:false })).status, 409);
const closed = await set(switched.version, { campaign_enabled:false });
assert.equal(closed.auto_switched,true);
assert.match(await html('/'), new RegExp(official));
assert.equal((await request('/campaign')).status, 302);
assert.doesNotMatch(JSON.stringify(await (await request('/api/notices?theme=campaign')).json()), /CampaignOnly/);
assert.equal((await request('/campaign/campaign-team.webp')).status, 200);

for (const role of ['admin','super']) {
  const token = (role === 'admin' ? 'a' : 'b').repeat(64);
  fixture.prepare('INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES(?,?,?,?,1,?,0)')
    .run(role,role,role,role,'fixture');
  fixture.prepare('INSERT INTO sessions VALUES(?,?,0,?)').run(createHash('sha256').update(token).digest('hex'),role,Date.now()+60000);
  const res = await request('/api/admin/theme', { headers:{ Cookie:'__Host-rp_session=' + token } });
  assert.equal(res.status,role === 'admin' ? 403 : 200);
}
const settings = await rpc('site_query',{section:'settings'});
assert.equal(settings.default_home_theme,'official');
assert.equal(settings.campaign_enabled,false);
assert.equal(settings.theme_version,closed.version);
console.log('Passed dual homepage themes, announcement audiences, public fallback, owner MCP, and admin permissions.');
