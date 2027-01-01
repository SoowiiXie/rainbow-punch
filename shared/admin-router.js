async function refresh() {
  // 隊員沒有後台功能，改到隊員首頁（含修改初始密碼）。
  if (session.account.role === 'member') { location.replace('/home'); return; }
  if (session.tab !== 'password' && !adminTabs(session.account).some(([key]) => key === session.tab)) session.tab = 'home';
  showShell();
  if (session.account.mustChange || session.tab === 'password') return showPassword();
  const panel = document.querySelector('#panel');
  const render = {
    home: showStaffHome, notices: showNotices, training: showTraining, activities: showActivities, dispatch: showDispatch, river: showCameras, export: showExport,
    schedule: () => showSchedule(), accounts: showAccounts, audit: showAudit, feedback: showFeedback, races: showRaces, fees: showFees, members: showMembers, 'member-list': showMemberList,
  }[session.tab];
  try { await render(); }
  catch (error) { if (panel.isConnected) throw error; }
}

async function handleError(error, target) {
  if (error.status === 401 && session.account) showLogin();
  message(error instanceof ApiError ? error.message : t('admin.cant_connect_try_again_later'), true, target);
}

// 編輯、取消與名單返回時讓使用者回到原本的資料列，不必從頭找。
const adminFormFoldPrefix = { camera: 'camera:', notice: 'notice:', race: 'race:', 'edit-account': 'account:', reset: 'account:', 'account-member': 'account:', 'member-create': 'member:', 'member-profile': 'member:', 'race-entry-group': 'race-entry:' };
function restoreAdminFold(key) {
  if (!key) return false;
  const item = [...document.querySelectorAll('[data-admin-fold]')].find(row => row.dataset.adminFold === key);
  if (!item?.getClientRects().length) return false;
  item.querySelector('summary')?.focus({ preventScroll: true });
  item.scrollIntoView({ block: 'nearest' });
  return true;
}

app.addEventListener('submit', async event => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.closest('[data-dispatch-root]')) return;
  event.preventDefault();
  if (form.matches('[data-attendance-period]')) {
    try { await attendanceStatsPeriod(form); } catch (error) { await handleError(error); }
    return;
  }
  const button = event.submitter;
  if (button) button.disabled = true;
  const feedback = statusIn(form);
  message('', false, feedback);
  const data = Object.fromEntries(new FormData(form));
  const id = form.dataset.id;
  try {
    const handlers = {
      'setup': authAdminSubmit,
      'login': authAdminSubmit,
      'password': authAdminSubmit,
      'account': authAdminSubmit,
      'edit-account': authAdminSubmit,
      'reset': authAdminSubmit,
      'account-member': authAdminSubmit,
      'registration-link': authAdminSubmit,
      'schedule': scheduleAdminSubmit,
      'marquee': staffTickerSubmit,
      'audit-filter': auditAdminSubmit,
      'notice': noticesAdminSubmit,
      'fee-item': feesAdminSubmit,
      'fee-method': feesAdminSubmit,
      'fee-add': feesAdminSubmit,
      'fee-finance': feesAdminSubmit,
      'fee-amount': feesAdminSubmit,
      'fee-season': feesAdminSubmit,
      'translation': translationAdminSubmit,
      'race': racesAdminSubmit,
      'race-entry': racesAdminSubmit,
      'race-entry-group': racesAdminSubmit,
      'race-link': racesAdminSubmit,
      'race-officers': racesAdminSubmit,
      'member-create': membersAdminSubmit,
      'member-import': membersAdminSubmit,
      'member-profile': membersAdminSubmit,
      'member-tag': memberTagAdminSubmit,
      'category': categoryAdminSubmit,
      'activity': activitiesAdminSubmit,
      'activity-fees': activitiesAdminSubmit,
      'activity-charges': activitiesAdminSubmit,
      'activity-items': activitiesAdminSubmit,
      'training-season': trainingAdminSubmit,
      'training-plan': trainingAdminSubmit,
      'training-create': trainingAdminSubmit,
      'training-change': trainingAdminSubmit,
      'training-intention': trainingAdminSubmit,
      'training-exception': trainingAdminSubmit,
      'attendance-edit': attendanceAdminSubmit,
      'camera': riverAdminSubmit
    };
    if (Object.hasOwn(handlers, form.dataset.form)) await handlers[form.dataset.form](form, data, id, feedback);
    const prefix = adminFormFoldPrefix[form.dataset.form];
    if (id && prefix && !form.isConnected) restoreAdminFold(prefix + id);
  } catch (error) {
    await handleError(error, feedback);
  } finally {
    if (button) button.disabled = false;
  }
});

app.addEventListener('toggle', event => {
  const item = event.target;
  if (item.isConnected && item.dataset?.adminFold) adminFoldState.set(item.dataset.adminFold, item.open);
}, true);

app.addEventListener('input', event => {
  trainingAdminInput(event.target);
  attendanceAdminInput(event.target);
  attendanceStatsInput(event.target);
  activityAdminInput(event.target);
  memberTagAdminInput(event.target);
  if (event.target.id === 'fee-entry-query') {feeState.query=event.target.value;filterFeeEntries();}
  if (event.target.id === 'fee-member-query') {
    syncFeeSelection();
    document.querySelector('#fee-member-picker').innerHTML=feeCandidateRows(event.target.value);
  }
  if (event.target.id === 'race-member-query') {
    for (const input of document.querySelectorAll('input[name="member_ids"]')) {
      const member = session.raceMembers.find(item => item.id === input.value);
      if (member) member.enrolled = input.checked;
    }
    const picker = document.querySelector('#race-member-picker');
    if (picker) picker.innerHTML = raceMemberPicker(event.target.value);
  }
  if (event.target.id === 'race-entry-query') {
    raceRosterView.query = event.target.value;
    filterRaceRoster();
  }
  if (event.target.id === 'account-query') {
    session.accountQuery = event.target.value;
    session.accountPage = session.accountInactivePage = 1;
    renderAccounts();
  }
  if (event.target.id === 'member-list-query') {
    session.memberListQuery = event.target.value;
    session.memberListPage = 1;
    renderMemberListResults();
  }
});

app.addEventListener('change', async event => {
  trainingAdminChange(event.target);
  attendanceAdminChange(event.target);
  attendanceStatsChange(event.target).catch(handleError);
  void activityAdminChange(event.target);
  if(event.target.id==='fee-entry-filter'){feeState.filter=event.target.value;filterFeeEntries();return;}
  if(event.target.id==='fee-method-filter'){feeState.methodFilter=event.target.value;filterFeeEntries();return;}
  if(event.target.id==='fee-sort'){feeState.sort=event.target.value;filterFeeEntries();return;}
  const finance=event.target.closest?.('form[data-form="fee-finance"]');
  if(finance && event.target.name==='method_id'){
    const bank=event.target.value==='bank_transfer',other=event.target.value==='other';
    finance.querySelector('[data-fee-bank]').hidden=!bank;finance.elements.bank_last5.required=bank;finance.elements.bank_last5.disabled=!bank;
    finance.querySelector('[data-fee-other]').hidden=!other;finance.elements.note.disabled=!other;return;
  }
  if (event.target.matches?.('[data-submission]')) updateRaceSelectedCount();
  if (event.target.id === 'race-entry-filter') {
    raceRosterView.filter = event.target.value;
    filterRaceRoster();
    return;
  }
  if (event.target.id === 'member-list-status') {
    session.memberListStatus = event.target.value;
    session.memberListPage = 1;
    renderMemberListResults();
    return;
  }
  if (event.target.id === 'member-list-tag') {
    session.memberListTag = event.target.value;
    session.memberListPage = 1;
    renderMemberListResults();
    return;
  }
  if (event.target.name === 'role') {
    // 功能權限只適用一般幹部；超級管理員固定全部，隊員沒有。
    event.target.form.querySelector('[data-permissions]').hidden = event.target.value !== 'admin';
    return;
  }
  const form = event.target.closest?.('form[data-form]');
  if (!form || form.dataset.busy) return;
  if (form.dataset.form === 'race-entry-group') { form.requestSubmit(); return; }
  const entryId = form.dataset.id;
  if (form.dataset.form === 'race-attachment-upload' && event.target.name === 'file' &&
      event.target.files?.length) {
    form.dataset.busy = '1';
    const formData = new FormData(form);
    const controls = [...form.querySelectorAll('input, select')];
    controls.forEach(control => { control.disabled = true; });
    setRaceEntryStatus(entryId, 'attachment', t('admin.uploading_race_photo'), 'neutral');
    try {
      await apiForm('/admin/races/' + session.raceEntryRaceId + '/entries/' + entryId + '/attachments',
        formData);
      await showRaceEntries();
      setRaceEntryStatus(entryId, 'attachment', t('admin.race_photo_uploaded'));
    } catch (error) {
      if (error.status === 401) showLogin();
      else {
        setRaceEntryStatus(entryId, 'attachment',
          error instanceof ApiError ? error.message : t('admin.couldnt_upload_race_photo_try_again'), 'error');
        event.target.value = '';
      }
    } finally {
      if (form.isConnected) {
        controls.forEach(control => { control.disabled = false; });
        delete form.dataset.busy;
      }
    }
    return;
  }

});

window.addEventListener('popstate', async () => {
  if (!session.account) return;
  stashDispatchImport(document.querySelector('[data-dispatch-root]'));
  message();
  session.tab = initialAdminTab();
  if (session.tab === 'dispatch') dispatch.tab = initialDispatchView().tab;
  const place = readAdminHistory()?.place;
  try { await restoreAdminPlace(place); saveAdminHistory({ y: place?.y ?? 0 }); }
  catch (error) { await handleError(error); }
});

app.addEventListener('click', async event => {
  const link = event.target.closest('a[data-admin-tab]');
  if (link && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    try { await changeAdminTab(link.dataset.adminTab); }
    catch (error) { await handleError(error); }
    return;
  }
  const lineContact = event.target.closest('a[data-member-contact-line]');
  if (lineContact) {
    // 保留原生連結的預設行為，讓手機瀏覽器直接交給 LINE。
    try { await copyMemberLineContact(lineContact.dataset.id); }
    catch (error) { await handleError(error); }
    return;
  }
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  const before = beginAdminChildNavigation(action);
  if (adminReturnViaHistory(action, before)) return;
  const form = button.closest('form[data-form]');
  const cancelPrefix = action.startsWith('clear-') && form ? adminFormFoldPrefix[form.dataset.form] : null;
  const returnKey = action === 'back-races' ? 'race:' + session.raceEntryRaceId : cancelPrefix && form.dataset.id ? cancelPrefix + form.dataset.id : null;
  message();
  button.disabled = true;
  try {
    const handlers = {
      'logout': authAdminClick,
      'edit-account': authAdminClick,
      'reset': authAdminClick,
      'account-page': authAdminClick,
      'registration-link-copy': authAdminClick,
      'registration-link-revoke': authAdminClick,
      'account-member': authAdminClick,
      'account-member-unlink': authAdminClick,
      'account-line-unlink': authAdminClick,
      'clear-account': authAdminClick,
      'line-unlink': authAdminClick,
      'notice-page': noticesAdminClick,
      'edit-notice': noticesAdminClick,
      'clear-notice': noticesAdminClick,
      'delete-notice': noticesAdminClick,
      'fee-registration': feesAdminClick,
      'fee-share': feesAdminClick,
      'fee-edit': feesAdminClick,
      'fee-clear': feesAdminClick,
      'fee-method-edit': feesAdminClick,
      'fee-method-clear': feesAdminClick,
      'fee-item-page': feesAdminClick,
      'fee-entry-page': feesAdminClick,
      'fee-history-page': feesAdminClick,
      'fee-roster': feesAdminClick,
      'fee-back': feesAdminClick,
      'fee-filter': feesAdminClick,
      'fee-select-all': feesAdminClick,
      'fee-select-none': feesAdminClick,
      'fee-payment-revoke': feesAdminClick,
      'fee-member-remove': feesAdminClick,
      'fee-reviewed': feesAdminClick,
      'translation-generate': translationAdminClick,
      'translation-regenerate': translationAdminClick,
      'translation-remove': translationAdminClick,
      'edit-race': racesAdminClick,
      'clear-race': racesAdminClick,
      'seed-race-demo': racesAdminClick,
      'race-entries': racesAdminClick,
      'back-races': racesAdminClick,
      'copy-race-link': racesAdminClick,
      'remove-race-entry': racesAdminClick,
      'select-unsubmitted': racesAdminClick,
      'clear-race-selection': racesAdminClick,
      'race-roster-page': racesAdminClick,
      'mark-submitted': racesAdminClick,
      'unmark-submitted': racesAdminClick,
      'delete-race-attachment': racesAdminClick,
      'revoke-race-link': racesAdminClick,
      'member-race-link': membersAdminClick,
      'delete-member-attachment': membersAdminClick,
      'new-member': membersAdminClick,
      'edit-member': membersAdminClick,
      'member-line-unbind': membersAdminClick,
      'member-claim': membersAdminClick,
      'member-claim-revoke': membersAdminClick,
      'member-line-copy': membersAdminClick,
      'clear-member': membersAdminClick,
      'edit-member-profile': membersAdminClick,
      'view-member-profile': membersAdminClick,
      'clear-member-profile': membersAdminClick,
      'member-list-page': membersAdminClick,
      'member-tags-open': memberTagAdminClick,
      'member-tags-back': memberTagAdminClick,
      'member-tag-pick': memberTagAdminClick,
      'member-tag-toggle': memberTagAdminClick,
      'member-tag-edit': memberTagAdminClick,
      'member-tag-archive': memberTagAdminClick,
      'member-tag-restore': memberTagAdminClick,
      'activity-open': activitiesAdminClick,
      'activity-roster-page': activitiesAdminClick,
      'activity-back': activitiesAdminClick,
      'activity-status': activitiesAdminClick,
      'activity-delete': activitiesAdminClick,
      'activity-cover-delete': activitiesAdminClick,
      'activity-fee-add': activitiesAdminClick,
      'activity-fee-remove': activitiesAdminClick,
      'activity-join': activitiesAdminClick,
      'activity-decline': activitiesAdminClick,
      'order-item-add': activitiesAdminClick,
      'order-item-remove': activitiesAdminClick,
      'order-size-add': activitiesAdminClick,
      'order-size-remove': activitiesAdminClick,
      'order-everyone': activitiesAdminClick,
      'order-open': activitiesAdminClick,
      'order-close': activitiesAdminClick,
      'order-save': activitiesAdminClick,
      'order-decline': activitiesAdminClick,
      'training-open': trainingAdminClick,
      'training-back': trainingAdminClick,
      'training-status': trainingAdminClick,
      'training-season-delete': trainingAdminClick,
      'training-day-page': trainingAdminClick,
      'training-member-page': trainingAdminClick,
      'training-pick': trainingAdminClick,
      'training-day': trainingAdminClick,
      'training-day-back': trainingAdminClick,
      'training-day-delete': trainingAdminClick,
      'training-edit': trainingAdminClick,
      'training-exception-revoke': trainingAdminClick,
      'attendance-open': attendanceAdminClick,
      'attendance-page': attendanceAdminClick,
      'attendance-stats-page': attendanceStatsClick,
      'attendance-stats-open': attendanceStatsClick,
      'attendance-stats-member': attendanceStatsClick,
      'attendance-stats-back': attendanceStatsClick,
      'attendance-back': attendanceAdminClick,
      'attendance-reload': attendanceAdminClick,
      'attendance-mark': attendanceAdminClick,
      'attendance-remove': attendanceAdminClick,
      'attendance-add': attendanceAdminClick,
      'attendance-edit': attendanceAdminClick,
      'attendance-finalize': attendanceAdminClick,
      'clear-camera': riverAdminClick,
      'audit-page': auditAdminClick,
      'audit-reset': auditAdminClick,
      'feedback-filter': feedbackAdminClick,
      'feedback-page': feedbackAdminClick,
      'feedback-handle': feedbackAdminClick
    };
    if (Object.hasOwn(handlers, action)) await handlers[action](action, id, button);
    // 換到另一層畫面時從最上面看起，不停在前一頁的捲動位置。
    if (!restoreAdminFold(returnKey) && ['member-tags-open', 'member-tags-back', 'fee-roster', 'fee-back', 'training-open', 'training-back', 'training-day', 'training-day-back', 'attendance-open', 'attendance-back', 'attendance-stats-open', 'attendance-stats-back', 'activity-open', 'activity-back', 'race-entries', 'back-races'].includes(action)) globalThis.scrollTo?.(0, 0);
    finishAdminChildNavigation(action, before);
  } catch (error) {
    await handleError(error);
  } finally {
    button.disabled = false;
  }
});

(async () => {
  lineResultCode = takeLineResult();
  try {
    session.account = (await api('/session')).account;
    await openAdminPlace();
  } catch (error) {
    showLogin();
    if (error.status !== 401) await handleError(error);
  }
  if (lineResultCode) message(...lineMessages[lineResultCode]);
})();

