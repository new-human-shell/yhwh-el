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
  if (/^[a-z][\w+.-]*:/i.test(source) && !/^[a-z]:[/\\]/i.test(source)) {
    return /^(?:https?:|file:|blob:|data:image\/)/i.test(source) ? source : null;
  }
  if (!filename) return null;
  const normalized = filename.replace(/\\/g, '/');
  const encoded = encodeURI(normalized).replace(/#/g, '%23').replace(/\?/g, '%3F');
  const base = window.yhwh?.fileURL?.(normalized) || `file://${normalized.startsWith('/') ? '' : '/'}${encoded}`;
  try { return new URL(/^[a-z]:[/\\]/i.test(source) ? 'file:///' + source : source, base).href; }
  catch { return null; }
}

export function prepareDocumentImage(image, source, filename, resolve) {
  const url = documentImageURL(source, filename);
  if (!url) return;
  if (resolve && url.startsWith('file:') && !/^file:/i.test(source)) {
    image.dataset.yhwhImage = source;
    image.removeAttribute('src');
  } else image.src = url;
}

const requests = new WeakMap();
export function loadDocumentImages(container, file) {
  if (!file.resolveImage) return;
  const images = container.matches?.('img[data-yhwh-image]')
    ? [container] : container.querySelectorAll('img[data-yhwh-image]');
  for (const image of images) {
    const source = image.dataset.yhwhImage;
    const filename = file.linkPath || file.path;
    const pending = Promise.resolve(file.resolveImage(source, filename)).catch(() => null);
    requests.set(image, pending);
    pending.then(resolved => {
      if (requests.get(image) !== pending) return;
      const url = resolved || documentImageURL(source, filename);
      if (url && image.src !== url) image.src = url;
    });
  }
}
