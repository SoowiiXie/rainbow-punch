// 建置時由淺色樣式算出深色版，不需要另外維護一份。
// 只輸出和顏色有關的宣告，選擇器前面加 html:root，載入在原樣式之後，所以一定蓋得過、彼此的先後不變。
// 算出來不理想時，在 shared/dark-fixes.css 補幾行就好；不要在原樣式裡寫深色。
// 插圖與地圖路線的 fill、stroke 不換：地圖底圖在深色時仍是淺色。圖示用 currentColor，會跟著文字變。
const colorProps = /^(?:color|background|border|outline|box-shadow|text-shadow|text-decoration|caret-color|accent-color|column-rule|scrollbar-color)/;
const notColor = /^(?:color-scheme|border-(?:radius|collapse|spacing)|border-.*-radius|outline-offset|text-decoration-(?:line|style|thickness))/;
const roleOf = property => /^(?:background)/.test(property) ? 'bg' : /^(?:border|outline|box-shadow|column-rule)/.test(property) ? 'line' : 'text';
const names = { white: '#fff', black: '#000' };
const token = /#[0-9a-f]{3,8}\b|rgba?\([^()]*\)|\b(?:white|black)\b/gi;

function parse(text) {
  let value = names[text.toLowerCase()] ?? text;
  if (value[0] === '#') {
    value = value.slice(1);
    if (value.length < 6) value = [...value].map(digit => digit + digit).join('');
    return [0, 2, 4, 6].map(at => at < value.length ? parseInt(value.slice(at, at + 2), 16) / 255 : 1);
  }
  const parts = value.match(/[\d.]+%?/g).map(part => part.endsWith('%') ? parseFloat(part) / 100 * 255 : Number(part));
  return [parts[0] / 255, parts[1] / 255, parts[2] / 255, parts.length > 3 ? (parts[3] > 1 ? parts[3] / 255 : parts[3]) : 1];
}
// OKLCH：明暗與鮮豔分開算，換成深色時色相不變。
const linear = x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
const gamma = x => x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055;
function toLch([r, g, b]) {
  [r, g, b] = [r, g, b].map(linear);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s;
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
}
function fromLch(L, C, H, alpha) {
  for (let chroma = C; ; chroma *= .9) {
    const A = chroma * Math.cos(H), B = chroma * Math.sin(H);
    const l = (L + .3963377774 * A + .2158037573 * B) ** 3, m = (L - .1055613458 * A - .0638541728 * B) ** 3, s = (L - .0894841775 * A - 1.291485548 * B) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
    if (chroma > .001 && rgb.some(x => x < -.001 || x > 1.001)) continue;
    const hex = [...rgb.map(x => gamma(Math.min(1, Math.max(0, x)))), alpha].map(x => Math.round(x * 255).toString(16).padStart(2, '0'));
    return '#' + hex.slice(0, alpha < 1 ? 4 : 3).join('');
  }
}
const night = 4.36; // 沒有色相的灰與白，換成帶一點藍的深色，和頁首同一家

function shift(text, role) {
  const rgb = parse(text), alpha = rgb[3], [L, C, H0] = toLch(rgb);
  if (!alpha) return text;
  const H = C < (role === 'text' ? .012 : .03) ? night : H0;
  if (role === 'bg') {
    if (alpha < .4) return L < .5 ? fromLch(.9, .02, H, alpha * .8) : text; // 深色薄紗改成淺色薄紗
    if (alpha < 1 && L < .5) return text; // 照片上的深色遮罩
    if (C > .12 && L > .45) return text; // 黃色按鈕、橘色標籤等鮮豔底色
    if (L > .72) return fromLch(.245 + (1 - L) * .75, Math.min(.05, Math.max(.022, C * .75)), H, alpha);
    if (L < .24) return text; // 頁首頁尾的深藍
    if (L < .4) return fromLch(L + .13, Math.min(.12, C * 1.25), H, alpha); // 深色按鈕提亮一點，才和卡片分得開
    return text;
  }
  if (role === 'text') return L < .66 ? fromLch(Math.min(.94, 1.09 - .68 * L), L < .5 && C < .08 ? C * .3 : Math.min(.13, Math.max(.01, C)), H, alpha) : text; // 深藍的內文換成接近白，不帶一層藍
  if (alpha < .5) return text; // 陰影
  if (L > .7 && C < .1) return fromLch(.37 + (1 - L) * .35, .03, H, alpha);
  return L < .5 ? fromLch(1.05 - .68 * L, Math.min(.12, C), H, alpha) : text;
}

// 拆成宣告、規則與 @ 規則；字串與註解裡的大括號不算。
function blocks(css) {
  const found = [];
  let depth = 0, start = 0, open = -1;
  for (let at = 0; at < css.length; at++) {
    const letter = css[at];
    if (letter === '"' || letter === "'") { while (css[++at] !== letter) if (css[at] === '\\') at++; continue; }
    if (letter === '{' && !depth++) open = at;
    if (letter === '}' && !--depth) { found.push([css.slice(start, open).trim(), css.slice(open + 1, at)]); start = at + 1; }
    if (letter === ';' && !depth) start = at + 1;
  }
  return found;
}
function split(text, mark) {
  const parts = [''];
  let depth = 0, quote = '';
  for (const letter of text) {
    if (quote) { if (letter === quote) quote = ''; }
    else if (letter === '"' || letter === "'") quote = letter;
    else if (letter === '(' || letter === '[') depth++;
    else if (letter === ')' || letter === ']') depth--;
    if (letter === mark && !depth && !quote) parts.push(''); else parts[parts.length - 1] += letter;
  }
  return parts.map(part => part.trim()).filter(Boolean);
}
const prefix = selector => split(selector, ',').map(one => /^(?:html|:root)\b/.test(one) ? 'html:root' + one.replace(/^(?:html|:root)/, '') : 'html:root ' + one).join(',');

function declarations(body, colored) {
  const pairs = split(body, ';').map(line => { const at = line.indexOf(':'); return [line.slice(0, at).trim(), line.slice(at + 1).trim()]; });
  // 底色沒有變（鮮豔或本來就深）時，同一條規則的文字也維持原色。
  const base = pairs.filter(([name]) => /^background(?:-color|-image)?$/.test(name)).map(([, value]) => value).join(' ');
  const solid = (base.match(token) ?? []).filter(text => parse(text)[3] > .6);
  const kept = solid.length > 0 && solid.every(text => shift(text, 'bg') === text);
  const recolor = (value, role) => value.replace(token, text => shift(text, role)).replace(/var\((--[\w-]+)/g, (all, name) => colored.has(name) ? 'var(' + name + '-' + role : all);
  return pairs.flatMap(([name, value]) => {
    if (name.startsWith('--')) return colored.has(name) ? ['bg', 'text', 'line'].map(role => name + '-' + role + ':' + recolor(value, role)) : [];
    if (!colorProps.test(name) || notColor.test(name)) return [];
    const role = roleOf(name);
    return [name + ':' + (role === 'text' && kept ? value : recolor(value, role))];
  }).join(';');
}

function darken(css, colored) {
  return blocks(css).map(([head, body]) => {
    if (/^@(?:font-face|keyframes|page|property)/.test(head) || /^@media\s*print/.test(head)) return '';
    if (head[0] === '@') { const inner = darken(body, colored); return inner && head + '{' + inner + '}'; }
    const inner = declarations(body, colored);
    return inner && prefix(head) + '{' + inner + '}';
  }).filter(Boolean).join('\n');
}

function darkCss(css, shared = '') {
  const clean = text => text.replace(/\/\*[\s\S]*?\*\//g, '');
  const colored = new Set([...(clean(shared) + clean(css)).matchAll(/(?<![\w-])(--[\w-]+)\s*:\s*([^;}]+)/g)].filter(([, , value]) => value.match(token) || /^var\(--/.test(value.trim())).map(match => match[1]));
  return darken(clean(css), colored);
}
module.exports = { darkCss };
