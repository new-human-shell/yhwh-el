const { filenameLanguage, normalizeLanguage, normalizeMime, fileName, fileExtension, applyLanguageRules } = require('./editor-language.mjs');
const { isDictionaryNote } = require('./wiki-link.mjs');
const { byContents, byShebang, languageSample } = require('./content-language.cjs');
const { languageForFilename } = require('./language-metadata.cjs');
const { mimeForExtension, viewerType, mediaViewer, shellFilename, languageForMime } = require('./file-mime.cjs');

function byFilename(name, extension) {
  if (shellFilename.test(name)) return 'shell';
  const match = filenameLanguage(name) || filenameLanguage(name.toLowerCase());
  if (match) return match;
  if (extension === 'zsh' || extension === 'conf') return 'shell';
  if (/^\.(?:editorconfig|npmrc|gitattributes)$/.test(name)) return 'properties files';
  if (/^(?:Dockerfile|Containerfile)(?:\..*)?$/i.test(name)) return 'dockerfile';
  return languageForFilename(name);
}

function fileType(filename, prefix, config = {}, mime = '', languageRules = '') {
  const name = fileName(filename), extension = fileExtension(name);
  mime = normalizeMime(mime);
  if (!mime || mime === 'application/octet-stream') mime = mimeForExtension(extension) || mime;
  const nameLanguage = byFilename(name, extension);
  const mimeLanguage = languageForMime(mime);
  // MIME registries use .ts and .tsx for both source code and XML formats.
  const sharedExtension = ['text/vnd.trolltech.linguist', 'application/x-tiled-tsx'].includes(mime);
  const specificJavaScript = mimeLanguage === 'javascript' && ['jsx', 'tsx', 'typescript'].includes(nameLanguage);
  const viewer = viewerType(mime, extension);
  const dictionary = isDictionaryNote(name, prefix);
  const source = languageSample(prefix);
  const detected = (dictionary ? 'markdown' : undefined)
    || byShebang(source)
    || (sharedExtension ? byContents(source) : undefined)
    || (specificJavaScript ? nameLanguage : mimeLanguage)
    || nameLanguage || (!sharedExtension && byContents(source)) || 'plain';
  let language = detected;
  let rules = [];
  try { rules = JSON.parse(config.file_types || '[]'); } catch {}
  for (const rule of Array.isArray(rules) ? rules : []) {
    try {
      if ((rule.extension && rule.extension.replace(/^\./, '') === extension) || (rule.filename && new RegExp(rule.filename).test(name))) language = normalizeLanguage(rule.language) || language;
    } catch {}
  }
  language = applyLanguageRules(languageRules, filename, mime || 'application/octet-stream', language);
  const external = viewer ? viewer !== 'pdf' && !mediaViewer(viewer) : !!mime && !['application/octet-stream', 'inode/x-empty', 'application/x-empty', 'application/x-zerosize'].includes(mime) && !mime.startsWith('text/') && detected === 'plain';
  return { mime: mime || 'application/octet-stream', language, viewer, external, ...(dictionary && { dictionary }) };
}
module.exports = { fileType };
