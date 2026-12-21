
async function auditAdminClick(action, id, button) {
  switch (action) {
      case 'audit-page':
        await showAudit(id);
        break;
  }
}
