const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { quote } = require('./shell.cjs');
const { installUserRc } = require('./bshrc.cjs');

function userPrefix(env = process.env, home = env.HOME || os.homedir()) {
  return path.resolve(env.YHWH_USER_PREFIX || path.join(home, '.global'));
}

async function initPrefix(prefix) {
  if (prefix.includes(path.delimiter) || /[\r\n]/.test(prefix)) throw new Error('Choose a prefix that can be represented on PATH.');
  for (const name of ['bin', 'lib', 'etc']) await fs.mkdir(path.join(prefix, name), { recursive: true, mode: 0o700 });
}

async function appendRc(filename, block) {
  let lock;
  try {
    lock = await fs.open(`${filename}.yhwh-lock`, 'wx', 0o600);
    const old = await fs.lstat(filename).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (old && (!old.isFile() || old.uid !== process.getuid() || old.mode & 0o022)) {
      throw new Error(`${filename} is managed or shared`);
    }
    const file = await fs.open(filename, constants.O_RDWR | constants.O_CREAT | constants.O_APPEND | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.uid !== process.getuid() || stat.mode & 0o022) throw new Error(`${filename} is managed or shared`);
      const original = await file.readFile('utf8');
      if (!original.includes(block)) await file.writeFile(`${original && !original.endsWith('\n') ? '\n' : ''}${block}`);
    } finally { await file.close(); }
  } finally {
    if (lock) {
      await lock.close();
      await fs.unlink(`${filename}.yhwh-lock`);
    }
  }
}

async function installPath({ env = process.env, prefix = userPrefix(env) } = {}) {
  if (process.platform === 'win32') throw new Error('Host PATH setup requires a Unix shell.');
  await initPrefix(prefix);
  const home = env.HOME || os.homedir();
  const accountShell = () => { try { return os.userInfo().shell; } catch { return null; } };
  const shell = path.basename(env.SHELL || accountShell() || env.YHWH_SHELL || 'bash').replace(/^-/, '');
  const bin = path.join(prefix, 'bin');
  const rc = await installUserRc({ home, prefix, env });
  let files;
  let line = `case ":\${PATH-}:" in *:${quote(bin)}:*) ;; *) export PATH="\${PATH:+$PATH:}"${quote(bin)} ;; esac`;
  if (shell === 'bash') {
    line = 'if [ "${__yhwh_home_rc_loaded-}" != 1 ] && [ -r "$HOME/.rc" ]; then __yhwh_home_rc_loaded=1; . "$HOME/.rc"; fi';
    let login = '.profile';
    for (const name of ['.bash_profile', '.bash_login']) {
      if (await fs.lstat(path.join(home, name)).then(() => true, () => false)) { login = name; break; }
    }
    files = [path.join(home, '.bashrc'), path.join(home, login)];
  } else if (shell === 'zsh') {
    files = ['.zshrc', '.zprofile'].map(name => path.join(env.ZDOTDIR || home, name));
  } else if (shell === 'fish') {
    const folder = path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'fish', 'conf.d');
    await fs.mkdir(folder, { recursive: true });
    files = [path.join(folder, 'yhwh.fish')];
    const literal = `'${bin.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
    line = `contains -- ${literal} $PATH; or fish_add_path --path --append ${literal}`;
  } else if (['sh', 'dash', 'ash', 'ksh'].includes(shell)) {
    files = [path.join(home, '.profile')];
    if (env.ENV && path.isAbsolute(env.ENV) && env.ENV !== '/dev/null') files.push(env.ENV);
  } else {
    return { bin, files: [], errors: [`Add ${bin} to PATH in your ${shell} configuration.`] };
  }
  const result = { bin, rc, files: [], errors: [] };
  for (const filename of new Set(files)) {
    try {
      await appendRc(filename, `# YHWH commands\n${line}\n`);
      result.files.push(filename);
    } catch (error) {
      result.errors.push(`${error.code ? `${filename} (${error.code})` : error.message}. Add ${bin} to PATH in your shell configuration.`);
    }
  }
  return result;
}

module.exports = { userPrefix, initPrefix, installPath };
