// 隊員清單渲染與分頁：使用合成回應，不需要 DB 或瀏覽器；業務規則由各模組 API 測試驗證。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';

const run = (module, context) => vm.runInNewContext(browserI18n() + readFileSync(new URL('../modules/' + module, import.meta.url), 'utf8'), { console, URL, URLSearchParams, ...context });
const settle = () => new Promise(resolve => setImmediate(resolve));
const response = json => ({ ok: true, json: async () => json });
const flash = () => ({ dataset: {}, textContent: '', scrollIntoView() {} });
function rootView(attr) {
  const events = {};
  const root = { innerHTML: '', addEventListener(type, handler) { events[type] = handler; }, querySelector() { return null; },
    querySelectorAll() { return [...root.innerHTML.matchAll(new RegExp('data-' + attr + '="([^"]+)"([^>]*)>', 'g'))].map(m => ({ dataset: { trainingGroup: m[1] }, open: /\bopen\b/.test(m[2]) })); } };
  const groups = () => Object.fromEntries(root.innerHTML.split('data-' + attr + '="').slice(1).map(part => [part.split('"')[0], part]));
  return { root, events, groups };
}

// 練習：依已送出的回覆分組；草稿尚未送出不移組，批次模式展開可修改日期。
const training = rootView('training-group');
const makeDay = (id, date, state, answer = null) => ({ id, practice_date: date, state, response: answer, note: '', version: 1, closes_at: '2027-01-08T04:00:00Z', opens_at: '2027-01-07T04:00:00Z' });
const data = { member: { active: true, linked: true, serial_no: 1, nickname: '合成' }, today: '2027-01-01', fees: [], days: [
  makeDay('waiting-answer', '2027-01-02', 'open'), makeDay('answered-day', '2027-01-03', 'open', 'yes'),
  makeDay('not-yet', '2027-01-09', 'not_open'), makeDay('expired-day', '2027-01-10', 'expired'), makeDay('past-day', '2026-12-31', 'expired')
] };
run('training/client.js', { document: { querySelector: selector => selector === '#training-app' ? training.root : flash() }, window: { addEventListener() {} }, rpLiveRate: { markup: () => '', seed() {} },
  fetch: async () => response(data), CSS: { escape: x => x } });
await settle();
let groups = training.groups();
for (const [key, id] of Object.entries({ pending: 'waiting-answer', answered: 'answered-day', waiting: 'not-yet', closed: 'expired-day', past: 'past-day' })) assert.match(groups[key], new RegExp('data-day="' + id + '"'));
assert.match(groups.pending, /^pending" open>/); assert.doesNotMatch(groups.answered, /^answered" open>/);
const choice = { dataset: { training: 'set', value: 'yes' }, closest: () => ({ dataset: { day: 'waiting-answer' } }) };
await training.events.click({ target: { closest: () => choice } });
assert.match(training.groups().pending, /data-day="waiting-answer" data-response="yes"/, '草稿留在原分組');
await training.events.click({ target: { closest: () => ({ dataset: { training: 'pick-mode' }, closest: () => null }) } });
assert.match(training.groups().answered, /^answered" open>/, '批次選取仍能操作已回答日期');

// 活動：狀態與實際可修改權限優先；歷史 12 筆分兩頁，翻頁不重畫其他組。
const activities = rootView('activity-group');
const makeActivity = (id, state, ended = false, extra = {}) => ({ id, state, ended, list_date: '2027-01-02', ...extra });
let old = Array.from({ length: 12 }, (_, i) => makeActivity('history-' + i, 'closed', true));
const activityData = { activities: [makeActivity('open-event', 'open'), makeActivity('editable-event', 'closed', false, { can_decline: true }), makeActivity('future-event', 'not_open'), makeActivity('closed-event', 'closed'), makeActivity('cancelled-event', 'cancelled', true), ...old] };
run('activities/client.js', { document: { querySelector: s => s === '#activities-app' ? activities.root : flash() }, location: { href: 'http://localhost/activities' },
  window: { rpActivityCards: { card: item => '<li>' + item.id + '</li>' }, rpTranslation: {} }, calendarExportClick: () => false, fetch: async () => response(activityData) });
await settle();
groups = activities.groups();
assert.match(groups.active, /open-event/); assert.match(groups.active, /editable-event/);
assert.match(groups.waiting, /future-event/); assert.match(groups.closed, /closed-event/); assert.match(groups.cancelled, /cancelled-event/);
assert.equal((groups.ended.match(/<li>/g) || []).length, 10);
const content = { innerHTML: '' };
const detail = { dataset: { activityGroup: 'ended' }, querySelector: sel => sel === 'summary' ? { focus() {} } : content, scrollIntoView() {} };
await activities.events.click({ target: { closest: () => ({ dataset: { activityPage: '2' }, closest: () => detail }) } });
assert.equal((content.innerHTML.match(/<li>/g) || []).length, 2);
assert.match(content.innerHTML, /history-10/); assert.match(content.innerHTML, /history-11/);
assert.equal((activities.groups().ended.match(/<li>/g) || []).length, 10, '只更新所選群組');

// 繳費：最小 DOM 代用品測實際分組、歷史翻頁及其他組仍在。
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; this.events = {}; this.textContent = ''; this.attributes = {}; }
  set innerHTML(_) { this.replaceChildren(new Element('span'), new Element('strong')); }
  append(...children) { for (const child of children) { if (child.parent) child.parent.children = child.parent.children.filter(c => c !== child); child.parent = this; this.children.push(child); } }
  replaceChildren(...children) { for (const child of this.children) child.parent = null; this.children = []; this.append(...children); }
  setAttribute(k,v) { this.attributes[k] = v; }
  addEventListener(k,fn) { this.events[k] = fn; }
  querySelector(tag) { return this.children.find(child => child.tag === tag); }
  querySelectorAll() { return this.children.filter(child => child.dataset.feeGroup); }
  focus() {} scrollIntoView() {}
}
const elements = new Map();
const element = id => { if (!elements.has(id)) elements.set(id, new Element(id)); return elements.get(id); };
const makeFee = (id, paid, due = 0, extra = {}) => ({ id, name: id, paid, due, amount: 100, fee_kind: 'required', ...extra });
const feeItems = [makeFee('due', false, 100), makeFee('partial', true, 50, { review: true }), makeFee('review', true, 0, { review: true }),
  makeFee('optional', false, 0, { fee_kind:'voluntary' }), makeFee('free', false), ...Array.from({length: 12}, (_, i) => makeFee('paid-' + i, true))];
run('fees/public.js', { document: { getElementById: element, createElement: tag => new Element(tag) }, location: { search: '' },
  fetch: async () => response({ items: feeItems, methods: [], summary: { total: 150 }, registration_enabled: true }) });
await settle();
const feeGroups = Object.fromEntries(element('fee-summary').querySelectorAll().map(group => [group.dataset.feeGroup, group]));
const feesIn = group => group.querySelector('ul').children.map(row => row.children[0].dataset.fee);
assert.deepEqual(feesIn(feeGroups.due), ['due', 'partial']);
assert.deepEqual(feesIn(feeGroups.review), ['review']); assert.deepEqual(feesIn(feeGroups.optional), ['optional']); assert.deepEqual(feesIn(feeGroups.free), ['free']);
assert.equal(feeGroups.paid.open,false); assert.equal(feesIn(feeGroups.paid).length,10);
feeGroups.paid.children[2].children[2].events.click();
assert.deepEqual(feesIn(feeGroups.paid), ['paid-10','paid-11']); assert.deepEqual(feesIn(feeGroups.due), ['due','partial']);
console.log('通過：隊員練習意願草稿及批次操作、活動狀態與歷史分頁、繳費分組與獨立分頁。');

// 公告：目前及歷史各自分頁，搜尋也包含未展開的歷史公告。
const noticeElements = new Map();
const noticeElement = key => {
  if (!noticeElements.has(key)) noticeElements.set(key, { value: '', textContent: '', innerHTML: '', focus() {} });
  return noticeElements.get(key);
};
const noticeHandlers = {};
const noticeRoot = { innerHTML: '', querySelector: noticeElement, querySelectorAll: () => [], addEventListener: (event, handler) => { noticeHandlers[event] = handler; } };
const makeNotice = (title, ended = false) => ({ title, ended, category: 'test', publish_date: '2027-01-01' });
const noticeRows = [makeNotice('current-1'), ...Array.from({ length: 12 }, (_, i) => makeNotice('old-' + i, true))];
let selectedNotice;
const noticeWindow = { rpNotices: { esc: x => String(x), terms: q => q ? [q] : [], matches: (item, words) => words.every(word => item.title.includes(word)), mark: x => x, excerpt: () => '<span>excerpt</span>', tags: () => '', open: (_, item) => { selectedNotice = item; }, load: async () => noticeRows }, rpTranslation: { title: item => item.title } };
run('notices/client.js', { document: { querySelector: () => noticeRoot }, window: noticeWindow });
await settle();
const notices = noticeElement('[data-groups]');
assert.match(notices.innerHTML, /data-notice-group="current" open>/);
assert.match(notices.innerHTML, /data-notice-group="ended">/);
assert.equal((notices.innerHTML.match(/<li>/g) || []).length, 11);
const noticePage = { innerHTML: '' };
const noticeGroup = { dataset: { noticeGroup: 'ended' }, querySelector: s => s === 'summary' ? { focus() {} } : noticePage, scrollIntoView() {} };
noticeHandlers.click({ target: { closest: s => s === '[data-notice-page]' ? { dataset: { noticePage: '2' }, closest: () => noticeGroup } : null } });
assert.equal((noticePage.innerHTML.match(/<li>/g) || []).length, 2);
assert.match(noticePage.innerHTML, /old-11/); assert.match(notices.innerHTML, /current-1/);
noticeElement('[data-search]').value = 'old-11';
noticeHandlers.input({ target: { matches: () => true } });
assert.match(notices.innerHTML, /data-notice-group="ended" open>/);
assert.match(notices.innerHTML, /old-11/); assert.doesNotMatch(notices.innerHTML, /current-1/);
noticeHandlers.click({ target: { closest: s => s === '[data-notice]' ? { dataset: { notice: '0' } } : null } });
assert.equal(selectedNotice.title, 'old-11');

// 船次：取消不優先、選擇船次不重新查 API、切換歷史仍使用原有時間範圍。
const boatView = rootView('unused');
boatView.root.contains = () => true;
const boatWindow = {};
const date = days => new Date(Date.now() + 8 * 3600000 + days * 86400000).toISOString().slice(0, 10);
const makeBoat = (id, days, status = 'published') => ({ id, name: id, date: date(days), starts: '08:00', ends: '09:30', venue: 'test', status, roles: [], seats: [], rows: 0, weights: { left: 0, right: 0, total: 0, difference: 0, missing: 0 } });
const boatRequests = [];
run('dispatch/member-boats.js', { document: { querySelectorAll: () => [], addEventListener() {} }, window: boatWindow, practiceVenueLabel: x => x,
  fetch: async path => { boatRequests.push(path); return response({ boats: boatRequests.length === 1 ? [makeBoat('cancelled', 0, 'cancelled'), makeBoat('next-boat', 1), makeBoat('later-boat', 2)] : [makeBoat('past-boat', -1)] }); } });
await boatWindow.rpBoats.mount(boatView.root);
assert.match(boatView.root.innerHTML, /data-boats-period="upcoming" aria-pressed="true"/);
assert.match(boatView.root.innerHTML, /<h2>next-boat<\/h2>/);
boatView.events.change({ target: { matches: () => true, value: '2' } });
assert.match(boatView.root.innerHTML, /<h2>later-boat<\/h2>/); assert.equal(boatRequests.length, 1);
boatView.events.click({ target: { closest: () => ({ dataset: { boatsPeriod: 'past' } }) } });
await settle();
assert.match(boatView.root.innerHTML, /data-boats-period="past" aria-pressed="true"/);
assert.match(boatView.root.innerHTML, /<h2>past-boat<\/h2>/);
assert.match(boatRequests[1], new RegExp('to=' + date(-1) + '$'));
console.log('通過：公告搜尋、獨立歷史分頁與正確開啟公告；船次切換期間與選擇。');

// 月曆：可操作且已回答的狀態由選取按鈕表示；未填及唯讀仍顯示文字狀態。
async function calendarSheet(answer, canEdit) {
  const calendarWindow = {};
  const view = { innerHTML: '' };
  const dialog = { innerHTML: '', open: false, addEventListener() {}, showModal() { this.open = true; } };
  const root = { children: [view, dialog], addEventListener() {} };
  const day = date(1);
  const entry = { key: 'practice:test', date: day, endDate: day, source: 'practice', status: 'open', allDay: true, title: 'practice', canEdit,
    intention: { response: answer, state: canEdit ? 'open' : 'expired', note: '', closes_at: '2027-01-02T04:00:00Z' } };
  run('calendar/component.js', { document: { querySelectorAll: () => [], addEventListener() {} }, window: calendarWindow,
    rpLiveRate: { ensure() {}, markup: () => '' }, calendarLinks: () => '', fetch: async () => response({ member: { active: true, linked: true }, entries: [entry] }) });
  await calendarWindow.rpCalendar.mount(root, { date: day });
  return dialog.innerHTML;
}
const answeredSheet = await calendarSheet('yes', true);
assert.match(answeredSheet, /data-calendar-response="yes"[^>]*aria-pressed="true"/);
assert.doesNotMatch(answeredSheet, /class="training-chip"/);
assert.match(await calendarSheet(null, true), /class="training-chip" data-response="none"/);
const closedSheet = await calendarSheet('yes', false);
assert.match(closedSheet, /class="training-chip" data-response="yes"/);
assert.doesNotMatch(closedSheet, /data-calendar-response=/);
console.log('通過：月曆意願可編輯、未填及唯讀三種狀態。');

// 我的賽事：待補件優先、送件狀態分組且已送件可獨立翻頁，編輯區永遠可用。
const raceView = rootView('race-group');
raceView.root.dataset = { view: 'races' };
const raceRows = [{ race_name: 'ready-race', missing: [], submitted: false }, { race_name: 'missing-race', missing: ['required-file'], submitted: false },
  ...Array.from({ length: 12 }, (_, i) => ({ race_name: 'submitted-race-' + i, missing: [], submitted: true }))];
run('members/client.js', { document: { querySelector: sel => sel === '#member-app' ? raceView.root : flash() }, location: { href: 'http://localhost/race-entry', pathname: '/race-entry', search: '' },
  takeLineResult: () => null, safeReturnPath: x => x, FormData, raceCollects: { national_id: true, address: true, id_front: true, id_back: true }, nationalityCodes: ['TW'], nationalityName: x => x,
  fetch: async path => response(path === '/api/session' ? { account: { memberId: 'synthetic', role: 'member' } } : path === '/api/me/races' ? { races: raceRows } : { member: { serial_no: 1, nickname: 'Synthetic', race_data: { pending: [] } } }) });
await settle();
assert.match(raceView.root.innerHTML, /data-race-group="pending" data-page="1" open>/);
assert.match(raceView.root.innerHTML, /data-race-group="submitted" data-page="1">/);
assert.ok(raceView.root.innerHTML.indexOf('missing-race') < raceView.root.innerHTML.indexOf('ready-race'));
assert.match(raceView.root.innerHTML, /required-file/);
assert.match(raceView.root.innerHTML, /data-part="files"[^>]*open/);
assert.doesNotMatch(raceView.root.innerHTML, /submitted-race-10/);
const pageTarget = () => ({ innerHTML: '' });
const raceContent = pageTarget();
const raceGroup = { dataset: { raceGroup: 'submitted', page: '1' }, querySelector: sel => sel === 'summary' ? { focus() {} } : raceContent, scrollIntoView() {} };
await raceView.events.click({ target: { closest: sel => sel === '[data-race-page]' ? { dataset: { racePage: '2' }, closest: () => raceGroup } : null } });
assert.match(raceContent.innerHTML, /submitted-race-10/); assert.match(raceContent.innerHTML, /submitted-race-11/);
assert.doesNotMatch(raceContent.innerHTML, /missing-race/);

// 本人出席紀錄：期間內完整統計不受分頁影響。
const historyView = rootView('history');
const historyRows = Array.from({ length: 12 }, (_, i) => ({ practice_date: '2027-01-' + String(12 - i).padStart(2, '0'), season_name: 'season', venue: 'venue-' + i, confirmed: true, status: 'present', expected: true }));
const historyData = { stats: { season_rate: {}, expected_rate: {}, present: 12, expected: 12, no_show: 0, excused: 0 }, days: { pending: 0 }, history: historyRows, seasons: [{ id: 'synthetic', name: 'season' }], period: { season_ids: ['synthetic'] }, is_default: true, linked: true };
const attendanceWindow = {};
vm.runInNewContext(browserI18n() + readFileSync(new URL('../modules/training/stats-view.js', import.meta.url), 'utf8') + readFileSync(new URL('../modules/training/stats-client.js', import.meta.url), 'utf8'), {
  document: { querySelectorAll: () => [] }, window: attendanceWindow, URLSearchParams, fetch: async () => response(historyData), rpLiveRate: { markup: () => '', mark() {}, seed() {} } });
await attendanceWindow.rpAttendance.mount(historyView.root);
assert.equal((historyView.root.innerHTML.match(/venue-/g) || []).length, 10);
const historyContent = pageTarget(), historySection = { querySelector: s => s === 'h2' ? { focus() {} } : historyContent, scrollIntoView() {} };
historyView.events.click({ target: { closest: () => ({ dataset: { historyPage: '2' }, closest: () => historySection }) } });
assert.equal((historyContent.innerHTML.match(/venue-/g) || []).length, 2);
assert.match(historyContent.innerHTML, /venue-10/);
assert.match(historyContent.innerHTML, /venue-11/);

// 划船路線：一天有多趟，跨頁仍能辨別開始時間，公里數與上傳區不受影響。
const routeView = rootView('route-history');
const routeRows = Array.from({ length: 12 }, (_, i) => ({ id: 'route-' + i, date: '2027-01-02', label: 'same-boat', started_at: new Date(Date.UTC(2027, 0, 2, i)).toISOString(), distance_m: 1000, duration_s: 1000 }));
run('routes/client.js', { document: { querySelector: () => routeView.root }, location: { href: 'http://localhost/routes' },
  fetch: async () => response({ season: null, own: { total_m: 12000 }, total: { distance_m: 12000 }, routes: routeRows }) });
await settle();
assert.equal((routeView.root.innerHTML.match(/class="routes-row"/g) || []).length, 10);
assert.match(routeView.root.innerHTML, /same-boat 08:00/);
assert.match(routeView.root.innerHTML, /data-file/);
const routeContent = pageTarget(), routeSection = { querySelector: s => s === 'h2' ? { focus() {} } : routeContent, scrollIntoView() {} };
routeView.events.click({ target: { closest: () => ({ dataset: { routePage: '2' }, closest: () => routeSection }) } });
assert.equal((routeContent.innerHTML.match(/class="routes-row"/g) || []).length, 2);
assert.match(routeContent.innerHTML, /id=route-10/); assert.match(routeContent.innerHTML, /same-boat 18:00/);
console.log('通過：我的賽事缺件優先及分組分頁、本人出席紀錄及划船路線分頁。');
