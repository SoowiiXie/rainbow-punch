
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
        await api('/admin/accounts', 'POST', data);
        await showAccounts();
        message('職位帳號已建立。');
        break;
      case 'edit-account':
        data.active = Boolean(data.active);
        data.version = Number(form.dataset.version);
        await api('/admin/accounts/' + id, 'PATCH', data);
        if (id === session.account.id && (!data.active || data.role !== session.account.role || data.username.trim().toLowerCase() !== session.account.username)) {
          showLogin();
          message('自己的權限或啟用狀態已變更，原登入已失效。');
        } else {
          if (id === session.account.id) session.account.position = data.position;
          await refresh();
          message('職位帳號已更新。');
        }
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
      case 'edit-account':
      case 'reset':
        editAccount(session.accounts.find(a => a.id === id), action === 'reset');
        break;
      case 'clear-account':
        editAccount();
        break;

  }
}
