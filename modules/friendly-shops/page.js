// 店家卡片維持伺服器呈現；行政在同頁下方收合區編輯。
async function friendlyShopsPage(viewer, t, db, account) {
  const title = t('friendlyshops.title');
  if (viewer === 'guest') return `<main id="main" class="section wrap member-page" data-login-needed><h1>${title}</h1><a class="button dark" href="/home?next=/friendly-shops">${t('common.log_in')}</a></main>`;
  const shops = await friendlyShopList(db);
  const defaults = friendlyShopDefaults()[0];
  const icons = {
    shop: navIcons['/friendly-shops'],
    offer: navIcon('<g stroke-width="1.45"><g><path d="M1 10h3v6H1zM4 10l2-3a1.5 1.5 0 0 1 2.3-.2l1.1 1.1h.7c1 0 1.7.8 1.7 1.7v3.7c0 .9-.6 1.7-1.4 2.1L8 16.5H4"/><path d="M8 8.5h2.8M8.5 11h3M8.5 13.4h2.8"/></g><g transform="translate(24 0) scale(-1 1)"><path d="M1 10h3v6H1zM4 10l2-3a1.5 1.5 0 0 1 2.3-.2l1.1 1.1h.7c1 0 1.7.8 1.7 1.7v3.7c0 .9-.6 1.7-1.4 2.1L8 16.5H4"/><path d="M8 8.5h2.8M8.5 11h3M8.5 13.4h2.8"/></g><path d="M12 2v3M9 3.5l1.2 1.8M15 3.5l-1.2 1.8M12 18v3"/></g>'),
    address: navIcon('<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>'),
    phone: navIcon('<path d="M8 3H5a2 2 0 0 0-2 2c0 8.8 7.2 16 16 16a2 2 0 0 0 2-2v-3l-5-2-2 3a12 12 0 0 1-7-7l3-2-2-5Z"/>'),
    map: navIcon('<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15"/>'),
    facebook: navIcon('<path fill="currentColor" stroke="none" d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h2V2h-3c-3.5 0-5 2.2-5 5v2H7v4h3v8z"/>'),
    instagram: navIcons.instagram,
  };
  const external = (url, label, icon, prominent = false) => url ? `<a class="button ${prominent ? 'dark' : 'subtle'}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${icons[icon]}<span>${escapeHtml(label)}</span></a>` : '';
  // 預設店家的既有五語譯文保留；幹部新增或修改的文字依原文顯示。
  const localized = (shop, field) => shop.id === defaults.id && shop[field] === defaults[field] ? (field === 'description' ? t('friendlyshops.voila_description') : t('friendlyshops.voila_offer')) : shop[field];
  const editor = (shop = {}) => {
    // 長度與網址格式和 server.js 一致，填的當下就擋，不用等送出。
    const limits = { name: 100, address: 200, phone: 100, description: 3000, offer: 3000, map: 1500, facebook: 1500, instagram: 1500 };
    const linked = key => ['map', 'facebook', 'instagram'].includes(key);
    const field = (key, label, multiline = false) => `<label>${escapeHtml(label)}${multiline ? `<textarea name="${key}" rows="3" maxlength="${limits[key]}">${escapeHtml(shop[key] ?? '')}</textarea>` : `<input name="${key}" value="${escapeHtml(shop[key] ?? '')}" maxlength="${limits[key]}" ${key === 'name' ? 'required' : ''} ${linked(key) ? 'inputmode="url" autocapitalize="off" placeholder="https://" data-shop-link' : ''}>`}</label>${linked(key) ? '<small class="friendly-shop-error" role="alert" data-link-error hidden></small>' : ''}`;
    return `<details class="admin-card"><summary>${escapeHtml(shop.id ? shop.name : t('friendlyshops.add'))}</summary><form data-shop-form data-id="${escapeHtml(shop.id ?? '')}" data-version="${shop.version ?? ''}" class="admin-form">
      ${field('name', t('breakfast.name'))}${field('address', t('breakfast.address'))}${field('phone', t('common.phone'))}${field('description', t('common.description'), true)}${field('offer', t('friendlyshops.offer'), true)}${field('map', t('friendlyshops.maps'))}<small>${t('friendlyshops.map_help')}</small>${field('facebook', 'Facebook')}${field('instagram', 'Instagram')}
      <p role="status" data-shop-status></p><div class="admin-actions"><button type="submit">${t('common.save_changes')}</button>${shop.id ? `<button type="button" class="danger" data-shop-delete>${t('breakfast.delete')}</button>` : ''}</div></form></details>`;
  };
  return `<main id="main" class="section wrap member-page">${pageHead('shops', title)}<p>${t('friendlyshops.intro')}</p>${shops.length ? shops.map(shop => {
    const number = shop.phone.replace(/[^+\d]/g, '');
    const tel = number.startsWith('0') ? '+886' + number.slice(1) : number;
    return `<article class="admin-card friendly-shop" data-friendly-shop><div class="friendly-shop-awning" aria-hidden="true"></div><h2 class="friendly-shop-heading">${icons.shop}<span>${escapeHtml(shop.name)}</span></h2>${shop.description ? `<p>${escapeHtml(localized(shop, 'description'))}</p>` : ''}${shop.offer ? `<section class="friendly-shop-offer"><h3 class="friendly-shop-heading">${icons.offer}<span>${t('friendlyshops.offer')}</span></h3><p>${escapeHtml(localized(shop, 'offer'))}</p></section>` : ''}<div class="friendly-shop-contact">${shop.address ? `<p>${icons.address}<span>${escapeHtml(shop.address)}</span></p>` : ''}${shop.phone ? `<p><a href="tel:${escapeHtml(tel)}">${icons.phone}<span>${escapeHtml(shop.phone)}</span></a></p>` : ''}</div><div class="admin-actions friendly-shop-links">${external(friendlyShopMap(shop),t('friendlyshops.maps'),'map',true)}${external(shop.facebook,'Facebook','facebook')}${external(shop.instagram,'Instagram','instagram')}</div></article>`;
  }).join('') : `<p>${t('friendlyshops.empty')}</p>`}${can(account, 'administration') ? `<details class="admin-card" data-shop-editor><summary>${t('friendlyshops.edit')}</summary>${editor()}${shops.map(editor).join('')}</details>` : ''}</main>`;
}
