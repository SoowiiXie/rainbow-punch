import { fixtureMcpHeaders } from './mcp-fixture.mjs';
// 公開首頁、共用頁首頁尾、公告顯示範圍，以及競選主題移除後的相容行為。
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dist/server/index.js';

const fixture = new DatabaseSync(':memory:');
const migrations = new URL('../drizzle/', import.meta.url);
for (const name of readdirSync(migrations).sort()) {
  if (name.startsWith('0061_')) {
    fixture.exec("INSERT INTO site_settings VALUES ('home_theme','legacy'),('dispatch.namesPublic','1')");
    fixture.exec("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES ('legacy-avatar','legacy-avatar','','member',1,'synthetic',0)");
    fixture.exec("INSERT INTO account_line_logins(account_id,line_sub,line_picture,linked_at) VALUES ('legacy-avatar','synthetic-avatar','/campaign/dragon-boat-icon.svg','t')");
    fixture.exec("INSERT INTO match_people(account_id,ref,closed,reset_on,updated_at) VALUES ('legacy-avatar','legacy-ref',1,'2026-01-01','t')");
    fixture.exec("INSERT INTO audit_log(actor,occurred_at,action,target) VALUES ('legacy-avatar','t','theme.updated','retired'),('legacy-avatar','t','notice.created','preserved')");
    fixture.prepare("INSERT INTO notices(id,title,body,category,publish_date,pinned,visible,created_at,created_by,updated_at,updated_by,audience,viewer_scope) VALUES ('old','CampaignOnly','舊','其他','2025-01-01',0,1,'t','t','t','t','campaign','public')").run();
  }
  fixture.exec(readFileSync(new URL(name, migrations), 'utf8'));
}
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

const env = { DB };
fixture.exec("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES ('mcp-fixture-owner','mcp-fixture-owner','','super',1,'synthetic',0)");
const identity = fixtureMcpHeaders(fixture,'mcp-fixture-owner');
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
for (const path of ['/', '/official', '/?theme=campaign', '/official?theme=campaign']) assert.match(await html(path), new RegExp(official), '舊設定與舊參數都不影響首頁：' + path);
assert.equal((await request('/campaign')).status, 404);
for (const file of ['dragon-boat-icon.svg', 'campaign-team.webp', 'jiang-wan-an.webp', 'campaign-open-paddle.webp', 'rainbow-encore-logo.png']) assert.equal((await request('/campaign/' + file)).status, 404, file);
for (const path of ['/brand/rainbow-punch-logo.png', '/brand/loading-dragon-boat.svg', '/brand/dragon-boat-icon.svg', '/team-logo.png']) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get('Content-Type'), /^image\//);
}
assert.equal((await request('/brand/')).status, 404);
assert.equal(readdirSync(new URL('../web/', import.meta.url)).sort().join(), 'app,brand');
assert.deepEqual(await rpc('theme_manage', { action: 'get' }), { status: 200 }, 'MCP 沒有主題工具');
assert.equal('default_home_theme' in await rpc('site_query', { section: 'settings' }), false);
assert.equal(fixture.prepare("SELECT value FROM site_settings WHERE key IN ('home_theme','dispatch.namesPublic')").all().length, 0);
assert.equal(fixture.prepare("SELECT id FROM notices WHERE id='old'").get(), undefined);
assert.equal(fixture.prepare("PRAGMA table_info(notices)").all().some(c=>c.name==='audience'), false);
assert.equal(fixture.prepare("SELECT line_picture FROM account_line_logins WHERE account_id='legacy-avatar'").get().line_picture, '/brand/dragon-boat-icon.svg');
assert.deepEqual({...fixture.prepare("SELECT ref,closed FROM match_people WHERE account_id='legacy-avatar'").get()}, {ref:'legacy-ref',closed:1});
assert.equal(fixture.prepare("PRAGMA table_info(match_people)").all().some(c=>c.name==='reset_on'), false);
assert.deepEqual(fixture.prepare("SELECT action FROM audit_log").all().map(r=>r.action), ['notice.created']);
assert.deepEqual(fixture.prepare("PRAGMA foreign_key_check").all(), []);

// ---- 公告：舊的競選版公告不顯示；MCP 不再接受 audience ----
const form = { viewer_scope: 'public', body: '測試', category: '新生招募', publish_date: '2025-01-01', visible: true, link_label: '報名' };
for (const fields of [{ title: 'WithLink', link_url: 'https://example.com/form' }, { title: 'Relay' }, { title: 'SharedActivity', category: '聚餐活動' }]) {
  const result = await rpc('content_manage', { kind: 'notice', action: 'create', fields: { ...form, ...fields }, notify: false });
  assert.ok(result.id, JSON.stringify(result));
}
assert.match((await rpc('content_manage', { kind: 'notice', action: 'create', fields: { ...form, title: 'x', audience: 'campaign' }, notify: false })).error, /未支援欄位 audience/);
assert.deepEqual((await (await request('/api/notices?theme=campaign')).json()).notices.map(n => n.title).sort(), ['Relay', 'SharedActivity', 'WithLink']);
const edit = fixture.prepare("SELECT * FROM notices WHERE title='WithLink'").get();
assert.equal((await rpc('content_manage', { kind: 'notice', action: 'update', id: edit.id, expectedUpdatedAt: edit.updated_at, fields: { link_label: '更新報名' }, notify: false })).ok, true);
const home = await html('/official');
assert.match(home, /src="\/brand\/new-year-2027-firework-single\.webp" alt="2027"/);
const seasonal = await request('/brand/new-year-2027-firework-single.webp');
assert.equal(seasonal.status, 200);
assert.equal(seasonal.headers.get('Content-Type'), 'image/webp');
assert.deepEqual(Buffer.from(await seasonal.arrayBuffer()), readFileSync(new URL('../web/brand/new-year-2027-firework-single.webp', import.meta.url)));
assert.match(home, /跟隨系統 - 繁體中文/);
// 外面只有進站畫面：公開公告也不顯示，沒有隊務服務；只留登入與河道監控。
assert.doesNotMatch(home, /SharedActivity|WithLink|CampaignOnly|id="notices"|team-links|example\.com\/form/);
assert.deepEqual([...home.match(/<div class="landing-entry">([\s\S]*?)<\/section>/)[1].matchAll(/<a class="button[^"]*" href="([^"]+)"([^>]*)>/g)].map(match => match[1] + (match[2].includes('hidden') ? ' hidden' : '')).sort(), ['/central hidden', '/home', '/river']);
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
  // 訪客只看得到首頁、登入／註冊、河道與 Instagram；其餘入口隱藏。
  const visible = nav.match(/<a [\s\S]*?<\/a>/g).filter(link => !/^<a [^>]* hidden/.test(link)).map(link => link.match(/href="([^"?]+)/)[1]);
  assert.ok(visible.includes('/home') && visible.includes('/river'), '訪客保留登入及河道入口');
  assert.equal(visible.length, 4);
  assert.match(nav, /data-viewer="only-guest">登入／註冊<\/span><span data-viewer="member" hidden>隊員專區/);
}

// 隊員固定選單：訪客隱藏、後台沒有；同類頁面標示在同一格。
for (const [path, current] of [['/home', '/home:page'], ['/training', '/calendar:true'], ['/race-entry', '/activities:true'], ['/dispatch', '/dispatch:page'], ['/members', '']]) {
  const bar = (await html(path)).match(/<nav class="member-bar"([^>]*)>([\s\S]*?)<\/nav>/);
  assert.match(bar[1], /data-viewer="member" hidden/, path);
  const barLinks = [...bar[2].matchAll(/href="([^"]+)"/g)].map(match => match[1]);
  for (const href of ['/home', '/fees', '/activities', '/dispatch', '/calendar']) assert.ok(barLinks.includes(href), href + ' 固定選單入口');
  assert.equal([...bar[2].matchAll(/href="([^"]+)" aria-current="(\w+)"/g)].map(match => match[1] + ':' + match[2]).join(), current, path);
}
assert.doesNotMatch(await html('/central'), /member-bar/);

// ---- 沒有競選內容與吉祥物；隊徽與 AI 協作署名保留 ----
const pages = ['/', '/official', '/river', '/home', '/central', '/fees', '/dispatch', '/activities', '/training', '/attendance', '/calendar', '/members', '/race-entry'];
for (const path of pages) {
  const content = await html(path);
  assert.doesNotMatch(content, /槳晚安|起步槳|中長槳|力量槳|伯洋槳|歐噴槳|龍舟三槳|stickershop|競選|中央黨部|智慧交通局|智慧河道|campaign|data-theme/, path);
  assert.match(content, /\/brand\/rainbow-punch-logo\.png/); assert.equal(/footer-credits-label">開發協作</.test(content), ['/', '/official'].includes(path), path + ' 的 AI 協作署名只在進站畫面');
}
const creditNames = [...(await html('/official')).match(/<div class="footer-links footer-credits">([\s\S]*?)<\/div><\/div>/)[1].matchAll(/<a [^>]*>(?:<svg[\s\S]*?<\/svg>)([^<]+)<\/a>/g)].map(match => match[1]);
assert.deepEqual(creditNames, [...creditNames].sort((a, b) => a.localeCompare(b, 'en')));
assert.ok(creditNames.includes('Grok'));
assert.match(await html('/official'), /href="https:\/\/grok\.com\/"/);
for (const path of ['/site.css', '/admin.js', '/home.js', '/members.js', '/navigation.js']) assert.doesNotMatch(await html(path), /campaign|競選|吉祥物/, path);

for (const role of ['admin', 'super']) {
  const token = (role === 'admin' ? 'a' : 'b').repeat(64);
  fixture.prepare('INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES(?,?,?,?,1,?,0)').run(role, role, role, role, 'fixture');
  fixture.prepare('INSERT INTO sessions VALUES(?,?,0,?)').run(createHash('sha256').update(token).digest('hex'), role, Date.now() + 60000);
  assert.equal((await request('/api/admin/theme', { headers: { Cookie: '__Host-rp_session=' + token } })).status, 404);
}
{
  // 後台操作結果在畫面外時只用浮動提示，不捲動頁面：點名每點一人不能被帶回最上面（shared/README.md「前端刻意這樣做的」）。
  const core = readFileSync(new URL('../shared/admin-core.js', import.meta.url), 'utf8');
  const source = core.slice(core.indexOf('function message('), core.indexOf('function passwordInput('));
  const toasts = [], scrolled = [];
  const moved = () => scrolled.push(1);
  const status = top => ({ isConnected: true, scrollIntoView: moved, focus: moved, getBoundingClientRect: () => ({ top, bottom: top + 40 }) });
  const page = vm.createContext({ innerHeight: 800, scrollTo: moved, inlineStatus() {}, clearTimeout() {}, setTimeout() {},
    document: { querySelector: () => null, createElement: () => ({ dataset: {}, setAttribute() {} }), body: { append: toast => toasts.push(toast.textContent) } } });
  vm.runInContext(source, page);
  page.message('已儲存', false, status(-3000));
  assert.deepEqual([toasts, scrolled], [['已儲存'], []]);
  page.message('已儲存', false, status(100));
  assert.equal(toasts.length, 1, '看得到結果時不重複提示');
}
{
  // 深色模式：依 Cookie 決定深色樣式套不套用；原本的樣式不變，每份都有對應的深色版。
  const pageOf = cookie => worker.fetch(new Request('https://rainbow.test/official', { headers: cookie ? { Cookie: cookie } : {} }), env).then(response => response.text());
  for (const [cookie, media] of [['', 'screen and (prefers-color-scheme:dark)'], ['rp_theme=dark', 'screen'], ['rp_theme=light', 'not all'], ['rp_theme=other', 'screen and (prefers-color-scheme:dark)']])
    assert.ok((await pageOf(cookie)).replace(/\?v=[0-9a-f]{12}/g, '').includes(`<link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/dark/site.css" media="${media}">`), cookie);
  for (const [cookie, scheme] of [['', 'light dark'], ['rp_theme=dark', 'dark'], ['rp_theme=light', 'light']]) assert.ok((await pageOf(cookie)).includes(`<meta name="color-scheme" content="${scheme}">`), '先宣告底色，切換頁面不閃白');
  // 註冊連結等頁面自己呼叫 shell()，也要有深色，不能因為少帶參數而壞掉。
  const joining = await worker.fetch(new Request('https://rainbow.test/join/' + 'a'.repeat(40)), env);
  assert.ok(joining.status < 500 && (await joining.text()).includes('/dark/site.css'));
  const change = query => worker.fetch(new Request('https://rainbow.test/theme?' + query), env, {});
  for (const [query, saved, target] of [['to=dark&next=/calendar', /^rp_theme=dark; .*Max-Age=34560000/, '/calendar'], ['to=auto&next=/home', /^rp_theme=; .*Max-Age=0/, '/home'], ['to=light&next=https://evil.test/', /^rp_theme=light;/, '/home']]) {
    const response = await change(query);
    assert.deepEqual([response.status, response.headers.get('Location')], [303, target]);
    assert.match(response.headers.get('Set-Cookie'), saved);
  }
  // 靜態資源版本與實際內容一致才能長期快取，HTML／API／動態資源不跟著快取。
  {
    const { createHash } = await import('node:crypto');
    const page = await worker.fetch(new Request('https://rainbow.test/home'), env);
    assert.equal(page.headers.get('Cache-Control'), 'no-store');
    const html = await page.text();
    const refs = [...html.matchAll(/(?:src|href)="(\/(?:dark\/)?[\w-]+\.(?:js|css))\?v=([0-9a-f]{12})"/g)];
    assert.ok(refs.length > 5);
    for (const [, path, version] of refs) {
      const fetchAsset = suffix => worker.fetch(new Request('https://rainbow.test' + path + suffix), env);
      const response = await fetchAsset('?v=' + version);
      assert.match(response.headers.get('Cache-Control'), /max-age=31536000, immutable/);
      assert.equal(createHash('sha256').update(await response.text()).digest('hex').slice(0, 12), version, path);
      for (const suffix of ['', '?v=old']) assert.equal((await fetchAsset(suffix)).headers.get('Cache-Control'), 'no-store', path);
    }
    assert.equal((await worker.fetch(new Request('https://rainbow.test/sw.js?v=old'), env)).headers.get('Cache-Control'), 'no-store');
  }
  // 登入後三種主題都即時換 media 與 Cookie，不呼叫換頁。
  {
    const {runInNewContext}=await import('node:vm');
    const source=readFileSync(new URL('../shared/navigation.js',import.meta.url),'utf8');
    const snippet=source.slice(source.indexOf('// 深色模式直接調整'),source.indexOf('// 合盤草稿只在'));
    const sheets=[{media:'not all'},{media:'not all'}],meta={},label={},events={};
    const choices=['auto','dark','light'].map(choice=>({href:'https://rainbow.test/theme?to='+choice,textContent:choice,setAttribute(key,value){this[key]=value;},removeAttribute(key){delete this[key];},closest:()=>({querySelector:()=>label})}));
    const document={querySelectorAll:selector=>selector.startsWith('link')?sheets:choices,querySelector:selector=>selector.includes('color-scheme')?meta:null,addEventListener:(name,handler)=>events[name]=handler};
    runInNewContext(snippet,{document,URL});
    for(const [i,media,scheme] of [[1,'screen','dark'],[2,'not all','light'],[0,'screen and (prefers-color-scheme:dark)','light dark']]){
      let prevented=false;
      events.click({target:{closest:()=>choices[i]},button:0,preventDefault(){prevented=true;}});
      assert.ok(prevented); assert.ok(sheets.every(sheet=>sheet.media===media));
      assert.equal(meta.content,scheme); assert.equal(label.textContent,choices[i].textContent);
      assert.equal(choices.filter(link=>link['aria-current']==='true').length,1);
      assert.match(document.cookie,i===0?/rp_theme=;.*Max-Age=0/:new RegExp('rp_theme='+choices[i].textContent+';'));
    }
  }
  // 訪客也能切換；沒有 JavaScript 時走連結，切完回到同一頁。
  assert.match(await pageOf(''), /<a class="theme-toggle" href="\/theme\?to=dark&amp;next=%2Fofficial"[^>]*data-viewer="only-guest">/);
  assert.match(await pageOf('rp_theme=dark'), /\/theme\?to=light&amp;/);
  assert.equal((await change('to=dark&next=/official')).headers.get('Location'), '/official');
  assert.equal((await worker.fetch(new Request('https://rainbow.test/brand/landing-night.svg'), env)).headers.get('Content-Type'), 'image/svg+xml');
  assert.equal((await worker.fetch(new Request('https://rainbow.test/brand/landing-night-2027.svg'), env)).headers.get('Content-Type'), 'image/svg+xml');
  const { darkCss } = createRequire(import.meta.url)('../scripts/dark-css.cjs');
  const dark = await (await worker.fetch(new Request('https://rainbow.test/dark/site.css'), env)).text();
  assert.match(dark, /html:root\{color-scheme:dark/);
  // 樣式清單併了好幾個檔案時，深色版仍要用模組自己的檔名提供。
  assert.match((await worker.fetch(new Request('https://rainbow.test/dark/synastry.css'), env)).headers.get('Content-Type'), /text\/css/);
  assert.equal(darkCss('.a{padding:1rem;color:#fff;background:#ffda25}@media print{.a{color:#000}}'), 'html:root .a{color:#fff;background:#ffda25}', '鮮豔底色與上面的字不變，版面與列印不輸出');
  assert.equal(darkCss('.a{stroke:#17375e}'), '', '地圖底圖是淺色，路線不能換成淺色');
  assert.doesNotMatch(readFileSync(new URL('../shared/site.css', import.meta.url), 'utf8'), /prefers-color-scheme/, '深色由建置產生，不要手寫');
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

// ---- 切換隊員專區與幹部後台時記住位置 ----
{
  const { runInNewContext } = await import('node:vm');
  const source = readFileSync(new URL('../shared/places.js', import.meta.url), 'utf8');
  const store = new Map();
  const visit = (address, { level = 'staff', y = 0, storage = store, overlay = false } = {}) => {
    const events = {}, timers = [], url = new URL(address, 'https://test.invalid');
    const on = (name, run) => { (events[name] ??= []).push(run); };
    const switched = [];
    const context = { innerWidth: 390, getComputedStyle: el => ({ overflowX: el.overflowX ?? 'visible' }), location: { origin: url.origin, pathname: url.pathname, search: url.search, hash: url.hash }, URL, sessionStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) }, scrollY: y, setInterval: () => 1, clearInterval() {}, setTimeout: run => timers.push(run), clearTimeout() {}, addEventListener() {}, removeEventListener() {},
      document: { addEventListener: on, querySelector: selector => {
        if (selector === '.top') return { dataset: { level } };
        if (selector.startsWith('dialog[open]')) return overlay ? {} : null;
        const home = selector.match(/href="(\/\w+)"/)?.[1];
        return home ? { click: () => switched.push(home) } : null;
      } } };
    context.window = { addEventListener: on }; 
    runInNewContext(source, context);
    return { places: context.window.rpPlaces, context, timers, switched, emit: (name, event = {}) => (events[name] ?? []).forEach(run => run(event)),
      press(home, inNav = true) { const link = { href: 'https://test.invalid' + home, target: '', dataset: {}, closest: selector => selector === 'a[href]' ? link : inNav ? link : null }; this.emit('click', { button: 0, target: link }); this.emit('pagehide'); return link.href.replace('https://test.invalid', ''); } };
  };
  let page = visit('/central?admin=fees', { y: 900 });
  page.places.describe = () => ({ who: 'a', view: { fee: 'f1' } });
  assert.equal(page.press('/home'), '/home', '另一邊還沒去過就到首頁');
  page = visit('/fees?fee=x', { y: 300 }); assert.equal(page.places.restored, null);
  assert.equal(page.press('/central'), '/central?admin=fees', '回到剛才的後台頁面');
  page = visit('/central?admin=fees');
  assert.deepEqual(JSON.parse(JSON.stringify(page.places.restored)), { url: '/central?admin=fees', y: 900, who: 'a', view: { fee: 'f1' } });
  assert.equal(page.press('/central'), '/central', '已經在這一邊時回首頁');
  assert.equal(visit('/central?admin=fees').places.restored, null, '只在按切換鈕時接回一次');
  page = visit('/central?dispatch=1', { y: 50 }); assert.equal(page.press('/home'), '/fees?fee=x');
  assert.equal(visit('/training').places.restored, null, '直接打開的網址優先');
  page = visit('/calendar', { y: 10 }); page.press('/calendar', false); assert.equal(page.places.leaving, true);
  page.emit('rp:session', { detail: '/logout' }); page.emit('pagehide'); assert.equal(store.size, 0, '登出後清掉，離開頁面時也不再寫入');
  page = visit('/home', { level: 'member' }); page.emit('pagehide'); assert.equal(store.size, 0, '一般隊員沒有切換鈕，不記');
  page = visit('/central?admin=fees', { y: 900 }); page.emit('scroll'); page.timers.splice(0).forEach(run => run()); page.context.scrollY = 0; page.emit('scroll'); page.press('/home');
  assert.equal(JSON.parse(store.get('rp-places')).staff.y, 900, '捲回最上面按切換鈕，記的是上去之前停留的地方');
  page = visit('/central?admin=fees', { y: 900 }); page.emit('scroll'); page.timers.splice(0).forEach(run => run()); page.context.scrollY = 0; page.emit('scroll'); page.timers.splice(0).forEach(run => run()); page.emit('pagehide');
  assert.equal(JSON.parse(store.get('rp-places')).staff.y, 0, '在最上面待著就是最上面'); store.clear();
  const broken = { get() { throw new Error(); }, set() { throw new Error(); }, delete() { throw new Error(); } };
  page = visit('/home', { storage: broken }); assert.equal(page.press('/central'), '/central', '不能存時照常切換');
  const gesture = (page, { x = 260, y = 200, dx = -110, dy = 5, target = { closest: () => null }, move, cancel = false, multi = false, duration = 250, preventDefault = () => {} } = {}) => {
    const touch = (clientX, clientY) => ({ identifier: 1, clientX, clientY });
    page.emit('touchstart', { target, touches: multi ? [touch(x, y), touch(x + 10, y)] : [touch(x, y)], timeStamp: 0 });
    if (move) page.emit('touchmove', { touches: [touch(x + move[0], y + move[1])] });
    if (cancel) page.emit('touchcancel');
    page.emit('touchend', { touches: [], changedTouches: [touch(x + dx, y + dy)], timeStamp: duration, cancelable: true, preventDefault });
    return page.switched;
  };
  assert.deepEqual(gesture(visit('/home')), ['/central'], '左滑從隊員區切到幹部');
  assert.deepEqual(gesture(visit('/central'), { x: 120, dx: 120 }), ['/home'], '右滑從幹部切到隊員');
  assert.deepEqual(gesture(visit('/fees')), ['/central'], '隊員功能頁也能切換');
  assert.deepEqual(gesture(visit('/calendar')), ['/central'], '月曆以外的區域仍可切換');
  for (const path of ['/match', '/official']) assert.deepEqual(gesture(visit(path)), [], '不在切換區域：' + path);
  for (const level of ['member', 'guest']) assert.deepEqual(gesture(visit('/home', { level })), []);
  assert.deepEqual(gesture(visit('/home', { overlay: true })), [], '開啟彈窗或選單不切換');
  for (const selector of ['a', 'button', 'summary', '[role="button"]']) {
    const target = { closest: s => s.split(',').includes(selector) ? {} : null };
    let prevented = false;
    const preventDefault = () => { prevented = true; };
    assert.deepEqual(gesture(visit('/home'), { target, preventDefault }), ['/central'], selector + ' 可以開始滑動');
    assert.equal(prevented, true, '切換時阻止原本的點擊');
    prevented = false;
    assert.deepEqual(gesture(visit('/home'), { target, dx: 0, dy: 0, preventDefault }), []);
    assert.equal(prevented, false, '正常短按不受影響');
  }
  for (const selector of ['[data-calendar]', '.home-news', '[data-board]', '[data-map]', '[data-no-area-swipe]', 'input', 'textarea', 'select', '[contenteditable]']) {
    assert.deepEqual(gesture(visit('/home'), { target: { closest: s => s.split(',').includes(selector) ? {} : null } }), [], selector);
  }
  const scrollable = { scrollWidth: 600, clientWidth: 300, overflowX: 'auto' };
  assert.deepEqual(gesture(visit('/home'), { target: { closest: () => null, parentElement: scrollable } }), [], '橫向捲動區域不切換');
  for (const options of [{ x: 20, dx: 110 }, { x: 375 }, { dx: 110 }, { dx: -30 }, { dy: 100 }, { move: [-5, 30] }, { multi: true }, { cancel: true }, { duration: 1000 }]) {
    assert.deepEqual(gesture(visit('/home'), options), [], JSON.stringify(options));
  }

}
console.log('通過：切換隊員專區與幹部後台的位置。');

// 後台功能內頁用原生歷史，而不是直接跳回上一個功能。用原始函式及模擬瀏覽器歷史驗證。
{
  const stack = [null];
  let i = 0;
  const visited = [];
  const history = {
    get state() { return stack[i]; },
    replaceState(state) { stack[i] = structuredClone(state); },
    pushState(state) { stack.splice(i + 1); stack.push(structuredClone(state)); i++; },
    back() { if (i > 0) i--; },
    forward() { if (i + 1 < stack.length) i++; }
  };
  const session = { account: { username: 'test', role: 'super' }, tab: 'activities', races: [] };
  const trainingState = {}, attendanceStatsView = {}, activityState = {}, feeState = {}, memberTagState = {};
  const context = { window: { rpPlaces: { scroll: y => visited.push(y) } }, location: { href: 'https://test.invalid/central' }, history, session, trainingState, attendanceStatsView, activityState, feeState, memberTagState, dispatch: {}, scrollY: 0,
    adminLocation: tab => '/central?admin=' + tab, adminTabs: () => ['training','activities','fees','races','member-list','dispatch'].map(key => [key]),
    resetTrainingView: () => Object.assign(trainingState, { season: null, day: null, attendance: null, stats: false, list: false, dayPages: {} }),
    resetActivityView: () => { activityState.detail = null; }, resetRaceRoster() {}, refresh: async () => {}, scrollTo: () => visited.push(0),
    showFeeEntries: async id => { feeState.current = id; }, showRaceEntries: async id => { session.raceEntryRaceId = id; } };
  const source = readFileSync(new URL('../shared/admin-place.js', import.meta.url), 'utf8');
  const h = vm.runInNewContext(source + '\n({saveAdminHistory, beginAdminChildNavigation, adminReturnViaHistory, finishAdminChildNavigation, restoreAdminPlace, readAdminHistory})', context);
  const navigate = (action, apply) => { const before = h.beginAdminChildNavigation(action); apply(); context.scrollY = 0; h.finishAdminChildNavigation(action, before); };
  const restore = async () => { session.tab = history.state.rpAdmin.place.tab; await h.restoreAdminPlace(h.readAdminHistory().place); };
  h.saveAdminHistory();
  navigate('activity-open', () => { activityState.detail = { activity: { id: 'a1' } }; });
  // 切換功能已有獨立歷史，訓練管理只有一個賽季時自動展開，不額外增加歷史。
  session.tab = 'training'; history.pushState(null);
  Object.assign(trainingState, { season: { season: { id: 's1' } }, dayPages: { past: 2 } });
  context.scrollY = 800;
  h.saveAdminHistory();
  navigate('training-day', () => { trainingState.day = { day: { id: 'd1' } }; });
  assert.equal(i, 3);
  assert.equal(history.state.rpAdmin.place.view.day, 'd1');
  history.back(); await restore();
  assert.equal(session.tab, 'training'); assert.equal(trainingState.day, null); assert.equal(trainingState.season.season.id, 's1');
  assert.equal(trainingState.dayPages.past, 2); assert.equal(visited.at(-1), 800);
  history.forward(); await restore(); assert.equal(trainingState.day.day.id, 'd1');
  // 頁內返回與手機返回共用一筆歷史，不會來回跳轉。
  assert.equal(h.adminReturnViaHistory('training-day-back', h.beginAdminChildNavigation('training-day-back')), true);
  await restore(); assert.equal(i, 2); assert.equal(trainingState.day, null);
  history.back(); await restore(); assert.equal(session.tab, 'activities'); assert.equal(activityState.detail.activity.id, 'a1');
  // 收合、分頁、儲存不增加歷史。
  assert.equal(h.beginAdminChildNavigation('activity-roster-page'), null);
  history.forward(); await restore();
  navigate('attendance-open', () => { trainingState.attendance = 'd2'; });
  history.back(); await restore(); assert.equal(trainingState.attendance, null);
  history.forward(); await restore(); assert.equal(trainingState.attendance, 'd2');
  history.back(); await restore();
  // 從賽季列表進入統計，再查看單一隊員；兩次返回分別回到統計及列表。
  Object.assign(trainingState, { season: null, list: true });
  navigate('attendance-stats-open', () => { trainingState.stats = true; attendanceStatsView.member = null; });
  navigate('attendance-stats-member', () => { attendanceStatsView.member = 'm1'; });
  history.back(); await restore(); assert.equal(trainingState.stats, true); assert.equal(attendanceStatsView.member, null);
  history.back(); await restore(); assert.equal(trainingState.stats, false); assert.equal(trainingState.list, true);
  // 活動、繳費、賽事及標籤的返回也使用同一套內頁機制。
  for (const [tab, action, back, apply, check] of [
    ['fees', 'fee-roster', 'fee-back', () => { feeState.current = 'f1'; }, () => feeState.current],
    ['races', 'race-entries', 'back-races', () => { session.races = [{ id: 'r1' }]; session.raceEntryRaceId = 'r1'; }, () => session.raceEntryRaceId],
    ['member-list', 'member-tags-open', 'member-tags-back', () => { memberTagState.open = true; }, () => memberTagState.open]
  ]) {
    session.tab = tab; history.pushState(null); h.saveAdminHistory();
    navigate(action, apply); assert.ok(check());
    assert.equal(h.adminReturnViaHistory(back, h.beginAdminChildNavigation(back)), true);
    await restore(); assert.ok(!check());
    history.forward(); await restore(); assert.ok(check());
  }
  session.account = { username: 'different', role: 'super' };
  assert.equal(h.readAdminHistory(), null, '不可還原其他帳號的畫面');
  console.log('通過：後台內頁原生返回／前進、頁內返回、原清單與分頁位置、功能切換及帳號隔離。');
}

// 功能選單依用途而非權限角色分組；每個原本允許的入口都必須有且只有一個連結。
{
  const core = readFileSync(new URL('../shared/admin-core.js', import.meta.url), 'utf8');
  const session = { account: {role: 'super'}, tab: 'training' };
  const app = {innerHTML: ''};
  const context = vm.createContext({ URL, location: {href: 'https://test.invalid/central?admin=training'}, dispatch: {tab: 'boats'},
    t: key => key, esc: value => String(value), session, app, document: {body: {classList:{add(){}}}}, matchMedia: () => ({matches:false}) });
  vm.runInContext(core.slice(core.indexOf('function adminTabs('), core.indexOf('async function changeAdminTab(')), context);
  const menu = account => {
    session.account = account;
    vm.runInContext('showShell()', context);
    const authorized = [...vm.runInContext('adminTabs(session.account).map(([key])=>key)', context)];
    const actual = [...app.innerHTML.matchAll(/data-admin-tab="([^"]+)"/g)].map(match=>match[1]);
    assert.deepEqual(actual.sort(), [...authorized,'password'].sort(), '分組後仍保有所有原本允許的入口且不重複');
    assert.equal([...app.innerHTML.matchAll(/href="\/connect"/g)].length, 1);
    return app.innerHTML;
  };
  let html = menu({role:'super'});
  assert.match(html, /data-menu-group="team"[\s\S]*data-menu-group="training"[\s\S]*data-menu-group="activity"[\s\S]*data-menu-group="settings"/);
  assert.match(html, /data-admin-tab="training" href="\/central\?admin=training" aria-current="page"/);
  assert.match(html, /data-admin-tab="dispatch" href="\/central\?dispatch=1"/);
  assert.match(html, /data-admin-tab="river" href="\/central\?river=1"/);
  assert.match(html, /data-admin-tab="export" href="\/central\?export=1"/);
  assert.doesNotMatch(html, /<details class="admin-menu"[^>]*\bopen\b/);
  html = menu({role:'admin',permissions:[]});
  assert.doesNotMatch(html, /data-menu-group="(?:training|activity)"/);
  assert.doesNotMatch(html, /data-admin-tab="(?:accounts|schedule|audit|export)"/);
  html = menu({role:'admin',permissions:['dispatch']});
  assert.match(html, /data-admin-tab="training"/);
  assert.match(html, /data-admin-tab="dispatch"/);
  assert.doesNotMatch(html, /data-admin-tab="river"/);
  html = menu({role:'admin',permissions:['finance']});
  assert.match(html, /data-admin-tab="fees"/);
  assert.doesNotMatch(html, /data-menu-group="training"/);
  html = menu({role:'admin',permissions:[],raceOfficer:true});
  assert.match(html, /data-admin-tab="activities"/);
  assert.match(html, /data-admin-tab="races"/);
  html = menu({role:'admin',permissions:['administration','feedback','member_management']});
  assert.match(html, /data-admin-tab="notices"/);
  assert.match(html, /data-admin-tab="feedback"/);
  assert.match(html, /data-admin-tab="member-list"/);
  assert.doesNotMatch(html, /data-admin-tab="members"/);
  assert.match(html, /data-admin-tab="river"/);
  session.account = {role:'super',mustChange:true};
  vm.runInContext('showShell()', context);
  assert.doesNotMatch(app.innerHTML, /class="admin-sections"/);
  assert.match(app.innerHTML, /data-action="logout"/);
  assert.equal(vm.runInContext('adminTabs({role:"member"}).length',context),0);
  console.log('通過：依用途分類、隱藏空分類、各幹部權限、原始連結與目前功能標示。');
}
