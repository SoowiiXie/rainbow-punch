// 一句介紹：純文字、一行。字數以看到的為準，膚色、彩虹旗、家庭等組合表情都算一個字。
const matchBioLimit = 100;
const matchBioBytes = 4096; // 一個字可以疊很多符號，另限制大小；100 個最長的組合表情也放得下

// 看不見的字元一律移除（控制、零寬、文字方向等），但組合表情靠其中幾個組成，前半列出的要保留：
// 地區旗的標記、兩個表情之間的連接字元、表情後的樣式。
const matchBioInvisible = /(\u{1F3F4}[\u{E0020}-\u{E007E}]+\u{E007F}|(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}]\uFE0F?)\u200D(?=\p{Extended_Pictographic})|(?<=\p{Emoji})\uFE0F)|[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/gu;

function cleanMatchBio(value) {
  if (value === null) return null;
  requireValue(typeof value === 'string', 400, msg('common.invalid_data_format'));
  const bio = value.replace(/[\r\n\t\v\f\u0085\u2028\u2029]+/g, ' ').replace(matchBioInvisible, '$1').trim();
  const fits = new TextEncoder().encode(bio).length <= matchBioBytes
    && [...new Intl.Segmenter('zh-TW', { granularity: 'grapheme' }).segment(bio)].length <= matchBioLimit;
  requireValue(fits, 400, msg('match.bio_too_long', { limit: matchBioLimit }));
  return bio || null;
}
