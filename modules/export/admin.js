function showExport() {
  const panel = document.querySelector('#panel');
  if (session.account.role !== 'super') {
    panel.innerHTML = '<p>' + t('export.only_super_admins_can_download_full') + '</p>';
    return;
  }
  panel.innerHTML = `<section class="admin-card"><h2>${t('export.export_all_data')}</h2>
  <p>${t('export.download_json_with_notices_cameras_lineups')}</p>
  <a class="button dark" href="/api/admin/export" download>${t('export.download_full_json')}</a></section>`;
}

