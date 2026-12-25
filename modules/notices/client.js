'use strict';

// /notices：全部公告一次載入，搜尋與分類都篩選全部資料；畫面先列 20 則，滑到底再多列 20 則。
(() => {
  const root = document.querySelector('#notices-app');
  const { esc, terms, matches, mark, excerpt, tags, open, load } = window.rpNotices;
  const step = 20;
  let all = [];
  let found = [];
  let words = [];
  let category = '';
  let shown = 0;

  const thisYear = String(new Date().getFullYear());
  const dated = date => date.startsWith(thisYear) ? i18nDate(date) : esc(date); // 往年的公告列出年份
  const row = (item, index) => `<li><button type="button" class="notice-row" data-notice="${index}" aria-haspopup="dialog"><small>${tags(item)}${mark(item.category, words)}<time datetime="${esc(item.publish_date)}">${dated(item.publish_date)}</time></small><strong>${mark(window.rpTranslation.title(item), words)}</strong>${excerpt(item, words)}</button></li>`;
  // 補在後面、不重畫，捲動位置與焦點才不會跑掉。底部標記重新觀察一次：補完仍在畫面內時會再補。
  const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) more(); }, { rootMargin: '400px' });
  function more() {
    const end = root.querySelector('[data-end]');
    observer.unobserve(end);
    root.querySelector('[data-list]').insertAdjacentHTML('beforeend', found.slice(shown, shown + step).map((item, index) => row(item, shown + index)).join(''));
    shown = Math.min(found.length, shown + step);
    if (shown < found.length) observer.observe(end);
  }
  function filter() {
    words = terms(root.querySelector('[data-search]').value);
    found = all.filter(item => (!category || item.category === category) && matches(item, words));
    shown = 0;
    root.querySelector('[data-list]').innerHTML = '';
    for (const button of root.querySelectorAll('[data-category]')) button.setAttribute('aria-pressed', String(button.dataset.category === category));
    root.querySelector('[data-count]').textContent = found.length ? t('notices.count', { count: found.length }) : all.length ? t('notices.no_match') : t('home.no_notices_right_now');
    root.querySelector('[data-clear]').hidden = Boolean(found.length || !all.length);
    more();
  }

  root.addEventListener('input', event => { if (event.target.matches('[data-search]')) filter(); });
  root.addEventListener('submit', event => { event.preventDefault(); root.querySelector('[data-search]').blur(); }); // 按「搜尋」只收起鍵盤，結果早就篩好
  root.addEventListener('click', ({ target }) => {
    const chosen = target.closest('[data-category]');
    if (chosen) { category = chosen.dataset.category; filter(); }
    if (target.closest('[data-clear]')) {
      category = '';
      root.querySelector('[data-search]').value = '';
      filter();
      root.querySelector('[data-search]').focus();
    }
    const opened = target.closest('[data-notice]');
    if (opened) open(root.querySelector('dialog'), found[Number(opened.dataset.notice)], words);
  });

  load().then(notices => {
    all = notices;
    const categories = [...new Set(all.map(item => item.category))];
    root.innerHTML = `<form role="search" class="notice-search"><input type="search" data-search enterkeyhint="search" autocomplete="off" aria-label="${t('notices.search')}" placeholder="${t('notices.search')}">
<div class="notice-categories" role="group" aria-label="${t('notices.category')}">${['', ...categories].map(name => `<button type="button" data-category="${esc(name)}">${esc(name || t('common.all'))}</button>`).join('')}</div></form>
<div class="notice-result"><p data-count role="status"></p><button type="button" class="button subtle" data-clear hidden>${t('notices.clear_search')}</button></div><ul class="notice-list" data-list></ul><div data-end></div><dialog class="sheet"></dialog>`;
    filter();
  }).catch(error => {
    if (error.status === 401) return location.replace('/home?next=/notices');
    root.innerHTML = `<section class="admin-card"><p role="alert">${esc(error.message)}</p></section>`;
  });
})();
