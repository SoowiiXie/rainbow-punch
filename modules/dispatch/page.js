function dispatchPage({ boats, namesPublic }, date, theme, viewer) {
  const practices = new Map();
  for (const boat of boats) {
    const key = [boat.date, boat.venue, boat.starts, boat.ends].join('|');
    if (!practices.has(key)) practices.set(key, []);
    practices.get(key).push(boat);
  }
  const sections = [...practices.values()].map(group => {
    const practice = group[0];
    return `<section class="practice-card"><header><time datetime="${practice.date}">${practice.date}（星期${"日一二三四五六"[new Date(practice.date).getUTCDay()]}）</time>
      <h2>${dispatchText(practice.venue)}</h2><p>${practice.starts}–${practice.ends} · ${group.length} 艘船</p></header>
      ${group.map(boat => `<details class="public-boat"><summary>
      <strong>${dispatchText(boat.name)}</strong><span>${[boat.kind, boat.training, boat.rows + ' 排'].filter(Boolean).map(dispatchText).join(' · ')}</span></summary>
      ${namesPublic ? `<dl class="public-boat-staff">
      <div><dt>教練</dt><dd>${dispatchText(boat.coach || '—')}</dd></div>
      <div><dt>熱身</dt><dd>${dispatchText(boat.warmup || '—')}</dd></div>
      </dl>` : '<p class="boat-private">隊伍尚未開放名單及實際座位。圖示顯示船型排數。</p>'}
      ${dragonMarkup(boat, { publicView: true })}${namesPublic ? weightsMarkup(boat.weights, { publicView: true }) : ''}</details>`).join('')}</section>`;
  }).join('');
  return `<main id="main" class="dispatch-page">
  <div class="dispatch-hero"><div class="wrap"><p class="kicker">${theme === 'campaign' ? '智慧交通局' : '彩虹重擊龍舟隊'}</p><h1>${theme === 'campaign' ? '龍舟排船系統' : '排船系統'}</h1>
  <p>查看即將到來的練習，或依日期回看已公開的排船。</p></div></div>
  <div class="wrap dispatch-content"><div class="section-head"><form class="date-filter" method="get" action="/dispatch">
  ${theme === 'campaign' ? '<input type="hidden" name="theme" value="campaign">' : ''}
  <label>查詢日期 <input type="date" name="date" value="${dispatchText(date)}" required></label>
  <button>查看</button>${date ? `<a href="${themedUrl('/dispatch',theme)}">回近期場次</a>` : ''}</form>
  <a href="${escapeHtml(themedUrl('/central',theme,'dispatch=1'))}"${viewerAttribute(viewer, 'staff')}>幹部排船管理</a></div>
  ${sections || '<p class="empty">目前沒有符合的公開排船。</p>'}</div></main>`;
}
