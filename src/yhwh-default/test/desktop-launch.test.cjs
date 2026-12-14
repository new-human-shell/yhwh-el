const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { spawn } = require('node-pty');

const cli = path.resolve(__dirname, '../../tools/default/cli.cjs');
const needsUnixUser = process.platform === 'win32' || (process.platform === 'linux' && process.geteuid() === 0);

async function waitFor(check, timeoutMessage) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const result = await check();
    if (result) return result;
    await delay(25);
  }
  throw new Error(timeoutMessage);
}

for (const fallback of [false, true]) {
  const label = fallback ? 'the XDG state log when the prefix log is unavailable' : 'the prefix log';
  test(`the desktop outlives its PTY and writes to ${label}`, { skip: needsUnixUser }, async t => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-desktop-launch-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));
    const prefix = path.join(directory, 'prefix');
    const state = path.join(directory, 'state');
    const prefixLog = path.join(prefix, 'var/log/yhwh');
    const log = fallback ? path.join(state, 'yhwh/desktop.log') : prefixLog;
    if (fallback) await fs.mkdir(prefixLog, { recursive: true });
    const executable = path.join(directory, 'electron-fixture');
    const marker = path.join(directory, 'terminal-closed');
    await fs.writeFile(executable, `#!/usr/bin/env node
const { existsSync } = require('node:fs');
const { isatty } = require('node:tty');
console.log('stdout: ' + JSON.stringify({ cwd: process.cwd(), terminal: [0, 1, 2].map(isatty) }));
console.error('stderr: Electron diagnostics');
const poll = setInterval(() => {
  if (!existsSync(process.env.TERMINAL_CLOSED)) return;
  console.log('Desktop survived terminal hangup');
  clearInterval(poll);
}, 25);
setTimeout(() => process.exit(1), 10000).unref();
`, { mode: 0o700 });

    const terminal = spawn('/bin/sh', ['-c', '"$@"; printf "launcher=%s\\n" "$?"; read -r end', 'sh', process.execPath, cli], {
      cwd: directory,
      env: {
        ...process.env, PREFIX: prefix, XDG_STATE_HOME: state, YHWH_ELECTRON: executable, TERMINAL_CLOSED: marker,
        PATH: path.dirname(process.execPath) + path.delimiter + process.env.PATH,
      },
    });
    const exited = new Promise(resolve => terminal.onExit(resolve));
    let output = '';
    terminal.onData(chunk => { output += chunk; });
    try {
      await waitFor(() => output.includes('launcher=0'), 'The desktop launcher did not return before the app exited.');
      terminal.kill('SIGHUP');
      await exited;
      await fs.writeFile(marker, '');
      const contents = await waitFor(async () => {
        const contents = await fs.readFile(log, 'utf8').catch(error => {
          if (error.code !== 'ENOENT') throw error;
          return '';
        });
        return contents.includes('Desktop survived terminal hangup') && contents;
      }, 'The desktop stopped when its launching PTY closed.');
      assert.equal(output.trim(), 'launcher=0');
      assert.match(contents, /^stderr: Electron diagnostics$/m);
      const streams = JSON.parse(contents.match(/^stdout: (.*)$/m)[1]);
      assert.deepEqual(streams, { cwd: directory, terminal: [false, false, false] });
    } finally {
      terminal.kill();
    }
  });
}
