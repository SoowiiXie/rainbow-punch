// 店家卡片維持伺服器呈現；行政在同頁下方收合區編輯。
async function friendlyShopsPage(viewer, t, db, account) {
  const title = t('friendlyshops.title');
  if (viewer === 'guest') return `<main id="main" class="section wrap member-page" data-login-needed><h1>${title}</h1><a class="button dark" href="/home?next=/friendly-shops">${t('common.log_in')}</a></main>`;
  const shops = await friendlyShopList(db);
  const defaults = friendlyShopDefaults()[0];
  const external = (url, label, prominent = false) => url ? `<a class="button ${prominent ? 'dark' : 'subtle'}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>` : '';
  // 預設店家的既有五語譯文保留；幹部新增或修改的文字依原文顯示。
  const localized = (shop, field) => shop.id === defaults.id && shop[field] === defaults[field] ? (field === 'description' ? t('friendlyshops.voila_description') : t('friendlyshops.voila_offer')) : shop[field];
  const editor = (shop = {}) => {
    const field = (key, label, multiline = false) => `<label>${escapeHtml(label)}${multiline ? `<textarea name="${key}" rows="3">${escapeHtml(shop[key] ?? '')}</textarea>` : `<input name="${key}" value="${escapeHtml(shop[key] ?? '')}" ${key === 'name' ? 'required' : ''}>`}</label>`;
    return `<details class="admin-card"><summary>${escapeHtml(shop.id ? shop.name : t('friendlyshops.add'))}</summary><form data-shop-form data-id="${escapeHtml(shop.id ?? '')}" data-version="${shop.version ?? ''}" class="admin-form">
      ${field('name', t('breakfast.name'))}${field('address', t('breakfast.address'))}${field('phone', t('common.phone'))}${field('description', t('common.description'), true)}${field('offer', t('friendlyshops.offer'), true)}${field('map', t('friendlyshops.maps'))}<small>${t('friendlyshops.map_help')}</small>${field('facebook', 'Facebook')}${field('instagram', 'Instagram')}
      <p role="status" data-shop-status></p><div class="admin-actions"><button type="submit">${t('common.save_changes')}</button>${shop.id ? `<button type="button" class="danger" data-shop-delete>${t('breakfast.delete')}</button>` : ''}</div></form></details>`;
  };
  return `<main id="main" class="section wrap member-page"><h1>${title}</h1><p>${t('friendlyshops.intro')}</p>${shops.length ? shops.map(shop => {
    const number = shop.phone.replace(/[^+\d]/g, '');
    const tel = number.startsWith('0') ? '+886' + number.slice(1) : number;
    return `<article class="admin-card" data-friendly-shop><h2>${escapeHtml(shop.name)}</h2>${shop.description ? `<p>${escapeHtml(localized(shop, 'description'))}</p>` : ''}${shop.offer ? `<section class="member-reminder"><h3>${t('friendlyshops.offer')}</h3><p>${escapeHtml(localized(shop, 'offer'))}</p></section>` : ''}<p>${escapeHtml(shop.address)}${shop.phone ? `<br><a href="tel:${escapeHtml(tel)}">${escapeHtml(shop.phone)}</a>` : ''}</p><div class="admin-actions">${external(friendlyShopMap(shop),t('friendlyshops.maps'),true)}${external(shop.facebook,'Facebook')}${external(shop.instagram,'Instagram')}</div></article>`;
  }).join('') : `<p>${t('friendlyshops.empty')}</p>`}${can(account, 'administration') ? `<details class="admin-card" data-shop-editor><summary>${t('friendlyshops.edit')}</summary>${editor()}${shops.map(editor).join('')}</details>` : ''}</main>`;
}
