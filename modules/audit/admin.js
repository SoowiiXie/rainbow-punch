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

async function showAudit(before) {
  const panel = document.querySelector('#panel');
  const page = await api('/admin/audit' + (before ? '?before=' + encodeURIComponent(before) : ''));
  if (!panel.isConnected) return;
  const { names } = page;
  const row = log => {
    const target = auditTarget(log, names), summary = auditSummary(log, names);
    return `<li><strong>${esc(events[log.action] ?? t('audit.other_action'))}</strong>${target ? ` <span>${esc(target)}</span>` : ''}
${summary ? `<p>${esc(summary)}</p>` : ''}<p class="audit-by">${esc(log.actor === 'system' ? t('audit.system') : names[log.actor] ?? log.actor)} · <time datetime="${esc(log.occurred_at)}">${esc(logDate.format(new Date(log.occurred_at)))}</time></p>
<details class="audit-raw"><summary>${t('audit.raw_entry')}</summary><p>${[log.action, log.actor, log.target, log.detail].filter(Boolean).map(esc).join('<br>')}</p></details></li>`;
  };
  panel.innerHTML = `<section class="admin-card">
${page.entries.length ? `<ul class="admin-list">${page.entries.map(row).join('')}</ul>` : '<p>' + t('audit.no_activity_recorded_yet') + '</p>'}
<div class="admin-actions">${before ? '<button class="subtle" type="button" data-action="audit-page">' + t('audit.back_latest') + '</button>' : ''}
${page.next ? `<button type="button" data-action="audit-page" data-id="${page.next}">${t('audit.older_entries')}</button>` : ''}</div></section>`;
}

