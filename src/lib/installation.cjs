const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { legacyShellRc } = require('./user-rc.cjs');
const { readShellFile } = require('./shell-file.cjs');
const { readTerminalPrefix } = require('./terminal-settings.cjs');

const exec = promisify(execFile);

async function installPrefix(env = process.env) {
  const home = env.HOME || os.homedir();
  const resolve = (value, base = process.cwd()) => {
    if (value === '~') return home;
    if (value.startsWith('~/')) return path.resolve(home, value.slice(2).replace(/^\/+/, ''));
    return path.resolve(base, value);
  };
  if (env.PREFIX) return { prefix: resolve(env.PREFIX), source: 'environment' };
  if (process.platform !== 'win32' && env.YHWH_NO_SHELL_RC !== '1' && !env.YHWH_RESOLVING_PREFIX) {
    const configured = await readTerminalPrefix({ env, home }).catch(() => null);
    if (configured) return configured;
    for (const [filename, source] of [[path.join(home, '.rc'), '~/.rc'], [legacyShellRc(home), '~/.bshrc']]) try {
      if (!await readShellFile(filename)) continue;
      const { BASH_ENV, ...clean } = env;
      // Sourcing can produce unrelated output or try to read from the terminal.
      const result = exec(env.YHWH_BASH || 'bash', ['--noprofile', '--norc', '-c',
        '. "$1" >/dev/null; printf "%s" "${PREFIX-}"', 'yhwh', filename], {
        cwd: home, env: { ...clean, YHWH_RESOLVING_PREFIX: '1' }, timeout: 2000, killSignal: 'SIGKILL',
      });
      result.child.stdin.end();
      const { stdout } = await result;
      if (stdout) return { prefix: resolve(stdout, home), source };
    } catch {}
  }
  return { prefix: path.join(home, '.global'), source: 'default' };
}

async function installPaths(env) {
  const { prefix, source } = await installPrefix(env);
  const log = path.join(prefix, 'var/log/yhwh');
  const dirs = Object.fromEntries(Object.entries({ bin: 'bin', lib: 'lib', etc: 'etc', man: 'share/man' })
    .map(([name, relative]) => [name, path.join(prefix, relative)]));
  const logExists = await fs.stat(log).then(entry => entry.isFile(), () => false);
  return { prefix, source, log, dirs, logExists };
}

async function openLog(filename) {
  await fs.mkdir(path.dirname(filename), { recursive: true, mode: 0o700 });
  const file = await fs.open(filename, constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | constants.O_NONBLOCK, 0o600);
  try {
    if (!(await file.stat()).isFile()) throw new Error('The app log must be a regular file.');
    return file;
  } catch (error) {
    await file.close();
    throw error;
  }
}

// The detached desktop gets its own session and never inherits terminal streams.
async function launchGUI(program, args, { env = process.env, detached = false } = {}) {
  let { log } = await installPaths(env);
  let file = await openLog(log).catch(() => null);
  if (!file) {
    const state = env.XDG_STATE_HOME || path.join(env.HOME || os.homedir(), '.local/state');
    log = path.join(state, 'yhwh', 'desktop.log');
    file = await openLog(log).catch(error => {
      process.stderr.write(`yhwh: ${log}: ${error.message}\n`);
      return null;
    });
  }
  try {
    const output = file?.fd ?? 'ignore';
    const executable = typeof program === 'function' ? program({ stderr: output }) : program;
    if (detached) {
      const child = spawn(executable, args, { env, detached: true, windowsHide: true, stdio: ['ignore', output, output] });
      await new Promise((resolve, reject) => {
        child.once('spawn', resolve);
        child.once('error', reject);
      });
      child.unref();
      return 0;
    }
    const { execute } = require('./cli.cjs');
    const status = await execute(executable, args, { env, stdio: ['inherit', output, output] });
    if (status && ![130, 143].includes(status)) process.stderr.write(`yhwh: application exited with status ${status}.${file ? ` See ${log}` : ''}\n`);
    return status;
  } finally {
    await file?.close();
  }
}

module.exports = { installPrefix, installPaths, launchGUI };
