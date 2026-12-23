// 展示用圖片：以程式畫出的原創插圖（1–6 為活動封面，0 為假的選手證照片），沒有使用任何外部素材、隊徽或真人照片。
// 只用 Web 標準 API，Node 與 Workers 都能執行。圖形以有號距離描述，負值在圖形內。
const W = 800, H = 450;
const circle = (x, y, r) => (px, py) => Math.sqrt((px - x) ** 2 + (py - y) ** 2) - r;
const box = (x, y, w, h, r = 0) => (px, py) => { const a = Math.abs(px - x) - w / 2 + r, b = Math.abs(py - y) - h / 2 + r; return Math.sqrt(Math.max(a, 0) ** 2 + Math.max(b, 0) ** 2) + Math.min(Math.max(a, b), 0) - r; };
const line = (x1, y1, x2, y2, r) => (px, py) => { const dx = x2 - x1, dy = y2 - y1, k = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy))); return Math.sqrt((px - x1 - k * dx) ** 2 + (py - y1 - k * dy) ** 2) - r; };
const tri = (...p) => (px, py) => { let d = -1e9; for (let i = 0; i < 6; i += 2) { const x = p[i], y = p[i + 1], dx = p[(i + 2) % 6] - x, dy = p[(i + 3) % 6] - y; d = Math.max(d, ((px - x) * dy - (py - y) * dx) / Math.sqrt(dx * dx + dy * dy)); } return d; }; // 頂點依畫面順時針
const wave = (y, a, l, p = 0) => (px, py) => y + a * Math.sin((px + p) / l) - py;
const both = (a, b) => (x, y) => Math.max(a(x, y), b(x, y));
const cut = (a, b) => (x, y) => Math.max(a(x, y), -b(x, y));
const steam = (x, y) => [0, 1, 2].map(i => [0xffffff, line(x + i * 34, y, x + 12 + i * 34, y - 58, 5), .55]);
const boat = (x, y, color) => [...Array(8).keys()].flatMap(i => [[0x5b3a29, line(x - 128 + i * 38, y - 26, x - 156 + i * 38, y + 34, 3)], [i % 2 ? 0xfff3d6 : color, box(x - 126 + i * 38, y - 20, 24, 38, 11)], [0xe9b48c, circle(x - 122 + i * 38, y - 48, 11)]])
  .concat([[color, both(box(x, y - 6, 400, 60, 30), (px, py) => y - 6 - py)], [0xffe08a, box(x, y + 2, 350, 5, 2)], [color, line(x + 185, y + 2, x + 222, y - 34, 9)]]);
const scenes = [
  [0xe8ecf4, 0xd5dcea, [[0xffffff, box(400, 225, 560, 350, 24)], [0xcfd8ea, box(250, 225, 190, 250, 14)], [0x8fa0c0, circle(250, 190, 44)], [0x8fa0c0, both(circle(250, 330, 84), box(250, 290, 190, 120))], [0x8fa0c0, box(520, 150, 220, 22, 11)], [0xcfd8ea, box(520, 205, 220, 16, 8)], [0xcfd8ea, box(490, 245, 160, 16, 8)], [0xe06a5a, line(470, 340, 590, 300, 9)], [0xe06a5a, line(470, 300, 590, 340, 9)]]],
  [0xfff1d6, 0xffd3b0, [[0xffffff, circle(130, 90, 46), .5], [0xc98a5b, box(400, 420, 820, 130)], [0xb57748, box(400, 360, 820, 12)], [0x4f8f8b, cut(circle(560, 270, 62), circle(560, 270, 40))], [0x4f8f8b, both(circle(450, 250, 110), (x, y) => 240 - y)], [0x3d7673, box(450, 238, 226, 14, 7)], [0xffffff, box(210, 345, 180, 16, 8)], [0xd9944a, circle(165, 318, 24)], [0xe8ae62, circle(215, 314, 28)], [0xd9944a, circle(262, 320, 22)], ...steam(400, 200)]],
  [0x43274f, 0xb8483f, [[0x2c1836, box(400, 430, 820, 130)], ...[[140, 90], [400, 66], [660, 96]].flatMap(([x, y]) => [[0xffd27a, line(x, 0, x, y, 2)], [0xf2673c, box(x, y + 24, 92, 74, 34)], [0xffd27a, box(x, y - 12, 44, 8, 3)], [0xffd27a, box(x, y + 60, 44, 8, 3)]]), [0xe9e2d6, both(circle(400, 290, 160), (x, y) => 292 - y)], [0xc7bfae, box(400, 290, 344, 18, 9)], [0xf5a14a, both(circle(400, 292, 130), (x, y) => y - 286)], [0x7fb069, circle(340, 262, 26)], [0xfff3d6, circle(410, 254, 30)], [0xd8483a, circle(470, 264, 22)], [0xdfb27a, line(560, 190, 700, 380, 6)], [0xdfb27a, line(600, 180, 730, 372, 6)], ...steam(350, 212)]],
  [0x29457c, 0xf7b58a, [[0xfff0c4, circle(590, 190, 52)], [0x6f7fb5, tri(260, 110, 560, 360, -40, 360)], [0x5668a0, tri(560, 160, 860, 370, 250, 370)], [0xf4f6ff, tri(260, 110, 302, 146, 217, 146)], [0x2f6f63, wave(345, 14, 70)], [0x4e93a8, both(wave(396, 4, 30), box(400, 430, 900, 90))], [0xf2a03d, tri(250, 250, 360, 378, 140, 378)], [0x7a4a22, tri(250, 292, 288, 378, 212, 378)], ...[560, 620, 690].flatMap((x, i) => [[0x1f4f49, tri(x, 240 - i * 8, x + 40, 372, x - 40, 372)], [0x5b3a29, box(x, 380, 10, 22)]])]],
  [0xd9f3ea, 0xa9dccb, [[0x6bbca4, box(400, 400, 700, 60, 30)], [0x57a88f, box(400, 400, 640, 8, 4)], [0x34495e, line(150, 330, 370, 330, 9)], ...[150, 372].flatMap(x => [[0xf2674a, box(x, 330, 34, 116, 12)], [0xd9503a, box(x + (x < 200 ? -30 : 30), 330, 22, 84, 9)]]), [0x34495e, cut(circle(590, 232, 56), circle(590, 232, 34))], [0x34495e, circle(590, 310, 78)], [0xffd166, circle(590, 312, 34)], [0xffffff, circle(110, 90, 38), .6], [0xffffff, circle(160, 96, 28), .6]]],
  [0xbfe3f7, 0xfde4ea, [[0xffffff, circle(640, 80, 34), .8], [0xffffff, circle(686, 88, 26), .8], [0x8cc7a0, wave(225, 26, 95)], [0x6bb085, wave(258, 18, 60, 90)], [0x4aa3c7, wave(290, 4, 28)], ...boat(250, 312, 0x7a5cc9), [0x3b8fb5, wave(338, 5, 24, 40)], ...boat(545, 390, 0xe8587a), [0x2f7fa6, wave(414, 5, 26)], ...[[90, 70], [180, 130], [300, 60], [430, 120], [540, 50], [735, 150], [60, 180]].map(([x, y]) => [0xf59ab5, both(circle(x, y, 12), circle(x + 8, y + 5, 12))])]],
  [0xf26b4e, 0xffd98a, [[0xfff0b8, circle(400, 215, 104)], [0xb5533c, wave(262, 16, 110)], [0x2b7f8c, wave(292, 4, 30)], ...boat(400, 335, 0xc9302c), [0x5b3a29, line(230, 330, 230, 214, 4)], [0xffe08a, tri(232, 214, 300, 238, 232, 262)], [0x1f6673, wave(362, 6, 26, 30)], [0x3f7d3a, tri(690, 330, 756, 436, 624, 436)], [0x6aa84f, tri(690, 330, 716, 436, 664, 436)], [0xf3e3b3, line(646, 398, 734, 398, 4)]]],
];

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) { crc ^= byte; for (let k = 0; k < 8; k++) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0); }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const bytes = new Uint8Array(data.length + 12), view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4); bytes.set(data, 8);
  view.setUint32(data.length + 8, crc32(bytes.subarray(4, data.length + 8)));
  return bytes;
}
export async function demoImage(index) {
  const [top, bottom, shapes] = scenes[index];
  const rgb = color => [color >> 16, color >> 8 & 255, color & 255];
  const [from, to] = [rgb(top), rgb(bottom)], layers = shapes.map(([color, shape, alpha = 1]) => [rgb(color), shape, alpha]);
  const raw = new Uint8Array(H * (W * 3 + 1));
  for (let y = 0, at = 0; y < H; y++) {
    at++; // 每列開頭的濾鏡代號 0
    for (let x = 0; x < W; x++, at += 3) {
      const pixel = from.map((value, i) => value + (to[i] - value) * y / H);
      for (const [color, shape, alpha] of layers) {
        const cover = Math.max(0, Math.min(1, .5 - shape(x, y))) * alpha;
        if (cover) for (let i = 0; i < 3; i++) pixel[i] += (color[i] - pixel[i]) * cover;
      }
      raw.set(pixel, at);
    }
  }
  const header = new Uint8Array(13), view = new DataView(header.buffer);
  view.setUint32(0, W); view.setUint32(4, H); header.set([8, 2, 0, 0, 0], 8);
  const data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  return new Uint8Array(await new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', data), chunk('IEND', new Uint8Array())]).arrayBuffer());
}
