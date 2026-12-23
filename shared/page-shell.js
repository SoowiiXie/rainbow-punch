const instagram = 'https://www.instagram.com/rainbowpunch.tw/';
// 共用導覽與首頁功能卡片。bar 為登入後留在頁首的主要入口，其餘收進個人選單；訪客看得到 guest 的入口。
// viewer 為最低身分：guest 所有人、member 登入後、staff 幹部。
// 只決定顯示哪些入口，不是權限控制；頁面與 API 一律自行驗權。沒有 title 的只出現在導覽。
const routes = [
  { url: '/home', viewer: 'guest', bar: true, nav: msg('common.members'), guestNav: msg('common.log_in_sign_up'), title: msg('common.member_home'),
    description: msg('common.log_in_see_reminders_notices_own') },
  { url: '/members', viewer: 'member', nav: msg('common.profile_account_settings') },
  { url: '/calendar', viewer: 'member', nav: msg('common.calendar') },
  { url: '/training', viewer: 'member', nav: msg('common.practice_availability') },
  { url: '/attendance', viewer: 'member', nav: msg('common.my_attendance') },
  { url: '/activities', viewer: 'member', nav: msg('common.activity') },
  { url: '/fees', viewer: 'member', nav: msg('common.my_payments'), title: msg('common.member_payments'),
    description: msg('common.report_payments_for_dues_activities_races') },
  { url: '/race-entry', viewer: 'member', nav: msg('common.my_races') },
  { url: '/dispatch', viewer: 'member', nav: msg('common.my_boats'), title: msg('common.boat_lineups'),
    description: msg('common.see_published_boats_seats') },
  { url: '/river', viewer: 'guest', nav: msg('common.river_cams'), title: msg('common.live_river_cameras'),
    description: msg('common.check_river_before_head_out') },
  { url: '/central', viewer: 'staff', bar: true, nav: msg('common.staff_console'), title: msg('common.team_management'),
    description: msg('common.for_staff_manage_notices_team_work') },
];
const viewerLevels = ['guest', 'member', 'staff'];
const viewerOf = account => !account || account.must_change ? 'guest' : isStaff(account) ? 'staff' : 'member';
// 入口的顯示屬性：minimum 為最低身分；only 為 'guest' 時只給訪客看。登入狀態在頁面內改變時由 navigation.js 依同樣規則切換。
const viewerAttribute = (viewer, minimum, only = false) => ` data-viewer="${only ? 'only-' : ''}${minimum}"${(only ? viewer === minimum : viewerLevels.indexOf(viewer) >= viewerLevels.indexOf(minimum)) ? '' : ' hidden'}`;

// 加入主畫面後的名稱與圖示。刻意使用中性名稱，避免在手機上顯示隊伍身分；不要加入隊名、彩虹或吉祥物。
const webManifest = {
  id: '/home', name: '隊務', short_name: '隊務', lang: 'zh-Hant', start_url: '/home', scope: '/', display: 'standalone',
  background_color: '#ffffff', theme_color: '#475569',
  icons: [
    { src: '/app/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/app/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/app/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

