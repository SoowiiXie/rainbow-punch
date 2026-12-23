function noticeSection(notices, t) {
  return `<section id="notices" class="notices section"><div class="wrap"><h2>${t('notices.latest_notices')}</h2>
${notices.length ? `<div class="notice-list">${notices.map(n => `<article><div class="notice-meta"><span>${escapeHtml(n.category)}</span><time datetime="${escapeHtml(n.publish_date)}">${escapeHtml(n.publish_date)}</time>${n.pinned ? '<span>' + t('common.pinned') + '</span>' : ''}${{ member: '<span>' + t('common.team_notice') + '</span>', staff: '<span>' + t('notices.staff_notice') + '</span>' }[n.viewer_scope] ?? ''}</div><h3>${escapeHtml(n.title)}</h3><p class="notice-body">${escapeHtml(n.body)}</p>${n.link_url ? `<a class="button dark" href="${escapeHtml(n.link_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(n.link_label)}</a>` : ''}</article>`).join('')}</div>` : `<p class="empty">${t('notices.no_notices_have_been_published')}</p>`}
</div></section>`;
}

