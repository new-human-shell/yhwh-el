const languages = require('linguist-languages');
const { normalizeLanguage } = require('./editor-language.mjs');

const filenames = new Map(), extensions = new Map(), interpreters = new Map();

function addHints(index, keys, language) {
  for (const key of keys) {
    // A shared filename or suffix cannot pick a grammar on its own.
    index.set(key, !index.has(key) || index.get(key) === language ? language : null);
  }
}

for (const { name, group, aliases = [], filenames: names = [], extensions: suffixes = [], interpreters: commands = [] } of Object.values(languages)) {
  const language = [name, group, ...aliases].map(normalizeLanguage).find(Boolean);
  if (!language) continue;
  addHints(filenames, names, language);
  addHints(extensions, suffixes.map(suffix => suffix.toLowerCase()), language);
  addHints(interpreters, commands, language);
}

function languageForFilename(name) {
  if (filenames.has(name)) return filenames.get(name);
  const lower = name.toLowerCase();
  for (let dot = lower.indexOf('.'); dot !== -1; dot = lower.indexOf('.', dot + 1)) {
    const suffix = lower.slice(dot);
    if (extensions.has(suffix)) return extensions.get(suffix);
  }
}

module.exports = { languageForFilename, languageForInterpreter: name => interpreters.get(name) };
