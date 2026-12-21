// Public member list. Station-master decision (2026-12-19): anyone may edit
// general data (nickname, weight, preference) from the front page; name and
// active/inactive stay staff-only, and race-registration data (name,
// contact, birthday, notes, ...) is never shown here. The social account
// is the one general field never displayed: the public form can write or
// clear it, but its stored value is never rendered or returned.
const publicMemberPageSize = 30;
const publicPreferenceLabels = { '': '未設定', L: '左槳', R: '右槳', both: '均可', 'L>R': '左>右', 'R>L': '左<右' };
const formatSerial = serial => String(serial).padStart(3, '0');

async function publicMembers(db, query, page) {
  const keyword = query.trim();
  const serialKeyword = /^#?\d+$/.test(keyword) ? String(Number(keyword.replace(/^#/, ''))) : keyword;
  const like = '%' + keyword.replace(/[\\%_]/g, char => '\\' + char) + '%';
  const where = "active=1 AND (?='' OR nickname LIKE ? ESCAPE '\\' OR CAST(serial_no AS TEXT)=?)";
  const total = (await sql(db, 'SELECT COUNT(*) AS count FROM dispatch_members WHERE ' + where,
    keyword, like, serialKeyword).first()).count;
  const pages = Math.max(1, Math.ceil(total / publicMemberPageSize));
  const current = Math.min(Math.max(1, page), pages);
  const rows = (await sql(db,
    'SELECT id,serial_no,nickname,weight,preference,version,updated_at FROM dispatch_members WHERE ' + where +
    ' ORDER BY serial_no LIMIT ? OFFSET ?',
    keyword, like, serialKeyword, publicMemberPageSize, (current - 1) * publicMemberPageSize).all()).results;
  return { rows, total, page: current, pages };
}

function publicMembersContent({ rows, total, page, pages }, query, theme, notice) {
  const link = target => escapeHtml(themedUrl('/members', theme,
    new URLSearchParams({ ...(query ? { q: query } : {}), page: String(target) }).toString()));
  const item = member => {
    const label = member.nickname || '隊員#' + formatSerial(member.serial_no);
    return `<li class="member-row"><strong class="member-name">#${formatSerial(member.serial_no)} ${escapeHtml(label)}</strong>
<span class="member-meta">${member.weight == null ? '體重未知' : escapeHtml(member.weight) + ' kg'}·${escapeHtml(publicPreferenceLabels[member.preference] ?? member.preference)}</span>
<details class="member-edit"><summary>編輯</summary>
<form class="admin-form" method="post" action="${escapeHtml(themedUrl('/members', theme))}">
<input type="hidden" name="id" value="${escapeHtml(member.id)}">
<input type="hidden" name="version" value="${member.version}">
<div class="form-grid"><label>暱稱<input name="nickname" maxlength="100" value="${escapeHtml(member.nickname)}"></label>
<label>常用體重（公斤）<input name="weight" inputmode="decimal" value="${escapeHtml(member.weight ?? '')}" placeholder="選填"></label>
<label>槳側偏好<select name="preference">${preferences.map(value =>
  `<option value="${escapeHtml(value)}"${member.preference === value ? ' selected' : ''}>${publicPreferenceLabels[value]}</option>`).join('')}</select></label>
<label>社群帳號類型<select name="social_type"><option value="">不變更</option><option value="line">Line</option><option value="instagram">Instagram</option></select></label>
<label>社群帳號<input name="social_account" maxlength="100" placeholder="不公開展示，留空不變更"></label></div>
<label class="check"><input type="checkbox" name="social_clear" value="1">清除社群帳號</label>
<p><small>社群帳號不會展示在隊員清單。一般資料最後更新：${member.updated_at ? escapeHtml(new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(member.updated_at))) : '尚未更新'}</small></p>
<div class="admin-actions"><button>儲存一般資料</button></div></form></details></li>`;
  };
  return `<main id="main" class="section wrap"><p class="kicker">彩虹重擊龍舟隊</p><h1>隊員清單</h1>
${notice ? '<p role="status">' + escapeHtml(notice) + '</p>' : ''}
<section class="admin-card"><form class="admin-form" method="get" action="/members">
${theme === 'campaign' ? '<input type="hidden" name="theme" value="campaign">' : ''}
<label>搜尋暱稱或流水號<input type="search" name="q" value="${escapeHtml(query)}" placeholder="輸入暱稱或流水號"></label>
<div class="admin-actions"><button>搜尋</button>${query ? '<a href="' + escapeHtml(themedUrl('/members', theme)) + '">清除搜尋</a>' : ''}</div></form>
<p>共 ${total} 位隊員；第 ${page} / ${pages} 頁（每頁 ${publicMemberPageSize} 位）</p>
${rows.length ? '<ul class="admin-list member-list">' + rows.map(item).join('') + '</ul>' : '<p>沒有符合條件的隊員。</p>'}
<div class="admin-actions">${page > 1 ? '<a class="button subtle" href="' + link(page - 1) + '">上一頁</a>' : ''}
<span>第 ${page} / ${pages} 頁</span>
${page < pages ? '<a class="button subtle" href="' + link(page + 1) + '">下一頁</a>' : ''}</div></section></main>`;
}

async function publicMemberEdit(db, request, url) {
  requireSameOrigin(request);
  requireValue(request.headers.get('Content-Type')?.split(';')[0] === 'application/x-www-form-urlencoded',
    415, '需要表單請求。');
  await rateLimit(db, [['public-member-ip:' + (request.headers.get('CF-Connecting-IP') ?? 'unknown'), 30]]);
  const raw = await request.text();
  requireValue(raw.length <= 20000, 413, '內容過長。');
  const form = new URLSearchParams(raw);
  const id = form.get('id') ?? '';
  const prior = await sql(db,
    'SELECT id,name,active,version FROM dispatch_members WHERE id=?', id).first();
  requireValue(prior?.active, 404, '找不到這位隊員。');
  const version = Number(form.get('version'));
  requireValue(Number.isInteger(version) && version === prior.version,
    409, '資料已變更，請重新整理後重試。');
  // Only general fields are read from the form; name/active/notes in a
  // crafted submission are ignored (notes are race data). memberData reuses
  // the staff validation rules, with the stored name so a nickname may be
  // cleared when a name exists.
  const member = memberData({ name: prior.name, nickname: form.get('nickname') ?? '',
    weight: form.get('weight') ?? '', preference: form.get('preference') ?? '' });
  // Social account is write-only here: the stored value is never rendered
  // into the public page. Blank keeps it; the clear checkbox removes it.
  const socialClear = form.get('social_clear') === '1';
  const social = socialClear ? { socialType: null, socialAccount: null }
    : (form.get('social_account') ?? '').trim()
      ? socialData({ social_type: form.get('social_type') ?? '', social_account: form.get('social_account') })
      : null;
  const results = await db.batch([
    sql(db, 'UPDATE dispatch_members SET nickname=?,weight=?,preference=?,updated_at=?' +
      (social ? ',social_type=?,social_account=?' : '') + ',version=version+1 ' +
      'WHERE id=? AND version=? AND active=1',
      member.nickname, member.weight, member.preference, timestamp(),
      ...(social ? [social.socialType, social.socialAccount] : []), id, version),
    auditAfterWrite(db, { username: 'public' }, ['dispatch.member'], id),
  ]);
  requireValue(results[0].meta.changes === 1, 409, '資料已變更，請重新整理後重試。');
}

async function membersPage(request, env, url, theme) {
  const db = env.DB;
  let notice = url.searchParams.get('saved') === '1' ? '一般資料已儲存，謝謝你。' : '';
  let status = 200;
  if (request.method === 'POST') {
    try {
      await publicMemberEdit(db, request, url);
      return new Response(null, { status: 303, headers: { ...privateHeaders,
        Location: themedUrl('/members', theme, 'saved=1') } });
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      status = error.status;
      notice = error.message;
    }
  } else {
    requireValue(request.method === 'GET', 405, '此操作不適用。');
  }
  const query = (url.searchParams.get('q') ?? '').slice(0, 100);
  const page = Math.max(1, Math.floor(Number(url.searchParams.get('page'))) || 1);
  const data = await publicMembers(db, query, page);
  return { content: publicMembersContent(data, query, theme, notice), status };
}
