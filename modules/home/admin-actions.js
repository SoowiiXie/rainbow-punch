
async function homeAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'theme': {
        const result = await api('/admin/theme', 'PATCH', {
          default_home_theme: data.default_home_theme, campaign_enabled: Boolean(data.campaign_enabled),
          version: Number(form.dataset.version),
        });
        await showThemes();
        message(result.auto_switched ? '已關閉競選首頁並切回正式首頁。' : '首頁主題設定已儲存。');
        break;
      }

  }
}
