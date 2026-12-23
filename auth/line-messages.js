// LINE 登入導回後的結果訊息；管理後台與隊員頁面共用。
const lineMessages = {
  linked: [msg('auth.line_linked_can_now_log_in')],
  taken: [msg('auth.couldnt_link_line_belongs_another_account'), true],
  claim_unused: [msg('auth.line_already_has_account_so_were'), true],
  need_claim: [msg('auth.staff_already_created_member_record_but'), true],
  registration_closed: [msg('auth.registration_not_open'), true],
  reset_unlinked: [msg('auth.line_isnt_linked_any_account_so'), true],
  reset_mismatch: [msg('auth.line_belongs_different_account_from_one'), true],
  inactive: [msg('auth.account_inactive_cant_log_in'), true],
  cancelled: [msg('auth.line_authorization_was_cancelled'), true],
  retry: [msg('auth.line_login_wasnt_finished_try_once'), true],
  session: [msg('auth.earlier_login_expired_log_in_again'), true],
  failed: [msg('auth.couldnt_confirm_identity_with_line_try'), true],
  unavailable: [msg('auth.line_login_isnt_available_right_now'), true],
};

function takeLineResult() {
  const url = new URL(location.href);
  const code = url.searchParams.get('line');
  if (code !== null) {
    url.searchParams.delete('line');
    history.replaceState(null, '', url);
  }
  return Object.hasOwn(lineMessages, code) ? code : null;
}
