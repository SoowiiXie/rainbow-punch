'use strict';

// /notices：一次載入全部，搜尋與分類篩選所有資料；現行／歷史分組獨立分頁。
(() => {
  const root = document.querySelector('#notices-app');
  const { esc, terms, matches, mark, excerpt, tags, open, load } = window.rpNotices;
  const step = 10;
  let all = [];
  let found = [];
  let words = [];
  let category = '';

  const thisYear = String(new Date().getFullYear());
  const dated = date => date.startsWith(thisYear) ? i18nDate(date) : esc(date);
  const row = index => {
    const item = found[index];
    return `<li><button type="button" class="notice-row" data-notice="${index}" aria-haspopup="dialog"><strong>${item.ended ? '' : tags(item)}${mark(window.rpTranslation.title(item), words)}</strong><small>${mark(item.category, words)}<time datetime="${esc(item.publish_date)}">${dated(item.publish_date)}</time></small>${words.length ? excerpt(item, words) : ''}</button></li>`;
  };
  const indices = key => found.flatMap((item, index) => Boolean(item.ended) === (key === 'ended') ? [index] : []);
  function groupPage(key, requested = 1) {
    const rows = indices(key);
    const pages = Math.max(1, Math.ceil(rows.length / step));
    const page = Math.max(1, Math.min(requested, pages));
    return `<ul class="notice-list">${rows.slice((page - 1) * step, page * step).map(row).join('')}</ul>${pages > 1 ? `<div class="admin-actions member-page-controls"><button type="button" class="subtle" data-notice-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>${t('common.previous')}</button><span role="status">${t('common.page_page_pages', { page, pages })}</span><button type="button" class="subtle" data-notice-page="${page + 1}" ${page === pages ? 'disabled' : ''}>${t('common.next')}</button></div>` : ''}`;
  }
  function filter() {
    words = terms(root.querySelector('[data-search]').value);
    found = all.filter(item => (!category || item.category === category) && matches(item, words));
    for (const button of root.querySelectorAll('[data-category]')) button.setAttribute('aria-pressed', String(button.dataset.category === category));
    root.querySelector('[data-count]').textContent = found.length ? t('notices.count', { count: found.length }) : all.length ? t('notices.no_match') : t('home.no_notices_right_now');
    root.querySelector('[data-clear]').hidden = !words.length && !category;
    root.querySelector('[data-groups]').innerHTML = ['current', 'ended'].map(key => {
      const count = indices(key).length;
      if (!count) return '';
      const label = key === 'current' ? t('notices.showing_now') : t('notices.ended');
      const expanded = key === 'current' || words.length || category || !indices('current').length;
      return `<details class="admin-card member-optional notice-group" data-notice-group="${key}"${expanded ? ' open' : ''}><summary>${label}${punct.open}${count}${punct.close}</summary><div data-notice-group-content>${groupPage(key)}</div></details>`;
    }).join('');
  }

  root.addEventListener('input', event => { if (event.target.matches('[data-search]')) filter(); });
  root.addEventListener('submit', event => { event.preventDefault(); root.querySelector('[data-search]').blur(); });
  root.addEventListener('click', ({ target }) => {
    const paging = target.closest('[data-notice-page]');
    if (paging) {
      const group = paging.closest('[data-notice-group]');
      group.querySelector('[data-notice-group-content]').innerHTML = groupPage(group.dataset.noticeGroup, Number(paging.dataset.noticePage));
      group.querySelector('summary')?.focus({ preventScroll: true });
      group.scrollIntoView({ block: 'start' });
      return;
    }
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
<div class="notice-result"><p data-count role="status"></p><button type="button" class="button subtle" data-clear hidden>${t('notices.clear_search')}</button></div><div data-groups></div><dialog class="sheet"></dialog>`;
    filter();
  }).catch(error => {
    if (error.status === 401) return location.replace('/home?next=/notices');
    root.innerHTML = `<section class="admin-card"><p role="alert">${esc(error.message)}</p></section>`;
  });
})();
