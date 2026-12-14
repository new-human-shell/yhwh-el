const { languages, normalizeLanguage, normalizeMime, fileName, fileExtension } = require('./editor-language.mjs');

const mimeLanguages = {
  'application/x-shellscript': 'shell', 'text/x-shellscript': 'shell',
  'application/x-perl': 'perl', 'application/x-ruby': 'ruby',
  'application/x-php': 'php', 'text/x-php': 'php',
  'application/x-httpd-php': 'php', 'application/x-httpd-php-source': 'php',
  'text/x-c++src': 'c++', 'text/x-c++hdr': 'c++', 'text/x-chdr': 'c',
  'text/x-csrc': 'c', 'text/x-objcsrc': 'objective-c',
  'text/x-tex': 'latex', 'application/x-tex': 'latex',
  'text/x-diff': 'diff', 'text/x-patch': 'diff',
  'application/ld+json': 'json-ld',
  'application/typescript': 'typescript', 'text/x-typescript': 'typescript',
  'text/jsx': 'jsx', 'text/tsx': 'tsx',
  'text/x-java-source': 'java', 'text/x-ini': 'properties files',
  'text/x-systemd-unit': 'properties files', 'application/x-desktop': 'desktop entry',
};
const extensionMimes = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', tif: 'image/tiff', tiff: 'image/tiff', heic: 'image/heic', heif: 'image/heif', jxl: 'image/jxl', pdf: 'application/pdf', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime', mkv: 'video/x-matroska', avi: 'video/x-msvideo', mpeg: 'video/mpeg', mpg: 'video/mpeg', wmv: 'video/x-ms-wmv', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12', ods: 'application/vnd.oasis.opendocument.spreadsheet', csv: 'text/csv', tsv: 'text/tab-separated-values' };
const mimeForExtension = extension => Object.hasOwn(extensionMimes, extension) ? extensionMimes[extension] : '';
const mediaViewer = type => type === 'image' || type === 'video';
const shellFilename = /^(?:\.?rc|\.?profile|\.?bshrc|\.?bash(?:rc|_profile|_login|_logout)|\.?zsh(?:rc|env|profile|login|logout)|\.xinitrc|\.xprofile|\.env(?:\..+)?)$/;
const archiveExtensions = new Set(['7z', 'bz2', 'gz', 'rar', 'tar', 'tbz', 'tbz2', 'tgz', 'txz', 'xz', 'zip', 'zst']);
const packageExtensions = new Set(['apk', 'appimage', 'deb', 'dmg', 'exe', 'msi', 'pkg', 'rpm']);
const presentationExtensions = new Set(['odp', 'ppt', 'pptx']);
const documentExtensions = new Set(['adoc', 'doc', 'docx', 'md', 'markdown', 'mdx', 'odt', 'rst', 'rtf']);
const shellExtensions = new Set(['ash', 'bash', 'dash', 'fish', 'ksh', 'sh', 'zsh']);
const languageExtensions = new Set(languages.flatMap(language => language.extensions));
const iconViewers = new Set(['pdf', 'image', 'audio', 'video', 'spreadsheet', 'table']);

function viewerType(mime, extension) {
  if (mime === 'application/pdf') return 'pdf';
  const category = mime.slice(0, mime.indexOf('/'));
  if (mediaViewer(category) || category === 'audio') return category;
  if (['xlsx', 'xls', 'xlsm', 'ods'].includes(extension) || /spreadsheet|ms-excel/.test(mime)) return 'spreadsheet';
  if (['csv', 'tsv'].includes(extension) || ['text/csv', 'text/tab-separated-values'].includes(mime)) return 'table';
  return null;
}

function fileIconType(filename, mime = '', hints = {}) {
  const name = fileName(filename), extension = fileExtension(name);
  mime = typeof mime === 'string' ? normalizeMime(mime) : '';
  if (!mime || mime === 'application/octet-stream') mime = mimeForExtension(extension) || mime;
  const viewer = viewerType(mime, extension) || (iconViewers.has(hints.viewer) && hints.viewer);
  if (viewer) return viewer === 'table' ? 'spreadsheet' : viewer;
  if (packageExtensions.has(extension) || /(?:executable|debian-binary|redhat-package|android\.package)/.test(mime)) return 'package';
  if (archiveExtensions.has(extension) || /\/(?:x-)?(?:7z|bz2|bzip|gzip|rar|tar|xz|zip|zstd|compressed)/.test(mime)) return 'archive';
  if (presentationExtensions.has(extension) || /presentation|powerpoint/.test(mime)) return 'presentation';
  if (documentExtensions.has(extension) || hints.language === 'markdown' || /(?:wordprocessingml|opendocument\.text|msword|markdown)/.test(mime)) return 'document';
  const language = hints.language || (Object.hasOwn(mimeLanguages, mime) ? mimeLanguages[mime] : undefined);
  if (shellExtensions.has(extension) || shellFilename.test(name) || language === 'shell') return 'shell';
  if (languageExtensions.has(extension) || (language && language !== 'plain') || /^(?:Dockerfile|Containerfile|GNUmakefile|Makefile)(?:\..*)?$/i.test(name)) return 'code';
  return 'file';
}

function languageForMime(mime) {
  if (Object.hasOwn(mimeLanguages, mime)) return mimeLanguages[mime];
  if (mime === 'text/plain') return;
  if (mime === 'application/xhtml+xml') return 'html';
  if (mime.endsWith('+xml')) return 'xml';
  if (mime.endsWith('+json')) return 'json';
  return /^(?:text|application)\/(?:x-)?([\w+#.-]+)$/.test(mime) ? normalizeLanguage(mime.split('/')[1].replace(/^x-/, '')) : undefined;
}

module.exports = { mimeForExtension, viewerType, mediaViewer, shellFilename, languageForMime, fileIconType,
  imageName: name => mimeForExtension(fileExtension(name)).startsWith('image/') };
