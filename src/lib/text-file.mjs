const markers = new Map([
  ['utf-32be', [0x00, 0x00, 0xfe, 0xff]],
  ['utf-32le', [0xff, 0xfe, 0x00, 0x00]],
  ['utf-8-bom', [0xef, 0xbb, 0xbf]],
  ['utf-16be', [0xfe, 0xff]],
  ['utf-16le', [0xff, 0xfe]],
]);
const startsWith = (bytes, prefix) => prefix.every((byte, index) => bytes[index] === byte);

export function textFileEncoding(bytes) {
  for (const [encoding, marker] of markers) if (startsWith(bytes, marker)) return encoding;

  // Require a clear alternating-zero pattern for unmarked UTF-16.
  const pairs = Math.min(100, Math.floor(bytes.length / 2));
  let evenZeros = 0, oddZeros = 0;
  for (let pair = 0; pair < pairs; pair++) {
    if (bytes[pair * 2] === 0) evenZeros++;
    if (bytes[pair * 2 + 1] === 0) oddZeros++;
  }
  if (pairs >= 2 && evenZeros === 0 && oddZeros >= pairs * 0.8) return 'utf-16le-no-bom';
  if (pairs >= 2 && oddZeros === 0 && evenZeros >= pairs * 0.8) return 'utf-16be-no-bom';
  return 'utf-8';
}

export function isPdf(bytes) {
  // %PDF-n.n identifies the container even when all its objects are ASCII.
  return startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]) &&
    bytes[5] >= 0x30 && bytes[5] <= 0x39 && bytes[6] === 0x2e && bytes[7] >= 0x30 && bytes[7] <= 0x39;
}

function decodeUtf32(bytes, littleEndian, prefix) {
  if (!prefix && bytes.length % 4 !== 0) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let content = '';
  for (let offset = 0; offset + 4 <= bytes.length; offset += 4) {
    const point = view.getUint32(offset, littleEndian);
    if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return null;
    content += String.fromCodePoint(point);
  }
  return content;
}

export function decodeTextFile(bytes, prefix = false) {
  if (isPdf(bytes)) return null;
  const encoding = textFileEncoding(bytes);
  const label = encoding.replace(/-(?:no-)?bom$/, '');
  const data = bytes.subarray(markers.get(encoding)?.length || 0);
  try {
    const content = label.startsWith('utf-32') ? decodeUtf32(data, label.endsWith('le'), prefix)
      : new TextDecoder(label, { fatal: true, ignoreBOM: true }).decode(data, { stream: prefix });
    if (content === null || /[\x00-\x08\x0b\x0e-\x1f\x7f-\x9f]/.test(content)) return null;
    return { content, encoding };
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
}

export function encodeTextFile(content, encoding = 'utf-8') {
  const marker = markers.get(encoding) || [];
  const label = encoding.replace(/-(?:no-)?bom$/, '');
  const littleEndian = label.endsWith('le');
  if (label.startsWith('utf-16')) {
    const bytes = new Uint8Array(marker.length + content.length * 2);
    bytes.set(marker);
    const view = new DataView(bytes.buffer, marker.length);
    for (let index = 0; index < content.length; index++) {
      view.setUint16(index * 2, content.charCodeAt(index), littleEndian);
    }
    return bytes;
  }
  if (label.startsWith('utf-32')) {
    const bytes = new Uint8Array(marker.length + content.length * 4);
    bytes.set(marker);
    const view = new DataView(bytes.buffer);
    let offset = marker.length;
    for (const character of content) {
      view.setUint32(offset, character.codePointAt(0), littleEndian);
      offset += 4;
    }
    return bytes.subarray(0, offset);
  }
  const text = new TextEncoder().encode(content);
  if (!marker.length) return text;
  const bytes = new Uint8Array(marker.length + text.length);
  bytes.set(marker);
  bytes.set(text, marker.length);
  return bytes;
}
