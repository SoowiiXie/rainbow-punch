function showExport() {
  const panel = document.querySelector('#panel');
  if (session.account.role !== 'super') {
    panel.innerHTML = '<p>僅超級管理員可以下載完整業務資料。</p>';
    return;
  }
  panel.innerHTML = `<section class="admin-card"><h2>完整業務資料匯出</h2>
  <p>下載 JSON，包含公告、攝影機、排船與歷史快照、職位帳號基本資料、操作紀錄及網站業務設定。</p>
  <a class="button dark" href="/api/admin/export" download>下載完整 JSON</a></section>`;
}

