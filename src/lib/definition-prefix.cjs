const os = require('node:os');
const path = require('node:path');
const { userRc, legacyShellRc, readUserRc, changeUserRc } = require('./user-rc.cjs');
const { readShellFile } = require('./shell-file.cjs');
const { initPrefix } = require('./user-prefix.cjs');
const { quote } = require('./shell.cjs');

const prefixTag = ' # yhwh-definition-prefix';
const pathTag = ' # yhwh-definition-path';
const assignment = 'yhwh_definitions_prefix=';

function normalizePrefix(value, home) {
  if (typeof value !== 'string' || !value.isWellFormed()) throw new Error('Enter an absolute path or start it with ~/.');
  const expanded = value === '~' || value.startsWith('~/') ? home + value.slice(1) : value;
  if (!path.isAbsolute(expanded) || expanded.includes(path.delimiter) || /[\x00-\x1f\x7f]/.test(expanded)) {
    throw new Error('Use an absolute directory or start with ~/. Skip PATH separators and control characters.');
  }
  return path.resolve(expanded);
}

function storedPrefix(source, home, filename = userRc(home)) {
  const lines = (source || '').split(/\r?\n/).filter(line => line.endsWith(prefixTag));
  if (!lines.length) return null;
  const opening = lines[0].startsWith(assignment) ? assignment : 'export PREFIX=';
  const literal = lines[0].slice(opening.length, -prefixTag.length);
  const value = literal.slice(1, -1).replaceAll("'\\''", "'");
  if (lines.length !== 1 || !lines[0].startsWith(opening) || literal !== quote(value)) {
    throw new Error(`The Files prefix in ${filename} has changed. Check the tagged prefix line.`);
  }
  return normalizePrefix(value, home);
}

async function readDefinitionPrefix(home = os.homedir()) {
  return storedPrefix(await readUserRc(home), home) ||
    storedPrefix(await readShellFile(legacyShellRc(home)), home, '~/.bshrc') || path.join(home, '.global');
}

async function saveDefinitionPrefix(value, home = os.homedir()) {
  const directory = normalizePrefix(value, home);
  storedPrefix(await readUserRc(home), home);
  await initPrefix(directory);
  await changeUserRc(source => {
    storedPrefix(source, home);
    const newline = source.includes('\r\n') ? '\r\n' : '\n';
    const lines = source.split(/\r?\n/).filter(line => !line.endsWith(prefixTag) && !line.endsWith(pathTag));
    if (lines.at(-1) === '') lines.pop();
    return [...lines, assignment + quote(directory) + prefixTag, ''].join(newline);
  }, home);
  return directory;
}

module.exports = { readDefinitionPrefix, saveDefinitionPrefix };
