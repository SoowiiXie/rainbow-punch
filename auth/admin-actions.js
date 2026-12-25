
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
        message(t('auth.super_admin_was_created_log_in'));
        break;
      case 'login':
        session.account = (await api('/session', 'POST', data)).account;
        await refresh();
        break;
      case 'password':
        if (data.password !== data.confirm) {
          message(t('auth.two_new_passwords_dont_match'), true, feedback);
          break;
        }
        await api('/password', 'POST', { current: data.current, password: data.password });
        showLogin();
        message(t('common.password_updated_log_in_with_new'));
        break;
      case 'registration-link': {
        if (form.dataset.current && !confirm(t('auth.registration_link_renew_confirm'))) break;
        const { url, link } = await api('/admin/registration-link', 'POST', { days: Number(data.days) });
        document.querySelector('#registration-link').innerHTML = registrationLinkCard(link, url);
        message(t('auth.registration_link_created'));
        break;
      }
      case 'account':
        await api('/admin/accounts', 'POST', withPermissions(form, data));
        await showAccounts();
        message(t('auth.account_created'));
        break;
      case 'edit-account':
        data.active = Boolean(data.active);
        data.version = Number(form.dataset.version);
        await api('/admin/accounts/' + id, 'PATCH', withPermissions(form, data));
        if (id === session.account.id && (!data.active || data.role !== session.account.role || data.username.trim().toLowerCase() !== session.account.username)) {
          showLogin();
          message(t('auth.own_permissions_status_changed_so_been'));
        } else {
          if (id === session.account.id) session.account.position = data.position;
          await refresh();
          message(t('auth.account_permissions_updated'));
        }
        break;
      case 'account-member':
        await api('/admin/accounts/' + id + '/member', 'PUT', { member_id: data.member_id, version: Number(form.dataset.version) });
        await showAccounts();
        message(t('auth.member_record_linked'));
        break;
      case 'reset':
        await api('/admin/accounts/' + id + '/reset', 'POST', data);
        await showAccounts();
        message(t('auth.password_reset'));
        break;
  }
}

async function authAdminClick(action, id, button) {
  switch (action) {
      case 'logout':
        await api('/logout', 'POST');
        showLogin();
        message(t('common.logged_out'));
        break;
      case 'line-unlink':
        await api('/line-login/unlink', 'POST');
        await showLineSettings();
        message(t('auth.line_unlinked'));
        break;
      case 'registration-link-copy':
        await copyRegistrationLink();
        break;
      case 'registration-link-revoke':
        if (!confirm(t('auth.registration_link_revoke_confirm'))) break;
        await api('/admin/registration-link', 'DELETE');
        document.querySelector('#registration-link').innerHTML = registrationLinkCard(null);
        message(t('auth.registration_link_revoked'));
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
        if (!confirm(t('auth.unlink_username_from_member_record_both', { username: target.username }))) break;
        await api('/admin/accounts/' + id + '/member', 'DELETE', { version: target.version });
        await showAccounts();
        message(t('auth.member_record_unlinked'));
        break;
      }
      case 'account-line-unlink': {
        const target = session.accounts.find(a => a.id === id);
        if (!confirm(t('auth.unlink_line_from_username_they_can', { username: target.username }))) break;
        await api('/admin/accounts/' + id + '/line', 'DELETE');
        await showAccounts();
        message(t('auth.line_unlinked'));
        break;
      }
      case 'clear-account':
        editAccount();
        break;

  }
}
