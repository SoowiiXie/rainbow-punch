import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const load = path => readFileSync(new URL('../modules/synastry/' + path, import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(load('astronomy-engine.js') + '\n' + load('calculate.js'), context);
const api = vm.runInContext('rpSynastry', context);
const j2000 = api.calculate({ date: '2000-01-01', time: '12:00', offset: 0, latitude: 0, longitude: 0 });
assert.equal(j2000.points.length, 12);
assert.ok(Math.abs(j2000.points[0].angle - 280.37) < 0.05);
assert.ok(Math.abs(j2000.points[1].angle - 223.32) < 0.05);
assert.ok(Math.abs(j2000.ascendant - 11.37) < 0.1);
assert.equal(j2000.points[4].house, 11);
assert.equal(api.calculate({ date: '2000-01-01', time: '20:00', offset: 8 }).points[0].angle, j2000.points[0].angle);
const unknown = api.calculate({ date: '2000-01-01', offset: 0, latitude: 0, longitude: 0 });
assert.equal(unknown.approximate, true);
assert.equal(unknown.ascendant, null);
assert.equal(unknown.points.length, 10);
assert.ok(unknown.points.every(point => point.house === null));
assert.equal(api.distance(359, 1), 2);
assert.equal(api.distance(1, 359), 2);
const a = { points: [{ body: 'Sun', angle: 359 }, { body: 'Moon', angle: 119 }] };
const b = { points: [{ body: 'Venus', angle: 1 }] };
assert.equal(api.compare(a, b).find(x => x.a === 'Sun').orb, 2);
assert.equal(api.compare(a, b).find(x => x.a === 'Moon').kind, 120);
assert.equal(api.compare(a).length, 1);
assert.throws(() => api.calculate({ date: '2021-02-29', offset: 8 }), /date/);
assert.throws(() => api.calculate({ date: '2020-02-29', time: '24:00', offset: 8 }), /time/);
assert.throws(() => api.calculate({ date: '2000-01-01', time: '12:00', offset: 8, latitude: 91, longitude: 0 }), /coordinates/);
console.log('通過：十顆星體、時區、上升與宮位、未知時間、主要相位及無效輸入。');

// 縣市選單使用實際前端事件：兩組出生地彼此獨立，選擇後仍可手動調整。
const element = (value = '') => ({ value, listeners: {}, replaceChildren() { this.innerHTML = ''; }, addEventListener(type, listener) { this.listeners[type] = listener; } });
const person = () => {
  const fields = { date: element(), time: element(), place: element(), latitude: element(), longitude: element(), offset: element('8'), gender: element() };
  const details = { open: false }, fieldset = { disabled: false }, genderLabel = {};
  return { fields, details, querySelector(selector) {
    if (selector === 'details') return details;
    if (selector === '[data-ziwei-gender]') return genderLabel;
    if (selector === 'fieldset') return fieldset;
    return fields[selector.match(/data-field="(\w+)"/)?.[1]];
  } };
};
const ziContext = vm.createContext({}, {codeGeneration:{strings:false,wasm:false}});
ziContext.self = ziContext;
vm.runInContext(load('iztro.min.js') + '\n' + load('icons.js') + '\n' + load('ziwei.js'), ziContext);
const ziApi = vm.runInContext('rpZiwei', ziContext);
const zBirth = {date:'2000-01-01',time:'12:00',gender:'male'};
const z = ziApi.calculate(zBirth);
assert.equal(z.palaces.length,12);
assert.equal(z.palaces.reduce((n,p)=>n+p.major.length,0),14);
assert.equal(z.palaces.find(p=>p.key==='soul').branch,'庚午');
assert.equal(z.element,'土五局');
assert.equal(z.lunar,'一九九九年冬月廿五');
const same = ziApi.compare(z,z);
assert.equal(same.ab.length,4);
assert.equal(same.ba.length,4);
assert.equal(same.ab[0].star,'武曲');
assert.equal(same.ab[0].palace,'wealth');
assert.equal(same.topics.length,7);
const packed=ziApi.cache(z);
assert.ok(ziApi.validCache(packed));
assert.equal(packed.p.length,18);
assert.equal(packed.m.length,4);
assert.equal(ziApi.fromCache({p:[0],m:[]}),null);
const packedChart=ziApi.fromCache(packed);
const compared=ziApi.compare(packedChart,packedChart);
assert.equal(compared.topics.length,7);
assert.equal(compared.ab.length,4);
assert.match(ziApi.renderMatch(compared,key=>key),/synastry.zi_star_warrior/);
assert.doesNotMatch(ziApi.renderMatch(compared,key=>key),/ziwei-grid|2000-01-01|12:00/);

// Five languages: 48 palace/transformation combinations, real interpolation and escaped nicknames.
const dictionary = JSON.parse(readFileSync(new URL('../i18n/synastry.json',import.meta.url),'utf8'));
const astroContext=vm.createContext({});
vm.runInContext(load('interpret.js'),astroContext);
const astro=vm.runInContext('rpAstroText',astroContext);
for (let lang=0;lang<5;lang++) {
  const tr=(key,params={})=>dictionary[key][lang].replace(/\{(\w+)\}/g,(_,name)=>String(params[name]??''));
  const notes=new Set();
  for (const palace of z.palaces.map(p=>p.key)) for (const kind of ['A','B','C','D']) {
    const row={kind,star:'warrior',id:'warrior',palace};
    const html=ziApi.renderMatch({topics:[],ab:[row],ba:[row]},tr,['Alice<script>','Bob']);
    assert.ok(html.includes('Alice&lt;script&gt; → Bob'));
    assert.ok(html.includes('Bob → Alice&lt;script&gt;'));
    assert.doesNotMatch(html,/<script>|\{(?:area|from|to)\}/);
    const expected=tr('synastry.zi_pair_'+({A:'lu',B:'quan',C:'ke',D:'ji'}[kind]),{area:tr('synastry.zi_area_'+palace),from:'Alice&lt;script&gt;',to:'Bob'});
    const incomingRows=[...html.matchAll(/<details class="ziwei-advice-group ziwei-incoming-group"><summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)];
    assert.equal(incomingRows.length,2);
    for (const [,summary,body] of incomingRows) {
      assert.match(summary,/class="ziwei-group-chevron"/);
      assert.doesNotMatch(summary,/ziwei-reading/);
      assert.match(body,/ziwei-reading-stars/);
      assert.match(body,/ziwei-reading-life/);
    }
    assert.match(html,/class="ziwei-direction">\(Alice&lt;script&gt; → Bob\)<\/span>/);
    assert.ok(html.includes(expected));
    assert.ok(html.includes(tr('synastry.zi_example_'+palace)));
    notes.add(expected);
  }
  assert.equal(notes.size,48);
  // All 105 major-star pairs, both orders, in all five languages.
  const majorIds='emperor advisor sun warrior fortunate judge empress moon wolf advocator minister sage marshal rebel'.split(' ');
  const topic=(a,b,borrowed=false)=>({key:'personality',left:'soul',right:'soul',a:{stars:a.map(id=>({id,name:id})),borrowed},b:{stars:b.map(id=>({id,name:id})),borrowed:false},shared:[]});
  const renderTopic=(a,b,borrowed=false)=>ziApi.renderMatch({topics:[topic(a,b,borrowed)],ab:[],ba:[]},tr,['Alice','Bob']);
  const pairTexts=new Set();
  for (let i=0;i<majorIds.length;i++) for (let j=i;j<majorIds.length;j++) {
    const a=majorIds[i],b=majorIds[j], key='synastry.zi_combo_'+a+'_'+b;
    const note=tr(key);
    pairTexts.add(note);
    for (const html of [renderTopic([a],[b]),renderTopic([b],[a])]) {
      assert.ok(html.includes(note),key);
      assert.ok(html.includes(tr('synastry.zi_star_reading'))&&html.includes(tr('synastry.zi_life_reading')));
      assert.equal((html.match(/class="ziwei-combo"/g)||[]).length,1);
      assert.match(html,/<details class="ziwei-advice-group"><summary>/);
      assert.match(html,/<svg class="ziwei-group-chevron"/);
      assert.doesNotMatch(html,/<details class="ziwei-advice-group"[^>]*\bopen\b/);
    }
  }
  assert.equal(pairTexts.size,105);
  assert.equal((renderTopic(['emperor','advisor'],['advisor','emperor'],true).match(/class="ziwei-combo"/g)||[]).length,3);
  assert.equal((renderTopic(['emperor','advisor'],['sun','warrior']).match(/class="ziwei-combo"/g)||[]).length,4);
  assert.doesNotMatch(renderTopic([],['sun']),/class="ziwei-combo"/);
  const actual=ziApi.render(z,z,tr);
  assert.ok(actual.includes(tr('synastry.zi_star_reading'))&&actual.includes(tr('synastry.zi_life_reading')));
  for (const key of z.palaces.map(p=>p.key)) assert.ok(actual.includes('data-emblem="'+key+'"'),key);
  const embedded=renderTopic(['emperor','advisor'],['sun','warrior']);
  assert.equal((embedded.match(/class="ziwei-person"/g)||[]).length,2);
  const grouped=html=>[...html.matchAll(/<details class="ziwei-advice-group"><summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)].map(([,summary,body])=>({summary,body}));
  const groupRows=grouped(embedded);
  assert.equal(groupRows.length,3);
  assert.equal((embedded.match(/data-emblem="stars"/g)||[]).length,3);
  assert.equal((embedded.match(/data-emblem="star"/g)||[]).length,8);
  assert.match(actual,/data-emblem="star"/);
  assert.equal((embedded.match(/data-emblem="life"/g)||[]).length,3);
  assert.equal(embedded.split(tr('synastry.zi_advice_plan')).length-1,1);
  const plan=groupRows.find(row=>row.body.includes(tr('synastry.zi_advice_plan')));
  assert.ok(plan.summary.includes(tr('synastry.zi_star_emperor')+' × '+tr('synastry.zi_star_warrior')));
  assert.ok(plan.summary.includes(tr('synastry.zi_star_advisor')+' × '+tr('synastry.zi_star_warrior')));
  assert.equal((plan.body.match(/class="ziwei-combo"/g)||[]).length,2);
  // Same advice shares a collapsed summary, while every distinct star interpretation survives.
  const duplicate=renderTopic(['rebel'],['sun','advocator']);
  const duplicateRows=grouped(duplicate);
  assert.equal(duplicateRows.length,1);
  assert.equal((duplicateRows[0].body.match(/class="ziwei-combo"/g)||[]).length,2);
  assert.equal((duplicate.match(/data-emblem="life"/g)||[]).length,1);
  assert.equal(duplicate.split(tr('synastry.zi_advice_change')).length-1,1);
  assert.ok(duplicateRows[0].summary.includes(tr('synastry.zi_star_rebel')+' × '+tr('synastry.zi_star_sun')));
  assert.ok(duplicateRows[0].summary.includes(tr('synastry.zi_star_rebel')+' × '+tr('synastry.zi_star_advocator')));
  assert.ok(duplicateRows[0].body.includes(tr('synastry.zi_combo_sun_rebel'))&&duplicateRows[0].body.includes(tr('synastry.zi_combo_advocator_rebel')));
  const different=renderTopic(['emperor'],['advisor','sun']);
  assert.equal(grouped(different).length,2);
  assert.ok(different.includes(tr('synastry.zi_advice_plan'))&&different.includes(tr('synastry.zi_advice_roles')));
  assert.doesNotMatch(renderTopic([],['sun']),/ziwei-advice-group/);
  const twoTopics=ziApi.renderMatch({topics:[topic(['rebel'],['sun','advocator']),topic(['rebel'],['sun','advocator'])],ab:[],ba:[]},tr);
  assert.equal(grouped(twoTopics).length,2);
  assert.ok(grouped(actual).length>0);
  assert.equal((actual.match(/<details class="ziwei-advice-group ziwei-incoming-group"><summary>/g)||[]).length,8);
  assert.doesNotMatch(actual,/<details class="ziwei-advice-group"[^>]*\bopen\b/);
  for (const kind of [0,60,90,120,180]) {
    const own=astro.aspect('Sun','Moon',kind,false,tr),pair=astro.aspect('Sun','Moon',kind,true,tr);
    assert.notEqual(own.text,pair.text);
    assert.ok(pair.text.includes(tr('synastry.self'))&&own.text.includes(tr('synastry.emotions')));
    assert.doesNotMatch(pair.text+own.text,/\{[ab]\}/);
  }
}
console.log('通過：五語 105 種主星組合及 48 種四化落宮、單人及雙人西洋解讀、雙向暱稱及 HTML 跳脫。');

assert.equal(ziApi.major(z,'parents').borrowed,true);
for (const lang of ['en','ja','ko','th']) {
  const other = ziApi.calculate(zBirth,lang);
  assert.equal(JSON.stringify(other.palaces.map(p=>[p.key,p.major.map(s=>s.id)])),JSON.stringify(z.palaces.map(p=>[p.key,p.major.map(s=>s.id)])));
  assert.equal(ziApi.compare(z,other).ab.length,4);
}
assert.throws(()=>ziApi.calculate({...zBirth,time:''}));
assert.throws(()=>ziApi.calculate({...zBirth,date:'2001-02-29'}));
assert.throws(()=>ziApi.calculate({...zBirth,gender:''}));
assert.equal(ziApi.calculate({...zBirth,time:'23:00'}).palaces.length,12);
console.log('通過：紫微十二宮、十四主星、生年四化、跨語一致、借星及雙向比較。');

const first = person(), second = person();
const mode = element('single'), system = element('western'), form = element(), result = element(), record = element(), remember = element(), note = element(), saveStatus = element();
let saved = null; const requests = [];
const fetch = async (path, options) => { requests.push([path, options.method]); if (options.method === 'PUT') { const body = JSON.parse(options.body); saved = { time: body.time, offset: body.offset, latitude: body.latitude, longitude: body.longitude, gender: body.gender ?? saved?.gender ?? null, ziwei: body.ziwei ?? null }; } else if (options.method === 'DELETE') saved = null; return { ok: true, json: async () => ({ birthday: '2000-01-01', profile: saved }) }; };
const root = { innerHTML: '', querySelectorAll: () => [first, second], querySelector(selector) {
  return { '[data-mode]': mode, '[data-system]': system, '[data-person="a"]': first, '[data-person="b"]': second, '[data-result]': result, '[data-record]': record, '[data-remember]': remember, '[data-match-note]': note, '[data-save-status]': saveStatus, form }[selector];
} };
vm.runInNewContext(load('icons.js') + '\n' + load('interpret.js') + '\n' + load('client.js'), { document: { querySelector: () => root }, t: key => key, fetch, rpSynastry: api, rpZiwei: ziApi, i18nLanguage: () => 'zh-TW' });
await new Promise(resolve => setImmediate(resolve));
assert.equal(first.fields.date.value, '2000-01-01');
assert.equal(second.hidden, true);
assert.equal(remember.disabled, false);
const counties = [...root.innerHTML.matchAll(/<option value="([a-z_]+)">synastry\.place_/g)].map(match => match[1]);
assert.equal(counties.length, 44);
assert.equal(new Set(counties).size, 22);
for (const key of new Set(counties)) {
  first.fields.place.value = key;
  first.fields.place.listeners.change();
  assert.ok(Number(first.fields.latitude.value) > 22 && Number(first.fields.latitude.value) < 27);
  assert.ok(Number(first.fields.longitude.value) > 118 && Number(first.fields.longitude.value) < 122);
}
first.fields.place.value = 'taipei';
first.fields.place.listeners.change();
assert.equal(first.fields.latitude.value, '25.038');
assert.equal(first.fields.longitude.value, '121.564');
assert.equal(first.details.open, false, '選縣市後座標維持收合');
assert.equal(second.fields.latitude.value, '');
second.fields.place.value = 'lienchiang';
second.fields.place.listeners.change();
assert.equal(second.fields.latitude.value, '26.16');
first.fields.latitude.value = '25.1';
first.fields.latitude.listeners.input();
assert.equal(first.fields.place.value, '');
assert.equal(first.fields.longitude.value, '121.564');
assert.equal(second.fields.place.value, 'lienchiang');
assert.equal(second.fields.offset.value, '8');
console.log('通過：22 縣市、雙人獨立帶入、手動修改及離島。');

// 勾選狀態不影響資料與輸入，只有送出才儲存或刪除。
first.fields.time.value = '12:00';
remember.checked = true;
await remember.listeners.change();
assert.equal(saved, null);
assert.equal(requests.length, 1);
remember.checked = false;
await remember.listeners.change();
assert.equal(first.fields.time.value, '12:00');
assert.equal(first.fields.latitude.value, '25.1');
assert.equal(requests.length, 1);
remember.checked = true;
await form.listeners.submit({ preventDefault() {} });
assert.equal(saved.time, '12:00');
assert.equal(saved.latitude, 25.1);
assert.match(result.innerHTML, /class="astro-planet"/);
assert.match(result.innerHTML, /class="astro-angle"/);
assert.match(result.innerHTML, /class="astro-interpret"><strong>[^<]+：<\/strong><br>[^<]+<\/div>/);
const iconContext = vm.createContext({});
vm.runInContext(load('icons.js'), iconContext);
const icons = vm.runInContext('rpAstroIcons', iconContext);
for (const body of ['Sun','Moon','Mercury','Venus','Earth','Mars','Jupiter','Saturn','Uranus','Neptune','Pluto','Ascendant','Midheaven']) assert.match(icons.planet(body), /<(circle|path|ellipse|g) /);
for (const angle of [0,60,90,120,180]) assert.match(icons.aspect(angle), /rotate/);
assert.equal(new Set([0,60,90,120,180].map(icons.aspect)).size, 5);
const emblems = ['soul','parents','spirit','property','career','friends','surface','health','wealth','children','spouse','siblings','stars','life'];
assert.equal(new Set(emblems.map(icons.ziwei)).size,14);
for (const key of emblems) assert.match(icons.ziwei(key), /<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*<(path|circle|rect|ellipse) /);
assert.equal(icons.ziwei('unknown'),'');
assert.match(icons.ziweiStar(), /data-emblem="star"[^>]*aria-hidden="true"/);
assert.notEqual(icons.ziweiStar(),icons.ziwei('stars'));
first.fields.date.value = '2001-01-01';
await form.listeners.submit({ preventDefault() {} });
assert.equal(requests.filter(([,method]) => method === 'PUT').length, 1);
assert.equal(saveStatus.textContent, 'synastry.trial_only');
remember.checked = false;
await remember.listeners.change();
assert.equal(saved.time, '12:00');
assert.equal(first.fields.time.value, '12:00');
assert.equal(first.fields.latitude.value, '25.1');
assert.equal(requests.filter(([,method]) => method === 'DELETE').length, 0);
remember.checked = true;
await remember.listeners.change();
assert.equal(saved.time, '12:00');
remember.checked = false;
await remember.listeners.change();
await form.listeners.submit({ preventDefault() {} });
assert.equal(saved, null);
assert.equal(first.fields.time.value, '12:00');
assert.equal(first.fields.latitude.value, '25.1');
assert.equal(first.fields.date.value, '2001-01-01');
assert.equal(requests.at(-1)[1], 'DELETE');
assert.equal(saveStatus.textContent, 'synastry.cleared');
await form.listeners.submit({ preventDefault() {} });
assert.equal(requests.filter(([,method]) => method === 'DELETE').length, 1);
console.log('通過：預設本人生日、個人星盤、試算抽換、勾選儲存及取消清除。');

// 單人、雙人的明細面板皆預設收合，頂部星盤圖維持展開。
const assertFolded = title => assert.ok(result.innerHTML.includes('<details class="admin-card synastry-result-fold"><summary>' + title + '</summary>'));
assert.match(result.innerHTML, /<section class="synastry-sky">/);
for (const title of ['synastry.natal', 'synastry.natal_aspects']) assertFolded(title);
mode.value = 'pair';
mode.listeners.change();
second.fields.date.value = '2000-01-01';
second.fields.time.value = '12:00';
await form.listeners.submit({ preventDefault() {} });
assert.match(result.innerHTML, /<section class="synastry-sky">/);
for (const title of ['synastry.cross_aspects', 'synastry.person_a', 'A · synastry.natal_aspects', 'synastry.person_b', 'B · synastry.natal_aspects']) assertFolded(title);
console.log('通過：單人、雙人星盤及相位明細皆預設收合。');

system.value = 'ziwei';
system.listeners.change();
const requestCount = requests.length;
await form.listeners.submit({ preventDefault() {} });
assert.equal(result.textContent, 'synastry.zi_missing');
first.fields.gender.value = 'male';
second.fields.gender.value = 'male';
await form.listeners.submit({ preventDefault() {} });
assert.match(result.innerHTML, /class="ziwei-grid"/);
assert.equal((result.innerHTML.match(/class="ziwei-grid"/g)||[]).length,2);
// 紫微合盤的比較區直接呈現，僅收合個別解讀和 A/B 本人星盤。
for (const title of ['synastry.zi_pair','synastry.zi_mutual<span class="ziwei-direction">(A → B)</span>','synastry.zi_mutual<span class="ziwei-direction">(B → A)</span>']) {
  assert.ok(result.innerHTML.includes('<section class="admin-card ziwei-comparison-section"><h2>'+title+'</h2>'));
  assert.ok(!result.innerHTML.includes('<details class="admin-card synastry-result-fold"><summary>'+title+'</summary>'));
}
for (const title of ['synastry.person_a','synastry.person_b']) {
  assertFolded(title);
  assertFolded(title+' · synastry.zi_details');
  assert.ok(result.innerHTML.includes('<details class="admin-card synastry-result-fold"><summary>'+title+'</summary><div class="ziwei-grid">'));
}
assert.equal((result.innerHTML.match(/<details class="ziwei-advice-group ziwei-incoming-group"><summary>/g)||[]).length,8);
assert.doesNotMatch(result.innerHTML,/<details class="ziwei-advice-group"[^>]*\bopen\b/);
assert.equal(requests.length, requestCount);
mode.value = 'single';
mode.listeners.change();
await form.listeners.submit({ preventDefault() {} });
assert.equal((result.innerHTML.match(/class="ziwei-grid"/g)||[]).length,1);
assert.match(result.innerHTML,/<section class="admin-card ziwei-chart"><h2>synastry.natal<\/h2><div class="ziwei-grid">/);
assert.equal(requests.length, requestCount);
console.log('通過：紫微選擇、出生資料檢查、同性合盤、單人及不儲存試算。');

// 性別跟本人出生資料一起保存及帶回；換生日或雙人試算不得覆蓋。
first.fields.date.value = '2000-01-01';
remember.checked = true;
await form.listeners.submit({ preventDefault() {} });
assert.equal(saved.gender, 'male');
assert.ok(ziApi.validCache(saved.ziwei));
first.fields.gender.value = '';
system.value = 'western';
vm.runInNewContext(load('icons.js') + '\n' + load('interpret.js') + '\n' + load('client.js'), { document: { querySelector: () => root }, t: key => key, fetch, rpSynastry: api, rpZiwei: ziApi, i18nLanguage: () => 'zh-TW' });
await new Promise(resolve => setImmediate(resolve));
assert.equal(first.fields.gender.value, 'male');
assert.equal(remember.checked, true);
assert.match(root.innerHTML, /class="synastry-options"[^]*data-system[^]*data-mode[^]*<\/div><div class="synastry-fields"/);
await form.listeners.submit({ preventDefault() {} });
assert.equal(saved.gender, 'male');
system.value = 'ziwei';
system.listeners.change();
first.fields.date.value = '2001-01-01';
first.fields.gender.value = 'female';
await form.listeners.submit({ preventDefault() {} });
assert.equal(saved.gender, 'male');
assert.equal(saveStatus.textContent, 'synastry.trial_only');
first.fields.date.value = '2000-01-01';
remember.checked = false;
await remember.listeners.change();
assert.equal(saved.gender, 'male');
await form.listeners.submit({ preventDefault() {} });
assert.equal(saved, null);
assert.equal(first.fields.gender.value, 'female');
console.log('通過：排盤性別儲存、重新載入、西洋切換、其他生日試算及取消清除。');

// 西洋舊資料沒性別，也能在紫微模式直接取消記錄，不能因缺必填值而擋住刪除。
system.value='western'; system.listeners.change();
first.fields.gender.value='';
remember.checked=true;
await form.listeners.submit({preventDefault(){}});
assert.equal(saved.gender,null);
system.value='ziwei'; system.listeners.change();
remember.checked=false;
await form.listeners.submit({preventDefault(){}});
assert.equal(saved,null);
assert.equal(result.textContent,'synastry.zi_missing');
console.log('通過：未填性別也能清除本人全部星盤記錄。');

// 分頁草稿：重新初始化同帳號可取回完整雙人試算，不代替送出，也不跨帳號。
{
  const storage = new Map(), draftRequests = [];
  const sessionStorage = {getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  const visit = async (owner,profile=null) => {
    const first=person(),second=person(),mode=element('single'),system=element('western'),form=element(),result=element(),remember=element(),events={};
    const root={innerHTML:'',querySelectorAll:()=>[first,second],querySelector:selector=>({'[data-mode]':mode,'[data-system]':system,'[data-person="a"]':first,'[data-person="b"]':second,'[data-result]':result,'[data-record]':element(),'[data-remember]':remember,'[data-match-note]':element(),'[data-save-status]':element(),form}[selector])};
    const fetch=async (_,options)=>{draftRequests.push(options.method); return {ok:true,json:async()=>({draftOwner:owner,birthday:'2000-01-01',profile})};};
    vm.runInNewContext(load('icons.js')+'\n'+load('interpret.js')+'\n'+load('client.js'),{document:{querySelector:()=>root,addEventListener:(name,handler)=>events[name]=handler},sessionStorage,t:key=>key,fetch,rpSynastry:api,rpZiwei:ziApi,i18nLanguage:()=> 'zh-TW'});
    await new Promise(resolve=>setImmediate(resolve));
    return {first,second,mode,system,form,result,remember,events};
  };
  let page=await visit('synthetic-a');
  page.mode.value='pair'; page.mode.listeners.change();
  page.system.value='ziwei'; page.system.listeners.change();
  Object.assign(page.first.fields.time,{value:'12:00'});
  page.first.fields.gender.value='male';
  page.second.fields.date.value='2001-02-03';
  page.second.fields.time.value='09:12';
  page.second.fields.gender.value='female';
  await page.form.listeners.submit({preventDefault(){}});
  assert.equal(JSON.parse(storage.get('rp-synastry-draft')).calculated,true);
  page=await visit('synthetic-a');
  assert.equal(page.mode.value,'pair');
  assert.equal(page.system.value,'ziwei');
  assert.equal(page.second.fields.date.value,'2001-02-03');
  assert.equal(page.second.fields.gender.value,'female');
  assert.match(page.result.innerHTML,/ziwei-grid/);
  assert.deepEqual(draftRequests,['GET','GET']);
  page.second.fields.time.value='10:11';
  page.form.listeners.input({target:page.second.fields.time});
  page=await visit('synthetic-a');
  assert.equal(page.second.fields.time.value,'10:11');
  assert.ok(!page.result.innerHTML);
  page=await visit('synthetic-b');
  assert.equal(page.mode.value,'single');
  assert.equal(page.second.fields.date.value,'');
  assert.equal(storage.size,0);
  page.form.listeners.input({target:page.first.fields.date});
  assert.equal(storage.size,1);
  page.events['rp:session']({detail:'/logout'});
  assert.equal(storage.size,0);
  page.form.listeners.input({target:page.first.fields.date});
  assert.equal(storage.size,0);
  // 單人草稿即使勾選了，也不會在恢復當下自動儲存或刪除。
  page=await visit('synthetic-a');
  page.first.fields.time.value='12:00';
  page.remember.checked=true; page.remember.listeners.change();
  const before=draftRequests.length;
  page=await visit('synthetic-a');
  assert.equal(page.remember.checked,true);
  assert.deepEqual(draftRequests.slice(before),['GET']);
}
console.log('通過：同分頁恢復雙人合盤、未送出草稿、不同帳號隔離、登出清除與不自動寫入。');
