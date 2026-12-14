// Run under the launcher's Node, so node-pty uses the same ABI that npm built
// it for. Electron never loads a native addon built for a different runtime.
const pty = require('node-pty');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { stripVTControlCharacters } = require('node:util');
const { quote, quoteFish } = require('../../lib/shell.cjs');
const { loginShell, terminalShell } = require('../../lib/terminal-settings.cjs');
const { hasTerminalTasks } = require('../../lib/terminal-activity.cjs');
const { trustedSudo, supportedShell, foregroundShell, unavailable, createExodusTerminal } = require('../../yhwh-default/app/exodus-sudo.cjs');
const { root, etc, completion } = require('../../lib/paths.cjs');
const sessions = new Map();
const send = message => { if (process.connected) process.send(message); };
const programEvent = (program, message) => send(program?.workspaceScreen ? { ...message, workspaceScreen: true } : message);
const localHosts = new Set(['', 'localhost', os.hostname().toLowerCase()]);
let disconnecting = false;

function reportDirectory(session, cwd) {
  if (!path.isAbsolute(cwd) || cwd.includes('\0') || cwd === session.cwd) return;
  const fromFiles = cwd === session.requestedDirectory;
  if (fromFiles) session.requestedDirectory = null;
  session.cwd = cwd;
  if (!session.pending || session.pending === cwd) send({ type: 'cwd', id: session.id, cwd, fromFiles });
}

function liveOutput(session, data, promptMarker) {
  const job = session.liveCommand;
  if (!job) return;
  data = job.tail + data;
  if (!job.started) {
    const start = data.indexOf(job.marker);
    if (start < 0) {
      job.tail = data.slice(1 - job.marker.length);
      return;
    }
    job.started = true;
    data = data.slice(start + job.marker.length);
  }
  const end = data.search(promptMarker);
  if (end >= 0) data = data.slice(0, end);
  // The PTY can split a control sequence between data messages.
  job.tail = data.match(/\x1b(?:\][^\x07\x1b]*\x1b?|\[[ -?]*)?$/)?.[0] || '';
  data = data.slice(0, data.length - job.tail.length);
  const clear = data.lastIndexOf('\x1b[2J');
  const text = stripVTControlCharacters(clear < 0 ? data : data.slice(clear)).replace(/[\r\x07]/g, '');
  if (text || clear >= 0) send({ type: 'workspace-live-output', id: session.id, transcript: job.transcript, data: text, clear: clear >= 0 });
}

function finishLiveCommand(session) {
  if (!session.liveCommand) return;
  send({ type: 'workspace-live-done', id: session.id, transcript: session.liveCommand.transcript });
  session.liveCommand = undefined;
}

function setGlassPrompt(filename, enabled) {
  if (enabled) fs.writeFileSync(filename, '', { mode: 0o600 });
  else fs.rmSync(filename, { force: true });
}

function start({ id, cwd, env = {}, program, terminal: native, allowExodus, glass }) {
  let terminal, temporary, navigationFile, glassPromptFile;
  const login = program ? null : loginShell();
  const file = program?.file || terminalShell({ ...process.env, ...env }, login);
  const name = program ? '' : path.basename(file);
  const environment = {
    ...process.env, ...env, PWD: cwd, TERM: 'xterm-256color', TERM_PROGRAM: 'yhwh-kitty-graphics',
    COLORTERM: 'truecolor', YHWH_TAB: env.YHWH_TAB || id,
  };
  if (login) environment.SHELL = login;
  // Drop the launcher's terminal identity before assigning the current one.
  for (const key of ['TERM_PROGRAM_VERSION', 'KITTY_WINDOW_ID', 'WEZTERM_EXECUTABLE', 'WEZTERM_VERSION',
    'TMUX', 'TMUX_PANE', 'ZELLIJ', 'ZELLIJ_SESSION_NAME', 'ZELLIJ_VERSION']) delete environment[key];
  if (native) {
    delete environment.TERM_PROGRAM;
    delete environment.COLORTERM;
    Object.assign(environment, native.environment);
  }
  if (program?.sandboxed) {
    for (const key of [
      'YHWH_APP_CONTROL', 'YHWH_APP_MAILBOX', 'YHWH_TTY_SOCKET', 'YHWH_MAILBOX',
      'YHWH_WINDOW', 'YHWH_TAB', 'YHWH_TAB_ANCHOR', 'YHWH_CWAT',
    ]) {
      delete environment[key];
    }
  }
  environment.YHWH_PREFIX_SHELL ||= path.join(__dirname, '../prefix-shell.cjs');
  environment.YHWH_BUNDLED_COMPLETION ||= completion(/zsh/.test(name) ? 'zsh' : 'bash');
  environment.YHWH_SHELL_LIB = path.join(root, 'lib/yhwh/session');
  environment.YHWH_HOME_RC = etc('shell', 'home-rc');
  delete environment.YHWH_GLASS_PROMPT_FILE;
  let args = program?.args || [];
  try {
    const readlineNavigation = /bash|zsh/.test(name);
    if (readlineNavigation || typeof glass === 'boolean') {
      temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'yhwh-shell-'));
    }
    if (readlineNavigation) {
      navigationFile = path.join(temporary, 'cd');
      environment.YHWH_NAVIGATION_FILE = navigationFile;
    }
    // Prompt changes must not send input into the foreground program.
    if (typeof glass === 'boolean') {
      glassPromptFile = path.join(temporary, 'glass');
      environment.YHWH_GLASS_PROMPT_FILE = glassPromptFile;
      if (glass) setGlassPrompt(glassPromptFile, true);
    }
    if (/bash/.test(name)) args = ['--rcfile', etc('shell', 'bashrc'), '-i'];
    else if (/zsh/.test(name)) {
      environment.YHWH_ZDOTDIR = path.resolve(environment.HOME || os.homedir(), environment.ZDOTDIR || '.');
      fs.copyFileSync(etc('shell', 'zshrc'), path.join(temporary, '.zshrc'));
      environment.ZDOTDIR = temporary;
      args = ['-i'];
    } else if (name === 'fish') args = ['-i', '--init-command', 'source ' + quoteFish(etc('shell', 'fishrc'))];
    else if (/powershell|pwsh/.test(name)) args = ['-NoLogo', '-NoExit', '-Command', [
      'function global:prompt {',
      '  $esc = [char]27',
      '  if ($PWD.Provider.Name -eq "FileSystem") {',
      '    [Console]::Write("${esc}]7;" + ([Uri]$PWD.ProviderPath).AbsoluteUri + "`a")',
      '  }',
      '  [Console]::Write("${esc}]133;A`a")',
      '  if ($env:YHWH_GLASS_PROMPT_FILE -and (Test-Path -LiteralPath $env:YHWH_GLASS_PROMPT_FILE)) {',
      '    return "${esc}[0m"',
      '  }',
      '  "PS $($PWD)> "',
      '}',
    ].join('\n')];
    else if (/^(sh|dash|ash|ksh)$/.test(name)) {
      environment.YHWH_HOST_ENV = environment.ENV;
      environment.ENV = etc('shell', 'shrc');
      args = ['-i'];
    }
    terminal = pty.spawn(file, args, { cwd, env: environment, name: environment.TERM,
      cols: program?.workspaceScreen?.cols || native?.cols || 100, rows: program?.workspaceScreen?.rows || native?.rows || 25 });
  } catch (error) {
    if (temporary) fs.rmSync(temporary, { recursive: true, force: true });
    throw error;
  }
  const session = { id, terminal, program, cwd, name, navigationFile, glassPromptFile, temporary, pending: null, ready: false, tail: '' };
  const sudo = allowExodus && !program && !native && supportedShell(name) && trustedSudo();
  if (sudo) session.exodus = createExodusTerminal({
    sudo, ready: () => session.ready && foregroundShell(terminal.pid), flush: () => flush(session),
    write(command) { session.ready = false; terminal.write(`\x15 ${command}\r`); },
    interrupt: () => terminal.write('\x03'),
    notify: value => send({ type: 'exodus:state', id, value }),
    shellQuote: name === 'fish' ? quoteFish : quote,
  });
  if (!program && process.platform === 'linux') {
    try { session.physicalCwd = fs.realpathSync(cwd); } catch {}
  }
  sessions.set(id, session);
  const promptMarker = name === 'fish'
    ? /\x1b\]133;(?:A\x07|B(?:\x07|\x1b\\))/
    : /\x1b\]133;A\x07/;
  terminal.onData(data => {
    if (!session.exodus?.hidesOutput()) programEvent(program, { type: 'data', id, data });
    if (program) return;
    liveOutput(session, data, promptMarker);
    if (!session.tail && !data.includes('\x1b')) return;
    const input = session.tail + data;
    // Keep only an incomplete OSC for the next chunk. Echoed input and
    // ordinary output can otherwise rescan the same 32 KiB on every key.
    session.tail = /\x1b(?:\][^\x07\x1b]*\x1b?)?$/.exec(input.slice(-32768))?.[0] || '';
    // OSC can end with BEL or ST. Never consume a second OSC as part of cwd
    // when the user's normal prompt uses the other terminator (e.g. VTE).
    const expression = /\x1b\]7;file:\/\/([^/\x07\x1b]*)(\/[^\x07\x1b]*)(?:\x07|\x1b\\)/g;
    let match, latest;
    while ((match = expression.exec(input))) {
      if (localHosts.has(match[1].toLowerCase())) latest = match[2];
    }
    if (latest) {
      try { latest = decodeURIComponent(latest); } catch {}
      if (process.platform === 'win32' && /^\/[A-Z]:/i.test(latest)) latest = latest.slice(1);
      if (latest !== session.cwd && process.platform === 'linux') {
        // Trust a logical path reported by the prompt when it describes the
        // shell's real cwd. A child program can emit its own OSC 7 reports.
        try {
          const physical = fs.readlinkSync(`/proc/${terminal.pid}/cwd`);
          if (latest === physical || fs.realpathSync(latest) === physical) {
            session.physicalCwd = physical;
            reportDirectory(session, latest);
          }
        } catch {}
      } else reportDirectory(session, latest);
    }
    if (promptMarker.test(input)) {
      session.promptSeen = true;
      session.ready = true;
      session.requestedDirectory = null;
      session.exodus?.prompt();
      finishLiveCommand(session);
      send({ type: 'prompt', id });
      flush(session);
    }
  });
  terminal.onExit(({ exitCode, signal }) => {
    session.exodus?.dispose();
    if (temporary) fs.rmSync(temporary, { recursive: true, force: true });
    sessions.delete(id);
    finishLiveCommand(session);
    for (const { transcript } of session.commands || []) {
      if (transcript) send({ type: 'workspace-live-done', id, transcript, error: 'The shell closed before the command ran.' });
    }
    programEvent(program, { type: 'exit', id, code: exitCode || (signal ? 128 + signal : 0) });
    if (disconnecting && !sessions.size) process.exit();
  });
}

function stopTerminal(session) {
  if (session.program?.workspaceScreen && process.platform !== 'win32') {
    try { process.kill(-session.terminal.pid, 'SIGKILL'); return; } catch {}
  }
  session.terminal.kill();
}

function closeTerminal(session) {
  if (session.closing) return;
  session.closing = true;
  if (session.exodus) session.exodus.close(() => stopTerminal(session));
  else stopTerminal(session);
}

function changeDirectory(session, cwd) {
  if (!session.ready) { session.pending = cwd; return; }
  session.pending = null;
  if (cwd === session.cwd) return;
  if (session.navigationFile) {
    try { fs.writeFileSync(session.navigationFile, cwd + '\0', { mode: 0o600 }); }
    catch (error) { send({ type: 'error', id: session.id, message: error.message }); return; }
    session.ready = false;
    session.requestedDirectory = cwd;
    session.terminal.write(/bash/.test(session.name) ? '\x1b[278~\x1b[279~' : '\x1b[278~');
    return;
  }
  session.ready = false;
  session.requestedDirectory = cwd;
  let command = ` cd -- ${quote(cwd)}`;
  if (/powershell|pwsh/.test(session.name)) command = `Set-Location -LiteralPath '${cwd.replace(/'/g, "''")}'`;
  // Clear a partially entered command before inserting navigation. A running
  // program never receives a cd command: it waits for the next shell prompt.
  session.terminal.write(`\x15${command}\r`);
}

function flush(session) {
  if (session.ready && session.exodus?.dispatch()) return;
  if (session.closing) return;
  if (session.pending) changeDirectory(session, session.pending);
  if (session.ready && session.refresh) {
    session.refresh = false;
    session.terminal.write('\x1b[277~');
  }
  if (!session.ready || !session.commands?.length) return;
  const { source, transcript } = session.commands.shift();
  session.ready = false;
  const nonce = transcript && `1337;yhwh-command=${randomUUID()}`;
  if (nonce) session.liveCommand = { transcript, marker: `\x1b]${nonce}\x07`, tail: '' };
  if (/powershell|pwsh/.test(session.name)) {
    const encoded = Buffer.from(source).toString('base64');
    const marker = nonce ? `[Console]::Write('' + [char]27 + ']${nonce}' + [char]7); ` : '';
    session.terminal.write(`\x15 ${marker}Invoke-Expression ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}')))\r`);
    return;
  }
  const encoded = /[\x00-\x1f\x7f]/.test(source) &&
    Array.from(Buffer.from(source), byte => '\\0' + byte.toString(8).padStart(3, '0')).join('');
  const command = session.name === 'fish'
    ? encoded ? `eval (printf '%b' ${quoteFish(encoded)} | string collect -N)` : `eval ${quoteFish(source)}`
    : encoded ? `__yhwh_at; __yhwh_source=$(printf '%b.' ${quote(encoded)}); eval "\${__yhwh_source%.}"`
      : `__yhwh_at; eval ${quote(source)}`;
  const marker = nonce ? `command printf '\\033]${nonce}\\007'; ` : '';
  session.terminal.write(`\x15 ${marker}${command}\r`);
}

process.on('message', async message => {
  try {
    if (message.type === 'start') return start(message);
    if (message.type === 'activity') {
      const terminals = [...sessions.values()].map(session => ({
        pid: session.terminal.pid,
        busy: Boolean(session.program) || (session.promptSeen && !session.ready),
      }));
      const active = await hasTerminalTasks(terminals);
      return send({ type: 'activity', requestId: message.requestId, active });
    }
    const session = sessions.get(message.id);
    if (message.type === 'exodus') {
      const value = session?.exodus && !session.closing ? await session.exodus.request(message.action, message.password) : unavailable('Exodus requires Bash, Zsh, Fish or sh.');
      return send({ type: 'exodus:reply', id: message.id, requestId: message.requestId, value });
    }
    if (!session) return;
    if (message.type === 'write' && !session.exodus?.ownsInput()) {
      if (/[\r\n]/.test(message.data)) session.ready = false;
      session.terminal.write(message.data);
    }
    if (message.type === 'resize') session.terminal.resize(Math.max(2, Math.min(500, message.cols)), Math.max(2, Math.min(200, message.rows)));
    if (message.type === 'close') return closeTerminal(session);
    if (session.program) return;
    if (message.type === 'glass' && session.glassPromptFile && typeof message.enabled === 'boolean') {
      setGlassPrompt(session.glassPromptFile, message.enabled);
    }
    if (message.type === 'cd') changeDirectory(session, message.cwd);
    if (message.type === 'anchor') {
      if (/bash|zsh/.test(session.name)) session.refresh = true;
      flush(session);
    }
    if (message.type === 'run') {
      if (!/^(bash|zsh|fish|sh|dash|ash|ksh|powershell(?:\.exe)?|pwsh(?:\.exe)?)$/.test(session.name || '')) throw new Error('Choose a supported shell in Terminal settings.');
      (session.commands ||= []).push(message);
      flush(session);
    }
  } catch (error) {
    programEvent(message.program, { type: 'error', id: message.id, message: error.message });
    if (message.transcript) send({ type: 'workspace-live-done', id: message.id, transcript: message.transcript, error: error.message });
    if (message.type === 'start' && (message.program || message.terminal)) programEvent(message.program, { type: 'exit', id: message.id, code: 1 });
  }
});

// Linux exposes the real shell cwd even with a custom prompt or unsupported
// shell. Hooks above cover macOS/Windows and avoid polling a remote command.
const timer = setInterval(() => {
  if (process.platform !== 'linux') return;
  for (const [id, session] of sessions) {
    if (session.program) continue;
    try {
      const cwd = fs.readlinkSync(`/proc/${session.terminal.pid}/cwd`);
      if (cwd !== session.physicalCwd) {
        session.physicalCwd = cwd;
        reportDirectory(session, cwd);
      }
    } catch {}
  }
}, 400);
process.on('disconnect', () => {
  clearInterval(timer);
  disconnecting = true;
  if (!sessions.size) return process.exit();
  for (const session of sessions.values()) closeTerminal(session);
  setTimeout(() => {
    for (const session of sessions.values()) {
      session.exodus?.dispose();
      if (session.temporary) fs.rmSync(session.temporary, { recursive: true, force: true });
    }
    process.exit();
  }, 1500).unref();
});
