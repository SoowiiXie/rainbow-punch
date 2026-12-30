// 黃道（熱帶）、地心視黃經。出生時間未知時僅以當地中午估算；宮位採等宮制。
const rpSynastry = (() => {
  const planets = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
  const norm = angle => ((angle % 360) + 360) % 360;
  const distance = (a, b) => Math.abs(norm(a - b + 180) - 180);
  const rad = Math.PI / 180;
  const aspects = [[0, 8], [60, 5], [90, 6], [120, 6], [180, 8]];
  function calculate({ date, time, offset, latitude, longitude }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(offset) || Math.abs(offset) > 14) throw new RangeError('birth');
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new RangeError('time');
    const local = new Date(date + 'T' + (time || '12:00') + ':00Z');
    if (!Number.isFinite(+local) || local.toISOString().slice(0, 10) !== date) throw new RangeError('date');
    const instant = new Date(+local - offset * 3600000);
    const position = (body, at) => norm(Astronomy.Ecliptic(Astronomy.GeoVector(body, at, true)).elon);
    let ascendant = null, midheaven = null;
    if (time && Number.isFinite(latitude) && Number.isFinite(longitude)) {
      if (Math.abs(latitude) >= 90 || Math.abs(longitude) > 180) throw new RangeError('coordinates');
      const theta = (Astronomy.SiderealTime(instant) * 15 + longitude) * rad;
      const centuries = (+instant - Date.UTC(2000, 0, 1, 12)) / (36525 * 86400000);
      const epsilon = (23.439291 - 0.0130042 * centuries) * rad;
      ascendant = norm(Math.atan2(-Math.cos(theta), Math.sin(epsilon) * Math.tan(latitude * rad) + Math.cos(epsilon) * Math.sin(theta)) / rad + 180);
      midheaven = norm(Math.atan2(Math.sin(theta), Math.cos(theta) * Math.cos(epsilon)) / rad);
    }
    const points = planets.map(body => {
      const angle = position(body, instant);
      const first = !time ? position(body, new Date(+instant - 12 * 3600000)) : angle;
      const last = !time ? position(body, new Date(+instant + 12 * 3600000 - 1000)) : angle;
      return { body, angle, house: ascendant === null ? null : Math.floor(norm(angle - ascendant) / 30) + 1,
        uncertainSign: Math.floor(first / 30) !== Math.floor(last / 30) };
    });
    if (ascendant !== null) points.push({ body: 'Ascendant', angle: ascendant }, { body: 'Midheaven', angle: midheaven });
    return { points, ascendant, approximate: !time };
  }
  function compare(left, right = left) {
    const same = left === right;
    const results = [];
    left.points.forEach((a, i) => right.points.forEach((b, j) => {
      if (same && j <= i) return;
      const gap = distance(a.angle, b.angle);
      for (const [kind, maxOrb] of aspects) {
        const orb = Math.abs(gap - kind);
        if (orb <= maxOrb) results.push({ a: a.body, b: b.body, kind, orb });
      }
    }));
    return results.sort((a, b) => a.orb - b.orb);
  }
  const pointNames = [...planets, 'Ascendant', 'Midheaven'];
  const validAngles = (angles, located) => Array.isArray(angles) && angles.length === (located ? 12 : 10) && angles.every(angle => Number.isFinite(angle) && angle >= 0 && angle < 360);
  function fromAngles(angles) {
    if (!validAngles(angles, angles?.length === 12)) return null;
    return { points: angles.map((angle, i) => ({ body: pointNames[i], angle })), ascendant: angles[10] ?? null };
  }
  function overlay(source, target) {
    return target.ascendant === null ? [] : source.points.filter(p => planets.includes(p.body)).map(p => ({
      body: p.body, house: Math.floor(norm(p.angle - target.ascendant) / 30) + 1
    }));
  }
  return { calculate, compare, norm, distance, validAngles, fromAngles, overlay };
})();
