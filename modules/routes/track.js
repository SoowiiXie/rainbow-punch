'use strict';

// 手錶軌跡：解析 GPX、TCX、修剪頭尾、減點與地圖換算。全在手機裡計算，不碰畫面與翻譯；錯誤丟出代號，由 client.js 換成說明。
const rpTrack = (() => {
  const maxPoints = 2000;
  const rideSpeed = 20 / 3.6; // 公尺／秒；龍舟長時間划不到，超過多半是騎車
  const rideWindow = 30; // 要持續這麼多秒才算，避免把 GPS 跳點當成騎車
  const jumpSpeed = 40; // 公尺／秒；比這還快是 GPS 跳點
  const radians = degrees => degrees * Math.PI / 180;

  // 兩點距離（公尺）；點為 [緯度, 經度, …]。
  function metres(a, b) {
    const h = Math.sin(radians(b[0] - a[0]) / 2) ** 2 + Math.cos(radians(a[0])) * Math.cos(radians(b[0])) * Math.sin(radians(b[1] - a[1]) / 2) ** 2;
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  const cumulative = points => points.reduce((sums, point, index) => { sums.push(index ? sums[index - 1] + metres(points[index - 1], point) : 0); return sums; }, []);

  // 只取座標與時間，回傳 [緯度, 經度, 毫秒]；檔案裡的心率、槳頻、裝置等一律不讀。
  function parse(text) {
    const gpx = /<(?:\w+:)?gpx[\s>]/i.test(text);
    if (!gpx && !/<(?:\w+:)?TrainingCenterDatabase[\s>]/.test(text)) throw new Error('format');
    const blocks = gpx ? /<(?:\w+:)?trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?trkpt\s*>)/g : /<(?:\w+:)?Trackpoint\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?Trackpoint\s*>/g;
    const inside = (block, name) => block?.match(new RegExp('<(?:\\w+:)?' + name + '\\s*>\\s*([^<\\s]*)\\s*<'))?.[1];
    const attribute = (block, name) => block.match(new RegExp('\\b' + name + '\\s*=\\s*["\']([^"\']*)["\']'))?.[1];
    const points = [];
    let located = 0;
    let skipped = 0;
    for (const [, head, body] of text.matchAll(blocks)) {
      const [lat, lon] = (gpx ? [attribute(head, 'lat'), attribute(head, 'lon')] : [inside(body, 'LatitudeDegrees'), inside(body, 'LongitudeDegrees')]).map(value => value ? Number(value) : NaN);
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || (!lat && !lon)) continue; // 沒有定位的點
      located++;
      const stamp = inside(body, gpx ? 'time' : 'Time');
      const time = stamp ? Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(stamp) ? stamp : stamp + 'Z') : NaN; // 沒寫時區的視為 UTC（GPX 規定）
      const last = points.at(-1);
      if (!(time > (last?.[2] ?? 0))) continue;
      // 跳點略過；連續好幾點都在新位置就相信它（例如第一點定位錯誤）。
      if (last && metres(last, [lat, lon]) / (time - last[2]) * 1000 > jumpSpeed && ++skipped <= 5) continue;
      skipped = 0;
      points.push([lat, lon, time]);
    }
    if (!located) throw new Error('no_gps');
    if (points.length < 2) throw new Error('no_time');
    return points;
  }

  // 自動修剪：先找出持續超過 20 km/h 的路段，再留下其中移動最遠的那一段慢速路段。
  // 騎車回家途中會停紅綠燈、到家後手錶還在跑，所以不能只從最後面往前找。回傳 [起點, 終點] 的索引。
  function trimRide(points) {
    const fast = new Uint8Array(points.length);
    for (let start = 0, end = 0; start < points.length; start++) {
      while (end < points.length - 1 && points[end][2] - points[start][2] < rideWindow * 1000) end++;
      const seconds = (points[end][2] - points[start][2]) / 1000;
      if (seconds >= rideWindow && seconds <= rideWindow * 3 && metres(points[start], points[end]) / seconds > rideSpeed) fast.fill(1, start, end + 1);
    }
    const sums = cumulative(points);
    let best = null;
    for (let start = 0; start < points.length; start++) {
      if (fast[start]) continue;
      let end = start;
      while (end < points.length - 1 && !fast[end + 1]) end++;
      if (end > start && (!best || sums[end] - sums[start] > sums[best[1]] - sums[best[0]])) best = [start, end];
      start = end;
    }
    return best ?? [0, points.length - 1];
  }

  // 送出的格式：2,000 點以內，[緯度, 經度, 距開始秒數]，座標 5 位小數（約 1 公尺）。平均取樣，保留頭尾。
  function compact(points) {
    const count = Math.min(maxPoints, points.length);
    const result = [];
    for (let index = 0; index < count; index++) {
      const [lat, lon, time] = points[count === 1 ? 0 : Math.round(index * (points.length - 1) / (count - 1))];
      const seconds = Math.round((time - points[0][2]) / 1000);
      if (!result.length || seconds > result.at(-1)[2]) result.push([Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5, seconds]);
    }
    return result;
  }

  // 最快 500 公尺所在的範圍，只用來在地圖上標示；畫面上的秒數以伺服器為準。
  function fastest(points, goal = 500) {
    const sums = cumulative(points);
    let best = null;
    for (let start = 0, end = 0; start < points.length; start++) {
      while (end < points.length && sums[end] - sums[start] < goal) end++;
      if (end === points.length) break;
      const last = sums[end] - sums[end - 1] || 1;
      const seconds = points[end][2] - points[start][2] - (sums[end] - sums[start] - goal) / last * (points[end][2] - points[end - 1][2]);
      if (!best || seconds < best.seconds) best = { seconds, start, end };
    }
    return best;
  }

  // 網頁地圖座標（Web Mercator）：整個世界在第 0 級是 256×256。
  const world = ([lat, lon]) => [(lon + 180) / 360 * 256, (1 - Math.asinh(Math.tan(radians(lat))) / Math.PI) / 2 * 256];

  // 讓路線填滿 width×height 的畫面，回傳換算函式與需要的圖磚。圖磚取剛好夠清楚的一級，顯示時縮小。
  function fit(points, width, height, padding = 34, maxZoom = 18) {
    const spots = points.map(world);
    const range = axis => spots.reduce(([low, high], spot) => [Math.min(low, spot[axis]), Math.max(high, spot[axis])], [Infinity, -Infinity]);
    const [[left, right], [top, bottom]] = [range(0), range(1)];
    const scale = Math.min((width - padding * 2) / Math.max(right - left, 1e-9), (height - padding * 2) / Math.max(bottom - top, 1e-9), 2 ** (maxZoom - 1));
    const [originX, originY] = [(left + right) / 2 - width / 2 / scale, (top + bottom) / 2 - height / 2 / scale];
    const zoom = Math.min(maxZoom, Math.ceil(Math.log2(scale) - 0.01));
    const size = 256 * scale / 2 ** zoom;
    const step = 256 / 2 ** zoom;
    const tiles = [];
    for (let row = Math.floor(originY / step); row * step < originY + height / scale; row++) {
      for (let column = Math.floor(originX / step); column * step < originX + width / scale; column++) tiles.push({ zoom, row, column, x: (column * step - originX) * scale, y: (row * step - originY) * scale, size });
    }
    return { tiles, place: point => { const [x, y] = world(point); return [(x - originX) * scale, (y - originY) * scale]; } };
  }

  // 送出；同一趟已有人傳過就問。同意過的 id 累積起來一起送，否則新軌跡跨到兩筆時會來回一直問。取消時回 null。
  async function submit(post, confirm) {
    const replace = [];
    for (;;) {
      try { return await post(replace.length ? { replace } : {}); }
      catch (error) {
        if (error.code !== 'routes.already_uploaded' || !error.existing) throw error;
        if (!await confirm(error.existing)) return null;
        replace.push(error.existing.id);
      }
    }
  }
  // 預選的船：自己的優先，再比和路線重疊最久的；沒有自己的船、也都沒重疊時回 undefined，由使用者選。
  function pickBoat(boats, date, from, to) {
    const at = time => Date.parse(`${date}T${time}:00+08:00`);
    const shared = boat => Math.min(to, at(boat.ends)) - Math.max(from, at(boat.starts));
    const mine = boats.filter(boat => boat.mine);
    const [best] = (mine.length ? mine : boats.filter(boat => shared(boat) > 0)).sort((a, b) => shared(b) - shared(a));
    return best;
  }
  return { pickBoat, parse, trimRide, compact, fastest, fit, metres, cumulative, submit, maxPoints };
})();
