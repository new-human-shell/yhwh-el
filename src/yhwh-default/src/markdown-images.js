import { imageName } from '../../lib/file-type.cjs';
import { wikiReference } from '../../lib/wiki-link.mjs';

export const wikiImagePattern = /^!\[\[([^\]\r\n]+)\]\]/;

export function wikiImageReference(body) {
  const reference = wikiReference(body);
  return reference && imageName(reference.href) ? reference : null;
}

export function sizeImage(image) {
  const dimensions = /^(?:(.*?)\|)?([1-9]\d{0,4})(?:x([1-9]\d{0,4}))?$/.exec(image.alt);
  if (!dimensions) return;
  const [, label, width, height] = dimensions;
  image.alt = label || '';
  image.width = Number(width);
  if (height) {
    image.height = Number(height);
    image.style.aspectRatio = `${width} / ${height}`;
    image.style.objectFit = 'contain';
  }
}

export function documentImageURL(source, filename) {
  if (!source) return null;
  if (/^[a-z][\w+.-]*:/i.test(source)) {
    return /^(?:https?:|file:|blob:|data:image\/)/i.test(source) ? source : null;
  }
  if (!filename) return null;
  const normalized = filename.replace(/\\/g, '/');
  const encoded = encodeURI(normalized).replace(/#/g, '%23').replace(/\?/g, '%3F');
  const base = window.yhwh?.fileURL?.(normalized) || `file://${normalized.startsWith('/') ? '' : '/'}${encoded}`;
  try { return new URL(source, base).href; }
  catch { return null; }
}
