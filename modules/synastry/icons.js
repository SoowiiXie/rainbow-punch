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
  // Twelve palace emblems and the two reading types share the illustrated palette.
  const ziweiIcons = {
    soul: ['#e7c581','<circle cx="20" cy="14" r="5" fill="#fff0cc"/><path d="M10 29c0-11 20-11 20 0Z" fill="#fff0cc"/><path d="m28 8 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="#fff"/>'],
    parents: ['#9bc5b8','<circle cx="14" cy="13" r="4" fill="#eff9e9"/><circle cx="26" cy="13" r="4" fill="#fff0cc"/><path d="M7 25c0-9 14-9 14 0v3H7Zm12 0c0-9 14-9 14 0v3H19Z" fill="#eff9e9"/><path d="M20 22 17 29l3 4 3-4Z" fill="#edb77d"/>'],
    spirit: ['#9b92ce','<path d="M21 8a11 11 0 1 0 9 17A13 13 0 0 1 21 8Z" fill="#f5e8bd"/><path d="m28 9 1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5Z" fill="#fff"/>'],
    property: ['#dca17b','<path d="m8 20 12-11 12 11-4 0v11H12V20Z" fill="#fff0cc" stroke="#825745" stroke-width="1.1"/><path d="M17 31v-9h6v9" fill="#b86c55"/><path d="M7 20 20 8 33 20" fill="none" stroke="#825745" stroke-width="2" stroke-linecap="round"/>'],
    career: ['#81a9cd','<rect x="9" y="15" width="22" height="16" rx="3" fill="#e7f3fc" stroke="#41627f"/><path d="M16 15v-4h8v4M9 21h22" fill="none" stroke="#41627f" stroke-width="2"/><rect x="18" y="20" width="4" height="4" rx="1" fill="#e7ba62"/>'],
    friends: ['#7bbfb8','<circle cx="13" cy="13" r="4" fill="#e5f6f2"/><circle cx="27" cy="13" r="4" fill="#e5f6f2"/><path d="M6 26c0-9 14-9 14 0v3H6Zm14 0c0-9 14-9 14 0v3H20Z" fill="#e5f6f2"/><circle cx="20" cy="18" r="4" fill="#f4d58f"/><path d="M13 31c0-10 14-10 14 0Z" fill="#f4d58f"/>'],
    surface: ['#7ba8bb','<circle cx="20" cy="20" r="11" fill="#dff3ef" stroke="#31596d"/><path d="m25 12-3 10-7 6 3-10Z" fill="#d87853" stroke="#31596d" stroke-linejoin="round"/><circle cx="20" cy="20" r="1.7" fill="#fff"/>'],
    health: ['#db9c9b','<path d="M20 31 9 21C2 12 14 7 20 15c6-8 18-3 11 6Z" fill="#fff0e8" stroke="#9d5a63"/><path d="M10 20h5l3-5 4 10 3-5h5" stroke="#b65463" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'],
    wealth: ['#d9b760','<ellipse cx="17" cy="26" rx="10" ry="5" fill="#bb873f" stroke="#86642b"/><ellipse cx="17" cy="22" rx="10" ry="5" fill="#ffe6a0" stroke="#86642b"/><circle cx="25" cy="15" r="8" fill="#f9d57b" stroke="#86642b"/><path d="M25 11v8m-3-6h6m-6 4h6" stroke="#99702b" stroke-width="1.5" stroke-linecap="round"/>'],
    children: ['#a5be84','<path d="M20 31V18" stroke="#527c53" stroke-width="2.4" stroke-linecap="round"/><path d="M20 22C9 23 9 12 9 12c11-1 13 7 11 10Zm0-4C21 9 31 7 31 7s2 11-11 11Z" fill="#eef4ba" stroke="#527c53" stroke-linejoin="round"/><path d="M12 31h16" stroke="#527c53" stroke-width="2" stroke-linecap="round"/>'],
    spouse: ['#c898b9','<path d="M20 31 8 21C0 11 14 7 20 16c6-9 20-5 12 5Z" fill="#f9e1df" stroke="#855c82" stroke-width="1.2"/><path d="M12 14q3-3 6 2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'],
    siblings: ['#b0a0d7','<circle cx="15" cy="14" r="5" fill="#fff0cc"/><circle cx="26" cy="16" r="4" fill="#eae7ff"/><path d="M6 29c0-12 18-12 18 0Z" fill="#fff0cc"/><path d="M19 29c0-10 15-10 15 0Z" fill="#eae7ff"/><path d="m20 25 2 3 3-2" fill="none" stroke="#8466ba" stroke-width="1.5"/>'],
    stars: ['#9b92ce','<path d="m10 25 9-14 11 10-6 10" fill="none" stroke="#f2e5fb" stroke-width="1.6"/><path d="m19 5 1.8 4.2L25 11l-4.2 1.8-1.8 4.2-1.8-4.2L13 11l4.2-1.8Z" fill="#ffe7a0"/><circle cx="10" cy="25" r="3" fill="#fff"/><circle cx="30" cy="21" r="3" fill="#ffe7a0"/><circle cx="24" cy="31" r="2.6" fill="#fff"/>'],
    life: ['#93c5b0','<path d="M14 25c0-4-4-5-4-11a10 10 0 1 1 20 0c0 6-4 7-4 11Z" fill="#fff0bb" stroke="#527b6b"/><path d="M15 28h10m-8 3h6m-3-6v-7l-4-3m4 3 4-3" fill="none" stroke="#527b6b" stroke-width="1.7" stroke-linecap="round"/>']
  };
  const ziwei = key => Object.hasOwn(ziweiIcons,key) ? `<svg class="ziwei-icon" data-emblem="${key}" viewBox="0 0 40 40" width="32" height="32" aria-hidden="true" focusable="false">${disk(...ziweiIcons[key])}</svg>` : '';
  // A compact gold-and-plum star seal, separate from the round palace/reading emblems.
  const ziweiStar = () => '<svg class="ziwei-star-icon" data-emblem="star" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M12 2 15 9 22 12 15 15 12 22 9 15 2 12 9 9Z" fill="#eec777" stroke="#775b91" stroke-width="1.25" stroke-linejoin="round"/><path d="M12 5 12 12 5 12 10 10Z" fill="#fff0c3"/><circle cx="12" cy="12" r="2" fill="#9478bc"/></svg>';
  return { planet, aspect, body, combination, ziwei, ziweiStar };
})();
