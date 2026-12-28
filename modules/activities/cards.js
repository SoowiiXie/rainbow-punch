// 活動卡片：活動頁與隊員首頁共用同一份，日期、狀態與無封面的預設版面都在這裡改。
window.rpActivityCards = window.rpActivityCards ?? (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const dateLabel = i18nDate;
  const when = item => item.collect ? item.registration_closes_at ? t('activities.order_closes_at', { at: i18nMoment(item.registration_closes_at) }) : '' : !item.start_date ? t('activities.date_announced') : dateLabel(item.start_date) + (item.start_time ? ' ' + item.start_time : '') +
    (item.end_date && item.end_date !== item.start_date ? ' – ' + dateLabel(item.end_date) + (item.end_time ? ' ' + item.end_time : '') : item.end_time ? '–' + item.end_time : '');
  const tag = (text, response) => response ? `<span class="training-chip" data-response="${response}">${text}</span>` : `<span class="admin-tag">${text}</span>`;
  const orderStatus = item => item.state === 'cancelled' ? tag(t('common.cancelled'), 'no') : item.my_status === 'joined' ? tag(t('activities.order_signed_up'), 'yes')
    : { open: tag(t('activities.order_open'), 'maybe'), not_open: tag(t('activities.order_not_open_yet')), closed: tag(t('activities.order_closed')) }[item.state];
  const status = item => item.collect ? orderStatus(item) : item.state === 'cancelled' ? tag(t('common.cancelled'), 'no') : item.my_status === 'joined' ? tag(t('common.registered'), 'yes') : item.my_status === 'declined' ? tag(t('common.not_going'), 'none')
    : { open: tag(t('activities.open'), 'maybe'), not_open: tag(t('activities.not_open_yet')), closed: tag(t('activities.closed')) }[item.state];
  // 沒有封面時以日期與類型排版，不顯示破圖。
  const cover = item => item.cover_url ? `<img class="activity-cover" src="${esc(item.cover_url)}" alt="" loading="lazy">`
    : `<div class="activity-cover activity-cover-empty" data-kind="${item.collect ?? item.kind}" aria-hidden="true"><span>${item.start_date ? dateLabel(item.start_date) : esc(item.collect ? t('activities.order_type') : item.category ?? t('common.activity'))}</span></div>`;
  // 費用文字；沒有設定收費方式時不顯示，避免誤以為免費。
  const money = amount => 'NT$ ' + amount.toLocaleString('en-US');
  const fee = item => {
    if (!item.fee) return '';
    if (item.fee.mode !== 'priced') return { free: t('activities.free'), pending: t('activities.fee_decided') }[item.fee.mode];
    const amounts = (item.collect ? item.fee.items : item.fee.options).map(option => option.amount);
    if (!amounts.length) return '';
    const lowest = money(Math.min(...amounts));
    return amounts.some(amount => amount !== amounts[0]) ? t('activities.from_amount', { amount: lowest }) : lowest;
  };
  const tags = item => `<p class="activity-tags">${status(item)}${item.collect ? tag(t('activities.order_type')) : ''}${item.kind === 'race' ? tag(t('common.race')) : ''}${item.category ? tag(esc(item.category)) : ''}${fee(item) ? tag(fee(item)) : ''}</p>`;
  const card = item => `<li><a class="activity-card" href="/activities?id=${item.id}">${cover(item)}<div><h3>${esc(window.rpTranslation.title(item))}</h3>${window.rpTranslation.tag(item)}<p>${when(item)}${item.venue ? '<br>' + esc(practiceVenueLabel(item.venue)) : ''}</p><p class="activity-tags">${status(item)}${fee(item) ? `<span class="activity-fee">${fee(item)}</span>` : ''}</p></div></a></li>`;
  return { when, tag, status, cover, tags, card, money };
})();
