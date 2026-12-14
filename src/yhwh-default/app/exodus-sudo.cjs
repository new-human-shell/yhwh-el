const fs = require('node:fs');
const { spawn } = require('node:child_process');

const unavailable = message => ({ state: 'unavailable', message });
const idle = () => ({ state: 'idle' });
const ready = () => ({ state: 'ready' });
let systemSudo;

function trustedSudo() {
  if (systemSudo !== undefined) return systemSudo;
  systemSudo = null;
  if (!['linux', 'darwin'].includes(process.platform) || !process.geteuid?.()) return systemSudo;
  const candidates = process.platform === 'linux' ? ['/run/wrappers/bin/sudo', '/usr/bin/sudo', '/bin/sudo'] : ['/usr/bin/sudo'];
  for (const filename of candidates) {
    try {
      const file = fs.statSync(filename);
      // Exclude PATH, user binaries and packages without system privilege.
      if (!file.isFile() || file.uid !== 0 || (file.mode & 0o4022) !== 0o4000) continue;
      fs.accessSync(filename, fs.constants.X_OK);
      systemSudo = filename;
      break;
    } catch {}
  }
  return systemSudo;
}

function validatePassword(filename, password, signal) {
  return new Promise(resolve => {
    // Validate with a fresh password under system policy. -k combined with
    // -v ignores the existing sudo timestamp and leaves no new one behind.
    const sudo = spawn(filename, ['-k', '-S', '-v'], {
      cwd: '/', detached: true, stdio: ['pipe', 'ignore', 'ignore'], signal, timeout: 30000,
    });
    const input = Buffer.from(password + '\n');
    let failed = false;
    sudo.once('error', () => { failed = true; });
    sudo.stdin.on('error', () => {});
    sudo.once('close', code => {
      input.fill(0);
      if (signal.aborted) return resolve(idle());
      if (failed || code === null) return resolve(unavailable('Unable to finish checking the password with system sudo.'));
      resolve(code === 0 ? ready() : { state: 'denied', message: 'sudo authentication did not complete.' });
    });
    sudo.stdin.end(input, () => input.fill(0));
  });
}

function createExodusAuthorization({ sudo = trustedSudo, validate = validatePassword } = {}) {
  let owner, attempt;

  function revoke(id) {
    if (id === undefined || owner === id) owner = undefined;
    if (attempt && (id === undefined || attempt.id === id)) attempt.controller.abort();
    return idle();
  }

  async function request(id, action, password) {
    if (action === 'revoke') return revoke(id);
    if (action === 'status') return owner !== undefined && owner === id ? ready() : idle();
    if (action !== 'authenticate') throw new Error('Unknown Exodus operation.');
    if (typeof password !== 'string' || Buffer.byteLength(password) > 4096 || /[\0\r\n]/.test(password)) {
      throw new Error('Enter a single line password.');
    }
    const filename = sudo();
    if (!filename) return unavailable('Exodus authorization requires system sudo on a local Unix host.');
    if (attempt) return unavailable('A sudo password check is already running.');

    owner = undefined;
    const controller = new AbortController();
    attempt = { id, controller };
    try {
      const validation = validate(filename, password, controller.signal);
      password = undefined;
      const result = await validation;
      if (controller.signal.aborted) return idle();
      if (result.state === 'ready') owner = id;
      return result;
    } finally { attempt = undefined; }
  }

  return { request, revoke };
}

module.exports = { trustedSudo, unavailable, createExodusAuthorization };
