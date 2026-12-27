// 設定新密碼的「再輸入一次」與「顯示密碼」：註冊、修改密碼、LINE 重設、後台修改密碼共用。
// 只在畫面上比對。第二格沒有 name，不會進表單資料，也就不會送到伺服器。
const newPasswordFields = (() => {
  const again = label => `<label>${label}<input type="password" id="password-again" autocomplete="new-password" maxlength="128" aria-describedby="password-again-error" data-password-again required></label>
<p class="field-error" id="password-again-error" role="alert"></p>`;
  const show = () => `<label class="check"><input type="checkbox" data-show-password>${t('common.show_password')}</label>`;
  const fieldOf = form => form?.querySelector?.('[data-password-again]');
  const differs = field => field.value !== field.form.elements.password.value;
  const mark = (field, wrong) => {
    field.form.querySelector('#password-again-error').textContent = wrong ? t('common.passwords_dont_match') : '';
    if (wrong) field.setAttribute('aria-invalid', 'true'); else field.removeAttribute('aria-invalid');
  };
  const isPassword = (target, field) => target === field || target === field.form.elements.password;

  // 離開欄位才提示，還在打第二格時不先說錯；改成一致就馬上收掉。
  document.addEventListener('input', ({ target }) => {
    const field = fieldOf(target.form);
    if (field && isPassword(target, field) && !differs(field)) mark(field, false);
  });
  document.addEventListener('change', ({ target }) => {
    if (target.matches?.('[data-show-password]')) {
      for (const input of target.form.querySelectorAll('input[autocomplete$="-password"]')) input.type = target.checked ? 'text' : 'password';
      return;
    }
    const field = fieldOf(target.form);
    // 稍等一下：離開欄位常是因為正要按下面的按鈕，提示先冒出來會把按鈕推開而按空。
    if (field && isPassword(target, field) && field.value) setTimeout(() => { if (field.isConnected) mark(field, differs(field)); }, 200);
  });
  // 比各頁自己的送出處理早一步：不一樣就停在這裡，其他欄位原樣保留。
  document.addEventListener('submit', event => {
    const field = fieldOf(event.target);
    if (!field || !differs(field)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    mark(field, true);
    field.focus();
  }, true);
  return { again, show };
})();
