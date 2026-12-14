const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { readShellFile, changeShellFile } = require('./shell-file.cjs');
const { parseBindings } = require('./bshrc-format.cjs');

const scopeStart = ": <<'YHWH_SCOPED_SETTINGS'";
const scopeEnd = 'YHWH_SCOPED_SETTINGS';
const importedKeys = '# yhwh-imported-legacy-keys';
const originHeader = /^# yhwh-origin: [^\r\n]+\r?\n/;
const legacyUserRc = home => path.join(home, '.rc');
const legacyUserRcTarget = home => path.join(home, '.global', 'etc', 'rc');
const legacyShellRc = (home = os.homedir()) => path.join(home, '.bshrc');
function userDirectory(home = os.homedir()) {
  const env = home === os.homedir() ? process.env : {};
  return env.YHWH_CONFIG_HOME || path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'yhwh');
}
const userRc = (home, directory = userDirectory(home)) => path.join(directory, 'settings.rc');

function legacyScopes(source) {
  const first = source.split(/\r?\n/).find(line => line.trim() && !line.trimStart().startsWith('#')) || '';
  return /^(?:\/|~(?:\/|$)|\$(?:[a-zA-Z_][\w]*|\{[^}]+\})(?:\/|$))/.test(first)
    || originHeader.test(source) && Boolean(first) && first !== scopeStart && !/[=;()]/.test(first) && !/^(?:alias|export|source|\.)\s/.test(first);
}

function scopedBlock(source) {
  if (source.split(/\r?\n/).includes(scopeEnd)) throw new Error('The app rc scope contains a reserved delimiter.');
  return `${scopeStart}\n${source}${source.endsWith('\n') ? '' : '\n'}${scopeEnd}\n`;
}

function rcParts(source = '') {
  if (legacyScopes(source)) return { shell: '', scoped: source };
  let appScope = false;
  const shell = [], scoped = [];
  for (const line of source.split(/\r?\n/)) {
    if (!appScope && line === scopeStart) { appScope = true; scoped.push(''); }
    else if (appScope && line === scopeEnd) appScope = false;
    else (appScope ? scoped : shell).push(line);
  }
  if (appScope) throw new Error('The app rc has an unterminated settings block.');
  return { shell: shell.join('\n'), scoped: scoped.join('\n') };
}

async function legacySettings(home) {
  const contents = await readShellFile(legacyUserRc(home)) ?? await readShellFile(legacyUserRcTarget(home));
  if (!contents) return null;
  const source = contents.replace(/^# YHWH managed shell environment\r?\n(?:\r?\n)?/, '');
  const { shell, scoped } = rcParts(source);
  const header = originHeader.exec(source)?.[0] || (/[\r\n]/.test(home) ? '' : `# yhwh-origin: ${home}\n`);
  const appShell = shell.replace(originHeader, '')
    .replace(/^# BEGIN YHWH environment\r?\n[\s\S]*?^# END YHWH environment(?:\r?\n|$)/m, '')
    .replace(/^# >>> YHWH environment >>>\r?\n[\s\S]*?^# <<< YHWH environment <<<(?:\r?\n|$)/m, '')
    .replace(/^\[ ! -r .* # yhwh-shell-setup(?:\r?\n|$)/m, '');
  // Preserve the surrounding Bash when the user uses executable app
  // settings, including variables and conditionals that build yhwh_keys.
  const usesAppSettings = /^\s*(?:(?:export|declare -a)\s+)?yhwh_\w+(?:\+)?=/m.test(appShell);
  const keys = appShell.split(/(?<=\n)/).filter(line => /^\s*#\s*yhwh-(?:key\s|imported-legacy-keys\b)/.test(line)).join('');
  const prelude = usesAppSettings ? appShell.trimEnd() : keys.trimEnd();
  if (!prelude && !scoped.trim()) return null;
  return header + (prelude ? prelude + '\n' : '') + (scoped.trim() ? scopedBlock(scoped) : '');
}

async function readUserRc(home = os.homedir(), directory, { legacy = true } = {}) {
  const source = await readShellFile(userRc(home, directory));
  return source === null && legacy ? legacySettings(home) : source;
}

async function ensureUserRc(home = os.homedir(), directory) {
  const file = userRc(home, directory);
  if (await readShellFile(file) !== null) return file;
  const location = path.dirname(file);
  let source = await legacySettings(home);
  if (source === null) {
    const legacy = await readShellFile(path.join(location, 'rc'));
    const origin = path.resolve(location);
    source = legacy && !/[\r\n]/.test(origin) ? `# yhwh-origin: ${origin}\n${scopedBlock(legacy)}` : '';
  }
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await fs.writeFile(file, source, { flag: 'wx', mode: 0o600 }).catch(error => { if (error.code !== 'EEXIST') throw error; });
  await readShellFile(file);
  return file;
}

async function changeUserRc(change, home = os.homedir(), directory) {
  const file = await ensureUserRc(home, directory);
  await changeShellFile(file, source => {
    const header = originHeader.exec(source)?.[0] || '';
    return change(legacyScopes(source) ? header + scopedBlock(source.slice(header.length)) : source);
  });
  return file;
}

function keySource(source, legacy) {
  if (source.split(/\r?\n/).includes(importedKeys)) return source;
  return [legacy, source].filter(Boolean).join('\n');
}

function adoptLegacyKeys(source, legacy) {
  const bindings = parseBindings(legacy || '', '.bshrc');
  if (!bindings.length || source.split(/\r?\n/).includes(importedKeys)) return source;
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = bindings.map(({ combo, command, kind, when }) => `# yhwh-key ${combo} ${kind === 'disabled' ? 'off' : command}${when ? ' ' + when : ''}`);
  const header = originHeader.exec(source)?.[0] || '';
  return header + [importedKeys, ...lines, source.slice(header.length)].join(newline);
}

module.exports = { userDirectory, userRc, legacyShellRc, readUserRc, ensureUserRc, changeUserRc, rcParts, scopedBlock, keySource, adoptLegacyKeys };
