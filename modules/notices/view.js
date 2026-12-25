// 公告的共用畫面：隊員首頁與全部公告頁使用同一個小視窗；另含搜尋比對與標示。
window.rpNotices = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const scopes = { member: t('home.team'), staff: t('home.staff'), public: t('home.public') };
  const { title, body } = window.rpTranslation;

  // ---- 搜尋：不分大小寫與全形半形；逐字換算，才能對回原本的位置加上標示 ----
  const letters = text => [...String(text ?? '').normalize('NFC')];
  const fold = letter => letter.normalize('NFKC').toLowerCase();
  const plain = text => letters(text).map(fold).join('');
  const terms = query => [...new Set(plain(query).split(/\s+/).filter(Boolean))];
  // 原文與目前語言的譯文都找；每個詞都要出現，但可以在不同欄位。
  const searchable = new WeakMap(); // 每則只換算一次，打字時才不會卡
  const matches = (item, words) => {
    if (!searchable.has(item)) searchable.set(item, [item.title, item.body, item.category, title(item), body(item, 'body')].map(plain).join('\n'));
    return words.every(word => searchable.get(item).includes(word));
  };
  function mark(text, words = []) {
    if (!words.length) return esc(text);
    const source = letters(text);
    const owner = source.flatMap((letter, index) => Array(fold(letter).length).fill(index));
    const folded = source.map(fold).join('');
    const hit = new Set();
    for (const word of words) for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + 1)) for (let index = at; index < at + word.length; index++) hit.add(owner[index]);
    let html = '';
    source.forEach((letter, index) => { html += (hit.has(index) && !hit.has(index - 1) ? '<mark>' : '') + esc(letter) + (hit.has(index) && !hit.has(index + 1) ? '</mark>' : ''); });
    return html;
  }
  // 摘要：從標題與分類看不到的詞開始，讓人知道為什麼找到；譯文沒有時改看原文。
  function excerpt(item, words) {
    const shown = body(item, 'body');
    const heading = plain(title(item) + '\n' + item.category);
    const hidden = words.filter(word => !heading.includes(word));
    const source = hidden.length ? [shown, item.body, item.title].find(text => hidden.some(word => plain(text).includes(word))) ?? shown : shown;
    const text = letters(source.replace(/\s+/g, ' ').trim());
    const lengths = text.map(letter => fold(letter).length);
    const found = Math.min(...hidden.map(word => plain(text.join('')).indexOf(word)).filter(at => at >= 0), Infinity);
    let start = 0;
    for (let at = 0; found !== Infinity && start < text.length && at + lengths[start] <= found; start++) at += lengths[start];
    start = Math.max(0, start - 12);
    return `<span class="notice-excerpt"${source === shown ? '' : ' lang="zh-Hant-TW"'}>${start ? '…' : ''}${mark(text.slice(start, start + 120).join(''), words)}</span>`;
  }

  // 已結束的公告不再標示置頂。
  const tags = item => (item.ended ? `<span class="notice-tag" data-ended>${t('notices.ended')}</span>` : item.pinned ? `<span class="notice-tag">${t('common.pinned')}</span>` : '');
  function open(dialog, item, words = []) {
    const meta = [...(item.ended ? [t('notices.ended')] : item.pinned ? [t('common.pinned')] : []), item.category, item.publish_date, scopes[item.viewer_scope] ?? t('home.public')].join(' · ');
    dialog.innerHTML = `<div class="sheet-head"><h2>${mark(title(item), words)}</h2><button type="button" class="sheet-close" data-sheet-close aria-label="${t('common.close')}">✕</button></div><p><small>${mark(meta, words)}</small></p>
<p class="notice-body">${mark(body(item, 'body'), words)}</p>${window.rpTranslation.note(item, 'body')}${item.link_url ? `<a class="button dark" href="${esc(item.link_url)}" target="_blank" rel="noopener noreferrer">${esc(item.link_label)}</a>` : ''}`;
    dialog.onclick = event => { if (event.target === dialog || event.target.closest('[data-sheet-close]')) dialog.close(); };
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  // 不帶 id 是全部公告，只有 /notices 使用。
  async function load(id) {
    const response = await fetch('/api/me/notices' + (id ? '/' + encodeURIComponent(id) : ''), { credentials: 'same-origin', cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(i18nError(data, t('common.couldnt_load_refresh'))), { status: response.status });
    return id ? data.notice : data.notices;
  }
  return { esc, terms, matches, mark, excerpt, tags, open, load };
})();
