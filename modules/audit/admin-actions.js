async function auditAdminSubmit(form, data) {
  const filters = Object.fromEntries(['from','to','actor','category'].map(key=>[key,data[key] ?? '']));
  await showAudit(filters,[null]);
}
async function auditAdminClick(action, id, button) {
  if (action === 'audit-reset') return showAudit({},[null]);
  if (action === 'audit-page') {
    const direction = button.dataset.direction;
    const cursors = direction === 'latest' ? [null] : direction === 'previous' ? auditState.cursors.slice(0,-1) : [...auditState.cursors,id];
    await showAudit(auditState.filters,cursors.length ? cursors : [null]);
  }
}
