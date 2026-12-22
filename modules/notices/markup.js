function noticeSection(notices) {
  return `<section id="notices" class="notices section"><div class="wrap"><h2>最新公告</h2>
${notices.length ? `<div class="notice-list">${notices.map(n => `<article><div class="notice-meta"><span>${escapeHtml(n.category)}</span><time datetime="${escapeHtml(n.publish_date)}">${escapeHtml(n.publish_date)}</time>${n.pinned ? '<span>置頂</span>' : ''}${{ member: '<span>隊內公告</span>', staff: '<span>幹部公告</span>' }[n.viewer_scope] ?? ''}</div><h3>${escapeHtml(n.title)}</h3><p class="notice-body">${escapeHtml(n.body)}</p>${n.link_url ? `<a class="button dark" href="${escapeHtml(n.link_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(n.link_label)}</a>` : ''}</article>`).join('')}</div>` : `<p class="empty">目前沒有已發布的公告。</p>`}
</div></section>`;
}

