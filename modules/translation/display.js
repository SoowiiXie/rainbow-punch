// 隊員頁面共用：依 translation 決定顯示的標題與內文，並標示 AI 翻譯與原文入口。沒有有效譯文時就是原文。
window.rpTranslation = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  return {
    title: item => item.translation?.title ?? item.title,
    // field 為原文的內文欄位：公告 body、活動 description。
    body: (item, field) => item.translation ? item.translation.body : item[field],
    tag: item => item.translation ? `<span class="translated-tag">${t('translation.ai_tag')}</span>` : '',
    note: (item, field) => item.translation ? `<div class="translated-note"><small>${item.translation.origin === 'staff' ? t('translation.ai_translated_checked') : t('translation.ai_translated')}</small>
<details><summary>${t('translation.view_original')}</summary><div lang="zh-Hant-TW"><strong>${esc(item.title)}</strong>${item[field] ? `<p class="notice-body">${esc(item[field])}</p>` : ''}</div></details></div>` : '',
  };
})();
