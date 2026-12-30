(() => {
  const root = document.querySelector('#synastry-app');
  if (!root) return;
  const labels = { Sun: t('synastry.sun'), Moon: t('synastry.moon'), Mercury: t('synastry.mercury'), Venus: t('synastry.venus'), Mars: t('synastry.mars'), Jupiter: t('synastry.jupiter'), Saturn: t('synastry.saturn'), Uranus: t('synastry.uranus'), Neptune: t('synastry.neptune'), Pluto: t('synastry.pluto'), Ascendant: t('synastry.ascendant'), Midheaven: t('synastry.midheaven') };
  const signs = [t('synastry.aries'), t('synastry.taurus'), t('synastry.gemini'), t('synastry.cancer'), t('synastry.leo'), t('synastry.virgo'), t('synastry.libra'), t('synastry.scorpio'), t('synastry.sagittarius'), t('synastry.capricorn'), t('synastry.aquarius'), t('synastry.pisces')];
  const aspects = { 0: [t('synastry.conjunction')], 60: [t('synastry.sextile')], 90: [t('synastry.square')], 120: [t('synastry.trine')], 180: [t('synastry.opposition')] };
  // 縣市行政中心附近的代表座標；來源及精度見 README。
  const places = {
    taipei: [t('synastry.place_taipei'), 25.038, 121.564],
    new_taipei: [t('synastry.place_new_taipei'), 25.013, 121.463],
    keelung: [t('synastry.place_keelung'), 25.131, 121.742],
    taoyuan: [t('synastry.place_taoyuan'), 24.993, 121.301],
    hsinchu_city: [t('synastry.place_hsinchu_city'), 24.802, 120.969],
    hsinchu_county: [t('synastry.place_hsinchu_county'), 24.827, 121.013],
    miaoli: [t('synastry.place_miaoli'), 24.560, 120.818],
    taichung: [t('synastry.place_taichung'), 24.140, 120.648],
    changhua: [t('synastry.place_changhua'), 24.076, 120.541],
    nantou: [t('synastry.place_nantou'), 23.913, 120.685],
    yunlin: [t('synastry.place_yunlin'), 23.708, 120.531],
    chiayi_city: [t('synastry.place_chiayi_city'), 23.479, 120.452],
    chiayi_county: [t('synastry.place_chiayi_county'), 23.459, 120.333],
    tainan: [t('synastry.place_tainan'), 22.991, 120.227],
    kaohsiung: [t('synastry.place_kaohsiung'), 22.627, 120.312],
    pingtung: [t('synastry.place_pingtung'), 22.669, 120.488],
    yilan: [t('synastry.place_yilan'), 24.735, 121.753],
    hualien: [t('synastry.place_hualien'), 23.991, 121.601],
    taitung: [t('synastry.place_taitung'), 22.755, 121.144],
    penghu: [t('synastry.place_penghu'), 23.571, 119.566],
    kinmen: [t('synastry.place_kinmen'), 24.433, 118.317],
    lienchiang: [t('synastry.place_lienchiang'), 26.160, 119.950],
  };
  const fields = title => `<fieldset class="admin-card"><legend>${title}</legend>
<label>${t('synastry.date')}<input data-field="date" type="date" required></label>
<label><span data-time-label>${t('synastry.time')}</span><input data-field="time" type="time"></label>
<label data-ziwei-gender hidden>${t('synastry.zi_gender')}<select data-field="gender" disabled><option value="">${t('synastry.zi_choose_gender')}</option><option value="male">${t('synastry.zi_male')}</option><option value="female">${t('synastry.zi_female')}</option></select></label>
<label>${t('synastry.offset')}<input data-field="offset" type="number" min="-14" max="14" step="0.25" value="8" required></label>
<label>${t('synastry.birthplace')}<select data-field="place"><option value="">${t('synastry.custom_place')}</option>${Object.entries(places).map(([key, [label]]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
<details><summary>${t('synastry.coordinates')}</summary><div class="synastry-fields">
<label>${t('synastry.latitude')}<input data-field="latitude" type="number" min="-89.99" max="89.99" step="any" placeholder="25.03"></label>
<label>${t('synastry.longitude')}<input data-field="longitude" type="number" min="-180" max="180" step="any" placeholder="121.56"></label></div><small>${t('synastry.coordinates_hint')}</small></details></fieldset>`;
  root.innerHTML = `<form><div class="synastry-options"><label>${t('synastry.zi_system')}<select data-system><option value="western">${t('synastry.zi_western')}</option><option value="ziwei">${t('synastry.zi_title')}</option></select></label><label>${t('synastry.mode')}<select data-mode><option value="single">${t('synastry.natal')}</option><option value="pair">${t('synastry.pair')}</option></select></label></div><div class="synastry-fields"><div data-person="a">${fields(t('synastry.person_a'))}</div><div data-person="b" hidden>${fields(t('synastry.person_b'))}</div></div><p class="synastry-note">${t('synastry.default_birthday')}</p><section data-record><label class="synastry-remember"><input type="checkbox" data-remember disabled> ${t('synastry.remember')}</label><small>${t('synastry.remember_hint')}</small><p data-match-note hidden></p><p data-save-status role="status"></p></section><button type="submit" class="button dark">${t('synastry.calculate')}</button></form><div data-result aria-live="polite"></div>`;
  for (const group of root.querySelectorAll('[data-person]')) {
    const field = key => group.querySelector('[data-field="' + key + '"]');
    const place = field('place'), latitude = field('latitude'), longitude = field('longitude');
    place.addEventListener('change', () => {
      if (Object.hasOwn(places, place.value)) {
        const [, lat, lon] = places[place.value];
        latitude.value = String(lat);
        longitude.value = String(lon);
      }
    });
    for (const coordinate of [latitude, longitude]) coordinate.addEventListener('input', () => { place.value = ''; });
  }
  const mode = root.querySelector('[data-mode]');
  const system = root.querySelector('[data-system]');
  const second = root.querySelector('[data-person="b"]');
  const result = root.querySelector('[data-result]');
  const record = root.querySelector('[data-record]');
  const remember = root.querySelector('[data-remember]');
  const saveStatus = root.querySelector('[data-save-status]');
  const privateNote = root.querySelector('[data-match-note]');
  const firstField = key => root.querySelector('[data-person="a"]').querySelector('[data-field="' + key + '"]');
  let ownBirthday = null, savedProfile = null, busy = false, draftOwner = null, hasResult = false;
  const form = root.querySelector('form');
  const draftKey = 'rp-synastry-draft';
  const draftFields = ['date','time','gender','offset','place','latitude','longitude'];
  const fieldOf = (person,key) => root.querySelector('[data-person="' + person + '"]').querySelector('[data-field="' + key + '"]');
  const clearDraft = () => { try { sessionStorage.removeItem(draftKey); } catch { /* 暫存不可用不影響試算 */ } };
  function saveDraft() {
    if (!draftOwner) return;
    try {
      const people = Object.fromEntries(['a','b'].map(person => [person,Object.fromEntries(draftFields.map(key => [key,fieldOf(person,key).value]))]));
      sessionStorage.setItem(draftKey, JSON.stringify({owner:draftOwner,mode:mode.value,system:system.value,people,remember:!!remember.checked,calculated:hasResult}));
    } catch { /* 暫存不可用不影響試算 */ }
  }
  function restoreDraft() {
    if (!draftOwner) return clearDraft();
    try {
      const draft = JSON.parse(sessionStorage.getItem(draftKey));
      if (!draft) return;
      if (draft.owner !== draftOwner || !['single','pair'].includes(draft.mode) || !['western','ziwei'].includes(draft.system)) return clearDraft();
      mode.value = draft.mode; system.value = draft.system;
      for (const person of ['a','b']) for (const key of draftFields) {
        const value = draft.people?.[person]?.[key];
        if (typeof value === 'string') fieldOf(person,key).value = value;
      }
      if (!remember.disabled) remember.checked = draft.remember === true;
      showMode();
      // 還原只做本機計算，絕不呼叫送出事件或寫入／刪除紀錄。
      if (draft.calculated === true) hasResult = renderTrial(read('a'),mode.value === 'pair' ? read('b') : null,system.value === 'ziwei',false).valid;
    } catch { clearDraft(); }
  }
  document.addEventListener?.('rp:session', () => { draftOwner = null; clearDraft(); });
  document.addEventListener?.('rp:viewer', ({detail}) => { if (detail === 'guest') { draftOwner = null; clearDraft(); } });
  async function call(method = 'GET', body) {
    const response = await fetch('/api/synastry', { method, credentials: 'same-origin', cache: 'no-store',
      ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || t('common.cant_connect_try_again_later'));
    }
    return response.json();
  }
  function showMode() {
    second.hidden = mode.value === 'single';
    second.querySelector('fieldset').disabled = second.hidden;
    record.hidden = !second.hidden;
    const ziwei = system.value === 'ziwei';
    for (const group of root.querySelectorAll('[data-person]')) {
      group.querySelector('[data-ziwei-gender]').hidden = !ziwei;
      group.querySelector('[data-field="gender"]').disabled = !ziwei;
      // 紫微一定要出生時間，欄位名稱跟著系統換。
      const timeLabel = group.querySelector('[data-time-label]');
      if (timeLabel) timeLabel.textContent = ziwei ? t('synastry.time_required') : t('synastry.time');
    }
    result.replaceChildren();
    hasResult = false;
  }
  const changeMode = () => { showMode(); saveDraft(); };
  mode.addEventListener('change', changeMode);
  system.addEventListener('change', changeMode);
  const changed = event => {
    if (event.target !== remember && event.target !== mode && event.target !== system) hasResult = false;
    saveDraft();
  };
  form.addEventListener('input', changed);
  form.addEventListener('change', changed);
  showMode();
  async function loadOwn() {
    try {
      const data = await call();
      ownBirthday = data.birthday;
      savedProfile = data.profile;
      if (!firstField('date').value) firstField('date').value = ownBirthday || '';
      if (savedProfile) {
        remember.checked = true;
        firstField('time').value = savedProfile.time;
        firstField('gender').value = savedProfile.gender ?? '';
        firstField('offset').value = String(savedProfile.offset);
        firstField('latitude').value = savedProfile.latitude ?? '';
        firstField('longitude').value = savedProfile.longitude ?? '';
        const city = Object.entries(places).find(([, [, lat, lon]]) => lat === savedProfile.latitude && lon === savedProfile.longitude);
        firstField('place').value = city?.[0] ?? '';
        if (savedProfile.stale) saveStatus.textContent = t('synastry.stale');
      }
      privateNote.textContent = data.notice ?? '';
      privateNote.hidden = !data.notice;
      remember.disabled = !ownBirthday && !savedProfile;
      draftOwner = data.draftOwner || null;
      restoreDraft();
    } catch { saveStatus.textContent = t('common.cant_connect_try_again_later'); }
  }
  // 勾選只代表尚未送出的意願；不發 API、不清空輸入。
  remember.addEventListener('change', () => { saveStatus.textContent = ''; saveDraft(); });
  void loadOwn();
  function read(person) {
    const group = root.querySelector('[data-person="' + person + '"]');
    const value = field => group.querySelector('[data-field="' + field + '"]').value;
    const number = field => value(field) === '' ? NaN : Number(value(field));
    return { date: value('date'), time: value('time'), offset: number('offset'), latitude: number('latitude'), longitude: number('longitude'), gender: value('gender') || null };
  }
  const position = angle => signs[Math.floor(angle / 30)] + ' ' + (Math.floor((angle % 30) * 10) / 10).toFixed(1) + '°';
  // 星盤圖：有上升點時放在左邊，沒有就從白羊 0° 起算；黃經逆時針增加。雙人時 A 在內圈、B 在外圈。
  // 顏色寫成 SVG 屬性（CSP 擋行內 style），底色固定深藍，深淺色模式看起來一樣。
  const kindColors = { 0: '#ffd166', 60: '#5fd4c4', 90: '#ff8a6b', 120: '#5fd4c4', 180: '#ff8a6b' };
  const elementColors = ['#ff8a6b', '#a5cf7a', '#f3d477', '#7fbdf2']; // 火土風水
  const glyphs = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
  function wheel(a, b) {
    const base = a.ascendant ?? 0;
    const at = (angle, radius) => {
      const turn = (180 + angle - base) * Math.PI / 180;
      return [(200 + radius * Math.cos(turn)).toFixed(1), (200 - radius * Math.sin(turn)).toFixed(1)];
    };
    const line = (angle, from, to, extra) => { const [x1, y1] = at(angle, from), [x2, y2] = at(angle, to); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra}/>`; };
    const bodies = data => data.points.filter(point => point.body !== 'Ascendant' && point.body !== 'Midheaven');
    // 靠太近的星體往兩邊推開，指向線仍指在實際度數上。
    const spread = (points, gap) => {
      const list = points.map(point => ({ ...point, shown: point.angle })).sort((x, y) => x.angle - y.angle);
      for (let round = 0; round < 120; round++) for (let index = 0; index < list.length; index++) {
        const left = list[index], right = list[(index + 1) % list.length];
        const between = (right.shown - left.shown + 360) % 360;
        if (between < gap) { const push = (gap - between) / 2; left.shown = (left.shown - push + 360) % 360; right.shown = (right.shown + push) % 360; }
      }
      return list;
    };
    const ring = (data, radius, size, tickFrom, tickTo, tone) => spread(bodies(data), size / radius * 63).map(point => {
      const [x, y] = at(point.shown, radius);
      return `${line(point.angle, tickFrom, tickTo, `stroke="${tone}" stroke-width="2"`)}<g transform="translate(${(x - size / 2).toFixed(1)} ${(y - size / 2).toFixed(1)}) scale(${(size / 32).toFixed(3)})">${rpAstroIcons.planet(point.body)}</g>`;
    }).join('');
    const inner = b ? 92 : 112;
    const aspectLines = rpSynastry.compare(a, b ?? undefined).map(link => {
      const from = a.points.find(point => point.body === link.a), to = (b ?? a).points.find(point => point.body === link.b);
      if (!from || !to || !link.kind) return '';
      const [x1, y1] = at(from.angle, inner), [x2, y2] = at(to.angle, inner);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${kindColors[link.kind]}" stroke-width="1.2" opacity="${(0.85 - link.orb / 14).toFixed(2)}"/>`;
    }).join('');
    return `<svg class="synastry-wheel" viewBox="0 0 400 400" aria-hidden="true" focusable="false">
<circle cx="200" cy="200" r="198" fill="#0f1f38"/><circle cx="200" cy="200" r="166" fill="#152a49" stroke="#46618c"/><circle cx="200" cy="200" r="${inner}" fill="#0f1f38" stroke="#46618c"/>
${glyphs.map((glyph, index) => { const [x, y] = at(index * 30 + 15, 182); return `${line(index * 30, 166, 198, 'stroke="#46618c"')}<text x="${x}" y="${y}" fill="${elementColors[index % 4]}" font-size="20" text-anchor="middle" dominant-baseline="central">${glyph}\uFE0E</text>`; }).join('')}
${Array.from({ length: 72 }, (_, index) => line(index * 5, 166, index % 2 ? 163 : 160, 'stroke="#46618c"')).join('')}
${a.ascendant === null ? '' : line(a.ascendant, inner, 166, 'stroke="#5fd4c4" stroke-width="2"') + line(a.ascendant + 180, inner, 166, 'stroke="#46618c"') + line(a.midheaven ?? a.points.find(point => point.body === 'Midheaven')?.angle ?? base, inner, 166, 'stroke="#b4a3ee" stroke-width="2"')}
${aspectLines}${b ? ring(a, 112, 22, inner, 100, '#ffd166') + ring(b, 143, 22, 166, 156, '#8fd0ff') : ring(a, 138, 28, 166, 154, '#ffd166')}</svg>`;
  }
  const signOf = point => signs[Math.floor(point.angle / 30)];
  const highlights = data => `<ul class="synastry-big">${['Sun', 'Moon', 'Ascendant'].map(name => data.points.find(point => point.body === name)).filter(Boolean).map(point => `<li>${rpAstroIcons.planet(point.body)}<span>${labels[point.body]}</span><strong>${signOf(point)}${point.uncertainSign ? ' *' : ''}</strong></li>`).join('')}</ul>`;
  const overview = (a, b) => `<section class="synastry-sky">${wheel(a, b)}${b ? `<div class="synastry-two"><div><h2><i class="synastry-dot a"></i>${t('synastry.person_a')}</h2>${highlights(a)}</div><div><h2><i class="synastry-dot b"></i>${t('synastry.person_b')}</h2>${highlights(b)}</div></div>` : highlights(a)}</section>`;
  const resultPanel = (title, content) => `<details class="admin-card synastry-result-fold"><summary>${title}</summary>${content}</details>`;
  function chart(data, title) {
    return resultPanel(title, `${data.approximate ? '<p>' + t('synastry.approximate') + '</p>' : ''}${data.ascendant === null ? '<p>' + t('synastry.no_houses') + '</p>' : '<p>' + t('synastry.equal_houses') + '</p>'}
<table><thead><tr><th>${t('synastry.point')}</th><th>${t('synastry.position')}</th><th>${t('synastry.house')}</th></tr></thead><tbody>${data.points.map(p => `<tr><td>${rpAstroIcons.body(p.body, labels[p.body])}</td><td>${position(p.angle)}${p.uncertainSign ? ' *' : ''}</td><td>${p.house ?? '—'}</td></tr>`).join('')}</tbody></table>${data.points.some(p => p.uncertainSign) ? '<small>' + t('synastry.sign_change') + '</small>' : ''}`);
  }
  function connections(list, title, pair = false) {
    const items = list.map(({ a, b, kind, orb }) => { const note = rpAstroText.aspect(a,b,kind,pair,t); return `<li class="kind-${kind}">${rpAstroIcons.combination(a,b,kind,aspects[kind][0],labels[a],labels[b],orb)}<div class="astro-interpret"><strong>${note.heading}：</strong><br>${note.text}</div></li>`; });
    // 清單已依角度偏差排序：先列最接近的幾組，其餘收起來。
    const block = rows => `<ul class="synastry-aspects">${rows.join('')}</ul>`;
    return resultPanel(title, items.length ? block(items.slice(0, 5)) + (items.length > 5 ? `<details class="astro-more"><summary>${t('synastry.more_aspects', { count: items.length - 5 })}</summary>${block(items.slice(5))}</details>` : '') : '<p>' + t('synastry.no_aspects') + '</p>');
  }
  function renderTrial(birth,personB,ziwei,scroll=true) {
      if (ziwei) {
        const zA = birth, zB = personB;
        if (!zA.time || !zA.gender || (zB && (!zB.time || !zB.gender))) {
          result.textContent = t('synastry.zi_missing');
          return {valid:false};
        }
        const language = i18nLanguage();
        result.innerHTML = rpZiwei.render(rpZiwei.calculate(zA,language),zB && rpZiwei.calculate(zB,language),t) + (language==='th' ? '<small>'+t('synastry.zi_thai_names')+'</small>' : '');
      }
      const a = !ziwei ? rpSynastry.calculate(birth) : null;
      const b = !ziwei && personB ? rpSynastry.calculate(personB) : null;
      if (!ziwei) result.innerHTML = overview(a, b) + (b ? (a.approximate || b.approximate ? '<p>' + t('synastry.approximate') + '</p>' : '') + connections(rpSynastry.compare(a, b), t('synastry.cross_aspects'), true) : '') + chart(a, b ? t('synastry.person_a') : t('synastry.natal')) + connections(rpSynastry.compare(a), (b ? 'A · ' : '') + t('synastry.natal_aspects')) + (b ? chart(b, t('synastry.person_b')) + connections(rpSynastry.compare(b), 'B · ' + t('synastry.natal_aspects')) : '');
      if (scroll) result.querySelector?.('.synastry-sky')?.scrollIntoView({ block: 'start' });
      return {valid:true,a};
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    let cleared = false;
    try {
      const birth = read('a');
      const ziwei = system.value === 'ziwei';
      const personB = mode.value === 'pair' ? read('b') : null;
      if (!personB && !remember.checked && savedProfile) {
        busy = true;
        remember.disabled = true;
        try {
          await call('DELETE');
          savedProfile = null;
          clearDraft(); cleared = true;
          saveStatus.textContent = t('synastry.cleared');
        } catch (error) { saveStatus.textContent = error.message; }
        finally { busy = false; remember.disabled = !ownBirthday && !savedProfile; }
      }
      const computed = renderTrial(birth,personB,ziwei);
      hasResult = computed.valid;
      if (!cleared) saveDraft();
      if (!computed.valid) return;
      const {a} = computed;
      if (!personB && remember.checked) {
        if (birth.date !== ownBirthday) { saveStatus.textContent = t('synastry.trial_only'); return; }
        if (!birth.time) { saveStatus.textContent = t('synastry.need_time'); return; }
        if (Number.isFinite(birth.latitude) !== Number.isFinite(birth.longitude)) { saveStatus.textContent = t('synastry.invalid'); return; }
        busy = true;
        remember.disabled = true;
        try {
          let ziCache = null;
          if (birth.gender) { try { ziCache = rpZiwei.cache(rpZiwei.calculate(birth,'en')); } catch { /* 西洋試算不受紫微適用日期範圍影響。 */ } }
          const data = await call('PUT', { ...birth, consent: true, angles: (a || rpSynastry.calculate(birth)).points.map(point => point.angle), ziwei: ziCache });
          savedProfile = data.profile;
          saveStatus.textContent = t('synastry.saved');
        } catch (error) { saveStatus.textContent = error.message; }
        finally { busy = false; remember.disabled = !ownBirthday && !savedProfile; }
      }
    } catch {
      hasResult = false;
      if (!cleared) saveDraft();
      result.textContent = t('synastry.invalid');
    }
  });
})();
