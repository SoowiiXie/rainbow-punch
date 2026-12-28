// 後台目前打開的子畫面（哪一天的點名、哪一份名單、哪一場排船），給 shared/places.js 記住。表單填到一半的內容不記。
function adminPlace() {
  const view = {
    training: () => ({ attendance: trainingState.attendance, stats: trainingState.stats, day: trainingState.day?.day.id, season: trainingState.season?.season.id, list: trainingState.list }),
    activities: () => ({ activity: activityState.detail?.activity.id }),
    fees: () => ({ fee: feeState.current }),
    races: () => ({ race: session.raceEntryRaceId }),
    'member-list': () => ({ query: session.memberListQuery, status: session.memberListStatus, page: session.memberListPage, tag: session.memberListTag, tagging: memberTagState.open, tagId: memberTagState.id }),
    dispatch: () => ({ board: dispatch.board?.practiceId }),
  }[session.tab];
  return session.account ? { who: session.account.username, view: view?.() ?? null } : {};
}
// 先放回狀態，由各功能自己重新載入最新資料；那一筆已經不在或沒有權限時，留在該功能的第一層。
async function openAdminPlace() {
  const place = window.rpPlaces?.restored;
  if (place) window.rpPlaces.restored = null;
  if (!place || place.who !== session.account.username || session.account.mustChange || session.tab !== 'home' && !adminTabs(session.account).some(([key]) => key === session.tab)) return refresh();
  const view = place.view ?? {}, { tab } = session;
  if (tab === 'training') Object.assign(trainingState, { attendance: view.attendance ?? null, stats: Boolean(view.stats), day: view.day ? { day: { id: view.day } } : null, season: view.season ? { season: { id: view.season } } : null, list: Boolean(view.list) });
  if (tab === 'activities' && view.activity) activityState.detail = { activity: { id: view.activity } };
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
  if (tab !== 'dispatch' || !dispatch.board?.conflicts?.length) window.rpPlaces.scroll(place.y); // 有船要選用哪一份時，留在最上面看說明
}
if (window.rpPlaces) window.rpPlaces.describe = adminPlace;
