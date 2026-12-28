// 早餐名單與抽籤，網頁和 Worker（LINE Bot）共用：不碰畫面、資料庫與翻譯。
// breakfastPlaces 是預設名單；幹部在 /breakfast 改過後以資料庫的為準（server.js），呼叫時把名單傳進來。
//   opensAt 幾點後才開（沒有就 null）；closedDays 公休日，0＝週日～6＝週六；note 一句備註，留空就不顯示。
const breakfastPiers = ['sanjiaodu', 'bailing', 'dajia'];
const breakfastPlaces = [
  { name: '小菠蘿3號店', address: '華齡街70號', map: 'https://maps.app.goo.gl/z4XJqWHA1MrbnaEE7', opensAt: null, closedDays: [3], note: '', piers: ['sanjiaodu', 'bailing'] },
  { name: 'Q Burger 士林通河店', address: '通河街125號', map: 'https://maps.app.goo.gl/kXSQrJDzw9V3XGAi9', opensAt: null, closedDays: [], note: '', piers: ['sanjiaodu'] },
  { name: '五年九班', address: '德惠街20-1號', map: 'https://maps.app.goo.gl/xFkHthYkg2JsBu7p9', opensAt: '7:30', closedDays: [], note: '', piers: ['dajia'] },
  { name: '好晨食早午餐', address: '福港街255號', map: 'https://maps.google.com/maps?cid=3825744975998561155', opensAt: null, closedDays: [2], note: '', piers: ['sanjiaodu', 'bailing'] },
  { name: '嚐聚，葫蘆 早午餐', address: '延平北路五段285巷29號', map: 'https://maps.google.com/maps?cid=13079555307478108429', opensAt: null, closedDays: [3], note: '', piers: ['bailing'] },
  { name: '起床重睡 Breakfast', address: '大南路299號', map: 'https://maps.google.com/maps?cid=10203783397742170022', opensAt: null, closedDays: [], note: '', piers: ['sanjiaodu', 'bailing'] },
  { name: '永和中西豆漿', address: '通河街11號', map: 'https://maps.google.com/maps?cid=14087897341630915984', opensAt: null, closedDays: [1], note: '', piers: ['sanjiaodu'] },
  { name: '新四海永和豆漿大王', address: '福港街243號', map: 'https://maps.google.com/maps?cid=10235147141809691228', opensAt: null, closedDays: [3], note: '', piers: ['sanjiaodu', 'bailing'] },
  { name: 'YON HO永和豆漿 士林店', address: '文林路526號', map: 'https://maps.google.com/maps?cid=5386170975059199296', opensAt: null, closedDays: [], note: '', piers: ['bailing'] },
  { name: '永和豆漿大王', address: '中正路215號', map: 'https://maps.google.com/maps?cid=5303361057021341057', opensAt: null, closedDays: [], note: '', piers: ['bailing'] },
  { name: 'INTRO Kitchen', address: '基河路300巷21號', map: 'https://maps.google.com/maps?cid=14511622611058876583', opensAt: '10:00', closedDays: [], note: '', piers: ['bailing'] },
];

// 台灣日期 YYYY-MM-DD；now 是毫秒。台灣沒有日光節約時間，不受手機時區影響。
const breakfastDate = (now = Date.now()) => new Date(now + 8 * 3600000).toISOString().slice(0, 10);

// 舊名單沒有 piers：同名同地址的預設店帶入分類；自行新增的店保留在全部，幹部可編輯。
function breakfastWithPiers(place) {
  if (Array.isArray(place.piers)) return place;
  const preset = breakfastPlaces.find(item => item.name === place.name && item.address === place.address);
  return { ...place, piers: preset?.piers ?? [] };
}

// 當天有開的店；date 是台灣日期。選全部不展開碼頭，一間店仍只有一次機會。
const openBreakfasts = (date, places = breakfastPlaces, pier = '') => places.filter(place => !place.closedDays.includes(new Date(date).getUTCDay()) && (!pier || breakfastWithPiers(place).piers.includes(pier)));

// 每間機會相同：直接取餘數會讓前面幾間稍微容易抽到，所以超出整倍數的亂數重取。
function breakfastRandom(count) {
  const limit = Math.floor(2 ** 32 / count) * count;
  let value;
  do { [value] = crypto.getRandomValues(new Uint32Array(1)); } while (value >= limit);
  return value % count;
}

// 抽一間當天有開的店。previous 是上一間（店家物件或店名），重抽時不會連續抽到；第一次不用給。
// 都沒開時回傳 null；只剩上一間有開時才會再回傳它。
function drawBreakfast(date, previous = null, places = breakfastPlaces, pier = '') {
  const open = openBreakfasts(date, places, pier);
  const others = open.filter(({ name }) => name !== (previous?.name ?? previous));
  const pool = others.length ? others : open;
  return pool.length ? pool[breakfastRandom(pool.length)] : null;
}
