// 活動卡片：活動頁與隊員首頁共用同一份，日期、狀態與無封面的預設版面都在這裡改。
window.rpActivityCards = window.rpActivityCards ?? (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const dateLabel = date => Number(date.slice(5, 7)) + '/' + Number(date.slice(8)) + '（' + '日一二三四五六'[new Date(date).getUTCDay()] + '）';
  const when = item => !item.start_date ? '日期待公布' : dateLabel(item.start_date) + (item.start_time ? ' ' + item.start_time : '') +
    (item.end_date && item.end_date !== item.start_date ? ' – ' + dateLabel(item.end_date) + (item.end_time ? ' ' + item.end_time : '') : item.end_time ? '–' + item.end_time : '');
  const tag = (text, response) => response ? `<span class="training-chip" data-response="${response}">${text}</span>` : `<span class="admin-tag">${text}</span>`;
  const status = item => item.state === 'cancelled' ? tag('已取消', 'no') : item.my_status === 'joined' ? tag('已報名', 'yes') : item.my_status === 'declined' ? tag('不參加', 'none')
    : { open: tag('報名中', 'maybe'), not_open: tag('尚未開放報名'), closed: tag('報名已截止') }[item.state];
  // 沒有封面時以日期與類型排版，不顯示破圖。
  const cover = item => item.cover_url ? `<img class="activity-cover" src="${esc(item.cover_url)}" alt="" loading="lazy">`
    : `<div class="activity-cover activity-cover-empty" data-kind="${item.kind}" aria-hidden="true"><span>${item.start_date ? dateLabel(item.start_date) : esc(item.category ?? '活動')}</span></div>`;
  // 費用文字；沒有設定收費方式時不顯示，避免誤以為免費。
  const money = amount => 'NT$ ' + amount.toLocaleString('en-US');
  const fee = item => {
    if (!item.fee) return '';
    if (item.fee.mode !== 'priced') return { free: '免費', pending: '費用待定' }[item.fee.mode];
    const amounts = item.fee.options.map(option => option.amount);
    return money(Math.min(...amounts)) + (amounts.some(amount => amount !== amounts[0]) ? ' 起' : '');
  };
  const tags = item => `<p class="activity-tags">${status(item)}${item.kind === 'race' ? tag('賽事') : ''}${item.category ? tag(esc(item.category)) : ''}${fee(item) ? tag(fee(item)) : ''}</p>`;
  const card = item => `<li><a class="activity-card" href="/activities?id=${item.id}">${cover(item)}<div><h3>${esc(item.title)}</h3><p>${when(item)}${item.venue ? '<br>' + esc(item.venue) : ''}</p>${tags(item)}</div></a></li>`;
  return { when, tag, status, cover, tags, card, money };
})();
