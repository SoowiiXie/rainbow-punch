// 採買的品項與數量選擇：隊員頁與後台「代為登記」共用。只負責畫面上的選擇，計價與檢查由伺服器重做。
globalThis.rpOrderForm = globalThis.rpOrderForm ?? (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const money = amount => 'NT$ ' + amount.toLocaleString('en-US');
  const keyOf = (item, size) => item + ':' + (size ?? '');
  const label = line => line.item_name + (line.size_name ? '・' + line.size_name : '');
  const priceOf = lines => lines.reduce((sum, line) => sum + line.unit_price * line.quantity, 0);
  const countOf = lines => lines.reduce((sum, line) => sum + line.quantity, 0);
  // 明細表：我的登記、後台每個人的明細。
  const table = lines => `<table class="order-table"><tbody>${lines.map(line => `<tr><th scope="row">${esc(label(line))} × ${line.quantity}</th><td>${(line.unit_price * line.quantity).toLocaleString('en-US')}</td></tr>`).join('')}</tbody>
<tfoot><tr><th scope="row">${t('activities.order_sum', { count: countOf(lines) })}</th><td>${money(priceOf(lines))}</td></tr></tfoot></table>`;

  // root 內顯示選擇畫面；saved 為已送出的明細，start 為目前的選擇（預設同 saved）。submit 是送出按鈕的 HTML。
  function mount(root, { items, saved = [], start = saved, submit = '', note = '' }) {
    const chosen = new Map(start.map(line => [keyOf(line.item_id, line.size_id), line.quantity]));
    const before = new Map(saved.map(line => [keyOf(line.item_id, line.size_id), line.quantity]));
    const sizesOf = item => item.sizes.length ? item.sizes : [null];
    // 尺寸已選但數量歸零時仍留著那一列，方便再加回來。
    const open = new Set(chosen.keys());
    const lines = () => items.flatMap(item => sizesOf(item).flatMap(size => {
      const quantity = chosen.get(keyOf(item.id, size?.id)) ?? 0;
      return quantity ? [{ item_id: item.id, size_id: size?.id ?? null, item_name: item.name, size_name: size?.name ?? null, unit_price: item.amount, quantity }] : [];
    }));
    const stopped = (item, size) => item.sold_out || Boolean(size?.sold_out);
    // 還能不能再加：停售的最多回到原本的數量，其餘看每人上限。
    const limit = (item, size) => Math.min(stopped(item, size) ? before.get(keyOf(item.id, size?.id)) ?? 0 : 99,
      (item.max ?? 9999) - sizesOf(item).filter(other => other !== size).reduce((sum, other) => sum + (chosen.get(keyOf(item.id, other?.id)) ?? 0), 0));

    const stepper = (item, size) => {
      const key = keyOf(item.id, size?.id);
      const quantity = chosen.get(key) ?? 0;
      const name = esc(item.name + (size ? ' ' + size.name : ''));
      return `<div class="order-row"><span>${size ? esc(size.name) : t('activities.order_quantity')}${stopped(item, size) && size ? `<small>${t('activities.order_sold_out')}</small>` : ''}</span><div class="order-stepper">
<button type="button" data-order-step="-1" data-key="${esc(key)}" aria-label="${t('activities.order_take_one', { name })}" ${quantity ? '' : 'aria-disabled="true"'}>−</button><output>${quantity}</output><button type="button" data-order-step="1" data-key="${esc(key)}" aria-label="${t('activities.order_add_one', { name })}" ${quantity < limit(item, size) ? '' : 'aria-disabled="true"'}>＋</button></div></div>`;
    };
    const block = item => {
      const hints = [item.sold_out && t('activities.order_sold_out'), item.max && t('activities.order_max_hint', { count: item.max }), item.sizes.length > 1 && !item.sold_out && item.max !== 1 && t('activities.order_size_hint')].filter(Boolean);
      const visible = item.sizes.filter(size => open.has(keyOf(item.id, size.id)));
      return `<section class="order-item" role="group" aria-label="${esc(item.name)}"><div class="order-head"><h3>${esc(item.name)}</h3><strong>${money(item.amount)}</strong></div>${hints.length ? `<p><small>${hints.join(' · ')}</small></p>` : ''}
${item.sizes.length ? `<div class="order-sizes">${item.sizes.map(size => { const key = keyOf(item.id, size.id); const stop = stopped(item, size); return `<button type="button" data-order-size data-key="${esc(key)}" aria-pressed="${open.has(key)}" ${stop && !before.get(key) ? 'disabled' : ''}>${esc(size.name)}${stop ? `<small>${t('activities.order_sold_out')}</small>` : ''}</button>`; }).join('')}</div>${visible.map(size => stepper(item, size)).join('')}`
        : item.sold_out && !before.get(keyOf(item.id)) ? '' : stepper(item, null)}</section>`;
    };
    function render(focus) {
      const now = lines();
      root.innerHTML = `${items.map(block).join('')}<div class="order-total"><p role="status"><span>${t('activities.order_count', { count: countOf(now) })}</span><strong>${money(priceOf(now))}</strong></p>${note ? `<p><small>${note}</small></p>` : ''}${submit}</div>`;
      if (focus) root.querySelector(focus)?.focus();
    }
    root.onclick = event => {
      const button = event.target.closest('[data-order-step],[data-order-size]');
      if (!button) return;
      const { key } = button.dataset;
      const item = items.find(entry => sizesOf(entry).some(size => keyOf(entry.id, size?.id) === key));
      const size = sizesOf(item).find(entry => keyOf(item.id, entry?.id) === key);
      if ('orderSize' in button.dataset) {
        if (open.has(key)) { open.delete(key); chosen.delete(key); } else { open.add(key); if (limit(item, size) > 0) chosen.set(key, 1); }
        return render(`[data-order-size][data-key="${CSS.escape(key)}"]`);
      }
      const step = Number(button.dataset.orderStep);
      const next = (chosen.get(key) ?? 0) + step;
      if (next < 0 || step > 0 && next > limit(item, size)) return;
      chosen.set(key, next);
      render(`[data-order-step="${step}"][data-key="${CSS.escape(key)}"]`);
    };
    render();
    return { lines, total: () => priceOf(lines()), payload: () => ({ lines: lines().map(({ item_id, size_id, quantity }) => ({ item_id, size_id, quantity })), fee_amount: priceOf(lines()) }) };
  }
  return { mount, table, money, countOf, priceOf };
})();
