// Pure logic behind the postcard and the shared files, kept free of the DOM so node can test it.

const EMPTY_TITLE = 'My Room';
const BREAK_ANYWHERE = '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}';
// Chinese and Japanese have no spaces: each character may start a line, but keeps its punctuation.
const UNITS = new RegExp(`[${BREAK_ANYWHERE}][^\\p{L}\\p{N}]*|[^${BREAK_ANYWHERE}]+`, 'gu');
const RTL = /[\p{sc=Arabic}\p{sc=Hebrew}\p{sc=Syriac}\p{sc=Thaana}\p{sc=Nko}\p{sc=Adlam}]/u;

const graphemes = (text) => Array.from(new Intl.Segmenter().segment(text), (s) => s.segment);

export function cleanText(text) {
  return Array.from(String(text ?? '').normalize('NFC').replace(/[\p{Cc}\s]+/gu, ' ').trim()).slice(0, 400).join('');
}

export const titleOrDefault = (title) => cleanText(title) || EMPTY_TITLE;

export function isRtl(text) {
  const firstLetter = text.match(/\p{L}/u)?.[0];
  return !!firstLetter && RTL.test(firstLetter);
}

export function wrapText(text, width, measure) {
  const lines = [];
  let line = '';
  let broken = false;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    let glue = ' ';
    for (const unit of word.match(UNITS)) {
      const longer = line ? line + glue + unit : unit;
      glue = '';
      if (measure(longer) <= width) { line = longer; continue; }
      if (line) lines.push(line);
      line = '';
      if (measure(unit) <= width) { line = unit; continue; }
      broken = true;
      for (const g of graphemes(unit)) {
        if (line && measure(line + g) > width) { lines.push(line); line = g; } else line += g;
      }
    }
  }
  if (line) lines.push(line);
  return { lines, broken };
}

// The largest size at which the text fits without splitting a word; at the smallest size, words
// may split and the end is cut with an ellipsis.
export function fitText(text, { width, height, max, min, leading, measure }) {
  for (let size = max; ; size = Math.max(min, size - 2)) {
    const at = (s) => measure(s, size);
    const { lines, broken } = wrapText(text, width, at);
    const room = Math.max(1, Math.floor(height / (size * leading)));
    if (lines.length <= room && (!broken || size === min)) return { size, lines };
    if (size > min) continue;
    const kept = lines.slice(0, room);
    const last = graphemes(kept[room - 1]);
    while (last.length && at(last.join('').trimEnd() + '…') > width) last.pop();
    kept[room - 1] = last.join('').trimEnd() + '…';
    return { size, lines: kept };
  }
}

export function coverCrop(sourceWidth, sourceHeight, width, height) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const w = width / scale;
  const h = height / scale;
  return { x: (sourceWidth - w) / 2, y: (sourceHeight - h) / 2, w, h };
}

export const formatReal = (meters) => `${meters.toFixed(2)} m`;
export const formatMiniature = (meters, scale = 1 / 24) => `${(meters * scale * 100).toFixed(1)} cm`;

export function safeName(title, extension) {
  let name = Array.from(
    cleanText(title)
      // Joiners stay: Persian and several Indian scripts need them inside words.
      .replace(/[^\p{L}\p{N}\p{M}'’_\u200c\u200d]+/gu, '-'),
  ).slice(0, 60).join('') // 60 code points stay under the 255-byte limit of phones and Linux
    .replace(/^[-_\u200c\u200d\p{M}]+|[-_\u200c\u200d]+$/gu, '');
  if (!/[\p{L}\p{N}]/u.test(name)) name = 'my-dollhouse';
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) name += '-room'; // reserved on Windows
  return `${name}.${extension.replace(/^\./, '')}`;
}

// H.264 is named explicitly because Chrome puts VP9 in a plain "video/mp4", which many phones
// refuse. Plain MP4 comes last, for older Safari.
export function pickVideoType(isSupported, withAudio) {
  const mp4 = ['avc1.640033', 'avc1.4d0033', 'avc1.42e033', 'avc1.42e01e']
    .map((video) => `video/mp4;codecs=${video}${withAudio ? ',mp4a.40.2' : ''}`);
  const webm = ['vp9', 'vp8'].map((video) => `video/webm;codecs=${video}${withAudio ? ',opus' : ''}`);
  return [...mp4, ...webm, 'video/webm', 'video/mp4'].find(isSupported) ?? null;
}
