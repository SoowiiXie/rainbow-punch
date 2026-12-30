'use strict';

// /connect：AI 要求連接時的同意畫面，以及自己目前的連線。
(() => {
  const root = document.querySelector('#connect-app');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const key = 'rp.connect';
  const store = { get() { try { return sessionStorage.getItem(key); } catch { return null; } }, set(value) { try { value ? sessionStorage.setItem(key, value) : sessionStorage.removeItem(key); } catch { /* 私密瀏覽；登入後請從 AI 再連一次 */ } } };
  const card = content => { root.innerHTML = `<section class="admin-card">${content}</section>`; };

  async function api(path, method = 'GET', body) {
    const response = await fetch('/api/ai-connections' + path, { method, credentials: 'same-origin', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(i18nError(data, t('common.cant_connect_try_again_later'))), { status: response.status });
    return data;
  }

  async function ask(query) {
    const values = Object.fromEntries(new URLSearchParams(query));
    const { client_name, host } = await api('', 'POST', { ...values, preview: true });
    card(`<h2>${t('connect.ask', { name: esc(client_name) })}</h2><p>${t('connect.goes_to')}<br><strong>${esc(host)}</strong></p>
<ul class="connect-list"><li>${t('connect.can')}</li><li>${t('connect.acts_as_you')}</li><li>${t('connect.data_leaves')}</li><li>${t('connect.private_data')}</li></ul><p><strong>${t('connect.only_if_you')}</strong></p>
<p data-status role="alert"></p><div class="admin-actions"><button type="button" data-allow>${t('connect.allow')}</button><button type="button" class="subtle" data-deny>${t('connect.deny')}</button></div>`);
    const buttons = root.querySelectorAll('button');
    const answer = async deny => {
      for (const button of buttons) button.disabled = true;
      try {
        const { location: next } = await api('', 'POST', { ...values, deny });
        store.set(null);
        location.assign(next);
      } catch (error) { root.querySelector('[data-status]').textContent = error.message; for (const button of buttons) button.disabled = false; }
    };
    root.querySelector('[data-allow]').addEventListener('click', () => answer(false));
    root.querySelector('[data-deny]').addEventListener('click', () => answer(true));
  }

  // 每家 AI 的步驟；步驟文字在 i18n/connect.json，一行一步。
  const museInvite = 'K6KSW0'; // 站主的邀請碼，雙方都有獎勵，畫面上有寫明
  const steps = text => `<ol>${text.split('\n').map(line => `<li>${line}</li>`).join('')}</ol>`;
  const shot = (name, width, height, text) => `<figure class="connect-shot"><img src="/brand/connect-${name}.webp" width="${width}" height="${height}" loading="lazy" alt="${esc(text)}"><figcaption><small>${text}</small></figcaption></figure>`;
  const guide = (name, note, content) => `<details class="member-part connect-ai"><summary><h3>${name}</h3><small>${note}</small></summary><div>${content}</div></details>`;

  async function list() {
    const { endpoint, muse_client_id: museId, tries, connections } = await api('');
    const texts = { endpoint, invite: museInvite, museId, prompt: t('connect.muse_prompt', { url: endpoint, id: museId }) };
    // 範例句，一行一句，點了就複製。第一句所有幹部都能用；其他依權限，一類一段。
    const examples = { basic: [t('connect.for_basic'), t('connect.try_basic')], staff: [t('connect.for_staff'), t('connect.try_staff')], mine: [t('connect.for_mine'), t('connect.try_mine')], coach: [t('connect.for_coach'), t('connect.try_coach')], notice: [t('connect.for_notice'), t('connect.try_notice')], activity: [t('connect.for_activity'), t('connect.try_activity')],
      dispatch: [t('connect.for_dispatch'), t('connect.try_dispatch')], member: [t('connect.for_member'), t('connect.try_member')], super: [t('connect.for_super'), t('connect.try_super')], race: [t('connect.for_race'), t('connect.try_race')], finance: [t('connect.for_finance'), t('connect.try_finance')], feedback: [t('connect.for_feedback'), t('connect.try_feedback')] };
    const lines = key => examples[key][1].split('\n').map((line, index) => { texts[key + index] = line; return `<button type="button" class="subtle" data-copy="${key + index}"><span>${esc(line)}</span><small data-copy-label aria-live="polite">${t('connect.tap_copy')}</small></button>`; }).join('');
    const example = key => `<details class="member-part"${tries.length === 2 ? ' open' : ''}><summary><h3>${examples[key][0]}</h3></summary><div>${lines(key)}</div></details>`;
    // 三組是業務分類，不改實際權限；意見信箱仍只顯示給有 feedback 的人。
    const group = (title, keys) => {
      const visible = keys.filter(key => tries.includes(key));
      return visible.length ? `<h3>${title}</h3>${visible.map(example).join('')}` : '';
    };
    // 要複製的東西直接放在用到的那一步。
    const copy = (key, label, style = '') => `<span class="connect-copy"><button type="button" class="${style}" data-copy="${key}">${label}</button></span>`;
    const url = `<code class="connect-code">${esc(endpoint)}</code>` + copy('endpoint', t('connect.copy'));
    const question = t('connect.try_basic');
    const mine = `<section class="admin-card"><h2>${t('connect.mine')}</h2><p data-status role="alert"></p><ul class="admin-list">${connections.map(item => `<li><strong>${esc(item.client_name)}</strong><p><small>${esc(item.host)}${punct.pipe}${item.last_used_at ? t('connect.last_used', { time: i18nDateTime(item.last_used_at) }) : t('connect.never_used')}</small></p><div class="admin-actions"><button type="button" class="subtle" data-remove="${esc(item.id)}">${t('connect.disconnect')}</button></div></li>`).join('')}</ul></section>`;
    const how = `<section class="admin-card"><h2>${connections.length ? t('connect.how_more') : t('connect.how')}</h2>${connections.length ? '' : `<p>${t('connect.intro')}</p>`}<p>${t('connect.data_leaves')}</p>
${guide('Claude', t('connect.claude_note'), steps(t('connect.claude_steps', { url, question })) + shot('claude', 720, 250, t('connect.claude_shot')))}
${guide('ChatGPT', t('connect.chatgpt_note'), '<p>'+t('connect.chatgpt_support')+'</p>'+steps(t('connect.chatgpt_steps', { url, question })) + shot('chatgpt', 662, 1054, t('connect.chatgpt_shot')))}
${guide('Muse', t('connect.muse_note'), steps(t('connect.muse_steps', { code: museInvite, invite: copy('invite', t('connect.muse_copy_invite'), 'subtle'), prompt: copy('prompt', t('connect.muse_copy_prompt')), id: copy('museId', t('connect.muse_copy_id')) })) + shot('muse', 720, 980, t('connect.muse_shot')))}
${guide('Gemini', t('connect.gemini_note'), `<p>${t('connect.gemini_text')}</p>`)}</section>`;
    const uses = `<section class="admin-card connect-try"><h2>${t('connect.try')}</h2><p>${t('connect.try_note')}</p><h3>${examples.basic[0]}</h3>${lines('basic')}</section>
<section class="admin-card connect-try"><h2>${t('connect.group_staff')}</h2><p>${t('connect.group_note')}</p>
${['staff','super'].filter(key => tries.includes(key)).map(example).join('')}
${group(t('connect.group_admin'), ['notice','activity','member','feedback'])}
${group(t('connect.group_training'), ['coach','dispatch','race'])}
${group(t('connect.group_finance'), ['finance'])}</section>
<section class="admin-card connect-try"><h2>${t('connect.group_member')}</h2><p>${t('connect.member_ai_note')}</p>${tries.includes('mine') ? example('mine') : ''}</section>
<section class="admin-card"><h2>${t('connect.private_title')}</h2><ul class="connect-list"><li>${t('connect.private_data')}</li><li>${t('connect.site_submission')}</li><li>${t('connect.site_payment')}</li></ul></section>
<section class="admin-card"><h2>${t('connect.images')}</h2><ul class="connect-list">${t('connect.images_text').split('\n').map(line => `<li>${line}</li>`).join('')}</ul></section>`;
    // 已經連好的人先看到自己的連線和範例句，連接步驟放最後。
    root.innerHTML = connections.length ? mine + uses + how : how + uses;
    const status = root.querySelector('[data-status]');
    for (const button of root.querySelectorAll('[data-copy]')) button.addEventListener('click', async () => {
      const sentence = button.querySelector('[data-copy-label]');
      const target = sentence ?? button;
      const label = target.dataset.label ??= target.textContent; // 連點時仍記得原本的字
      try { await navigator.clipboard.writeText(texts[button.dataset.copy]); target.textContent = sentence ? t('connect.copied_paste') : t('connect.copied'); setTimeout(() => { target.textContent = label; }, sentence ? 4000 : 2000); } catch { prompt(label, texts[button.dataset.copy]); }
    });
    for (const button of root.querySelectorAll('[data-remove]')) button.addEventListener('click', async () => {
      button.disabled = true;
      try { await api('/' + button.dataset.remove, 'DELETE'); await list(); } catch (error) { status.textContent = error.message; button.disabled = false; }
    });
  }

  // 剛註冊、還沒加權限的人：說明要告訴誰，直接給他登入帳號可以複製。
  async function needStaff() {
    const { account } = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' }).then(response => response.json()).catch(() => ({}));
    if (account?.role !== 'member') return false;
    document.querySelector('.page-back')?.remove(); // 他進不去後台
    card(`<h2>${t('connect.need_staff_title')}</h2><p>${t('connect.member_ai_note')}</p><p>${t('connect.need_staff_text')}</p><p>${t('common.username')}${punct.colon}<strong>${esc(account.username)}</strong></p><div class="admin-actions"><button type="button">${t('connect.copy_username')}</button></div>`);
    const button = root.querySelector('button');
    button.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(account.username); button.textContent = t('connect.copied'); setTimeout(() => { button.textContent = t('connect.copy_username'); }, 2000); } catch { prompt(t('common.username'), account.username); }
    });
    return true;
  }

  (async () => {
    const query = location.search.includes('client_id=') ? location.search : store.get();
    try { await (query ? ask(query) : list()); }
    catch (error) {
      if (error.status !== 401) { store.set(null); if (error.status !== 403 || !await needStaff()) card(`<p>${esc(error.message)}</p>`); return; }
      if (query) store.set(query);
      card(`<p>${t('connect.log_in')}</p><div class="admin-actions"><a class="button dark" href="/home?next=/connect">${t('common.log_in')}</a></div>`);
    }
  })();
})();
