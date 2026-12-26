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
<ul><li>${t('connect.can')}</li><li>${t('connect.acts_as_you')}</li><li>${t('connect.data_leaves')}</li></ul><p><strong>${t('connect.only_if_you')}</strong></p>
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

  async function list() {
    const { endpoint, connections } = await api('');
    root.innerHTML = `<section class="admin-card"><h2>${t('connect.how')}</h2><p>${t('connect.intro')}</p><p><code style="overflow-wrap:anywhere">${esc(endpoint)}</code></p><div class="admin-actions"><button type="button" data-copy>${t('connect.copy')}</button></div>
<p data-status role="status"></p><p><small>${t('connect.data_leaves')}</small></p></section>
<section class="admin-card"><h2>${t('connect.mine')}</h2>${connections.length ? `<ul class="admin-list">${connections.map(item => `<li><strong>${esc(item.client_name)}</strong><p><small>${esc(item.host)}${punct.pipe}${item.last_used_at ? t('connect.last_used', { time: i18nDateTime(item.last_used_at) }) : t('connect.never_used')}</small></p><div class="admin-actions"><button type="button" class="subtle" data-remove="${esc(item.id)}">${t('connect.disconnect')}</button></div></li>`).join('')}</ul>` : `<p>${t('connect.none')}</p>`}</section>`;
    const status = root.querySelector('[data-status]');
    root.querySelector('[data-copy]').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(endpoint); status.textContent = t('connect.copied'); } catch { prompt(t('connect.copy'), endpoint); }
    });
    for (const button of root.querySelectorAll('[data-remove]')) button.addEventListener('click', async () => {
      button.disabled = true;
      try { await api('/' + button.dataset.remove, 'DELETE'); await list(); } catch (error) { status.textContent = error.message; button.disabled = false; }
    });
  }

  (async () => {
    const query = location.search.includes('client_id=') ? location.search : store.get();
    try { await (query ? ask(query) : list()); }
    catch (error) {
      if (error.status !== 401) { store.set(null); card(`<p>${esc(error.message)}</p>`); return; }
      if (query) store.set(query);
      card(`<p>${t('connect.log_in')}</p><div class="admin-actions"><a class="button dark" href="/home?next=/connect">${t('common.log_in')}</a></div>`);
    }
  })();
})();
