// 原創小圖示，共用於星盤介面；純 SVG 形狀，不用外部圖檔。
// matchScript 可能重新載入，使用 var 避免重複宣告。
var rpAstroIcons = (() => {
  const disk = (color, details = '') => `<circle cx="20" cy="20" r="14" fill="${color}" stroke="#172b42" stroke-width="1.2"/>${details}`;
  const icons = {
    Sun: '<g stroke="#e9a32b" stroke-width="2.4" stroke-linecap="round"><path d="M20 2v4m0 28v4M2 20h4m28 0h4M7 7l3 3m20 20 3 3M7 33l3-3m20-20 3-3"/></g><circle cx="20" cy="20" r="11.8" fill="#ffc84c" stroke="#c97b28" stroke-width="1.2"/><circle cx="17" cy="16" r="4.5" fill="#ffe89b"/>',
    Moon: '<circle cx="20" cy="20" r="14" fill="#cad6e8" stroke="#172b42" stroke-width="1.2"/><path d="M23 6a14 14 0 0 0 1 27 14 14 0 0 1-1-27Z" fill="#f6f2e7"/><g fill="#90a4bf"><circle cx="16" cy="15" r="2.5"/><circle cx="12" cy="23" r="2"/><circle cx="21" cy="27" r="3"/></g>',
    Mercury: disk('#acaaa2','<g fill="#777d86"><circle cx="15" cy="12" r="3.2"/><circle cx="26" cy="16" r="4"/><circle cx="17" cy="26" r="4"/><circle cx="27" cy="28" r="2"/></g><path d="M10 20l6-3m7 6 7-2" stroke="#e8e0cc" stroke-width="1.5" stroke-linecap="round"/>'),
    Venus: disk('#e8bd75','<path d="M8 16q8 4 23-3M7 22q12 5 26-3M12 29q10 2 17-4" fill="none" stroke="#fff0c5" stroke-width="3" stroke-linecap="round"/><path d="M12 11q8 2 15-1" stroke="#b78050" fill="none" stroke-width="2" stroke-linecap="round"/>'),
    Earth: disk('#4f9ed0','<path d="m12 9 6 1 3 6-5 4-4-2-4 4-2-4 4-7Zm14 5 5 1 3 5-4 3-2 7-5-2-1-7Zm-12 12 5-1 2 4-4 3-4-3Z" fill="#89d49f"/><path d="M11 13l5 1m9 15 5-4" stroke="#e4f4f9" stroke-width="1.5" stroke-linecap="round"/>'),
    Mars: disk('#dc7958','<path d="M9 15l8-3 6 6-4 4-8-2Zm11 11 5-4 7 3-4 6-8 2Z" fill="#a65344"/><path d="M14 8q6-2 12 1" fill="none" stroke="#ffd1a1" stroke-width="2.5" stroke-linecap="round"/><circle cx="27" cy="13" r="2" fill="#aa4d3d"/>'),
    Jupiter: disk('#e3bb8d','<path d="M9 13q11 3 22 0M6 20q14 5 28 0M9 27q11 4 22 0" stroke="#a96b5d" fill="none" stroke-width="3.5"/><path d="M13 9h14M13 31h14" stroke="#fff0cc" stroke-width="2.3" stroke-linecap="round"/><ellipse cx="26" cy="24" rx="4.6" ry="2.7" fill="#bf6458" stroke="#f4d5af"/>'),
    Saturn: '<ellipse cx="20" cy="21" rx="19" ry="6.5" transform="rotate(-22 20 21)" fill="none" stroke="#8a715c" stroke-width="3.5"/><circle cx="20" cy="20" r="11.5" fill="#eacb8f" stroke="#172b42" stroke-width="1.2"/><path d="M11 15q9 3 17 0M10 21q10 3 20-1" fill="none" stroke="#c29b65" stroke-width="2.3"/><path d="M2 28q9 5 34-9" fill="none" stroke="#f4d5a2" stroke-width="3.5" stroke-linecap="round"/>',
    Uranus: '<ellipse cx="20" cy="20" rx="6" ry="18" transform="rotate(28 20 20)" fill="none" stroke="#7b9da9" stroke-width="2"/><circle cx="20" cy="20" r="12.5" fill="#83d5d9" stroke="#172b42" stroke-width="1.2"/><path d="M11 13q8-4 15-1m-15 7q8-3 17 1m-12 6 10 1" fill="none" stroke="#c9f3ee" stroke-width="2" stroke-linecap="round"/><path d="M16 36q-3-12 13-30" stroke="#a8e2e2" fill="none" stroke-width="1.8"/>',
    Neptune: disk('#537dcf','<path d="M9 15q12-4 22 1M8 22q8 4 23-1m-17 8q6-1 12 0" stroke="#99c8fa" stroke-width="2.7" stroke-linecap="round" fill="none"/><ellipse cx="24" cy="17" rx="5.4" ry="2.7" fill="#304f98"/>'),
    Pluto: disk('#b7a5a2','<path d="M20 15c-5-7-12-2-9 4 2 4 7 6 9 11 3-5 9-8 9-13 0-5-6-7-9-2Z" fill="#f3d9c1"/><path d="M10 12l4-3m13 18 3-4" stroke="#856e77" stroke-width="2" stroke-linecap="round"/>'),
    Ascendant: '<circle cx="20" cy="20" r="14" fill="#5da99b" stroke="#172b42" stroke-width="1.2"/><path d="M9 23h22M20 27V10m-6 6 6-6 6 6" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
    Midheaven: '<circle cx="20" cy="20" r="14" fill="#9382cf" stroke="#172b42" stroke-width="1.2"/><path d="m9 27 11-16 11 16M14 27h12M20 8v5" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
  };
  const planet = name => `<svg class="astro-planet" viewBox="0 0 40 40" width="32" height="32" aria-hidden="true" focusable="false">${Object.hasOwn(icons,name) ? icons[name] : ''}</svg>`;
  // 以槳柄為共同頂點、槳葉朝外；0 度時兩槳平行，避免完全重疊。
  const paddle = (rotation, color, shift = 0) => `<g transform="translate(${shift} 0) rotate(${rotation} 24 24)"><path d="M24 24V15" stroke="#896345" stroke-width="2.2" stroke-linecap="round"/><path d="M23 16l-3.3-5.4L19 4.5Q24 1 29 4.5l-.7 6.1L25 16Z" fill="${color}" stroke="#27374a" stroke-width=".9" stroke-linejoin="round"/><path d="M21 5.5h6" stroke="#fff" stroke-width="1.1" stroke-linecap="round" opacity=".85"/></g>`;
  const aspect = kind => {
    if (![0,60,90,120,180].includes(kind)) return '';
    const half = kind / 2, rad = half * Math.PI / 180;
    const x = Math.sin(rad) * 10, y = Math.cos(rad) * 10;
    const arc = kind ? `<path d="M${(24-x).toFixed(2)} ${(24-y).toFixed(2)} A10 10 0 0 1 ${(24+x).toFixed(2)} ${(24-y).toFixed(2)}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/>` : '';
    return `<svg class="astro-angle" viewBox="0 0 48 34" width="48" height="34" aria-hidden="true" focusable="false">${kind ? paddle(-half,'#f6b94e')+paddle(half,'#69bed7')+arc+'<circle cx="24" cy="24" r="1.8" fill="currentColor"/>' : paddle(0,'#f6b94e',-5.8)+paddle(0,'#69bed7',5.8)}</svg>`;
  };
  const body = (name, label) => `<span class="astro-body">${planet(name)}<span>${label}</span></span>`;
  const combination = (a, b, kind, label, left, right, orb) => `<div class="astro-combination"><span class="astro-end">${planet(a)}<strong>${left}</strong></span><span class="astro-center">${aspect(kind)}<strong>${label}</strong><small>(${orb.toFixed(1)}°)</small></span><span class="astro-end">${planet(b)}<strong>${right}</strong></span></div>`;
  return { planet, aspect, body, combination };
})();
