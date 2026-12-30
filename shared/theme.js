// 深色模式：沒選過時跟手機或電腦的設定走，選過就記在一般 Cookie（不含個資）。
// 深色樣式由 scripts/dark-css.cjs 在建置時從原本的樣式算出，網址是 /dark/ 加原檔名；這裡只決定什麼時候套用。列印一律用淺色。
const themeCookie = 'rp_theme';
const themeChoices = { auto: ['screen and (prefers-color-scheme:dark)', msg('common.follow_system')], dark: ['screen', msg('common.dark_on')], light: ['not all', msg('common.dark_off')] };
const requestTheme = request => (request.headers.get('Cookie') ?? '').match(/(?:^|;\s*)rp_theme=(dark|light)(?:;|$)/)?.[1] ?? 'auto';
// color-scheme 寫在最前面，樣式還沒載入時瀏覽器就用對的底色，切換頁面不會先閃白。頁首兩種模式同色，theme-color 不用換。
const withDarkStyles = (html, theme) => html.replace('<meta name="viewport"', `<meta name="color-scheme" content="${{ auto: 'light dark', dark: 'dark', light: 'light' }[theme]}">$&`).replace(/<link rel="stylesheet" href="(\/[\w-]+\.css)">/g, (link, path) => link + `<link rel="stylesheet" href="/dark${path}" media="${themeChoices[theme][0]}">`);

// 收在個人選單；由 navigation.js 即時切換，無 JavaScript 才回到原頁。
const themeLinks = (path, theme, t) => `<div class="language-links" role="group" aria-label="${t('common.dark_mode')}">${Object.entries(themeChoices).map(([code, [, label]]) => `<a href="/theme?to=${code}&amp;next=${encodeURIComponent(path)}" data-language rel="nofollow"${code === theme ? ' aria-current="true"' : ''}>${t(label)}</a>`).join('')}</div>`;

// 訪客的切換鈕（登入後改用個人選單的三個選項）：按一下深淺對調並記住，由 navigation.js 當場切換；沒有 JavaScript 時走 /theme。
const themeToggle = (path, viewer, theme, t) => `<a class="theme-toggle" href="/theme?to=${theme === 'dark' ? 'light' : 'dark'}&amp;next=${encodeURIComponent(path)}" data-dark-toggle rel="nofollow" role="button" aria-label="${t('common.dark_mode')}" title="${t('common.dark_mode')}"${viewerAttribute(viewer, 'guest', true)}><svg class="theme-moon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7Z"/></svg><svg class="theme-sun" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/></svg></a>`;

const themeReturnPages = ['/', '/official', '/register', '/reset-password'];
function switchTheme(request, url) {
  requireValue(request.method === 'GET', 405, msg('common.action_isnt_available_here'));
  const to = url.searchParams.get('to');
  const saved = ['dark', 'light'].includes(to) ? to + '; Path=/; Max-Age=34560000' : '; Path=/; Max-Age=0';
  return new Response(null, { status: 303, headers: { ...privateHeaders, Location: themeReturnPages.includes(url.searchParams.get('next')) ? url.searchParams.get('next') : safeReturnPath(url.searchParams.get('next')) ?? '/home', 'Set-Cookie': themeCookie + '=' + saved + '; Secure; SameSite=Lax' } });
}
