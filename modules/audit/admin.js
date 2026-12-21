const logDate = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium' });

async function showAudit(before) {
  const panel = document.querySelector('#panel');
  const page = await api('/admin/audit' + (before ? '?before=' + encodeURIComponent(before) : ''));
  if (!panel.isConnected) return;
  panel.innerHTML = `<section class="admin-card"><h2>操作紀錄</h2>
${page.entries.length ? `<ul class="admin-list">${page.entries.map(log => `<li><strong>${esc(events[log.action] ?? log.action)}</strong>
<p>${esc(log.actor)} · ${esc(log.target)}${log.detail ? ' · ' + esc(log.detail) : ''}</p><time class="audit-time" datetime="${esc(log.occurred_at)}">${esc(logDate.format(new Date(log.occurred_at)))}</time></li>`).join('')}</ul>` : '<p>目前沒有操作紀錄。</p>'}
<div class="admin-actions">${before ? '<button class="subtle" type="button" data-action="audit-page">回到最新</button>' : ''}
${page.next ? `<button type="button" data-action="audit-page" data-id="${page.next}">較早紀錄</button>` : ''}</div></section>`;
}

