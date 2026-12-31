async function auditAdminSubmit(form, data) {
  const filters = { from: data.from ?? '', to: data.to ?? '',
    ...auditSelectionParams('actors',[...form.querySelectorAll('input[name="actors"]')]),
    ...auditSelectionParams('categories',[...form.querySelectorAll('input[name="categories"]')]) };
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
