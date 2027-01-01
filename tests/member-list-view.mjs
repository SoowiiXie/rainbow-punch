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
