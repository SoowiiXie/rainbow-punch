(() => {
  const root = document.querySelector('#synastry-app');
  if (!root) return;
  const labels = { Sun: t('synastry.sun'), Moon: t('synastry.moon'), Mercury: t('synastry.mercury'), Venus: t('synastry.venus'), Mars: t('synastry.mars'), Jupiter: t('synastry.jupiter'), Saturn: t('synastry.saturn'), Uranus: t('synastry.uranus'), Neptune: t('synastry.neptune'), Pluto: t('synastry.pluto'), Ascendant: t('synastry.ascendant'), Midheaven: t('synastry.midheaven') };
  const themes = { Sun: t('synastry.self'), Moon: t('synastry.emotions'), Mercury: t('synastry.communication'), Venus: t('synastry.affection'), Mars: t('synastry.action'), Jupiter: t('synastry.growth'), Saturn: t('synastry.responsibility'), Uranus: t('synastry.freedom'), Neptune: t('synastry.imagination'), Pluto: t('synastry.change'), Ascendant: t('synastry.expression'), Midheaven: t('synastry.ambition') };
  const signs = [t('synastry.aries'), t('synastry.taurus'), t('synastry.gemini'), t('synastry.cancer'), t('synastry.leo'), t('synastry.virgo'), t('synastry.libra'), t('synastry.scorpio'), t('synastry.sagittarius'), t('synastry.capricorn'), t('synastry.aquarius'), t('synastry.pisces')];
  const aspects = { 0: [t('synastry.conjunction'), t('synastry.merge')], 60: [t('synastry.sextile'), t('synastry.opportunity')], 90: [t('synastry.square'), t('synastry.friction')], 120: [t('synastry.trine'), t('synastry.ease')], 180: [t('synastry.opposition'), t('synastry.balance')] };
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
<label>${t('synastry.time')}<input data-field="time" type="time"></label>
<label>${t('synastry.offset')}<input data-field="offset" type="number" min="-14" max="14" step="0.25" value="8" required></label>
<label>${t('synastry.birthplace')}<select data-field="place"><option value="">${t('synastry.custom_place')}</option>${Object.entries(places).map(([key, [label]]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
<details><summary>${t('synastry.coordinates')}</summary><div class="synastry-fields">
<label>${t('synastry.latitude')}<input data-field="latitude" type="number" min="-89.99" max="89.99" step="any" placeholder="25.03"></label>
<label>${t('synastry.longitude')}<input data-field="longitude" type="number" min="-180" max="180" step="any" placeholder="121.56"></label></div><small>${t('synastry.coordinates_hint')}</small></details></fieldset>`;
  root.innerHTML = `<form><label>${t('synastry.mode')}<select data-mode><option value="single">${t('synastry.natal')}</option><option value="pair">${t('synastry.pair')}</option></select></label><div class="synastry-fields"><div data-person="a">${fields(t('synastry.person_a'))}</div><div data-person="b" hidden>${fields(t('synastry.person_b'))}</div></div><p>${t('synastry.default_birthday')}</p><section data-record><label class="synastry-remember"><input type="checkbox" data-remember disabled> ${t('synastry.remember')}</label><small>${t('synastry.remember_hint')}</small><p data-match-note hidden></p><p data-save-status role="status"></p></section><button type="submit" class="button dark">${t('synastry.calculate')}</button></form><div data-result aria-live="polite"></div>`;
  for (const group of root.querySelectorAll('[data-person]')) {
    const field = key => group.querySelector('[data-field="' + key + '"]');
    const place = field('place'), latitude = field('latitude'), longitude = field('longitude');
    place.addEventListener('change', () => {
      if (Object.hasOwn(places, place.value)) {
        const [, lat, lon] = places[place.value];
        latitude.value = String(lat);
        longitude.value = String(lon);
      }
      group.querySelector('details').open = true;
    });
    for (const coordinate of [latitude, longitude]) coordinate.addEventListener('input', () => { place.value = ''; });
  }
  const mode = root.querySelector('[data-mode]');
  const second = root.querySelector('[data-person="b"]');
  const result = root.querySelector('[data-result]');
  const record = root.querySelector('[data-record]');
  const remember = root.querySelector('[data-remember]');
  const saveStatus = root.querySelector('[data-save-status]');
  const privateNote = root.querySelector('[data-match-note]');
  const firstField = key => root.querySelector('[data-person="a"]').querySelector('[data-field="' + key + '"]');
  let ownBirthday = null, savedProfile = null, busy = false;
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
    result.replaceChildren();
  }
  mode.addEventListener('change', showMode);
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
    } catch { saveStatus.textContent = t('common.cant_connect_try_again_later'); }
  }
  remember.addEventListener('change', async () => {
    if (remember.checked || busy) return;
    busy = true;
    remember.disabled = true;
    try {
      await call('DELETE');
      if (savedProfile) {
        for (const name of ['time', 'latitude', 'longitude', 'place']) firstField(name).value = '';
        firstField('offset').value = '8';
        result.replaceChildren();
      }
      savedProfile = null;
      saveStatus.textContent = t('synastry.cleared');
    } catch (error) {
      remember.checked = Boolean(savedProfile);
      saveStatus.textContent = error.message;
    } finally { busy = false; remember.disabled = !ownBirthday && !savedProfile; }
  });
  void loadOwn();
  function read(person) {
    const group = root.querySelector('[data-person="' + person + '"]');
    const value = field => group.querySelector('[data-field="' + field + '"]').value;
    const number = field => value(field) === '' ? NaN : Number(value(field));
    return { date: value('date'), time: value('time'), offset: number('offset'), latitude: number('latitude'), longitude: number('longitude') };
  }
  const position = angle => signs[Math.floor(angle / 30)] + ' ' + (Math.floor((angle % 30) * 10) / 10).toFixed(1) + '°';
  function chart(data, title) {
    return `<section class="admin-card"><h2>${title}</h2>${data.approximate ? '<p>' + t('synastry.approximate') + '</p>' : ''}${data.ascendant === null ? '<p>' + t('synastry.no_houses') + '</p>' : '<p>' + t('synastry.equal_houses') + '</p>'}
<table><thead><tr><th>${t('synastry.point')}</th><th>${t('synastry.position')}</th><th>${t('synastry.house')}</th></tr></thead><tbody>${data.points.map(p => `<tr><td>${labels[p.body]}</td><td>${position(p.angle)}${p.uncertainSign ? ' *' : ''}</td><td>${p.house ?? '—'}</td></tr>`).join('')}</tbody></table>${data.points.some(p => p.uncertainSign) ? '<small>' + t('synastry.sign_change') + '</small>' : ''}</section>`;
  }
  function connections(list, title) {
    return `<section class="admin-card"><h2>${title}</h2>${list.length ? `<ul class="synastry-aspects">${list.map(({ a, b, kind, orb }) => `<li><strong>${labels[a]} · ${aspects[kind][0]} · ${labels[b]}</strong> <small>${orb.toFixed(1)}°</small><div>${themes[a]} × ${themes[b]}：${aspects[kind][1]}</div></li>`).join('')}</ul>` : '<p>' + t('synastry.no_aspects') + '</p>'}</section>`;
  }
  root.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    try {
      const birth = read('a');
      const a = rpSynastry.calculate(birth);
      const b = mode.value === 'pair' ? rpSynastry.calculate(read('b')) : null;
      result.innerHTML = (b ? (a.approximate || b.approximate ? '<p>' + t('synastry.approximate') + '</p>' : '') + connections(rpSynastry.compare(a, b), t('synastry.cross_aspects')) : '') + chart(a, b ? t('synastry.person_a') : t('synastry.natal')) + connections(rpSynastry.compare(a), t('synastry.natal_aspects')) + (b ? chart(b, t('synastry.person_b')) + connections(rpSynastry.compare(b), t('synastry.natal_aspects')) : '');
      if (!b && remember.checked) {
        if (birth.date !== ownBirthday) { saveStatus.textContent = t('synastry.trial_only'); return; }
        if (!birth.time) { saveStatus.textContent = t('synastry.need_time'); return; }
        if (Number.isFinite(birth.latitude) !== Number.isFinite(birth.longitude)) { saveStatus.textContent = t('synastry.invalid'); return; }
        busy = true;
        remember.disabled = true;
        try {
          const data = await call('PUT', { ...birth, consent: true, angles: a.points.map(point => point.angle) });
          savedProfile = data.profile;
          saveStatus.textContent = t('synastry.saved');
        } catch (error) { saveStatus.textContent = error.message; }
        finally { busy = false; remember.disabled = !ownBirthday && !savedProfile; }
      }
    } catch {
      result.textContent = t('synastry.invalid');
    }
  });
})();
