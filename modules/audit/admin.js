const logDate = { format: value => i18nDateTime(value, 'medium') };

// 把明細換成一般句子。看不懂的格式不顯示，仍可在「原始紀錄」查到。
function auditSummary({ actor, detail }, names) {
  let data; try { data = JSON.parse(detail); } catch { return ''; }
  if (!data || typeof data !== 'object') return '';
  const answers = { yes: t('common.going'), no: t('common.not_going'), maybe: t('common.maybe') };
  const statuses = { joined: t('common.registered'), declined: t('common.not_going') };
  const orders = { joined: t('activities.order_signed_up'), declined: t('activities.order_withdrawn') };
  const attendance = { pending: t('training.confirm'), present: t('training.present'), no_show: t('training.no_show'), excused: t('training.excused'), not_expected: t('training.not_expected') };
  const money = amount => 'NT$ ' + Number(amount).toLocaleString('en-US');
  const move = (before, after) => before === after ? after : t('audit.before_after', { before, after });
  const some = (items, text) => items.slice(0, 6).map(text).join(punct.list) + (items.length > 6 ? t('audit.and_more', { count: items.length - 6 }) : '');
  const { days, changes, items, options, dates } = data;
  if (Array.isArray(days)) return some(days, day => i18nDate(day.date) + punct.colon + move(answers[day.before] ?? t('common.no_answer'), answers[day.after] ?? t('common.no_answer')));
  if (Array.isArray(changes)) return some(changes, change => {
    const person = names[change.member_id] ?? t('audit.name_not_found');
    if ('tagged' in change) return (change.tagged ? '＋' : '－') + person;
    if ([change.before, change.after].some(value => value && typeof value === 'object')) return person + punct.colon + move(attendance[change.before?.status] ?? t('audit.not_on_list'), attendance[change.after?.status] ?? t('audit.not_on_list'));
    const [labels, none] = 'items' in change ? [orders, t('audit.no_order')] : [statuses, t('fees.not_registered')];
    return person + punct.colon + move(labels[change.before] ?? none, labels[change.after] ?? none) + (change.items ? ' · ' + change.items : '');
  });
  if (Array.isArray(items)) return some(items, item => item.name + ' ' + money(item.amount) + (item.sizes?.length ? ' ' + item.sizes.join(' / ') : ''));
  if (Array.isArray(options)) return options.length ? some(options, option => option.name + ' ' + money(option.amount)) : { free: t('activities.free'), pending: t('activities.fee_decided') }[data.mode] ?? '';
  if (Array.isArray(dates)) return some(dates, i18nDate);
  if (Array.isArray(data.after)) return [{ super: t('common.super_admin') }[data.role], ...data.after.map(code => permissionLabels[code])].filter(Boolean).join(punct.list);
  if ('no_show' in data) return ['present', 'no_show', 'excused'].map(key => attendance[key] + ' ' + data[key]).join(punct.list);
  if ('previous' in data) return move(names[data.previous] ?? t('audit.name_not_found'), names[actor] ?? actor);
  if ('daily_rate' in data) return t('audit.season_fee', { rate: money(data.daily_rate), cap: money(data.season_cap) });
  if ('option' in data && 'count' in data) return data.option + ' ' + money(data.amount) + ' × ' + data.count;
  return '';
}

// 對象：有名稱就用名稱，日期照一般寫法；代碼查不到名稱代表已刪除，系統設定的代碼不顯示。
function auditTarget({ action, actor, target }, names) {
  if (names[target]) return names[target] === names[actor] ? '' : names[target];
  const [date, member] = target.split(':');
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return i18nDate(date) + (member ? ' ' + (names[member] ?? t('audit.name_not_found')) : '');
  if (/^[0-9a-f-]{36}$/.test(target)) return t('audit.name_not_found');
  return /^[a-z0-9_.:-]+$/i.test(target) && !action.startsWith('account.') ? '' : target;
}

const auditState = { filters: {}, cursors: [null], requestId: 0 };
function resetAuditView() { Object.assign(auditState, { filters: {}, cursors: [null], requestId: auditState.requestId + 1 }); }
const auditActorLabel = (actor, name) => actor === 'system' ? t('audit.system') : name ?? actor;
const auditCategoryLabels = () => ({
  accounts: t('common.accounts_permissions'), members: t('common.member_records'), notices: t('admin.notices'),
  activities: t('common.activity_management'), fees: t('admin.payments'), training: t('common.training_management'),
  dispatch: t('common.lineup_management'), races: t('common.race_management'), river: t('admin.cameras'),
  staff: t('common.staff_home'), schedule: t('common.automatic_notifications'), other: t('audit.other_action'),
});
function auditValues(filters, name) {
  return { include: filters[name] ? JSON.parse(filters[name]) : null, exclude: filters['exclude_' + name] ? JSON.parse(filters['exclude_' + name]) : [] };
}
const auditPickedText = (count,total) => count === total ? t('common.all') : count + ' / ' + total;
function auditMultiSelect(name,title,choices,filters) {
  const { include, exclude } = auditValues(filters,name);
  const checked = key => (include === null || include.includes(key)) && !exclude.includes(key);
  const count = choices.filter(([key])=>checked(key)).length;
  return `<details class="audit-multi-select" data-audit-multi="${name}"><summary><strong>${title}</strong><span data-audit-picked>${auditPickedText(count,choices.length)}</span></summary>
<div class="audit-multi-content"><div class="admin-actions"><button type="button" class="subtle" data-audit-select="all">${t('audit.select_all')}</button><button type="button" class="subtle" data-audit-select="clear">${t('audit.clear_selection')}</button></div>
<div class="audit-multi-choices">${choices.map(([key,label])=>`<label class="check"><input type="checkbox" name="${name}" value="${esc(key)}" ${checked(key) ? 'checked' : ''}>${esc(label)}</label>`).join('')}</div></div></details>`;
}
function bindAuditSelections(panel) {
  for (const group of panel.querySelectorAll('[data-audit-multi]')) {
    const boxes = [...group.querySelectorAll('input[type="checkbox"]')];
    const update = () => { group.querySelector('[data-audit-picked]').textContent = auditPickedText(boxes.filter(box=>box.checked).length,boxes.length); };
    group.addEventListener('change',update);
    group.addEventListener('click',event=>{
      const button = event.target.closest('[data-audit-select]');
      if (!button) return;
      for (const box of boxes) box.checked = button.dataset.auditSelect === 'all';
      update();
    });
  }
}
// 除了全選／全不選外，送包含或排除之中較短的一側，避免上百人時過長的 URL。
function auditSelectionParams(name, boxes) {
  const selected = boxes.filter(box=>box.checked).map(box=>box.value), unselected = boxes.filter(box=>!box.checked).map(box=>box.value);
  if (!unselected.length) return {};
  return selected.length <= unselected.length ? { [name]: JSON.stringify(selected) } : { ['exclude_' + name]: JSON.stringify(unselected) };
}
function auditFilterForm(actors, filters) {
  const labels = auditCategoryLabels(), self = session.account?.username;
  const actorOptions = actors.map(({actor,name}) => [actor,auditActorLabel(actor,name)]);
  // 自己置頂，同名職稱仍可區分，僅在同名時補帳號。
  const duplicates = new Map();
  for (const [,label] of actorOptions) duplicates.set(label,(duplicates.get(label) ?? 0)+1);
  const choices = actorOptions.map(([actor,label])=>[actor,(duplicates.get(label)>1 ? label + punct.open + actor + punct.close : label) + (actor===self ? ' ' + punct.open + t('audit.self') + punct.close : '')]);
  const {include,exclude} = auditValues(filters,'actors');
  for (const actor of [...(include ?? []),...exclude]) if (!choices.some(([key])=>key===actor)) choices.push([actor,actor]);
  choices.sort((a,b)=>Number(b[0]===self)-Number(a[0]===self) || a[1].localeCompare(b[1],i18nLanguage()));
  return `<form class="admin-form" data-form="audit-filter"><div class="audit-filter-grid">
  <label>${t('common.start_date')}<input type="date" name="from" value="${esc(filters.from)}"></label>
  <label>${t('common.end_date')}<input type="date" name="to" value="${esc(filters.to)}"></label>
  ${auditMultiSelect('actors',t('audit.actor'),choices,filters)}
  ${auditMultiSelect('categories',t('audit.category'),Object.entries(labels),filters)}</div>
  <div class="admin-actions audit-filter-actions"><button>${t('audit.filter')}</button><button type="button" class="subtle" data-action="audit-reset">${t('audit.reset_filter')}</button></div></form>`;
}

async function showAudit(filters = auditState.filters, cursors = auditState.cursors) {
  const panel = document.querySelector('#panel'), requestId = ++auditState.requestId;
  const params = new URLSearchParams({ limit: '10' });
  for (const [key,value] of Object.entries(filters)) if (value) params.set(key,value);
  const before = cursors.at(-1);
  if (before) params.set('before',before);
  const page = await api('/admin/audit?' + params);
  if (!panel.isConnected || requestId !== auditState.requestId) return;
  Object.assign(auditState,{filters,cursors});
  const { names } = page;
  const row = log => {
    const target = auditTarget(log, names), summary = auditSummary(log, names);
    return `<li><details class="admin-fold-row"><summary><strong>${esc(events[log.action] ?? t('audit.other_action'))}</strong>${target ? ` <span>${esc(target)}</span>` : ''}
<span class="admin-fold-meta">${esc(auditActorLabel(log.actor,names[log.actor]))} · <time datetime="${esc(log.occurred_at)}">${esc(logDate.format(new Date(log.occurred_at)))}</time></span></summary>
<div class="admin-fold-body">${summary ? `<p>${esc(summary)}</p>` : ''}
<details class="audit-raw"><summary>${t('audit.raw_entry')}</summary><p>${[log.action, log.actor, log.target, log.detail].filter(Boolean).map(esc).join('<br>')}</p></details></div></details></li>`;
  };
  panel.innerHTML = `<section class="admin-card audit-filters">
${auditFilterForm(page.actors ?? [],filters)}</section>
<section class="admin-card audit-results">
${page.entries.length ? `<ul class="admin-list admin-fold-list">${page.entries.map(row).join('')}</ul>` : '<p>' + (Object.values(filters).some(Boolean) ? t('audit.no_matching_entries') : t('audit.no_activity_recorded_yet')) + '</p>'}
<div class="admin-actions audit-pager">
${cursors.length > 2 ? '<button class="subtle" type="button" data-action="audit-page" data-direction="latest">' + t('audit.back_latest') + '</button>' : ''}
${before ? '<button class="subtle" type="button" data-action="audit-page" data-direction="previous">' + t('common.previous') + '</button>' : ''}
${page.next || before ? `<span class="audit-page-number">${t('audit.page_number', {page: cursors.length})}</span>` : ''}
${page.next ? `<button type="button" data-action="audit-page" data-id="${page.next}">${t('common.next')}</button>` : ''}</div></section>`;
  bindAuditSelections(panel);
}
