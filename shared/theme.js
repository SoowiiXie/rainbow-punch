// 深色模式：沒選過時跟手機或電腦的設定走，選過就記在一般 Cookie（不含個資）。
// 深色樣式由 scripts/dark-css.cjs 在建置時從原本的樣式算出，網址是 /dark/ 加原檔名；這裡只決定什麼時候套用。列印一律用淺色。
const themeCookie = 'rp_theme';
const themeChoices = { auto: ['screen and (prefers-color-scheme:dark)', msg('common.dark_auto')], dark: ['screen', msg('common.dark_on')], light: ['not all', msg('common.dark_off')] };
const requestTheme = request => (request.headers.get('Cookie') ?? '').match(/(?:^|;\s*)rp_theme=(dark|light)(?:;|$)/)?.[1] ?? 'auto';
// color-scheme 寫在最前面，樣式還沒載入時瀏覽器就用對的底色，切換頁面不會先閃白。頁首兩種模式同色，theme-color 不用換。
const withDarkStyles = (html, theme) => html.replace('<meta name="viewport"', `<meta name="color-scheme" content="${{ auto: 'light dark', dark: 'dark', light: 'light' }[theme]}">$&`).replace(/<link rel="stylesheet" href="(\/[\w-]+\.css)">/g, (link, path) => link + `<link rel="stylesheet" href="/dark${path}" media="${themeChoices[theme][0]}">`);

// 收在個人選單；和語言一樣，選了就記住並回到原頁。
const themeLinks = (path, theme, t) => `<div class="language-links" role="group" aria-label="${t('common.dark_mode')}">${Object.entries(themeChoices).map(([code, [, label]]) => `<a href="/theme?to=${code}&amp;next=${encodeURIComponent(path)}" data-language rel="nofollow"${code === theme ? ' aria-current="true"' : ''}>${t(label)}</a>`).join('')}</div>`;

function switchTheme(request, url) {
  requireValue(request.method === 'GET', 405, msg('common.action_isnt_available_here'));
  const to = url.searchParams.get('to');
  const saved = ['dark', 'light'].includes(to) ? to + '; Path=/; Max-Age=34560000' : '; Path=/; Max-Age=0';
  return new Response(null, { status: 303, headers: { ...privateHeaders, Location: safeReturnPath(url.searchParams.get('next')) ?? '/home', 'Set-Cookie': themeCookie + '=' + saved + '; Secure; SameSite=Lax' } });
}
