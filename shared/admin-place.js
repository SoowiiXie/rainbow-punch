// 後台目前打開的子畫面（哪一天的點名、哪一份名單、哪一場排船），給 shared/places.js 記住。表單填到一半的內容不記。
function adminPlace() {
  const view = {
    training: () => ({ attendance: trainingState.attendance, stats: trainingState.stats, statsMember: attendanceStatsView.member, statsQuery: attendanceStatsView.query, statsPage: attendanceStatsView.page, dayPages: { ...trainingState.dayPages }, day: trainingState.day?.day.id, season: trainingState.season?.season.id, list: trainingState.list }),
    activities: () => ({ activity: activityState.detail?.activity.id }),
    fees: () => ({ fee: feeState.current }),
    races: () => ({ race: session.raceEntryRaceId }),
    'member-list': () => ({ query: session.memberListQuery, status: session.memberListStatus, page: session.memberListPage, tag: session.memberListTag, tagging: memberTagState.open, tagId: memberTagState.id }),
    dispatch: () => ({ board: dispatch.board?.practiceId }),
  }[session.tab];
  return session.account ? { who: session.account.username, view: view?.() ?? null } : {};
}
// 先放回狀態，由各功能自己重新載入最新資料；那一筆已經不在或沒有權限時，留在該功能的第一層。
async function restoreAdminPlace(place) {
  if (session.account.mustChange || session.tab !== 'home' && !adminTabs(session.account).some(([key]) => key === session.tab)) return refresh();
  if (place?.who !== session.account.username) place = null;
  const view = place?.view ?? {}, { tab } = session;
  if (tab === 'training') {
    resetTrainingView();
    Object.assign(attendanceStatsView, { member: view.statsMember ?? null, query: view.statsQuery ?? '', page: view.statsPage ?? 1, historyPage: 1 });
    Object.assign(trainingState, { dayPages: view.dayPages ?? {}, attendance: view.attendance ?? null, stats: Boolean(view.stats), day: view.day ? { day: { id: view.day } } : null, season: view.season ? { season: { id: view.season } } : null, list: Boolean(view.list) });
  }
  if (tab === 'activities') { resetActivityView(); if (view.activity) activityState.detail = { activity: { id: view.activity } }; }
  if (tab === 'fees') feeState.current = null;
  if (tab === 'races') { session.raceEntryRaceId = null; resetRaceRoster(); }
  if (tab === 'member-list') { Object.assign(session, { memberListQuery: view.query ?? '', memberListStatus: view.status ?? 'all', memberListPage: view.page ?? 1, memberListTag: view.tag ?? '' }); Object.assign(memberTagState, { open: Boolean(view.tagging), id: view.tagId ?? null }); }
  if (tab === 'dispatch') dispatch.resume = view.board ?? null;
  try {
    await refresh();
    if (tab === 'fees' && view.fee) await showFeeEntries(view.fee);
    if (tab === 'races' && session.races.some(race => race.id === view.race)) await showRaceEntries(view.race);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status === 401) throw error;
    resetTrainingView();
    resetActivityView();
    await refresh();
  }
  if (place && (tab !== 'dispatch' || !dispatch.board?.conflicts?.length)) {
    if (place.y > 0) window.rpPlaces?.scroll(place.y);
    else globalThis.scrollTo?.(0, 0);
  } // 有船要選用哪一份時，留在最上面看說明
}
async function openAdminPlace() {
  const place = window.rpPlaces?.restored;
  if (place) window.rpPlaces.restored = null;
  const saved = readAdminHistory();
  const target = place ?? saved?.place;
  await restoreAdminPlace(target);
  saveAdminHistory({ y: target?.y ?? 0 });
}

// 功能內頁仍以原本的 API 重畫，只用瀏覽器歷史記住畫面識別及位置，不保存表單內容。
// 只有進入／返回一層畫面才增加或消耗歷史；篩選、分頁、開合與儲存不增加歷史。
const adminChildActions = {
  'training-open': 'training-back', 'training-day': 'training-day-back',
  'attendance-open': 'attendance-back', 'attendance-stats-open': 'attendance-stats-back', 'attendance-stats-member': 'attendance-stats-back',
  'activity-open': 'activity-back', 'fee-roster': 'fee-back', 'race-entries': 'back-races', 'member-tags-open': 'member-tags-back',
};
const adminParentActions = new Set(Object.values(adminChildActions));
function adminViewKey(place) {
  const v = place.view ?? {};
  const key = {
    training: () => v.stats ? ['stats', v.statsMember ?? null] : v.attendance ? ['attendance', v.attendance] : v.day ? ['day', v.day] : v.season ? ['season', v.season] : ['list'],
    activities: () => v.activity ?? null, fees: () => v.fee ?? null, races: () => v.race ?? null,
    'member-list': () => Boolean(v.tagging),
  }[place.tab];
  return JSON.stringify([place.tab, key?.() ?? null]);
}
function readAdminHistory() {
  const saved = history.state?.rpAdmin;
  return saved && session.account && saved.place?.who === session.account.username && saved.place.tab === session.tab ? saved : null;
}
function saveAdminHistory({ push = false, backAction = null, y = Math.round(globalThis.scrollY || 0) } = {}) {
  if (!session.account || session.account.role === 'member') return;
  const place = { ...adminPlace(), tab: session.tab, y };
  const previous = readAdminHistory();
  const key = adminViewKey(place);
  const saved = { place, key, backAction: push ? backAction : previous?.key === key ? previous.backAction : null };
  const state = { ...history.state, rpAdmin: saved };
  if (push) history.pushState(state, '', adminLocation(session.tab));
  else history.replaceState(state, '', location.href);
}
function beginAdminChildNavigation(action) {
  if (!Object.hasOwn(adminChildActions, action) && !adminParentActions.has(action)) return null;
  saveAdminHistory();
  return readAdminHistory();
}
function adminReturnViaHistory(action, before) {
  if (adminParentActions.has(action) && before?.backAction === action) {
    history.back();
    return true;
  }
  return false;
}
function finishAdminChildNavigation(action, before) {
  if (!before || !session.account || before.place.tab !== session.tab || before.place.who !== session.account.username) return;
  const key = adminViewKey({ ...adminPlace(), tab: session.tab });
  if (key !== before.key && Object.hasOwn(adminChildActions, action)) saveAdminHistory({ push: true, backAction: adminChildActions[action] });
  else saveAdminHistory();
}
if (window.rpPlaces) window.rpPlaces.describe = adminPlace;
