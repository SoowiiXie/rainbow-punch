(() => {
  const root = document.querySelector('#synastry-app');
  if (!root) return;
  const labels = { Sun: t('synastry.sun'), Moon: t('synastry.moon'), Mercury: t('synastry.mercury'), Venus: t('synastry.venus'), Mars: t('synastry.mars'), Jupiter: t('synastry.jupiter'), Saturn: t('synastry.saturn'), Uranus: t('synastry.uranus'), Neptune: t('synastry.neptune'), Pluto: t('synastry.pluto'), Ascendant: t('synastry.ascendant'), Midheaven: t('synastry.midheaven') };
  const themes = { Sun: t('synastry.self'), Moon: t('synastry.emotions'), Mercury: t('synastry.communication'), Venus: t('synastry.affection'), Mars: t('synastry.action'), Jupiter: t('synastry.growth'), Saturn: t('synastry.responsibility'), Uranus: t('synastry.freedom'), Neptune: t('synastry.imagination'), Pluto: t('synastry.change'), Ascendant: t('synastry.expression'), Midheaven: t('synastry.ambition') };
  const signs = [t('synastry.aries'), t('synastry.taurus'), t('synastry.gemini'), t('synastry.cancer'), t('synastry.leo'), t('synastry.virgo'), t('synastry.libra'), t('synastry.scorpio'), t('synastry.sagittarius'), t('synastry.capricorn'), t('synastry.aquarius'), t('synastry.pisces')];
  const aspects = { 0: [t('synastry.conjunction'), t('synastry.merge')], 60: [t('synastry.sextile'), t('synastry.opportunity')], 90: [t('synastry.square'), t('synastry.friction')], 120: [t('synastry.trine'), t('synastry.ease')], 180: [t('synastry.opposition'), t('synastry.balance')] };
  const fields = title => `<fieldset class="admin-card"><legend>${title}</legend>
<label>${t('synastry.date')}<input data-field="date" type="date" required></label>
<label>${t('synastry.time')}<input data-field="time" type="time"></label>
<label>${t('synastry.offset')}<input data-field="offset" type="number" min="-14" max="14" step="0.25" value="8" required></label>
<details><summary>${t('synastry.coordinates')}</summary><div class="synastry-fields">
<label>${t('synastry.latitude')}<input data-field="latitude" type="number" min="-89.99" max="89.99" step="any" placeholder="25.03"></label>
<label>${t('synastry.longitude')}<input data-field="longitude" type="number" min="-180" max="180" step="any" placeholder="121.56"></label></div><small>${t('synastry.coordinates_hint')}</small></details></fieldset>`;
  root.innerHTML = `<form><label>${t('synastry.mode')}<select data-mode><option value="pair">${t('synastry.pair')}</option><option value="single">${t('synastry.natal')}</option></select></label><div class="synastry-fields"><div data-person="a">${fields(t('synastry.person_a'))}</div><div data-person="b">${fields(t('synastry.person_b'))}</div></div><button type="submit" class="button dark">${t('synastry.calculate')}</button></form><div data-result aria-live="polite"></div>`;
  const mode = root.querySelector('[data-mode]');
  const second = root.querySelector('[data-person="b"]');
  const result = root.querySelector('[data-result]');
  mode.addEventListener('change', () => {
    second.hidden = mode.value === 'single';
    second.querySelector('fieldset').disabled = second.hidden;
    result.replaceChildren();
  });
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
  root.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const a = rpSynastry.calculate(read('a'));
      const b = mode.value === 'pair' ? rpSynastry.calculate(read('b')) : null;
      result.innerHTML = (b ? (a.approximate || b.approximate ? '<p>' + t('synastry.approximate') + '</p>' : '') + connections(rpSynastry.compare(a, b), t('synastry.cross_aspects')) : '') + chart(a, t('synastry.person_a')) + connections(rpSynastry.compare(a), t('synastry.natal_aspects')) + (b ? chart(b, t('synastry.person_b')) + connections(rpSynastry.compare(b), t('synastry.natal_aspects')) : '');
    } catch {
      result.textContent = t('synastry.invalid');
    }
  });
})();
