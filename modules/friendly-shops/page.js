// 隊內友好店家：目前只有公開的店家資料與站主指定的優惠，直接維護這份名單即可。
const friendlyShops = [
  {
    name: 'VoiLa Viet 法菲利 歐越料理',
    address: '台北市萬華區大理街116巷3號1樓',
    phone: '02 2302 0207',
    tel: '+886223020207',
    description: msg('friendlyshops.voila_description'),
    offer: msg('friendlyshops.voila_offer'),
    facebook: 'https://www.facebook.com/share/p/1QxmbRzUCQ/',
    instagram: 'https://www.instagram.com/voilaviet/',
  },
];

function friendlyShopsPage(viewer, t) {
  const title = t('friendlyshops.title');
  if (viewer === 'guest') return `<main id="main" class="section wrap member-page" data-login-needed><h1>${title}</h1><a class="button dark" href="/home?next=/friendly-shops">${t('common.log_in')}</a></main>`;
  const external = (url, label, prominent = false) => `<a class="button ${prominent ? 'dark' : 'subtle'}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
  return `<main id="main" class="section wrap member-page"><h1>${title}</h1><p>${t('friendlyshops.intro')}</p>${friendlyShops.map(shop => {
    const map = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(shop.name + ' ' + shop.address);
    return `<article class="admin-card" data-friendly-shop><h2>${escapeHtml(shop.name)}</h2><p>${escapeHtml(t(shop.description))}</p><section class="member-reminder"><h3>${t('friendlyshops.offer')}</h3><p>${escapeHtml(t(shop.offer))}</p></section><p>${escapeHtml(shop.address)}<br><a href="tel:${escapeHtml(shop.tel)}">${escapeHtml(shop.phone)}</a></p><div class="admin-actions">${external(map,t('friendlyshops.maps'),true)}${external(shop.facebook,'Facebook')}${external(shop.instagram,'Instagram')}</div></article>`;
  }).join('')}</main>`;
}
