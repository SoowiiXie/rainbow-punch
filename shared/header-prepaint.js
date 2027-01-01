(() => {
  const read = key => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };
  const header = document.querySelector('.top');
  const session = header?.dataset.headerSession;
  const cached = read('rp-header');
  if (!session || cached?.session !== session) return;
  const name = typeof cached.name === 'string' ? cached.name : '';
  const initial = [...name][0] ?? '';
  const label = header.querySelector('[data-account-name]');
  const avatar = header.querySelector('[data-account-initial]');
  const badge = header.querySelector('[data-unread]');
  if (label) label.textContent = name;
  if (badge) {
    const count = Number.isSafeInteger(cached.unread) && cached.unread > 0 ? cached.unread : 0;
    badge.hidden = !count;
    badge.textContent = count > 99 ? '99+' : count;
  }
  if (!avatar) return;
  avatar.textContent = initial;
  if (!cached.picture) return;
  const thumb = read('rp-avatar');
  const image = document.createElement('img');
  image.alt = '';
  image.referrerPolicy = 'no-referrer';
  image.setAttribute('data-header-preview', '');
  image.addEventListener('error', () => {
    if (avatar.contains(image)) avatar.textContent = initial;
  }, { once: true });
  image.src = thumb?.url === cached.picture && thumb.data ? thumb.data : cached.picture;
  avatar.replaceChildren(image);
})();
