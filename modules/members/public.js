// 登入後隊員頁面的外框；內容由 client.js 向 API 取得。
// 必須由前端取得：LINE 導回屬跨站導覽，該次請求不會帶 SameSite=Strict 的登入 Cookie。
const publicPreferenceLabels = { '': msg('common.not_set'), L: msg('common.left'), R: msg('common.right'), both: msg('common.either'), 'L>R': msg('common.left_right'), 'R>L': msg('common.right_left') };
const formatSerial = serial => String(serial).padStart(3, '0');
const memberViews = { '/home': ['home', msg('common.overview')], '/members': ['me', msg('members.my_profile')], '/race-entry': ['races', msg('common.my_races')],
  '/register': ['register', msg('common.member_registration')], '/reset-password': ['reset', msg('members.set_new_password')] };

function memberPage(path, t) {
  const [view, title] = memberViews[path];
  return `<main id="main" class="section wrap member-page">${['me', 'races'].includes(view) ? '<p class="page-back"><a href="/home">' + t('common.back_member_home') + '</a></p>' : '<p class="kicker">' + t('common.rainbow_punch_dragon_boat_team') + '</p>'}<h1${view === 'home' ? ' class="sr-only"' : ''}>${t(title)}</h1>
<div data-member-flash role="status" aria-live="polite"></div>
<div id="member-app" data-view="${view}">${siteLoading(t('common.loading'))}</div>
<noscript>${t('common.enable_javascript')}</noscript></main>`;
}
