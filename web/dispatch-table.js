// Shared by the Worker and browser. No browser APIs are used until clipboard parsing is requested.
const paddleLabels = { '': '未設定', L: '左槳', R: '右槳', both: '均可', 'L>R': '左>右', 'R>L': '左<右' };
const dispatchText = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function paddlePreference(value) {
  const text = String(value ?? '').normalize('NFKC').replace(/\s+/g, '').toUpperCase();
  if (!text || ['-', '未設定'].includes(text)) return '';
  if (['L', '左', '左槳'].includes(text)) return 'L';
  if (['R', '右', '右槳'].includes(text)) return 'R';
  if (['LR', 'RL', 'L/R', 'R/L', '左右', '左右皆可', '均可', '皆可', '都可', '雙槳', 'BOTH'].includes(text)) return 'both';
  if (['左>右', '右<左', 'L>R', 'R<L', '左優於右'].includes(text)) return 'L>R';
  if (['左<右', '右>左', 'L<R', 'R>L', '右優於左'].includes(text)) return 'R>L';
  return null;
}

function tsvMatrix(raw) {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n';
    if (c === '"' && (quoted || !field)) {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === '\t' || c === '\n')) {
      row.push({ text: field });
      field = '';
      if (c === '\n') {
        rows.push(row);
        row = [];
      }
    } else field += c;
  }
  if (quoted) throw new Error('純文字表格的引號未閉合。');
  return rows;
}

function cellColor(raw) {
  const value = raw.trim();
  const short = value.match(/^#([a-f\d]{3})$/i);
  const full = value.match(/^#([a-f\d]{6})$/i);
  if (short) return [...short[1]].map(c => parseInt(c + c, 16));
  if (full) return full[1].match(/../g).map(c => parseInt(c, 16));
  const rgb = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  return rgb && rgb[4] !== '0' ? rgb.slice(1, 4).map(Number) : null;
}

function styleColor(style) {
  return cellColor(style.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;!]+)/i)?.[1] ?? '');
}

function htmlMatrix(raw) {
  if (!raw || raw.length > 1500000) return [];
  const template = document.createElement('template');
  template.innerHTML = raw;
  const colors = new Map();
  for (const style of template.content.querySelectorAll('style')) {
    for (const match of style.textContent.matchAll(/\.([\w-]+)\s*\{([^}]+)\}/g)) {
      const rgb = styleColor(match[2]);
      if (rgb) colors.set(match[1], rgb);
    }
  }
  const tables = [...template.content.querySelectorAll('table')].filter(table => !table.parentElement?.closest('table'));
  const cells = [];
  for (const table of tables) {
    const part = [];
    const sourceRows = [...table.rows].slice(0, 300);
    for (const [y, tr] of sourceRows.entries()) {
      const line = part[y] ??= [];
      let x = 0;
      for (const source of tr.cells) {
        while (line[x]) x++;
        if (x >= 120) break;
        const colspan = Math.min(source.colSpan || 1, 120 - x);
        const rowspan = Math.min(source.rowSpan || 1, 300 - y);
        source.querySelectorAll('script,style,noscript,template').forEach(element => element.remove());
        const color = styleColor(source.getAttribute('style') ?? '') ?? cellColor(source.getAttribute('bgcolor') ?? '') ??
          [...source.classList].map(name => colors.get(name)).find(Boolean);
        line[x] = { text: source.textContent.trim(), color, colspan, rowspan };
        for (let dy = 0; dy < rowspan; dy++) {
          const span = part[y + dy] ??= [];
          for (let dx = 0; dx < colspan; dx++) if (dy || dx) span[x + dx] = { text: '' };
        }
        x += colspan;
      }
    }
    if (cells.length) cells.push([]);
    cells.push(...part);
  }
  return cells;
}

const gridText = (matrix, y, x) => String(matrix[y]?.[x]?.text ?? '').trim();
const asLayout = value => value.normalize('NFKC');
const seatNumber = value => /^\d{1,2}$/.test(asLayout(value)) ? Number(asLayout(value)) : null;
const tailLabel = /左重|右重|左右差|總重|舵手/;
const datePattern = /(?:(\d{4})[-/.年]\s*)?(\d{1,2})[-/.月]\s*(\d{1,2})(?:日|號)?/;
const timePattern = /([0-2]?\d):([0-5]\d)\s*[-~〜～至–—－]\s*([0-2]?\d):([0-5]\d)/;
const titleDate = /^(.*?)\s*((?:\d{4}[-/.年]\s*)?\d{1,2}[-/.月]\s*\d{1,2}(?:日|號)?)(.*)$/;
const isSeatName = text => Boolean(text && !/^[-—\d.]+$/.test(asLayout(text)) && !tailLabel.test(text) && !/^(教練|熱身|姓名|隊員|暱稱|空位|他船|L|R)$/.test(text));
const distinguishedColor = color => Array.isArray(color) && Math.min(...color) >= 130 && Math.max(...color) - Math.min(...color) >= 15;
const cellIsSide = (value, side) => new RegExp('^' + side + '(?:\\s*[（(]?[左右槳側]+[）)]?)?$', 'i').test(asLayout(value)) ||
  (side === 'L' ? ['左', '左槳', '左側'].includes(value) : ['右', '右槳', '右側'].includes(value));

function seatLayout(matrix, y, x) {
  const n = i => gridText(matrix, y, x + i);
  const l = seatNumber(n(0));
  const r = seatNumber(n(8));
  const nameL = isSeatName(n(1));
  const nameR = isSeatName(n(5));
  if ([0, 1, 2, 3, 4, 5, 6, 7, 8].some(i => tailLabel.test(n(i)))) return 0;
  if (l === null && r === null) return 0;
  let score = Number(l !== null) * 2 + Number(r !== null) * 2;
  score += Number(nameL) * 2 + Number(nameR) * 2;
  score += Number(l !== null && r === l);
  if ((n(0) && l === null) || (n(8) && r === null)) score -= 3;
  if ((n(1) && !nameL) || (n(5) && !nameR)) score -= 2;
  if (n(4)) score--;
  return Math.max(0, score);
}

function boatAnchors(matrix, width) {
  const found = [];
  for (let y = 0; y < matrix.length; y++) {
    for (let l = 0; l < width; l++) {
      if (!cellIsSide(gridText(matrix, y, l), 'L')) continue;
      const minR = Math.max(l + 2, l + (matrix[y][l]?.colspan ?? 1));
      let right = -1;
      for (let x = minR; x <= Math.min(l + 8, width - 1); x++) {
        if (cellIsSide(gridText(matrix, y, x), 'L')) break;
        if (cellIsSide(gridText(matrix, y, x), 'R')) { right = x; break; }
      }
      if (right < 0) continue;
      let best = null;
      for (let x = Math.max(0, l - 3); x <= l; x++) {
        if (right < x + 4 || right > x + 8 || x + 7 >= width) continue;
        let score = 0;
        for (let j = y + 1; j < Math.min(y + 16, matrix.length); j++) {
          if (tailLabel.test(Array.from({ length: 9 }, (_, i) => gridText(matrix, j, x + i)).join(' '))) break;
          score += seatLayout(matrix, j, x);
        }
        score += (right === x + 5 ? 1 : 0) + (l === x ? 0.5 : 0);
        if (best === null || score > best.score) best = { x, y, score };
      }
      if (best) found.push(best);
      l = right;
    }
  }
  if (found.length) return found;
  let best = null;
  for (let x = 0; x + 3 < width; x++) {
    const rows = matrix.map((_, y) => seatLayout(matrix, y, x));
    const total = rows.reduce((sum, score) => sum + (score >= 3 ? score : 0), 0);
    if (total > (best?.score ?? 0)) best = { y: rows.findIndex(score => score >= 3) - 1, x, score: total, seatsOnly: true };
  }
  return best ? [best] : [];
}

function sectionLine(matrix, y, x) {
  return Array.from({ length: 9 }, (_, i) => gridText(matrix, y, x + i)).filter(Boolean).join(' ');
}

function parseBoatHeader(matrix, anchor, year, boundary, title, warnings) {
  const result = { name: '', date: '', venue: '', starts: '', ends: '', kind: '', training: '', coach: '', warmup: '' };
  const start = Math.max(anchor.y - 12, boundary + 1, 0);
  let dateRow = -1;
  for (let y = anchor.y - 1; y >= start; y--) {
    const line = sectionLine(matrix, y, anchor.x);
    if (!line || tailLabel.test(line) || /^(教練|熱身)/.test(line)) continue;
    const header = asLayout(line).match(titleDate);
    if (!header || timePattern.test(header[2])) continue;
    const match = header[2].match(datePattern);
    const titleYear = /\b20\d{2}\b/.exec(title ?? '')?.[0];
    const maybeYear = match[1] || titleYear || year;
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) continue;
    let venue = header[3].replace(/^\s*(?:\(\s*(?:星期|週)?[日一二三四五六天]\s*\)|(?:星期|週)[日一二三四五六天])\s*/, '').trim();
    if (/^(?:地點|場地)\s*[:：]?/.test(venue)) venue = venue.replace(/^(?:地點|場地)\s*[:：]?\s*/, '');
    result.name = header[1].trim();
    result.venue = venue;
    if (maybeYear) {
      const candidate = String(maybeYear) + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      if (Number.isFinite(Date.parse(candidate)) && new Date(candidate).toISOString().slice(0, 10) === candidate) {
        result.date = candidate;
        if (!match[1]) result.dateBasis = titleYear ? 'worksheet' : 'selected-year';
        const dayLabel = header[3].match(/\(\s*(?:星期|週)?([日一二三四五六天])\s*\)/);
        if (dayLabel && '日一二三四五六'[new Date(candidate).getUTCDay()] !== dayLabel[1].replace('天', '日')) warnings.push('原表星期與所選年份不符，請確認日期。');
      }
    } else warnings.push('原表只有 ' + month + '/' + day + '，請選年份或手動填日期。');
    dateRow = y;
    break;
  }
  for (let y = Math.max(start, dateRow + 1); y < anchor.y; y++) {
    const line = sectionLine(matrix, y, anchor.x);
    const match = asLayout(line).match(timePattern);
    if (match) {
      result.starts = match[1].padStart(2, '0') + ':' + match[2];
      result.ends = match[3].padStart(2, '0') + ':' + match[4];
      result.training = line.slice(0, match.index).trim();
    }
    const coach = line.match(/教練\s*[:：]?\s*(.*?)(?=\s*熱身|$)/);
    const warmup = line.match(/熱身(?:方式|負責人)?\s*[:：]?\s*(.+)$/);
    if (coach?.[1]) result.coach = coach[1].trim();
    if (warmup?.[1]) result.warmup = warmup[1].trim();
    if (!result.venue && /^(場地|地點)/.test(line)) result.venue = line.replace(/^(場地|地點)\s*[:：]?\s*/, '');
  }
  const missing = [['name', '船名'], ['date', '日期'], ['venue', '地點'], ['starts', '開始時間'], ['ends', '結束時間']].filter(([key]) => !result[key]).map(([, label]) => label);
  if (missing.length) warnings.push('請補充 ' + missing.join('、') + '。');
  return result;
}

function statsIn(line, stats) {
  for (const [field, label] of [['left', '左重'], ['right', '右重'], ['difference', '左右差'], ['total', '總重']]) {
    const match = line.match(new RegExp(label + '\\s*[:：=]?\\s*([+−-]?\\d+(?:\\.\\d+)?)'));
    if (match) stats[field] = Number(match[1].replace('−', '-'));
  }
}

function readHelm(value) {
  let name = asLayout(value).replace(/[()，,;]+/g, ' ').trim();
  let helmPreference = '';
  const segments = name.split(/\s+/);
  // Consume only recognized suffixes. Names remain intact, including spaces.
  const preference = segments.length > 1 ? paddlePreference(segments.at(-1)) : null;
  if (preference) {
    helmPreference = preference;
    name = segments.slice(0, -1).join(' ');
  }
  const match = name.match(/^(.*?)(?:\s+|體重[:：]?)(\d+(?:\.\d{1,3})?)(?:\s*(?:kg|公斤))?$/i);
  const helmWeight = match && match[1].trim() && Number(match[2]) > 0 && Number(match[2]) <= 500 ? Number(match[2]) : null;
  return { helm: helmWeight === null ? name : match[1].trim(), helmWeight, helmPreference };
}

function readBoatGrid(matrix, anchor, limit, warnings) {
  const seats = [];
  const sourceStats = {};
  let helm = { helm:'', helmWeight:null, helmPreference:'' };
  let physical = 0;
  let maxRow = 0;
  let ended = false;
  let last = anchor.y;
  for (let y = anchor.y + 1; y < limit; y++) {
    const line = sectionLine(matrix, y, anchor.x);
    if (!line) continue;
    if (physical && !tailLabel.test(line) && asLayout(line).match(titleDate) && !seatLayout(matrix, y, anchor.x)) break;
    if (tailLabel.test(line)) {
      ended = true;
      statsIn(asLayout(line), sourceStats);
      const match = line.match(/舵手\s*[:：]?\s*(.*?)(?=\s*(?:左重|右重|左右差|總重|他船)|$)/);
      if (match?.[1]) helm = readHelm(match[1]);
      last = y;
      continue;
    }
    if (ended || seatLayout(matrix, y, anchor.x) < 2) continue;
    last = y;
    physical++;
    const read = i => gridText(matrix, y, anchor.x + i);
    for (const [side, columns] of [['L', [0, 1, 2, 3]], ['R', [8, 5, 6, 7]]]) {
      const [position, n, w, p] = columns;
      const written = seatNumber(read(position));
      const name = read(n);
      const row = written ?? physical;
      maxRow = Math.max(maxRow, row);
      if (!isSeatName(name)) continue;
      if (written !== null && written !== physical) warnings.push(side + row + '「' + name + '」的原表排數與第 ' + physical + ' 個座位列不同。');
      if (written === null) warnings.push(side + row + '「' + name + '」原表缺少排數，請確認。');
      if (row < 1 || row > 30) warnings.push(side + row + ' 的排數超出 1–30，請修正。');
      const weight = asLayout(read(w)).replace(/\s*(?:公斤|kg)$/i, '');
      if (weight && !/^\d+(?:\.\d{1,3})?$/.test(weight)) warnings.push(side + row + '「' + name + '」體重格式有誤。');
      const prefText = read(p);
      const preference = paddlePreference(prefText.replace(/他船/g, ''));
      const other = columns.some(i => distinguishedColor(matrix[y]?.[anchor.x + i]?.color)) ||
        prefText.includes('他船') || read(4) === '他船';
      if (preference === null) warnings.push(side + row + '「' + name + '」偏好「' + prefText + '」未辨識。');
      seats.push({ side, row, name, weight, preference: preference ?? '', other, notes: '' });
    }
  }
  const dedupe = new Set();
  for (const seat of seats) {
    const key = seat.side + seat.row;
    if (dedupe.has(key)) warnings.push('重複座位 ' + key + '，請在預覽修正。');
    dedupe.add(key);
  }
  const weights = weightSummary(seats, helm.helmWeight);
  const fields = Object.entries(sourceStats);
  if (fields.length && weights.missing) warnings.push('有槳手體重未知，原表加總無法完整核對。');
  if (Object.hasOwn(sourceStats, 'total') && weights.helmMissing) warnings.push('舵手體重未知，無法核對原表總重。');
  if (!weights.missing && fields.some(([key, value]) => (key !== 'total' || !weights.helmMissing) &&
    Math.abs(weights[key] - value) > 0.051)) warnings.push('原表重量統計與重算不符，以當次實際座位為準。');
  return { seats, sourceStats, rows: Math.min(30, Math.max(10, maxRow)), ...helm, last };
}

function parseDispatchMatrix(matrix, { year = '', title = '' } = {}) {
  if (matrix.length > 300 || matrix.some(row => row.length > 120)) throw new Error('表格最多 300 列、120 欄，請縮小範圍。');
  const width = Math.max(0, ...matrix.map(row => row.length));
  const anchors = boatAnchors(matrix, width);
  if (!anchors.length) throw new Error('找不到排船表格。請選取一艘船的完整區塊，或連同左右排數貼上座位資料。');
  const previous = [];
  return anchors.map((anchor, i) => {
    const warnings = [];
    const sameColumn = other => Math.abs(other.x - anchor.x) < 5;
    const next = anchors.slice(i + 1).find(sameColumn);
    const boundary = previous.filter(sameColumn).at(-1)?.last ?? -1;
    const header = parseBoatHeader(matrix, anchor, year, boundary, title, warnings);
    const layout = readBoatGrid(matrix, anchor, next?.y ?? matrix.length, warnings);
    if (!layout.seats.length) warnings.push('這個區塊未辨識出隊員，請確認座位範圍或手動補列。');
    previous.push({ x: anchor.x, last: layout.last });
    const { date, venue, starts, ends, dateBasis, ...details } = header;
    return { ...details, ...layout, practice: { date, venue, starts, ends }, ...(dateBasis ? { dateBasis } : {}), warnings };
  });
}

function dragonPaddlePaths() {
  return '<g transform="rotate(36 12 12)"><path d="M9.7 3h4.6M12 3v7.2"/>' +
    '<path d="M12 10.2c1.25 0 2 1.35 2.15 3.45l.45 6.25c.1 1.2-.85 1.8-2.6 1.8s-2.7-.6-2.6-1.8l.45-6.25c.15-2.1.9-3.45 2.15-3.45Z"/></g>';
}

function dragonMarkup(boat, { publicView = false } = {}) {
  const seats = new Map((boat.seats ?? []).map(seat => [seat.side + seat.row, seat]));
  const stroke = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
  const head = `<svg viewBox="0 0 112 82" role="img" aria-label="龍頭" ${stroke} stroke-width="3.6">
    <path d="M36 42C27 35 18 28 17 14c9 10 16 12 24 12m35 16c9-7 18-14 19-28-9 10-16 12-24 12" fill="var(--dragon-accent)"/>
    <path d="M34 51c-9-2-15 2-22 10 10 0 17 4 25 1m41-11c9-2 15 2 22 10-10 0-17 4-25 1" fill="var(--dragon-accent)"/>
    <path d="M41 76 35 64Q25 56 33 43l5-10q-4-10 3-18l4-4q11-5 22 0l4 4q7 8 3 18l5 10q8 13-2 21l-6 12Z" fill="var(--hull)"/>
    <path d="M43 32q13 7 26 0M39 47l8 3m26-3-8 3m-9 2v6m-10 6q10 7 20 0"/>
    <path d="M49 22h1m12 0h1" stroke-width="4.4"/>
  </svg>`;
  const tail = `<svg viewBox="0 0 100 54" role="img" aria-label="船尾" ${stroke} stroke-width="3.6">
    <path d="M18 4Q28 28 45 39l5 9 5-9Q72 28 82 4Z" fill="var(--hull)"/>
    <path d="M35 12q5 11 15 21 10-10 15-21m-15 21V9"/>
  </svg>`;
  const paddle = `<svg class="dragon-paddle" viewBox="0 0 24 24" aria-hidden="true" focusable="false" ${stroke} stroke-width="1.8">${dragonPaddlePaths()}</svg>`;
  const info = (weight, preference) => dispatchText(validDisplayWeight(weight) ? Number(weight) + ' kg' : '—') +
    ' · ' + dispatchText(paddleLabels[preference] === '未設定' ? '—' : paddleLabels[preference] || '—');
  const seatCell = (side, row) => {
    const seat = seats.get(side + row);
    if (!seat) return '<div><span class="boat-empty">' + (boat.seats ? '空位' : '—') + '</span></div>';
    const classes = [seat.other ? 'dragon-other' : '', publicView ? 'dragon-paddler dragon-paddler-' + side.toLowerCase() : ''].filter(Boolean);
    return `<div${classes.length ? ' class="' + classes.join(' ') + '"' : ''}>${publicView ? paddle : ''}<strong>${dispatchText(seat.name)}</strong>
      <small>${info(seat.weight, seat.preference)}${seat.other ? ' · 他船' : ''}</small></div>`;
  };
  const helm = boat.seats
    ? '<div class="dragon-helm">舵手 ' + dispatchText(boat.helm || '—') + '<small>' + info(boat.helmWeight, boat.helmPreference) + '</small></div>'
    : '';
  return '<div class="dragon' + (publicView ? ' dragon-river' : '') + '"><div class="dragon-head">' + head + '</div><div class="dragon-hull"><div class="dragon-row dragon-labels"><span>左槳</span><span>排</span><span>右槳</span></div>' +
    Array.from({ length: boat.rows }, (_, i) => '<div class="dragon-row">' + seatCell('L', i + 1) + '<span>' + (i + 1) + '</span>' +
      seatCell('R', i + 1) + '</div>').join('') + helm + '</div><div class="dragon-tail">' + tail + '</div>' +
    ([...seats.values()].some(seat => seat.other) ? '<p class="dragon-legend"><span aria-hidden="true"></span>他船</p>' : '') + '</div>';
}

function validDisplayWeight(value) {
  return (typeof value === 'number' || typeof value === 'string') && /^\d+(?:\.\d{1,3})?$/.test(String(value)) && Number(value) > 0 && Number(value) <= 500;
}

function weightSummary(seats, helmWeight) {
  const sum = { left: 0, right: 0, missing: 0 };
  for (const seat of seats) {
    if (!validDisplayWeight(seat.weight)) sum.missing++;
    else sum[seat.side === 'L' ? 'left' : 'right'] += Math.round(Number(seat.weight) * 1000);
  }
  const { left, right, missing } = sum;
  const helmMissing = !validDisplayWeight(helmWeight);
  const helm = helmMissing ? null : Number(helmWeight);
  const knownTotal = left + right + (helmMissing ? 0 : Math.round(helm * 1000));
  return { left: left / 1000, right: right / 1000, difference: (left - right) / 1000,
    total: knownTotal / 1000, missing, helm, helmMissing };
}

function weightsMarkup(weights, { publicView = false } = {}) {
  const partial = weights.missing || weights.helmMissing;
  const details = [];
  if (weights.missing) details.push('有 ' + weights.missing + ' 筆槳手體重未知，左右數值按已知體重計算。');
  if (weights.helmMissing && !publicView) details.push('舵手體重未知，小計未包含舵手。');
  const signed = weights.difference > 0 ? '+' + weights.difference : weights.difference;
  const metrics = [['左重', weights.left], ['右重', weights.right], ['左右差', signed],
    [partial ? '已知重量小計' : '總重', weights.total]];
  return '<div class="weight-summary" aria-label="重量統計">' + metrics.map(([name, amount]) =>
    '<div><span>' + name + '</span><strong>' + amount + ' kg</strong></div>').join('') +
    '</div>' + (details.length ? '<p class="dispatch-warning">' + details.join('') + '</p>' : '');
}
