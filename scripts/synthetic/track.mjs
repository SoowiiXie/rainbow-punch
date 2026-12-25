// 產生假的手錶軌跡（GPX 或 TCX），供測試與本機展示。路線沿基隆河中線，時間、速度、心率全部由程式算出，不是任何人的紀錄。
// 用法：node scripts/synthetic/track.mjs 2026-12-20 --ride --tcx > /tmp/track.tcx

// 百齡橋往南再往北的河道中線，[經度, 緯度]。
const pixels = [[610, 640], [618, 700], [630, 770], [650, 840], [690, 905], [650, 840], [630, 770], [618, 700], [610, 640], [590, 600], [560, 550], [530, 515], [490, 505], [440, 495], [370, 490], [300, 470], [258, 430], [243, 380],
  [258, 430], [300, 470], [370, 490], [440, 495], [490, 505], [530, 515], [560, 550], [590, 600], [610, 640]];
const road = [[610, 640], [672, 645], [640, 540], [600, 420], [585, 300], [575, 190]]; // 騎車回家：承德路
const [originX, originY, size] = [27442 * 256, 14021 * 256, 256 * 2 ** 15];
const place = ([x, y]) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * (originY + y) / size))) * 180 / Math.PI, (originX + x) / size * 360 - 180];
const metresPerPixel = 4.33;

// 沿折線走；speeds 是 [公尺, 公尺／秒] 的循環，0 公尺代表原地休息那麼多秒。
function walk(line, speeds, state, push) {
  let [leg, along, plan, left] = [0, 0, 0, speeds[0][0]];
  while (leg < line.length - 1) {
    const [distance, speed] = speeds[plan % speeds.length];
    if (!distance) { for (let second = 0; second < speed; second++) push(line[leg], line[leg + 1], along, state, 0); left = speeds[++plan % speeds.length][0]; continue; }
    push(line[leg], line[leg + 1], along, state, speed);
    along += speed / metresPerPixel / Math.hypot(line[leg + 1][0] - line[leg][0], line[leg + 1][1] - line[leg][1]);
    left -= speed;
    if (along >= 1) { leg++; along = 0; }
    if (left <= 0) left = speeds[++plan % speeds.length][0];
  }
}

export function syntheticTrack({ date = '2026-12-20', start = '07:12', ride = false, seed = 1 } = {}) {
  const points = [];
  let random = seed;
  const noise = () => ((random = random * 16807 % 2147483647) / 2147483647 - 0.5) * 0.5; // 約 ±1 公尺，固定亂數
  const state = { time: Date.parse(`${date}T${start}:00+08:00`) };
  const push = (a, b, along, target, speed) => {
    const [lat, lon] = place([a[0] + (b[0] - a[0]) * along + noise(), a[1] + (b[1] - a[1]) * along + noise()]);
    points.push({ lat, lon, time: new Date(target.time).toISOString(), heart: Math.round(95 + speed * 18), cadence: Math.round(speed * 17) });
    target.time += 1000;
  };
  walk(pixels, [[400, 1.8], [500, 3.1], [0, 90], [300, 1.9], [500, 3.5 + seed / 20], [0, 120], [600, 2.4]], state, push);
  if (ride) {
    walk(road, [[700, 6.6], [0, 40], [900, 7.2], [0, 35]], state, push);
    for (let second = 0; second < 600; second++) push(road.at(-1), road.at(-1), 0, state, 0); // 到家後手錶還在跑
  }
  return points;
}

export function gpx(points, { gps = true, time = true } = {}) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="synthetic" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><name>模擬</name><trkseg>\n${points.map(point =>
    `<trkpt lat="${gps ? point.lat.toFixed(7) : 0}" lon="${gps ? point.lon.toFixed(7) : 0}"><ele>2.0</ele>${time ? `<time>${point.time}</time>` : ''}<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${point.heart}</gpxtpx:hr><gpxtpx:cad>${point.cadence}</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions></trkpt>`).join('\n')}\n</trkseg></trk></gpx>`;
}

export function tcx(points, { gps = true } = {}) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Other"><Id>${points[0].time}</Id><Lap StartTime="${points[0].time}"><Track>\n${points.map(point =>
    `<Trackpoint><Time>${point.time}</Time>${gps ? `<Position><LatitudeDegrees>${point.lat.toFixed(7)}</LatitudeDegrees><LongitudeDegrees>${point.lon.toFixed(7)}</LongitudeDegrees></Position>` : ''}<HeartRateBpm><Value>${point.heart}</Value></HeartRateBpm><Cadence>${point.cadence}</Cadence></Trackpoint>`).join('\n')}\n</Track></Lap></Activity></Activities></TrainingCenterDatabase>`;
}

if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  const [date] = process.argv.slice(2).filter(value => !value.startsWith('--'));
  const points = syntheticTrack({ date, ride: process.argv.includes('--ride') });
  console.log((process.argv.includes('--tcx') ? tcx : gpx)(points));
}
