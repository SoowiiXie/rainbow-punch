// 選單項目與 /match 的畫面。API、規則與開放方式見同目錄 README.md。
// 這個檔案只有開放的人下載得到：notifications/client.js 看到登入狀態有標記才載入，由下面這段在個人選單補一行。
(() => {
  const lineBot = document.querySelector('[data-account-menu] .account-panel a[target="_blank"]');
  if (!lineBot || document.querySelector('[data-extra-link]')) return;
  const link = Object.assign(document.createElement('a'), { href: '/match', textContent: t('match.title') });
  link.insertAdjacentHTML('afterbegin', '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="8.5" y="4" width="11.5" height="16" rx="2"/><path d="M5.5 6.5 4.7 6.7a1.5 1.5 0 0 0-1.1 1.8l2.4 9.7M14.25 15.3c-2-1.500-3-2.600-3-3.900a1.6 1.6 0 0 1 3-.8 1.600 1.600 0 0 1 3 .8c0 1.300-1 2.400-3 3.900Z"/></svg>');
  link.dataset.extraLink = '';
  if (location.pathname === '/match') { link.setAttribute('aria-current', 'page'); lineBot.closest('details').open = true; }
  lineBot.after(link);
})();

(() => {
  const root = document.querySelector('#match-app');
  if (!root || 'ready' in root.dataset) return; // 通知腳本可能再載入一次
  root.dataset.ready = '';

  const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => escapes[character]);
  const labels = [['L', t('match.tag_left')], ['L>R', t('match.tag_leaning_left')], ['both', t('match.tag_either')], ['R>L', t('match.tag_leaning_right')], ['R', t('match.tag_right')]];
  const labelNames = Object.fromEntries(labels);
  const choices = [...labels, [null, t('match.tag_side')]]; // API 的 null＝Side：不分左右，誰都可以遇到
  const sides = { L: t('common.left'), 'L>R': t('common.left_right'), both: t('common.either'), 'R>L': t('common.right_left'), R: t('common.right') };
  const photoSide = 1600;
  const refillAt = 4;
  const bioLimit = 30; // 320 px 寬的手機，中文兩行剛好 30 個字；後端上限是 100
  // 以看到的字數計算，組合表情（彩虹旗、膚色、家庭）算一個字，與 bio.js 相同。
  const segmenter = Intl.Segmenter ? new Intl.Segmenter('zh-TW', { granularity: 'grapheme' }) : null;
  const countOf = text => segmenter ? [...segmenter.segment(text)].length : [...text].length;
  const tidy = text => text.replace(/\s+/g, ' ').trim();

  let me;
  let view = '';
  let draft = null; // 還沒儲存的設定；切換分頁不會不見
  let queue = [];
  let swiped = new Set(); // 已送出的 ref：補卡片時可能還沒寫入，避免同一張再出現
  let finished = false;
  let refilling = false;
  let pairs = [];
  let moving = false;
  let directions = []; // 這次進來滑過的方向，退回時從同一邊回來
  let sending = Promise.resolve();
  // 滑卡、上一步等依序送出：「上一步」退的是伺服器上最近一筆，滑得快時順序不能亂。
  const inOrder = action => {
    const result = sending.then(action);
    sending = result.catch(() => {});
    return result;
  };

  root.innerHTML = `<nav class="match-tabs" aria-label="${t('match.title')}" hidden></nav><div data-view></div><p class="match-toast" role="status"></p><dialog class="match-ask"></dialog><dialog class="match-hit"></dialog>`;
  const [tabs, stage, toast, askBox, hitBox] = root.children;

  // ---- API ----
  async function api(path = '', method = 'GET', body) {
    const form = body instanceof FormData;
    let response;
    let data = {};
    try {
      response = await fetch('/api/match' + path, { method, credentials: 'same-origin', headers: body === undefined || form ? {} : { 'Content-Type': 'application/json' }, body: body === undefined || form ? body : JSON.stringify(body) });
      data = await response.json();
    } catch { /* 連不上或回應不是 JSON，用下面的通用訊息 */ }
    if (response?.status === 401) location.assign('/home');
    if (!response?.ok) throw Object.assign(new Error(i18nError(data, t('match.try_again'))), { status: response?.status, code: data.code });
    return data;
  }
  const isGone = error => error.code === 'match.no_longer_available';

  let toastTimer;
  function say(message) {
    toast.textContent = message;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 3000);
  }
  // 送出期間停用按鈕；失敗時顯示原因並恢復。
  async function busy(button, action) {
    if (button) button.disabled = true;
    try { await action(); } catch (error) {
      if (error.code === 'match.join_first') await start(); // 在別的裝置退出了
      say(error.message);
    } finally { if (button) button.disabled = false; }
  }
  function ask(title, text, confirm, style = 'match-danger') {
    askBox.innerHTML = `<h2>${title}</h2><p>${text}</p><div><button type="button" class="match-plain" value="no">${t('match.not_now')}</button><button type="button" class="${style}" value="yes">${confirm}</button></div>`;
    askBox.returnValue = '';
    askBox.showModal();
    return new Promise(resolve => askBox.addEventListener('close', () => resolve(askBox.returnValue === 'yes'), { once: true }));
  }
  askBox.addEventListener('click', ({ target }) => { if (target.value) askBox.close(target.value); });

  // ---- 共用零件 ----
  const water = '<svg viewBox="0 0 400 560" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".16"><path d="M-20 70q35-26 70 0t70 0 70 0 70 0 70 0 70 0M-55 150q35-26 70 0t70 0 70 0 70 0 70 0 70 0M-20 430q35-26 70 0t70 0 70 0 70 0 70 0 70 0M-55 510q35-26 70 0t70 0 70 0 70 0 70 0 70 0"/></g></svg>';
  // 沒有標籤的人用水色系，依隨機的 ref 換深淺，不用橘紫以免看起來像標籤。
  const shade = person => labelNames[person.label] ? tone(person.label) : 'match-water-' + parseInt(person.ref?.[0] ?? 0, 16) % 4;
  const tone = label => labelNames[label] ? 'match-tone-' + labels.findIndex(([code]) => code === label) : '';
  const initial = person => `<span class="match-initial ${shade(person)}">${water}<b>${esc([...person.nickname][0])}</b></span>`;
  const picture = person => `<div class="match-picture" data-picture>${initial(person)}${person.photo_url ? `<img src="${esc(person.photo_url)}" alt="">` : ''}</div>`;
  // undefined＝還沒選，不顯示；null＝Side，五個點都亮。
  const scale = label => label === undefined ? '' : `<div class="match-scale${label === null ? ' any' : ''}"><i aria-hidden="true">${labels.map(([code]) => `<u${code === label ? ` class="on ${tone(code)}"` : ''}></u>`).join('')}</i><span>${label === null ? t('match.tag_side') : labelNames[label]}</span></div>`;
  // 介紹是對方打的純文字：一定要跳脫，不變成連結，也不讓瀏覽器翻譯。高度由 match.css 限制。
  const intro = person => person.bio ? `<p class="match-bio" dir="auto" translate="no">${esc(person.bio)}</p>` : '';
  // 基本卡（還沒開始玩的人）有 side 欄位，用一般槳側文字；完整卡用本人選的標籤。
  const detail = person => `<div class="match-info"><h2>${esc(person.nickname)}</h2>${'side' in person ? (sides[person.side] ? `<p>${sides[person.side]}</p>` : '') : scale(person.label)}${person.weight ? `<p>${t('match.weight_kg', { weight: person.weight })}</p>` : ''}${intro(person)}</div>`;
  const contact = (name, shown, value) => value ? `<div class="match-contact"><div><span>${name}</span><b>${esc(shown)}</b></div><button type="button" class="match-plain" data-copy="${esc(value)}">${t('match.copy')}</button></div>` : '';
  const contacts = person => {
    const list = contact('LINE ID', person.line, person.line) + contact('Instagram', '@' + String(person.instagram ?? '').replace(/^@/, ''), person.instagram);
    return list && `<div class="match-contacts">${list}</div>`;
  };
  const astroLabels = { Sun: t('synastry.sun'), Moon: t('synastry.moon'), Mercury: t('synastry.mercury'), Venus: t('synastry.venus'), Mars: t('synastry.mars'), Jupiter: t('synastry.jupiter'), Saturn: t('synastry.saturn'), Uranus: t('synastry.uranus'), Neptune: t('synastry.neptune'), Pluto: t('synastry.pluto'), Ascendant: t('synastry.ascendant'), Midheaven: t('synastry.midheaven') };
  const astroKinds = { 0: t('synastry.conjunction'), 60: t('synastry.sextile'), 90: t('synastry.square'), 120: t('synastry.trine'), 180: t('synastry.opposition') };
  function astroResult(person) {
    if (!person.synastry) return '';
    const { aspects, houses, reverseHouses, ziwei } = person.synastry;
    const fold = (title, content, kind = '') => `<details class="match-astro-fold ${kind}"><summary>${title}</summary>${content}</details>`;
    const subsection = (title, content) => `<section class="match-astro-section"><h4>${title}</h4>${content}</section>`;
    const houseList = (list, title) => list.length ? subsection(title, `<ul class="astro-house-list">${list.map(({ body, house }) => `<li>${rpAstroIcons.body(body,astroLabels[body])} · ${t('synastry.house')} ${house}</li>`).join('')}</ul>`) : '';
    const items = aspects.map(({ a, b, kind, orb }) => { const note = rpAstroText.aspect(a,b,kind,true,t); return `<li>${rpAstroIcons.combination(a,b,kind,astroKinds[kind],esc(me.nickname)+' · '+astroLabels[a],esc(person.nickname)+' · '+astroLabels[b],orb)}<p class="astro-interpret"><strong>${note.heading}：</strong><br>${note.text}</p></li>`; });
    // 和迷阿論命一樣：先列最接近的幾組，其餘收起來。
    const block = rows => `<ul class="astro-match-aspects">${rows.join('')}</ul>`;
    const aspectList = items.length ? block(items.slice(0, 5)) + (items.length > 5 ? `<details class="astro-more"><summary>${t('synastry.more_aspects', { count: items.length - 5 })}</summary>${block(items.slice(5))}</details>` : '') : `<p>${t('synastry.no_aspects')}</p>`;
    const western = fold(t('synastry.zi_western'), subsection(t('synastry.cross_aspects'), aspectList) + houseList(houses,t('match.synastry_my_houses')) + houseList(reverseHouses,t('match.synastry_their_houses')));
    const eastern = ziwei ? fold(t('synastry.zi_title'),rpZiwei.renderMatch(ziwei,t,[me.nickname,person.nickname]),'match-ziwei') : '';
    return `<section class="match-box match-astro"><h3 class="match-astro-title">${t('synastry.title')}</h3><p class="match-small">${t('match.synastry_result_note')}</p>${western}${eastern}</section>`;
  }
  const toggle = (name, title, note, checked) => `<label class="match-switch"><b>${title}${note ? `<span>${note}</span>` : ''}</b><input type="checkbox" name="${name}"${checked ? ' checked' : ''}></label>`;

  // 船上的字（match.boat，與功能名稱分開）兩字一排放進座位；字數多或有空格（例如英文）只畫空船。
  function boat(name) {
    const letters = [...name];
    const fits = letters.length <= 6 && !/\s/.test(name);
    const rows = fits ? Math.ceil(letters.length / 2) : 2;
    const height = 46 + rows * 118;
    const row = index => {
      const y = 30 + index * 118;
      const seat = side => {
        const letter = fits ? letters[index * 2 + side] : '';
        return letter === undefined ? '' : `<rect x="${122 + side * 80}" y="${y}" width="76" height="98" rx="12" fill="${side ? '#6a43c2' : '#e87420'}"/><text x="${160 + side * 80}" y="${y + 69}" text-anchor="middle" font-size="58" font-weight="900" fill="#fff">${esc(letter)}</text>`;
      };
      return `<path d="M128 ${y + 34} 44 ${y + 72}M272 ${y + 34}l84 38" stroke="#ffd9a0" stroke-width="10" stroke-linecap="round"/><path d="M50 ${y + 58}l14 26-34 18q-14-4-10-22zM350 ${y + 58}l-14 26 34 18q14-4 10-22z" fill="#ffd9a0"/>${seat(0)}${seat(1)}`;
    };
    return `<svg viewBox="0 0 400 ${height}" aria-hidden="true"><path d="M14 40q16-12 32 0t32 0M330 78q16-12 32 0t32 0M8 ${height - 50}q16-12 32 0t32 0M320 ${height - 18}q16-12 32 0t32 0" fill="none" stroke="#2f8790" stroke-width="5" stroke-linecap="round"/><path d="M108-40h184v${height + 80}H108z" fill="#b9692f" stroke="#ffd9a0" stroke-width="9"/>${Array.from({ length: rows }, (_, index) => row(index)).join('')}</svg>`;
  }

  // ---- 畫面 ----
  const undoButton = `<button type="button" class="match-plain match-undo" data-do="undo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11H9"/></svg>${t('match.undo')}</button>`;
  const views = {
    join() {
      const see = [[t('match.see_photo'), t('match.see_photo_text')], [t('match.tag_title'), t('match.see_tag_text')], [t('match.bio'), t('match.see_bio_text')], ...(me.show_weight ? [[t('match.see_weight'), t('match.see_weight_text')]] : []), [t('match.see_contact'), t('match.see_contact_text')]];
      const enter = !me.eligible ? `<p class="match-note">${{ nickname: t('match.need_nickname'), birthday: t('match.need_birthday'), age: t('match.need_adult') }[me.reason] ?? t('match.need_member')}</p>${['nickname', 'birthday'].includes(me.reason) ? `<a class="match-main" href="/members">${t('match.open_profile')}</a>` : ''}`
        : `<div class="match-stack"><button type="button" class="match-main" data-do="join">${t('match.start')}</button><p class="match-small">${t('match.start_agree')}</p></div>`;
      return `<section class="match-join"><div class="match-hero">${boat(t('match.boat'))}</div><div class="match-wrap"><h2>${t('match.hero')}</h2>
<div class="match-how"><p><strong>${t('match.swipe_left')}</strong>${t('match.swipe_left_text')}</p><p><strong>${t('match.swipe_right')}</strong>${t('match.swipe_right_text')}</p><p><strong>${t('match.mutual')}</strong>${t('match.mutual_text')}<br>${t('match.join_synastry')}</p></div>
<div><h3>${t('match.see_title')}</h3><dl>${see.map(([name, text]) => `<div><dt>${name}</dt><dd>${text}</dd></div>`).join('')}</dl><p class="match-small">${t('match.who_sees')}</p></div>
${enter}
${me.eligible ? `<div class="match-box"><h3>${t('match.basic_card')}</h3><p class="match-small">${me.show_weight ? t('match.basic_card_text') : t('match.basic_card_text_no_weight')}</p>${toggle('closed', t('match.hide_card'), me.visible ? '' : t('match.card_hidden'), !me.visible)}</div>` : ''}</div></section>`;
    },
    play() {
      if (!queue.length && !finished) return `<section class="match-empty"><p>${t('common.loading')}</p></section>`;
      if (queue.length) return `<section class="match-play"><div class="match-deck">${queue[1] ? card(queue[1], true) : ''}${card(queue[0])}</div><div class="match-actions">${undoButton}<button type="button" class="match-plain" data-do="pass"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m6-6-6 6 6 6"/></svg>${t('match.pass')}</button><button type="button" class="match-main" data-do="like">${t('match.like')}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg></button></div></section>`;
      return `<section class="match-empty"><svg viewBox="0 0 240 94" aria-hidden="true"><path d="M8 40q112 26 224-6-14 34-46 38H58Q22 70 8 40z" fill="#b9692f" stroke="#e9b878" stroke-width="5"/><path d="M80 14v50M120 14v52M160 12v50" stroke="#0c5560" stroke-width="6" stroke-linecap="round"/><path d="M10 86q14-9 28 0t28 0 28 0 28 0 28 0 28 0 28 0 24 0" fill="none" stroke="#0c5560" stroke-width="5" stroke-linecap="round"/></svg><h2>${t('match.done')}</h2><p>${t('match.done_text')}</p><button type="button" class="match-main" data-do="reset">${t('match.reset')}</button>${undoButton}</section>`;
    },
    pairs() {
      const row = person => `<details class="match-row"><summary><span class="match-thumb">${picture(person)}</span><div><h3>${esc(person.nickname)}</h3>${intro(person)}</div><small>${person.synastry ? t('match.see_contacts_synastry') : t('match.see_contacts')}</small></summary><div>${contacts(person) || `<p class="match-small">${t('match.no_contact')}</p>`}${astroResult(person)}<button type="button" class="match-quiet" data-do="unpair" data-ref="${person.ref}">${t('match.unpair')}</button></div></details>`;
      return `<section class="match-wrap"><h2>${t('match.pairs_title')}</h2>${pairs.length ? pairs.map(row).join('') : `<p>${t('match.pairs_empty')}</p><button type="button" class="match-main" data-tab="play">${t('match.go_swipe')}</button>`}</section>`;
    },
    card() {
      draft ??= me.joined ? { label: me.profile.label, bio: me.profile.bio ?? '', photo: me.profile.photo, line: me.profile.share_line, instagram: me.profile.share_instagram }
        : { label: me.suggested_label ?? undefined, bio: '', photo: 'none', line: false, instagram: false };
      const { line_photo: linePhoto, line, instagram } = me.available;
      return `<section class="match-wrap match-settings"><h2>${me.joined ? t('match.tab_card') : t('match.check_card')}</h2>
<div class="match-box match-mine"><div class="match-mini" data-mini></div><div class="match-stack"><h3>${t('match.photo')}</h3><label class="match-upload"><span>${t('match.upload')}</span><input type="file" name="photo" accept="image/jpeg,image/png"></label>${linePhoto ? `<button type="button" class="match-plain" data-do="line-photo">${t('match.use_line_photo')}</button>` : ''}<button type="button" class="match-plain" data-do="no-photo">${t('match.no_photo')}</button></div><p class="match-small" data-mini-note></p></div>
<div class="match-box"><h3><label for="match-bio">${t('match.bio')}</label></h3><textarea id="match-bio" name="bio" rows="2" autocomplete="off" aria-describedby="match-bio-note match-bio-left" placeholder="${t('match.bio_example')}">${esc(draft.bio)}</textarea><div class="match-count"><p class="match-small" id="match-bio-note">${t('match.bio_note')}</p><p id="match-bio-left" data-bio-left></p></div><p class="match-error" data-bio-error role="alert"></p></div>
<div class="match-box"><h3 id="match-tag-title">${t('match.tag_title')}</h3><div class="match-five" role="radiogroup" aria-labelledby="match-tag-title">${choices.map(([code, name], index) => `<label class="match-stop-${index}"><input type="radio" name="label" value="${code ?? ''}"${draft.label === code ? ' checked' : ''}><span></span>${name}</label>`).join('')}</div><p class="match-small">${t('match.tag_side_note')}</p>${me.suggested_label ? `<p class="match-small">${t('match.tag_note')}</p>` : ''}<p class="match-small" data-tag-error role="alert">${draft.label === undefined ? t('match.tag_choose') : ''}</p></div>
<div class="match-box"><h3>${t('match.give_title')}</h3>${line ? toggle('line', 'LINE ID', t('match.give_note'), draft.line) : ''}${instagram ? toggle('instagram', 'Instagram', t('match.give_note'), draft.instagram) : ''}${line && instagram ? '' : `<p class="match-small">${line || instagram ? t('match.give_more') : t('match.give_nothing')} <a href="/members">${t('match.open_profile')}</a></p>`}</div>
<button type="button" class="match-main" data-do="save">${me.joined ? t('match.save') : t('match.save_start')}</button>
${me.joined ? `<button type="button" class="match-plain" data-do="reset">${t('match.reset')}</button><div class="match-box"><h3>${t('match.hide_card')}</h3><p class="match-small">${t('match.quit_note')}</p><button type="button" class="match-quiet" data-do="quit">${t('match.quit')}</button></div>` : ''}</section>`;
    },
  };
  const card = (person, behind = false) => `<article class="match-card${behind ? ' behind' : ''}"${behind ? ' aria-hidden="true"' : ` data-card aria-label="${esc(person.nickname)}"`}>${picture(person)}${behind ? '' : `<span class="match-mark pass">${t('match.pass')}</span><span class="match-mark like">${t('match.like')}</span>`}${detail(person)}${behind ? '' : `<button type="button" class="match-hide" data-do="hide">${t('match.hide')}</button>`}</article>`;

  function mini(textOnly = false) {
    const { label, bio, photo, preview } = draft;
    const saved = photo === me.profile?.photo ? me.profile.photo_url : null;
    const mine = { nickname: me.nickname, label, bio: tidy(bio), weight: me.show_weight ? me.weight : null, photo_url: photo === 'none' ? null : preview ?? saved };
    const box = stage.querySelector('[data-mini]');
    if (textOnly) box.querySelector('.match-info').outerHTML = detail(mine); // 打字時不重畫照片，避免閃爍
    else box.innerHTML = picture(mine) + detail(mine);
    const left = bioLimit - countOf(tidy(bio));
    const counter = stage.querySelector('[data-bio-left]');
    counter.textContent = left < 0 ? t('match.bio_over', { count: -left }) : t('match.bio_left', { count: left });
    counter.classList.toggle('over', left < 0);
    stage.querySelector('[data-mini-note]').textContent = photo === 'line' && !saved ? t('match.line_photo_note') : t('match.preview_note');
  }

  function show(next = view) {
    const focused = document.activeElement?.closest?.('[data-tab],[data-do]')?.dataset;
    const changed = next !== view;
    view = next;
    stage.innerHTML = views[view]();
    tabs.hidden = !me.joined;
    tabs.innerHTML = [['play', t('match.tab_play')], ['pairs', t('match.tab_pairs')], ['card', t('match.tab_card')]].map(([name, text]) => `<button type="button" data-tab="${name}"${name === view ? ' aria-current="page"' : ''}>${text}${name === 'pairs' && pairs.length ? ' ' + pairs.length : ''}</button>`).join('');
    if (view === 'card') mini();
    if (view === 'play') { fit(); drag(); }
    if (changed) scrollTo(0, 0);
    // 重畫後把鍵盤焦點放回同一個按鈕。
    if (focused) root.querySelector(focused.tab ? `[data-tab="${focused.tab}"]` : `[data-do="${focused.do}"]`)?.focus({ preventScroll: true });
  }
  // 卡片剛好填滿頁首、分頁與下方選單之間。
  function fit() {
    const play = stage.querySelector('.match-play');
    if (play) play.style.setProperty('--match-top', play.getBoundingClientRect().top + scrollY + 'px');
  }
  addEventListener('resize', fit);
  // 照片載不到就露出底下的名字第一個字。error 不會冒泡，所以用 capture。
  root.addEventListener('error', ({ target }) => { if (target.matches?.('[data-picture] img')) target.remove(); }, true);

  // ---- 滑卡 ----
  async function refill() {
    if (refilling || finished) return;
    refilling = true;
    try {
      const { cards } = await api('/cards');
      const fresh = cards.filter(person => !swiped.has(person.ref) && !queue.some(item => item.ref === person.ref));
      queue.push(...fresh);
      finished = !fresh.length;
    } catch (error) {
      finished = !queue.length; // 顯示結束畫面，不一直轉
      throw error;
    } finally { refilling = false; }
  }
  async function deal() { // 畫面上沒有下一張時才需要重畫，避免打斷正在拖的卡片
    const waiting = queue.length < 2;
    await busy(null, refill);
    if (view === 'play' && waiting && !moving) show();
  }
  function forget() { queue = []; swiped = new Set(); finished = false; directions = []; }

  function drag() {
    moving = false;
    const top = stage.querySelector('[data-card]');
    if (!top) return;
    let start = null;
    let distance = 0;
    const draw = () => {
      top.style.transform = `translateX(${distance}px) rotate(${distance / 22}deg)`;
      top.querySelector('.like').style.opacity = Math.max(0, Math.min(1, distance / 90));
      top.querySelector('.pass').style.opacity = Math.max(0, Math.min(1, -distance / 90));
    };
    top.addEventListener('pointerdown', event => {
      if (moving || event.button || event.target.closest('button')) return;
      start = event.clientX;
      distance = 0;
      moving = true;
      top.classList.remove('returning');
      top.setPointerCapture(event.pointerId);
    });
    top.addEventListener('pointermove', event => { if (start !== null) { distance = event.clientX - start; draw(); } });
    const end = event => {
      if (start === null) return;
      start = null;
      moving = false;
      if (event.type === 'pointerup' && Math.abs(distance) > Math.min(95, top.offsetWidth * 0.26)) swipe(distance > 0);
      else { distance = 0; top.classList.add('returning'); draw(); }
    };
    top.addEventListener('pointerup', end);
    top.addEventListener('pointercancel', end);
  }

  async function swipe(like) {
    const person = queue[0];
    const top = stage.querySelector('[data-card]');
    if (!person || !top || moving) return;
    moving = true;
    top.querySelector(like ? '.like' : '.pass').style.opacity = 1;
    top.classList.remove('returning');
    top.classList.add('leaving');
    void top.offsetWidth; // 先套用轉場再移動
    top.style.transform = `translateX(${like ? 130 : -130}%) rotate(${like ? 16 : -16}deg)`;
    swiped.add(person.ref);
    directions.push(like);
    const answer = inOrder(() => api('/swipes', 'POST', { ref: person.ref, like })).catch(error => ({ error }));
    await new Promise(resolve => setTimeout(resolve, matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 280));
    queue = queue.filter(item => item !== person);
    if (view === 'play') show();
    if (queue.length < refillAt) deal();
    const { error, match } = await answer;
    if (error && !isGone(error)) { // 沒送成功：放回最上面，讓人再滑一次。看不到的人直接略過，不說原因。
      swiped.delete(person.ref);
      directions.pop();
      if (error.code === 'match.join_first') { await start(); return say(error.message); }
      queue.unshift(person);
      if (view === 'play' && !moving) show();
      say(error.message);
    } else if (match) {
      pairs = [match, ...pairs.filter(item => item.ref !== match.ref)];
      if (!moving) show();
      celebrate(match);
    }
  }

  function celebrate(person) {
    const mine = { nickname: me.nickname, label: me.profile.label, photo_url: me.profile.photo_url };
    const seat = item => `<figure>${picture(item)}<figcaption>${esc(item.nickname)}</figcaption></figure>`;
    hitBox.innerHTML = `<div class="match-wrap"><h2>${t('match.matched')}</h2><div class="match-pair">${seat(mine)}${seat(person)}</div>${intro(person)}${contacts(person)}<div class="match-stack"><button type="button" class="match-plain" data-next="play" autofocus>${t('match.keep_swiping')}</button><button type="button" class="match-ghost" data-next="pairs">${t('match.open_pairs')}</button></div>${astroResult(person)}</div>`;
    if (!hitBox.open) hitBox.showModal();
  }

  // ---- 照片：手機原圖可能超過 5 MB，先縮到長邊 1600 px 並轉成 JPG ----
  async function shrink(file) {
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { throw new Error(t('match.photo_unreadable')); }
    const ratio = Math.min(1, photoSide / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bitmap.width * ratio)), height: Math.max(1, Math.round(bitmap.height * ratio)) });
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff'; // 透明的 PNG 轉成 JPG 時用白底
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (!blob) throw new Error(t('match.photo_unreadable'));
    return { blob, preview: canvas.toDataURL('image/jpeg', 0.86) };
  }

  // ---- 操作 ----
  const actions = {
    join: () => show('card'), // 同意在第一次儲存時送出
    save: button => busy(button, async () => {
      if (draft.label === undefined) { // 資料沒有槳側，不替他決定
        const hint = stage.querySelector('[data-tag-error]');
        hint.className = 'match-error';
        hint.textContent = t('match.tag_choose');
        stage.querySelector('.match-five').scrollIntoView({ block: 'center' });
        stage.querySelector('[name=label]').focus({ preventScroll: true });
        return;
      }
      const bio = tidy(draft.bio);
      if (countOf(bio) > bioLimit) {
        stage.querySelector('[data-bio-error]').textContent = t('match.bio_too_long', { limit: bioLimit });
        stage.querySelector('[name=bio]').focus();
        return;
      }
      const first = !me.joined;
      const { label, photo, blob, line, instagram } = draft;
      // 上傳照片要先加入，所以先存設定；照片沒傳成功時，其他設定已經存好，可以再試。
      me = await api('/profile', 'PUT', { label, bio: bio || null, share_line: line, share_instagram: instagram, ...(photo !== 'upload' ? { photo } : {}), ...(first ? { consent: true } : {}) });
      await fillOldZiwei();
      if (blob) {
        const form = new FormData();
        form.set('file', blob, 'photo.jpg');
        try { me = await api('/photo', 'POST', form); } catch (error) { show(); throw error; }
      }
      draft = null;
      forget(); // 標籤會影響看得到誰，重新拿卡片
      show(first ? 'play' : 'card');
      say(first ? t('match.hint') : t('match.saved'));
      if (first) await deal();
    }),
    'line-photo'() { Object.assign(draft, { photo: 'line', blob: null, preview: null }); mini(); },
    'no-photo'() { Object.assign(draft, { photo: 'none', blob: null, preview: null }); mini(); },
    like: () => swipe(true),
    pass: () => swipe(false),
    async hide(button) {
      const person = queue[0];
      if (moving || !await ask(t('match.hide_title', { name: esc(person.nickname) }), t('match.hide_text'), t('match.hide'))) return;
      await busy(button, async () => {
        try { await inOrder(() => api('/hide', 'POST', { ref: person.ref })); } catch (error) { if (!isGone(error)) throw error; }
        swiped.add(person.ref);
        queue = queue.filter(item => item !== person);
        show();
        say(t('match.hide_done'));
        if (queue.length < refillAt) await deal();
      });
    },
    // 等待期間不能滑，否則畫面上的卡片會和退回的對不上。
    async undo(button) {
      if (moving) return;
      moving = true;
      let card = null;
      await busy(button, async () => { ({ card } = await inOrder(() => api('/undo', 'POST', {}))); });
      moving = false;
      if (!me.joined) return; // 在別的裝置退出了，busy() 已換成加入頁
      const from = card ? directions.pop() : null;
      if (card) { // null＝對方現在看不到，安靜略過
        swiped.delete(card.ref);
        queue = [card, ...queue.filter(item => item.ref !== card.ref)];
      }
      if (view !== 'play') return;
      show();
      if (card) stage.querySelector('[data-card]').classList.add('arriving', from ? 'from-right' : 'from-left');
    },
    async reset(button) {
      if (!await ask(t('match.reset_title'), t('match.reset_text'), t('match.reset_confirm'), 'match-main')) return;
      await busy(button, async () => {
        const { count } = await inOrder(() => api('/reset', 'POST', {}));
        if (!count) return say(t('match.reset_none'));
        forget();
        show('play'); // 也可能是在「我的卡片」按的
        await deal();
        say(t('match.reset_done'));
      });
    },
    async unpair(button) {
      const person = pairs.find(item => item.ref === button.dataset.ref);
      if (!await ask(t('match.unpair_title', { name: esc(person.nickname) }), t('match.unpair_text'), t('match.unpair'))) return;
      await busy(button, async () => {
        try { await api('/matches/' + person.ref, 'DELETE'); } catch (error) { if (!isGone(error)) throw error; }
        pairs = pairs.filter(item => item !== person);
        show();
        say(t('match.unpair_done'));
      });
    },
    async quit(button) {
      if (!await ask(t('match.quit_title', { name: t('match.title') }), t('match.quit_text'), t('match.quit_confirm'))) return;
      await busy(button, async () => {
        me = await api('/card', 'PUT', { visible: false });
        draft = null;
        pairs = [];
        forget();
        show('join');
        say(t('match.quit_done'));
      });
    },
  };

  root.addEventListener('click', async ({ target }) => {
    const button = target.closest('button');
    if (!button) return;
    const { do: action, tab, next, copy } = button.dataset;
    if (action) await actions[action](button);
    else if (next) { hitBox.close(); if (next !== 'play') open(next); }
    else if (tab) open(tab);
    else if (copy) {
      try { await navigator.clipboard.writeText(copy); button.textContent = t('match.copied'); } catch { button.textContent = t('match.copy_failed'); }
      setTimeout(() => { button.textContent = t('match.copy'); }, 1800);
    }
  });
  async function open(next) {
    show(next);
    if (next === 'play' && queue.length < refillAt) { finished = false; if (!queue.length) show(); await deal(); }
    if (next === 'pairs') await busy(null, async () => { const { matches } = await api('/matches'); if (JSON.stringify(matches) !== JSON.stringify(pairs)) { pairs = matches; if (view === 'pairs') show(); } });
  }

  root.addEventListener('input', ({ target }) => {
    if (target.name !== 'bio') return;
    draft.bio = target.value;
    stage.querySelector('[data-bio-error]').textContent = '';
    mini(true);
  });
  root.addEventListener('change', async ({ target }) => {
    const { name, value, checked, files } = target;
    if (name === 'label') { draft.label = value || null; stage.querySelector('[data-tag-error]').textContent = ''; mini(); }
    if (name === 'line' || name === 'instagram') draft[name] = checked;
    if (name === 'photo' && files[0]) await busy(target, async () => { Object.assign(draft, { photo: 'upload' }, await shrink(files[0])); if (view === 'card') mini(); target.value = ''; });
    // 還沒開始玩的人也可以不要有基本卡。
    if (name === 'closed') await busy(target, async () => {
      try { me = await api('/card', 'PUT', { visible: !checked }); } finally { show(); }
      say(me.visible ? t('match.card_shown') : t('match.card_hidden'));
    });
  });
  document.addEventListener('keydown', event => {
    if (view !== 'play' || askBox.open || hitBox.open || event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    swipe(event.key === 'ArrowRight');
  });

  async function fillOldZiwei() {
    if (!me.ziwei_pending) return;
    try {
      const response = await fetch('/api/synastry',{credentials:'same-origin',cache:'no-store'});
      if (!response.ok) return;
      const {birthday,profile} = await response.json();
      if (!profile?.ziweiPending || profile.stale) return;
      const birth = {date:birthday,time:profile.time,gender:profile.gender};
      const ziwei = rpZiwei.cache(rpZiwei.calculate(birth,'en'));
      await fetch('/api/synastry',{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({...birth,ziwei})});
    } catch { /* 補算失敗不影響滑卡及西洋合盤。 */ }
  }
  async function start() {
    me = await api();
    if (!me.joined) { pairs = []; forget(); return show('join'); }
    await fillOldZiwei();
    ({ matches: pairs } = await api('/matches'));
    if (new URLSearchParams(location.search).get('tab') === 'pairs') return show('pairs');
    show('play');
    await deal();
  }
  start().catch(error => { stage.innerHTML = `<section class="match-empty"><p role="alert">${esc(error.message)}</p></section>`; });
})();
