// 展示用合成圖片：程式繪製的色塊人像與假收據，不含任何真實影像。
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = bytes => (bytes.reduce((c, b) => crcTable[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4), crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}
function png(width, height, color) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++)
    raw.set(color(x, y), y * (width * 3 + 1) + 1 + x * 3);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const glyphs = { D: ['110', '101', '101', '101', '110'], E: ['111', '100', '110', '100', '111'],
  M: ['101', '111', '111', '101', '101'], O: ['111', '101', '101', '101', '111'] };
function demoMark(x, y, left, top, scale) {
  const column = Math.floor((x - left) / scale), row = Math.floor((y - top) / scale);
  const letter = 'DEMO'[Math.floor(column / 4)];
  return column >= 0 && row >= 0 && row < 5 && letter && glyphs[letter][row][column % 4] === '1';
}
const palette = [[36, 112, 160], [190, 80, 100], [70, 140, 90], [150, 100, 170], [205, 130, 50], [80, 100, 120]];

export function photo(index) {
  const background = palette[index % palette.length];
  return png(240, 320, (x, y) => {
    if (demoMark(x, y, 60, 280, 8)) return [255, 255, 255];
    if ((x - 120) ** 2 + (y - 110) ** 2 < 55 ** 2) return [244, 210, 180];
    if ((x - 120) ** 2 / 90 ** 2 + (y - 265) ** 2 / 80 ** 2 < 1 && y < 265) return [40, 40, 55];
    return background;
  });
}

export function receipt(index) {
  const accent = palette[index % palette.length];
  return png(360, 480, (x, y) => {
    if (y < 70) return demoMark(x, y, 120, 20, 8) ? [255, 255, 255] : accent;
    const line = y > 110 && y < 400 && (y - 110) % 48 < 10 && x > 40 && x < (y % 96 < 48 ? 320 : 240);
    return line ? [160, 160, 160] : [250, 250, 248];
  });
}

export const pdf = () => Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n' +
  '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
  '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
