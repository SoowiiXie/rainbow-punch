
// 多選權限只在一般幹部時送出；其他等級由伺服器收回。
function withPermissions(form, data) {
  const { permissions, ...rest } = data;
  return data.role === 'admin' ? { ...rest, permissions: new FormData(form).getAll('permissions') } : rest;
}

async function authAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'setup':
        await api('/setup', 'POST', data);
        history.replaceState(null, '', '/central');
        showLogin();
        message('超級管理員已建立，請登入並修改密碼。');
        break;
      case 'login':
        session.account = (await api('/session', 'POST', data)).account;
        await refresh();
        break;
      case 'password':
        if (data.password !== data.confirm) {
          message('兩次輸入的新密碼不同。', true, feedback);
          break;
        }
        await api('/password', 'POST', { current: data.current, password: data.password });
        showLogin();
        message('密碼已更新，請用新密碼登入。');
        break;
      case 'account':
        await api('/admin/accounts', 'POST', withPermissions(form, data));
        await showAccounts();
        message('帳號已建立。');
        break;
      case 'edit-account':
        data.active = Boolean(data.active);
        data.version = Number(form.dataset.version);
        await api('/admin/accounts/' + id, 'PATCH', withPermissions(form, data));
        if (id === session.account.id && (!data.active || data.role !== session.account.role || data.username.trim().toLowerCase() !== session.account.username)) {
          showLogin();
          message('自己的權限或啟用狀態已變更，原登入已失效。');
        } else {
          if (id === session.account.id) session.account.position = data.position;
          await refresh();
          message('帳號與權限已更新。');
        }
        break;
      case 'account-member':
        await api('/admin/accounts/' + id + '/member', 'PUT', { member_id: data.member_id, version: Number(form.dataset.version) });
        await showAccounts();
        message('已連結隊員主檔。');
        break;
      case 'reset':
        await api('/admin/accounts/' + id + '/reset', 'POST', data);
        await showAccounts();
        message('密碼已重設。');
        break;
  }
}

async function authAdminClick(action, id, button) {
  switch (action) {
      case 'logout':
        await api('/logout', 'POST');
        showLogin();
        message('已登出。');
        break;
      case 'line-unlink':
        await api('/line-login/unlink', 'POST');
        await showLineSettings();
        message('已解除 LINE 綁定。');
        break;
      case 'account-page':
        session.accountPage = Number(button.dataset.page);
        renderAccounts();
        break;
      case 'edit-account':
      case 'reset':
        editAccount(session.accounts.find(a => a.id === id), action === 'reset');
        break;
      case 'account-member':
        await editAccountMember(session.accounts.find(a => a.id === id));
        break;
      case 'account-member-unlink': {
        const target = session.accounts.find(a => a.id === id);
        if (!confirm('確定取消「' + target.username + '」與隊員主檔的連結？主檔與帳號都會保留。')) break;
        await api('/admin/accounts/' + id + '/member', 'DELETE', { version: target.version });
        await showAccounts();
        message('已取消主檔連結。');
        break;
      }
      case 'account-line-unlink': {
        const target = session.accounts.find(a => a.id === id);
        if (!confirm('確定解除「' + target.username + '」的 LINE 登入綁定？帳號密碼仍可登入，本人登入後可重新綁定。')) break;
        await api('/admin/accounts/' + id + '/line', 'DELETE');
        await showAccounts();
        message('已解除 LINE 綁定。');
        break;
      }
      case 'clear-account':
        editAccount();
        break;

  }
}
