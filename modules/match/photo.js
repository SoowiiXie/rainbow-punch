// 給別人看的照片：先移除拍攝地點、時間、手機型號等中繼資料，檔尾附帶的影片或縮圖也一併截掉。
// 只保留方向，否則直拍照片會躺下。格式不完整時拒絕，不存原檔。
const unreadablePhoto = () => new RequestError(400, msg('match.photo_unreadable'));

function cleanMatchPhoto(bytes, contentType) {
  try { return contentType === 'image/png' ? cleanPng(bytes) : cleanJpeg(bytes); }
  catch (error) { throw error instanceof RequestError ? error : unreadablePhoto(); }
}

function joinBytes(parts) {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}

function cleanJpeg(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const kept = [];
  let orientation = 1;
  let offset = 2;
  let scanned = false;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xFF) throw unreadablePhoto();
    const marker = bytes[offset + 1];
    if (marker === 0xFF) { offset += 1; continue; } // 填充位元組
    if (marker === 0xD9) { // 影像結束：之後的內容全部不要
      if (!scanned) throw unreadablePhoto();
      return joinBytes([bytes.subarray(0, 2), ...(orientation > 1 ? [orientationSegment(orientation)] : []), ...kept, new Uint8Array([0xFF, 0xD9])]);
    }
    const end = offset + 2 + view.getUint16(offset + 2);
    if (end > bytes.length) throw unreadablePhoto();
    if (marker === 0xE1) orientation = exifOrientation(bytes.subarray(offset + 4, end)) ?? orientation;
    // APP0 為格式宣告、APP2 的 ICC 與 APP14 影響色彩；其餘 APPn 與註解都可能帶有個人資訊。
    else if (marker === 0xE2 ? String.fromCharCode(...bytes.subarray(offset + 4, offset + 15)) === 'ICC_PROFILE' : !(marker > 0xE0 && marker <= 0xEF && marker !== 0xEE) && marker !== 0xFE) kept.push(bytes.subarray(offset, end));
    offset = end;
    if (marker !== 0xDA) continue;
    scanned = true;
    const start = offset;
    for (;;) { // 掃描資料內的 FF00 與重新同步標記不是段落開頭
      offset = bytes.indexOf(0xFF, offset);
      if (offset < 0 || offset + 1 >= bytes.length) throw unreadablePhoto();
      const next = bytes[offset + 1];
      if (next !== 0 && !(next >= 0xD0 && next <= 0xD7)) break;
      offset += 2;
    }
    kept.push(bytes.subarray(start, offset));
  }
  throw unreadablePhoto();
}

function exifOrientation(segment) {
  if (String.fromCharCode(...segment.subarray(0, 4)) !== 'Exif' || segment.length < 14) return null;
  const view = new DataView(segment.buffer, segment.byteOffset + 6, segment.length - 6);
  const little = view.getUint16(0) === 0x4949;
  const directory = view.getUint32(4, little);
  if (directory + 2 > view.byteLength) return null;
  for (let index = 0, count = view.getUint16(directory, little); index < count; index++) {
    const entry = directory + 2 + index * 12;
    if (entry + 12 > view.byteLength) return null;
    if (view.getUint16(entry, little) === 0x0112) { const value = view.getUint16(entry + 8, little); return value >= 1 && value <= 8 ? value : null; }
  }
  return null;
}

// 只有「方向」一個欄位的 Exif。
const orientationSegment = value => new Uint8Array([0xFF, 0xE1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4D, 0x4D, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0, 0, 0, 0, 0]);

const pngChunks = ['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'pHYs'];
function cleanPng(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const kept = [bytes.subarray(0, 8)];
  for (let offset = 8; offset < bytes.length;) {
    const end = offset + 12 + view.getUint32(offset);
    if (end > bytes.length) throw unreadablePhoto();
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (pngChunks.includes(type)) kept.push(bytes.subarray(offset, end));
    if (type === 'IEND') return joinBytes(kept);
    offset = end;
  }
  throw unreadablePhoto();
}
