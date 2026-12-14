const ui = require('../../lib/text.cjs').text(require('../../../etc/default/text-main.json'));
const fs = require('node:fs/promises');
const { watch, constants } = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const files = require('../../lib/files.cjs');
const { ruleFile, feedbackFile, languageRuleLine, languageFeedbackLine } = require('../../lib/editor-language.mjs');
const { resolveConfig, configLocations, userDirectory, userRc, ensureUserRc, saveSettings, ancestors, settingsFile } = require('./config.cjs');
const keys = require('../../lib/keys.cjs');
const { manualCatalog, readManual } = require('./manuals.cjs');
const { resolveCdpath } = require('../../lib/cdpath.cjs');
const { readDefinitionPrefix, saveDefinitionPrefix } = require('../../lib/definition-prefix.cjs');
const { draft, message, pieceOfferingDraft } = require('../../lib/mail-message.cjs');
const { isSamuelRuntime } = require('../../lib/runtime-mode.cjs');
const { userPrefix, initPrefix, installPath } = require('../../lib/user-prefix.cjs');
const { installPaths } = require('../../lib/installation.cjs');
const { userRcStatus, installUserRc } = require('../../lib/bshrc.cjs');
const { userRcTarget, legacyShellRc, readUserRc, changeUserRc } = require('../../lib/user-rc.cjs');
const { readShellFile } = require('../../lib/shell-file.cjs');
const { aliasNames, updateAlias } = require('../../lib/bshrc-format.cjs');
const paths = require('../../lib/paths.cjs');
const tabAnchor = require('../../lib/tab-anchor.cjs');
const { openWindow } = require('../../lib/tab-sessions.cjs');
const folderMenu = require('./folder-menu.cjs');
const { createName } = require('../../lib/names.cjs');
const { listPrefixes, setPrefix, prefixRows } = require('../../lib/prefixes.cjs');
const environmentMode = require('./environment.cjs');
const { terminalSettings, saveTerminalSettings, editStartup, changeLoginShell, terminalShell } = require('../../lib/terminal-settings.cjs');
const { elevated, firstRoot } = require('./exodus.cjs');
const { trustedSudo, unavailable: sudoUnavailable } = require('./exodus-sudo.cjs');
const { pictures, setPicture, resetPicture } = require('./avatars.cjs');
const { ghosttyAppearance } = require('./terminal-appearance.cjs');
const { createModeSongs } = require('./mode-songs.cjs');
const { createGrepJobs } = require('../../lib/grep-search.mjs');
const grep = require('./grep.cjs');
const { songs } = require('../../lib/levels.cjs');
const { desktopRecording } = require('../../lib/desktop-recording.cjs');
const { unavailableCredentials } = require('../../lib/house-setup.cjs');
const connectBinnamon = require('./binnamon.cjs');
const nativeTerminals = require('./native-terminals.cjs');
const workspaceScreen = require('./workspace-screen.cjs');
const { quote, quoteFish } = require('../../lib/shell.cjs');
const { environmentFromShell, pathContext, prefixWarning, findDocumentImage } = require('./image-paths.cjs');

const root = path.join(__dirname, '..');
const worlds = require('./worlds.cjs');

async function executableNames(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true }).catch(error => {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return [];
    throw error;
  });
  const names = await Promise.all(entries.map(async entry => {
    if (!entry.isFile() && !entry.isSymbolicLink()) return null;
    try {
      const filename = path.join(directory, entry.name);
      await fs.access(filename, constants.X_OK);
      if (entry.isFile() || (await fs.stat(filename)).isFile()) return entry.name;
    } catch {}
    return null;
  }));
  return names.filter(Boolean).sort((a, b) => a.localeCompare(b));
}

module.exports = function createSession(platform, { profile, interfaceName, mediaURL = filename => pathToFileURL(filename).href }) {
  const three = interfaceName === 'three';
  const desktop = ['default', 'sinammon'].includes(interfaceName);
  const effects = process.env.YHWH_THREE_EFFECTS;
  const shellPath = value => [value || process.env.PATH, path.join(paths.root, 'bin')].filter(Boolean).join(path.delimiter);
  const { handle, send, shell, clipboard } = platform;
  const binnamonDirectory = !three && process.env.YHWH_BINNAMON_BRIDGE_DIR;
  const binnamon = binnamonDirectory && platform.setFocusShape
    ? connectBinnamon(binnamonDirectory, platform.setFocusShape, () => send('binnamon:changed')) : null;
  const qdeWallpaper = !three && process.env.QDE_MINIMAL === '1' ? process.env.QDE_WALLPAPER : undefined;
  // Older Binnamon launchers also set YHWH_NATIVE_TERMINAL_DIR.
  const nativeDirectory = !three && !binnamonDirectory && process.platform === 'linux' && process.env.YHWH_NATIVE_TERMINAL_DIR;
  const systemTerminals = ['linux', 'darwin'].includes(process.platform)
    ? nativeTerminals(nativeDirectory, message => host.send(message), terminalEvent) : null;
  const modeSongs = createModeSongs(state => send('song:state', state));
  const configOptions = three ? { variant: 'three' } : {};
  const verses = require('../../lib/verses.cjs').createVerseStore({ stateDirectory: profile });
  let host, samuel = false, loaded = false, quitting = false, quitAttempt;
  const focuses = new Map();
  const grepJobs = createGrepJobs();
  const workspaceJobs = new Map();
  let windowSession, activeTab;
  let tabOrder = [];
  let nativeTabs = new Set();

  function publishTabs() {
    if (!windowSession) return;
    const order = new Set([...tabOrder.filter(id => focuses.has(id) || nativeTabs.has(id)), ...focuses.keys()]);
    const rows = [...order].flatMap((id, index) => {
      const focus = focuses.get(id);
      return focus?.anchor ? [{
        id, cwd: focus.cwd, anchor: focus.anchor.filename, position: index + 1, navigation: true,
      }] : [];
    });
    try { windowSession.update(rows, activeTab); }
    catch (error) { process.stderr.write(`yhwh: ${error.message}\n`); }
  }
  const terminals = new Map();
  const externalTerminals = new Set();
  const exodusAvailable = () => !samuel && !nativeDirectory && host?.connected === true && Boolean(trustedSudo());
  function exodusAction(id, action, password) {
    if (!['status', 'authenticate', 'revoke', 'password'].includes(action)) throw new Error('Unknown Exodus operation.');
    if (action === 'password' && (typeof password !== 'string' || Buffer.byteLength(password) > 4096 || /[\0\r\n]/.test(password))) {
      throw new Error('Enter a single line password.');
    }
    if (!exodusAvailable()) return sudoUnavailable('Exodus requires a local Unix shell and the system sudo.');
    const terminalId = focuses.get(id)?.terminalId;
    if (!terminalId || terminals.get(terminalId) !== id) return sudoUnavailable('This tab’s shell is unavailable.');
    const requestId = randomUUID();
    return new Promise(resolve => {
      const timeout = setTimeout(() => finish(sudoUnavailable('The terminal did not finish checking sudo.')), 4000);
      function disconnected() { finish(sudoUnavailable('The terminal host closed.')); }
      function finish(value) {
        clearTimeout(timeout);
        host.off('message', receive);
        host.off('disconnect', disconnected);
        resolve(value);
      }
      function receive(message) {
        if (message.type === 'exodus:reply' && message.id === terminalId && message.requestId === requestId) finish(message.value);
      }
      host.on('message', receive);
      host.once('disconnect', disconnected);
      const request = { type: 'exodus', id: terminalId, requestId, action };
      if (action === 'password') request.password = password;
      host.send(request, error => { if (error) disconnected(); });
    });
  }
  function sendTerminal(message) {
    if (!systemTerminals?.send(message)) host.send(message);
  }
  function terminalEvent(message) {
    const external = externalTerminals.has(message.id);
    if (message.type === 'exit') forgetTerminal(message.id, focuses.get(terminals.get(message.id)));
    if (!external) send('terminal', message);
    else if (message.type === 'error') send('error', message.message);
  }
  function hasTerminalTasks() {
    if (!terminals.size) return false;
    if (!host?.connected) return true;
    const requestId = randomUUID();
    return new Promise(resolve => {
      const timer = setTimeout(() => finish(true), 2000);
      function finish(active) {
        clearTimeout(timer);
        host.off('message', receive);
        resolve(active);
      }
      function receive(message) {
        if (message.type === 'activity' && message.requestId === requestId) finish(message.active !== false);
      }
      host.on('message', receive);
      host.send({ type: 'activity', requestId }, error => { if (error) finish(true); });
    });
  }
  function confirmAndQuit() {
    if (quitting) return true;
    quitAttempt ??= (async () => {
      if (await hasTerminalTasks() && !await platform.confirmQuit()) return false;
      await platform.prepareClose?.();
      quitting = true;
      platform.close();
      return true;
    })().finally(() => { quitAttempt = null; });
    return quitAttempt;
  }
  const pendingOpens = [];
  const configCache = new Map();
  let reloadOpening;
  function flag(argv, name) { const inline = argv.find(arg => arg.startsWith(`${name}=`)); if (inline) return inline.slice(name.length + 1); const index = argv.indexOf(name); return index < 0 ? null : argv[index + 1]; }
  const defaultDirectory = async () => (await resolveConfig(path.parse(os.homedir()).root, { ...configOptions, globalOnly: true })).values.default_directory;
  async function request(argv, cwd = process.cwd(), configured) {
    let filename = flag(argv, '--open') || flag(argv, '--cwd') || (three && (flag(argv, '--root') || process.env.YHWH_THREE_OPEN));
    let warning;
    if (!filename && argv.includes('--desktop-launch')) {
      const value = configured ?? await defaultDirectory();
      const home = os.homedir();
      filename = path.resolve(home, value === '~' ? '' : value.replace(/^~[\\/]/, ''));
      if (!await fs.stat(filename).then(stat => stat.isDirectory(), () => false)) {
        warning = `Default directory is unavailable: ${filename}`;
        filename = home;
      }
    }
    const profiles = flag(argv, '--settings') === 'profiles';
    return { path: path.resolve(cwd, filename || cwd), tab: flag(argv, '--tab'), theme: flag(argv, '--theme'), warning, profiles,
      ...(argv.includes('--db') && { db: true }), ...(argv.includes('--folder-root') && { folderRoot: true }), ...(argv.includes('--external-terminal') && { externalTerminal: true }) };
  }

  async function configFor(target) {
    const previous = configCache.get(target);
    const locations = await configLocations(path.resolve(target), configOptions);
    async function stamp(values = {}) {
      const variants = three ? ['rc', 'rc.three'] : ['rc'];
      const scopes = ancestors(path.resolve(target));
      const tracked = locations.flatMap(({ directory }) => [directory, ...['etc/profile', ruleFile, ...variants].map(name => path.join(directory, name)),
        ...scopes.flatMap(scope => variants.map(name => settingsFile(directory, scope, name)))]);
      tracked.push(legacyShellRc(), userRc(), userRcTarget());
      tracked.push(...[values.stylesheet, values.bg || qdeWallpaper].filter(Boolean));
      return (await Promise.all(tracked.map(async filename => { try { const stat = await fs.stat(filename); return `${filename}:${stat.mtimeMs}:${stat.size}:${stat.mode}`; } catch { return filename; } }))).join('|');
    }
    const signature = await stamp(previous?.config.values);
    if (previous?.signature === signature) {
      previous.config.keys = await keys.load(previous.config);
      if (configCache.get(target) === previous) {
        configCache.delete(target);
        configCache.set(target, previous);
      }
      return previous.config;
    }
    const config = await resolveConfig(target, configOptions);
    config.lsColors = config.environment.LS_COLORS ?? '';
    config.keys = await keys.load(config);
    const rules = await Promise.all(config.prefixes.map(async prefix => {
      const filename = path.join(prefix, ruleFile);
      try { return await fs.readFile(filename, 'utf8'); }
      catch (error) {
        if (!['ENOENT', 'ENOTDIR'].includes(error.code)) config.warnings.push(`${filename}: ${error.message}`);
        return '';
      }
    }));
    Object.defineProperty(config, 'languageRules', { value: rules.join('\n') });
    if (config.values.stylesheet) {
      try {
        const filename = config.values.stylesheet.startsWith('file:') ? require('node:url').fileURLToPath(config.values.stylesheet) : config.values.stylesheet;
        config.css = await fs.readFile(filename, 'utf8');
      } catch (error) { config.warnings.push(ui("theme-", error.message)); }
    }
    const background = config.values.bg || qdeWallpaper;
    if (background) {
      try {
        const filename = background.startsWith('file:') ? require('node:url').fileURLToPath(background) : background;
        const bytes = await fs.readFile(filename);
        const mime = (await files.detect(filename, bytes)).mime;
        if (mime.startsWith('image/') && bytes.length < 16 * 1024 * 1024) config.background = `data:${mime};base64,${bytes.toString('base64')}`;
      } catch (error) { config.warnings.push(ui("background-", error.message)); }
    }
    const loaded = { signature: await stamp(config.values), config };
    configCache.delete(target);
    configCache.set(target, loaded);
    if (configCache.size > 32) configCache.delete(configCache.keys().next().value);
    return config;
  }

  async function appendEditorRecord(relative, line) {
    const filename = path.join(userDirectory(), relative);
    await fs.mkdir(path.dirname(filename), { recursive: true, mode: 0o700 });
    const handle = await fs.open(filename, 'a+', 0o600);
    try {
      const { size } = await handle.stat();
      const tail = Buffer.alloc(1);
      if (size) await handle.read(tail, 0, 1, size - 1);
      await handle.appendFile(size && tail[0] !== 10 ? '\n' + line : line, 'utf8');
    } finally { await handle.close(); }
  }

  function watchDirectory(focus, physical) {
    focus.watcher?.close();
    focus.watcher = null;
    clearTimeout(focus.watchTimer);
    try {
      const watcher = watch(physical, () => {
        if (focus.watcher !== watcher) return;
        clearTimeout(focus.watchTimer);
        focus.watchTimer = setTimeout(() => send('directory-changed', { id: focus.id }), 150);
      });
      focus.watcher = watcher;
      watcher.on('error', () => watcher.close());
    } catch {}
  }

  async function navigate(id, directory, fromShell = false, external = false) {
    const focus = focuses.get(id);
    if (!focus) throw new Error(ui("that-tab-has-closed-"));
    const view = { worldRoot: focus.worldRoot, worldName: focus.worldName, previousDirectory: focus.previousDirectory };
    const target = worlds.directory(focus, directory);
    if (target !== directory && (external || (fromShell && view.worldName === 'folder'))) {
      view.worldRoot = view.worldName = view.previousDirectory = null;
    } else directory = target;
    if (fromShell && focus.anchor && focus.cwd === directory && !focus.navigation?.fromShell) return null;
    const request = focus.navigation = { fromShell };
    const current = () => focuses.get(id) === focus && focus.navigation === request;
    try {
      const physical = await worlds.physical(view, directory);
      const stat = await fs.stat(physical);
      if (!current()) return null;
      if (!stat.isDirectory()) throw new Error(`ENOTDIR: ${ui("choose-a-directory-")}`);
      const config = await configFor(directory);
      if (!current()) return null;
      const entries = await worlds.list({ ...view, cwd: directory }, config.values.show_hidden === 'true');
      if (!current()) return null;
      if (focus.cwd !== directory) focus.previousCwd = focus.cwd;
      Object.assign(focus, view, { cwd: directory, environment: config.environment });
      publishTabs();
      watchDirectory(focus, physical);
      if (!fromShell && focus.terminalId) sendTerminal({ type: 'cd', id: focus.terminalId, cwd: physical });
      return { worldRoot: view.worldRoot || null, worldName: view.worldName || null,
        samuel, systemRoot: path.parse(directory).root, cwd: directory, previousCwd: focus.previousCwd || null, entries, config };
    } catch (error) {
      if (current()) throw error;
      return null;
    } finally {
      if (current()) focus.navigation = null;
    }
  }

  async function accessAnchor(id, directory) {
    const focus = focuses.get(id);
    if (!focus?.anchor) throw new Error('That tab has closed.');
    if (directory === undefined) return tabAnchor.read(focus.anchor.filename);
    if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw new Error('Choose an existing directory for @.');
    const anchor = path.resolve(directory);
    const target = worlds.directory(focus, anchor) === anchor ? await worlds.physical(focus, anchor) : anchor;
    if (!(await fs.stat(target).catch(() => null))?.isDirectory()) throw new Error(`Choose an existing directory for @. ${anchor}`);
    if (focuses.get(id) !== focus) throw new Error('That tab has closed.');
    if (await tabAnchor.read(focus.anchor.filename) !== anchor) await tabAnchor.write(focus.anchor.filename, anchor);
    return anchor;
  }

  async function sourcePath(filename) {
    const focus = [...focuses.values()].find(item => {
      const root = item.worldName !== 'folder' && item.worldRoot;
      return root && (filename === root || filename.startsWith(root + path.sep));
    });
    return focus ? worlds.physical(focus, filename) : filename;
  }

  async function destination(filename) {
    const focus = [...focuses.values()].find(item => {
      const root = item.worldName !== 'folder' && item.worldRoot;
      return root && filename.startsWith(root + path.sep);
    });
    if (!focus) return filename;
    return path.join(await worlds.physical(focus, path.dirname(filename)), path.basename(filename));
  }

  async function terminalContext(focus, external = false) {
    const { cwd: directory, worldRoot, worldName } = focus;
    const config = await configFor(directory);
    const cwd = await worlds.physical({ cwd: directory, worldRoot, worldName });
    const definitions = await readDefinitionPrefix().catch(() => userPrefix());
    const searchPath = shellPath(config.environment.PATH).split(path.delimiter);
    let env = {
      ...config.environment, YHWH_USER_PREFIX: userPrefix(), YHWH_TAB: focus.id,
      YHWH_WINDOW: windowSession?.id, YHWH_TAB_ANCHOR: focus.anchor.filename,
      YHWH_CWAT: await tabAnchor.read(focus.anchor.filename), YHWH_ROOT: path.parse(cwd).root,
      YHWH_INTERFACE: interfaceName, YHWH_THREE_DATA_DIR: three ? profile : '',
      YHWH_EXTERNAL_TAB_ANCHOR: external ? focus.anchor.filename : '',
      PATH: [...new Set([...searchPath, path.join(definitions, 'bin')])].join(path.delimiter),
    };
    const [saved, prefixes] = await Promise.all([
      environmentMode.readConfig().catch(() => ({})),
      process.platform === 'win32' ? null : prefixRows({
        ...env, PREFIX_FILE: env.PREFIX_FILE && path.resolve(cwd, env.PREFIX_FILE),
      }).catch(() => null),
    ]);
    if ((prefixes && prefixes.source !== null) || saved.PATH) {
      env = await environmentMode.project(env, prefixes?.rows || [], saved.PATH);
    }
    for (const [name, value] of Object.entries(saved)) if (value === null) env[name] = undefined;
    if (saved.PATH) env.__yhwh_environment_path = env.PATH;
    env.PREFIX ||= path.join(env.HOME || os.homedir(), '.global');
    return { cwd, directory, config, env };
  }

  async function runWorkspaceCommand(focus, id, source, screenRequest) {
    if (typeof id !== 'string' || !id || id.length > 128 || workspaceJobs.has(id) || terminals.has(id)) {
      throw new Error('Invalid command ID.');
    }
    if ([...workspaceJobs.values()].some(job => job.owner === focus.id)) throw new Error('Stop the running command first.');
    const screen = screenRequest === undefined ? null : workspaceScreen.dimensions(host, source, screenRequest);
    const controller = new AbortController();
    workspaceJobs.set(id, { owner: focus.id, controller });
    try {
      const { cwd, env } = await terminalContext(focus);
      const file = terminalShell({ ...process.env, ...env });
      const name = path.parse(file).name;
      const captureDirectory = /^(?:ba|da|a|k|mk|z)?sh$/.test(name);
      // Report cwd separately so a pager sees the shell's original stdout and stderr.
      const reportDirectory = screen ? '' : `
        __yhwh_status=$?
        command printf '%s\\0' "$PWD" >&3
        exit "$__yhwh_status"
      `;
      let args = ['-c', source];
      if (captureDirectory) args = ['-c', `if [ "\${YHWH_NO_SHELL_RC:-}" != 1 ]; then . "$2"; fi\neval "$1" 3>&-\n${reportDirectory}`, file, source, paths.etc('shell', 'home-rc')];
      if (name === 'bash') args = ['--noprofile', '--norc', '-c', `
        shopt -s expand_aliases
        if [[ \${YHWH_NO_SHELL_RC:-} != 1 ]]; then
          if [[ \${yhwh_home_rc:-yes} != no && -r ~/.bashrc ]]; then . ~/.bashrc; fi
          if [[ \${__yhwh_bshrc_loaded:-} != 1 && -r ~/.bshrc ]]; then
            __yhwh_bshrc_loaded=1
            . ~/.bshrc
          fi
          . "$4"
        fi
        eval "$("$3" "$2")"
        eval "$1" 3>&-
        ${reportDirectory}
      `, 'yhwh-commands', source, path.join(paths.root, 'src/tools/prefix-shell.cjs'), process.env.YHWH_NODE || 'node', paths.etc('shell', 'home-rc')];
      if (/^(powershell|pwsh)$/i.test(name)) args = ['-NoLogo', '-NonInteractive', '-Command', source];
      const environment = { ...process.env, ...env, PWD: cwd, OLDPWD: focus.previousCwd || '' };
      const onData = (stream, data) => send('terminal', { type: 'workspace-stdout', id, stream, data });
      if (screen) return await workspaceScreen.run(host, { file, args, cwd, env: environment, screen }, controller.signal, onData);
      const result = await keys.program(file, args, { cwd, env: { ...environment, TERM: 'dumb' },
        timeout: 0, signal: controller.signal, captureDirectory,
        onData,
      });
      if (result.directory === cwd) delete result.directory;
      return result;
    } finally { workspaceJobs.delete(id); }
  }

  async function startTerminal(focus, id, { external = false, glass } = {}) {
    if (typeof id !== 'string' || !id || terminals.has(id)) throw new Error('Invalid terminal.');
    const { cwd, env } = await terminalContext(focus, external);
    if (focuses.get(focus.id) !== focus) throw new Error('Closed tab.');
    if (terminals.has(id)) throw new Error('Invalid terminal.');
    if (!external && focus.terminalId) throw new Error('This tab already has a shell.');
    terminals.set(id, focus.id);
    if (external) externalTerminals.add(id);
    else focus.terminalId = id;
    const job = { type: 'start', id, cwd, env, allowExodus: !external && exodusAvailable() };
    if (!nativeDirectory && !external && (desktop || three)) job.glass = glass ?? false;
    try {
      if (nativeDirectory || external) await systemTerminals.start(job, () => terminals.get(id) === focus.id, Boolean(nativeDirectory && !external));
      else host.send(job);
    } catch (error) { forgetTerminal(id, focus); throw error; }
  }

  function forgetTerminal(id, focus) {
    terminals.delete(id);
    externalTerminals.delete(id);
    if (focus?.terminalId === id) {
      focus.terminalId = null;
      if (exodusAvailable()) send('exodus:state', { id: focus.id, state: 'idle' });
    }
  }

  async function shellState(focus) {
    return focus?.terminalId ? tabAnchor.readShell(focus.anchor.filename) : [];
  }

  async function environmentState(focus) {
    if (!focus) throw new Error('Closed tab.');
    const rows = await shellState(focus);
    const marker = rows.indexOf('__yhwh_env=1', 6);
    if (marker >= 0) {
      const exports = rows.slice(marker + 1).flatMap(row => {
        const equal = row.indexOf('=');
        return equal > 0 ? [[row.slice(0, equal), row.slice(equal + 1)]] : [];
      });
      return { cwd: rows[0], env: Object.fromEntries(exports), live: true };
    }
    const { cwd, env } = await terminalContext(focus);
    return { cwd, env, live: false };
  }

  async function imageContext(focus) {
    const rows = await shellState(focus);
    const cwd = rows[0] || focus.cwd;
    const env = environmentFromShell(focus.environment || process.env, rows);
    if (focus.repairedPrefix) {
      if (env.PREFIX === focus.repairedPrefix) delete focus.repairedPrefix;
      else env.PREFIX = focus.repairedPrefix;
    }
    const context = pathContext(env, cwd, os.homedir());
    return { ...context, raw: env.PREFIX };
  }

  async function refreshImagePaths(focus, id) {
    if (!focus.imagePaths) return;
    const current = JSON.stringify(await imageContext(focus));
    if (focus.imagePaths === current || focus.terminalId !== id) return;
    focus.imagePaths = current;
    send('terminal', { type: 'image-paths', id });
  }

  async function expandEnteredPath(focus, source) {
    if (typeof source !== 'string' || !source.trim() || /[\0\r\n]/.test(source)
        || Buffer.byteLength(source) > 16384) throw new Error('Enter one shell path.');
    const [{ cwd, env }, rows] = await Promise.all([terminalContext(focus), shellState(focus)]);
    const working = rows[0] || cwd;
    const environment = { ...process.env, ...env, PWD: working, OLDPWD: focus.previousCwd || '' };
    if (rows[2]) environment.PATH = rows[2];
    for (const [key, value] of Object.entries(environmentFromShell(environment, rows))) {
      if (value === undefined) delete environment[key];
      else environment[key] = value;
    }
    const file = terminalShell(environment);
    const name = path.parse(file).name.toLowerCase();
    const onePath = 'Shell input must expand to exactly one path.';
    let args;
    if (['powershell', 'pwsh'].includes(name)) args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
      `$paths = @(${source}); if ($paths.Count -ne 1) { exit 2 }; [Console]::Write([string]$paths[0] + [char]0)`];
    else if (name === 'fish') args = ['-c', `set -l yhwh_path ${source}\ntest (count $yhwh_path) = 1; or exit 2\nprintf '%s\\0' "$yhwh_path"`];
    else args = ['-c', `set -- ${source}\n[ "$#" -eq 1 ] || exit 2\ncommand printf '%s\\0' "$1"`];
    const result = await keys.program(file, args, { cwd: working, env: environment });
    if (result.code || !/^[^\0]+\0$/.test(result.stdout)) throw new Error(result.stderr.trim() || onePath);
    return path.resolve(working, result.stdout.slice(0, -1));
  }

  async function repairPrefix(focus, request) {
    if (!focus) throw new Error('Closed tab.');
    const home = os.homedir(), fallback = path.join(home, '.global');
    const candidate = request?.default === true ? fallback : request?.path;
    if (typeof candidate !== 'string' || !path.isAbsolute(candidate) || /[\0\r\n]/.test(candidate)) {
      throw new Error('Choose a directory without line breaks.');
    }
    if (request?.default === true) await fs.mkdir(fallback, { recursive: true });
    if (!(await fs.stat(candidate).catch(() => null))?.isDirectory()) throw new Error('Choose an existing directory.');
    const setting = `export PREFIX=${quote(candidate)} # YHWH installation prefix`;
    await changeUserRc(source => {
      const lines = source.split('\n').filter(line => !/^export PREFIX=.* # YHWH installation prefix\r?$/.test(line));
      if (lines.at(-1) === '') lines.pop();
      return [...lines, setting, ''].join('\n');
    });
    configCache.clear();
    focus.repairedPrefix = candidate;
    if (focus.terminalId) {
      const shell = path.parse(terminalShell(focus.environment)).name.toLowerCase();
      const source = shell === 'fish' ? `set -gx PREFIX ${quoteFish(candidate)}`
        : ['powershell', 'pwsh'].includes(shell) ? `$env:PREFIX = '${candidate.replaceAll("'", "''")}'`
          : `export PREFIX=${quote(candidate)}`;
      sendTerminal({ type: 'run', id: focus.terminalId, source });
    }
    return candidate;
  }

  async function prefixEnvironment(focus) {
    if (!focus) throw new Error('Closed tab.');
    const [cwd, ...runtime] = await shellState(focus);
    const { environment: configEnvironment } = await configFor(focus.cwd);
    const environment = { ...configEnvironment };
    for (const [key, name] of [['PREFIX', '__yhwh_prefix='], ['PREFIX_FILE', '__yhwh_prefix_file=']]) {
      const record = runtime.find(value => value.startsWith(name));
      if (record === undefined) continue;
      const value = record.slice(name.length);
      if (value) environment[key] = path.resolve(cwd, value);
      else delete environment[key];
    }
    return environment;
  }

  async function applyEnvironmentChange({ name, setting }, focus, context) {
    if (!focus.terminalId) return;
    const file = path.parse(terminalShell({ ...process.env, ...context.env })).name.toLowerCase();
    let changes;
    if (name === 'PREFIXES') {
      const saved = await environmentMode.readConfig();
      const result = await environmentMode.project(context.env, setting, saved.PATH);
      changes = Object.fromEntries(Object.entries(result).filter(([key, value]) => value !== context.env[key]));
      if (/bash/.test(file)) {
        // Root's helpers keep the prefix profile's refresh state in sync.
        const fallback = Object.entries(changes).map(([key, value]) => environmentMode.command(key, value ?? null, file)).join('; ');
        if (fallback) {
          const pathUpdate = saved.PATH ? '; ' + environmentMode.command('PATH', result.PATH, file) : '';
          sendTerminal({ type: 'run', id: focus.terminalId, source: `if declare -F refresh_prefixes >/dev/null; then refresh_prefixes${pathUpdate}; else ${fallback}; fi` });
        }
        return;
      }
    } else if (name === 'PATH') {
      changes = { PATH: environmentMode.listValue(setting.rows) };
    } else changes = { [name]: setting };
    const source = Object.entries(changes).map(([key, value]) => environmentMode.command(key, value ?? null, file)).join('; ');
    if (source) sendTerminal({ type: 'run', id: focus.terminalId, source });
  }

  async function shellPrefix(focus, action) {
    if (!focus) throw new Error('Closed tab.');
    if (action === 'installation' || action === 'install-log') {
      if (process.platform === 'win32') throw new Error('Manage the installation prefix from a Unix host tab.');
      const layout = await installPaths();
      if (action === 'installation') return layout;
      if (!layout.logExists) throw new Error('The app log has not been created yet.');
      return layout.log;
    }
    const user = userPrefix();
    const config = await configFor(focus.cwd);
    const runtime = await shellState(focus);
    const live = runtime.length >= 6;
    const endOfRecords = runtime.indexOf('__yhwh_env=1', 6);
    const records = runtime.slice(6, endOfRecords < 0 ? undefined : endOfRecords);
    if (action === 'cdpath') {
      const variable = '__yhwh_cdpath=';
      const current = records.find(record => record.startsWith(variable));
      return resolveCdpath(runtime[0] || focus.cwd, current?.slice(variable.length) ?? config.environment.CDPATH);
    }
    if (action === 'locations') {
      const locations = [];
      for (let i = 0; i + 1 < records.length; i++) {
        const name = records[i], location = records[i + 1];
        if (!name.startsWith('directory-name=') || !location.startsWith('directory-path=')) continue;
        const value = location.slice('directory-path='.length);
        const target = value === '~' || value.startsWith('~/') ? os.homedir() + value.slice(1) : value;
        if (target) locations.push([name.slice('directory-name='.length), path.resolve(runtime[0], target)]);
      }
      return Object.fromEntries(locations);
    }
    const livePrefix = records.find(record => record.startsWith('__yhwh_prefix='))?.slice('__yhwh_prefix='.length);
    const installation = await installPaths(livePrefix
      ? { ...process.env, PREFIX: /^~(?:\/|$)/.test(livePrefix) ? livePrefix : path.resolve(runtime[0], livePrefix) } : process.env);
    const { dirs } = installation;
    const profileFile = path.join(user, 'etc/profile');
    const pathValue = live ? runtime[2] : [config.environment.PATH, dirs.bin].filter(Boolean).join(path.delimiter);
    const shellNames = kind => records.filter(record => record.startsWith(kind + '='))
      .map(record => record.slice(kind.length + 1)).filter(name => name && !/^__?yhwh_/.test(name));
    if (action === 'layout') return { prefix: installation?.prefix, dirs, profile: profileFile, path: pathValue };
    if (action === 'logos') {
      return { bin: dirs.bin, aliases: shellNames('alias'), functions: shellNames('function'), scripts: await executableNames(dirs.bin) };
    }
    if (action === 'bshrc-status' || action === 'bshrc-install') {
      if (action === 'bshrc-install') {
        await initPrefix(user);
        await installUserRc({ prefix: user });
      }
      return userRcStatus();
    }
    if (action === 'install-path') {
      return installPath();
    }
    const ensure = directory => fs.mkdir(directory, { recursive: true }).then(() => directory);
    if (action === 'commands') {
      const rcSources = await Promise.all([readUserRc().catch(() => null), readShellFile(legacyShellRc()).catch(() => null)]);
      const storedAliases = rcSources.flatMap(text => aliasNames(text || ''));
      const names = new Set([...storedAliases, ...['alias', 'function', 'builtin'].flatMap(shellNames)]);
      const folders = pathValue === '' && !live ? [] : [...new Set(pathValue.split(path.delimiter))];
      await Promise.all(folders.map(async folder => {
        const location = path.resolve(live ? runtime[0] : focus.cwd, folder);
        for (const name of await executableNames(location).catch(() => [])) names.add(name);
      }));
      return [...names].sort((a, b) => a.localeCompare(b)).slice(0, 6000);
    }
    if (['bin', 'lib', 'etc'].includes(action)) {
      const directory = dirs[action];
      await ensure(directory);
      return directory;
    }
    if (action === 'profile') {
      const source = await fs.readFile(paths.etc('profile'), 'utf8');
      const parent = await ensure(path.dirname(profileFile));
      await fs.writeFile(path.join(parent, path.basename(profileFile)), source, { mode: 0o600, flag: 'wx' }).catch(error => { if (error.code !== 'EEXIST') throw error; });
      return profileFile;
    }
    if (action === 'home-rc') return ensureUserRc();
    throw new Error('Unknown shell action.');
  }

  async function start(argv, cwd) {
    samuel = await isSamuelRuntime();
    await fs.mkdir(profile, { recursive: true });
    await Promise.all(['bin', 'lib', 'etc'].map(name => fs.mkdir(path.join(userDirectory(), name), { recursive: true })));
    const reportPrefixError = error => process.stderr.write(`yhwh: ${error.message}\n`);
    if (process.platform !== 'win32') await initPrefix(userPrefix()).catch(reportPrefixError);
    if (desktop || three) {
      if (process.platform !== 'win32') await ensureUserRc().catch(reportPrefixError);
      await readDefinitionPrefix().then(prefix => process.platform === 'win32' || prefix !== userPrefix() ? initPrefix(prefix) : undefined)
        .catch(reportPrefixError);
    }
    const terminalAppearance = nativeDirectory ? null : await ghosttyAppearance();
    if (terminalAppearance?.fontSize) configOptions.terminalFontSize = String(terminalAppearance.fontSize);
    const configured = await defaultDirectory();
    const initial = await request(argv, cwd, configured);
    const initialConfig = await resolveConfig(initial.path, configOptions);
    await keys.seed(userDirectory(), initialConfig.values.keys_directory);
    host = spawn(process.env.YHWH_NODE || 'node', [path.join(paths.root, 'src/tools/default/terminal-host.cjs')], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, YHWH_BINNAMON_BRIDGE_DIR: undefined, YHWH_NATIVE_TERMINAL_DIR: undefined },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true,
    });
    host.stderr.on('data', data => process.stderr.write(data));
    host.stdout.on('data', () => {});
    host.on('error', error => send('terminal', { type: 'error', message: error.message }));
    host.on('exit', code => { if (!quitting) send('terminal', { type: 'error', message: ui("terminal-process-exited-restart-the-app-to-start", code) }); });
    host.on('message', async message => {
      if (message.type === 'activity' || message.type === 'exodus:reply' || message.workspaceScreen) return;
      const focus = focuses.get(terminals.get(message.id));
      if (message.type === 'exodus:state') {
        if (focus?.terminalId === message.id) send('exodus:state', { id: focus.id, ...message.value });
        return;
      }
      if (systemTerminals?.receive(message)) return;
      terminalEvent(message);
      if (message.type === 'prompt' && focus?.terminalId === message.id) {
        void refreshImagePaths(focus, message.id).catch(error => send('error', error.message));
      }
      if (message.type === 'cwd' && !message.fromFiles && focus && (focus.terminalId === message.id || externalTerminals.has(message.id))) {
        try {
          const state = await navigate(focus.id, message.cwd, true);
          if (state) send('navigation', { id: focus.id, ...state });
        }
        catch (error) { send('error', error.message); }
      }
    });
    try { windowSession = openWindow(); }
    catch (error) { process.stderr.write(`yhwh: ${error.message}\n`); }
    handle('bootstrap', async () => {
      loaded = true;
      const opening = reloadOpening || initial;
      reloadOpening = undefined;
      return { root, interface: interfaceName, workspaceCommandStreams: true, workspaceCommandDirectory: true, workspaceCommandScreen: workspaceScreen.available(host), exodusSudo: exodusAvailable(), binnamon: Boolean(binnamon), nativeTerminal: Boolean(nativeDirectory), externalTerminal: Boolean(systemTerminals), samuel, uid: process.geteuid?.(), profileRole: await elevated() ? 'root' : 'user', effectsURL: three && effects ? pathToFileURL(effects).href : null, initial: opening, defaultDirectory: configured, pending: pendingOpens.splice(0), words: JSON.parse(await fs.readFile(require('../../lib/paths.cjs').etc('default', 'words.json'), 'utf8')), home: os.homedir(), platform: process.platform, terminalAppearance, song: modeSongs.state() };
    });
    handle('binnamon:sync', (layout, action) => binnamon ? binnamon.sync(layout, action) : null);
    handle('avatar:get', pictures);
    handle('avatar:set', setPicture);
    handle('avatar:reset', resetPicture);
    handle('song:control', modeSongs.control);
    handle('song:video', id => {
      const track = songs.find(track => track.id === id);
      if (!track?.asset) throw new Error('This song has no bundled video.');
      return mediaURL(paths.share('assets', 'songs', track.asset), 'video/mp4');
    });
    handle('exodus:first-root', () => !samuel && firstRoot(userDirectory(), url => shell.openExternal(url)));
    handle('shell:exodus', exodusAction);
    handle('shell:covenant', () => require('../../lib/cvnt.cjs').open());
    handle('screen-recording:toggle', platform.record || (async () => {
      const message = await desktopRecording();
      if (message) return message;
      throw new Error('Screen recording here requires a Binnamon or qde session. The Electron edition also has a standalone recorder.');
    }));
    async function newFocus(id, directory) {
      if (typeof id !== 'string' || focuses.has(id)) throw new Error(ui("invalid-tab-"));
      const focus = { id, cwd: path.resolve(directory) };
      focuses.set(id, focus);
      try {
        const result = await navigate(id, focus.cwd, true);
        focus.anchor = await tabAnchor.create(result.cwd, anchor => {
          if (focus.terminalId) sendTerminal({ type: 'anchor', id: focus.terminalId });
          send('anchor-changed', { id, anchor });
        }, async directory => {
          const state = await navigate(id, directory, false, true);
          if (!state) throw new Error('That directory change was superseded.');
          send('navigation', { id, ...state });
        });
        if (!nativeDirectory) await startTerminal(focus, id);
        publishTabs();
        return { ...result, anchor: result.cwd };
      } catch (error) { focus.anchor?.close(); focus.watcher?.close(); clearTimeout(focus.watchTimer); focuses.delete(id); publishTabs(); throw error; }
    }
    handle('focus:new', newFocus);
    handle('focus:order', (order, active, nativeIds = []) => {
      nativeTabs = new Set(nativeIds);
      tabOrder = order;
      activeTab = focuses.has(active) ? active : undefined;
      publishTabs();
    });
    handle('@-get', id => accessAnchor(id));
    handle('@-set', (id, directory) => accessAnchor(id, directory ?? focuses.get(id)?.cwd));
    handle('folder-menu:list', folderMenu.list);
    handle('folder-menu:run', async (id, name, directory) => {
      const focus = focuses.get(id);
      if (!focus) throw new Error('That tab has closed.');
      if (worlds.directory(focus, directory) !== path.resolve(directory)) throw new Error('That folder is outside the current view.');
      const cwd = await worlds.physical(focus, path.resolve(directory));
      const { environment } = await configFor(focus.cwd);
      return folderMenu.run(name, cwd, { ...environment, YHWH_TAB: id, YHWH_TAB_ANCHOR: focus.anchor.filename, PATH: shellPath(environment.PATH) });
    });
    handle('name:create', async (id, request) => {
      const focus = focuses.get(id);
      if (!focus) throw new Error('Closed tab.');
      if (typeof request?.directory !== 'string' || !path.isAbsolute(request.directory)) throw new Error('Choose a directory.');
      const directory = path.resolve(request.directory);
      const insideView = worlds.directory(focus, directory) === directory;
      const physical = insideView ? await worlds.physical(focus, directory) : directory;
      const created = await createName(physical, request);
      return { path: path.join(directory, path.relative(physical, created.path)), directory: created.directory };
    });
    handle('prefix:list', async id => {
      const focus = focuses.get(id);
      if (!focus) throw new Error('Closed tab.');
      return listPrefixes(await prefixEnvironment(focus));
    });
    handle('prefix:set', async (id, directory, enabled) => {
      const focus = focuses.get(id);
      if (!focus) throw new Error('Closed tab.');
      const prefixes = await setPrefix(directory, enabled, await prefixEnvironment(focus));
      for (const terminalId of terminals.keys()) sendTerminal({ type: 'anchor', id: terminalId });
      return prefixes;
    });
    handle('environment:get', async id => {
      const focus = focuses.get(id);
      const [context, prefixes] = await Promise.all([environmentState(focus), prefixEnvironment(focus)]);
      return environmentMode.load(context, prefixes);
    });
    handle('environment:save', async (id, request) => {
      const focus = focuses.get(id);
      const [context, prefixes] = await Promise.all([environmentState(focus), prefixEnvironment(focus)]);
      const changed = await environmentMode.save(request, context, prefixes, source => expandEnteredPath(focus, source));
      configCache.clear();
      const updates = await Promise.allSettled([...focuses.values()].map(async tab => {
        if (!tab.terminalId) return;
        await applyEnvironmentChange(changed, tab, tab === focus ? context : await environmentState(tab));
      }));
      const failed = updates.find(update => update.status === 'rejected');
      const refreshedPrefixes = await prefixEnvironment(focus);
      return {
        ...await environmentMode.load(context, refreshedPrefixes),
        warning: failed ? `Saved to startup. An open shell could not update: ${failed.reason.message}` : '',
      };
    });
    handle('focus:close', closeFocus);
    handle('terminal:open', async (id, terminalId, glass) => {
      const focus = focuses.get(id); if (!focus) throw new Error('Closed tab.');
      await startTerminal(focus, terminalId, { glass: typeof glass === 'boolean' ? glass : undefined });
    });
    handle('terminal:external', async id => {
      if (!systemTerminals) throw new Error('Opening a tab shell in the system terminal requires Linux or macOS.');
      const focus = focuses.get(id); if (!focus) throw new Error('Closed tab.');
      await startTerminal(focus, randomUUID(), { external: true });
    });
    handle('terminal:layout', (id, bounds, focus) => systemTerminals?.layout(id, bounds, focus));
    handle('terminal:close', (id, terminalId) => {
      const job = workspaceJobs.get(terminalId);
      if (job?.owner === id) { job.controller.abort(); return; }
      if (terminals.get(terminalId) !== id) return;
      forgetTerminal(terminalId, focuses.get(id));
      sendTerminal({ type: 'close', id: terminalId });
    });
    handle('shell:prefix', async (id, action, request) => {
      const focus = focuses.get(id);
      if (action === 'image-warning' && focus) return imageContext(focus).then(context => prefixWarning(context, context.raw));
      if (action === 'repair-image-prefix') return repairPrefix(focus, request);
      if (action === 'manuals' && focus) {
        const global = request?.global !== false;
        const { pages, roots } = await manualCatalog({ ...await environmentState(focus), global });
        focus.manuals ??= new Map();
        focus.manuals.set(global, { roots, pages: new Map(pages.map(page => [page.file, page])) });
        return pages.map(({ name, section, file }) => ({ name, section, file }));
      }
      if (action === 'read-manual' && focus) {
        const catalog = focus.manuals?.get(request?.global !== false);
        const page = catalog?.pages.get(request?.file);
        if (!page) throw new Error('That manual is unavailable. Reopen man to refresh the index.');
        return readManual(page, { ...await environmentState(focus), roots: request?.nameOnly === true ? catalog.roots : undefined });
      }
      if (action === 'definitions-prefix' && focus) return readDefinitionPrefix();
      if (action === 'set-definitions-prefix' && focus) return saveDefinitionPrefix(request);
      if ((action === 'write-rc-alias' || action === 'write-alias') && focus) {
        if (process.platform === 'win32') throw new Error('Bash aliases require a Unix host.');
        return changeUserRc(text => updateAlias(text, request?.name, request?.source));
      }
      return shellPrefix(focus, action);
    });
    handle('shell:path', (id, source) => {
      const focus = focuses.get(id);
      if (!focus) throw new Error('Closed tab.');
      return expandEnteredPath(focus, source);
    });
    handle('shell:settings', (action, request) => {
      if (process.platform === 'win32') throw new Error('Login shells and Unix startup files require a Unix host.');
      if (action === 'read') return terminalSettings();
      if (action === 'save') return saveTerminalSettings(request);
      if (action === 'edit') return editStartup(request);
      if (action === 'change') return changeLoginShell(request);
      throw new Error('Unknown Terminal setting.');
    });
    handle('terminal:run', async (id, source, capture, screen, transcript) => {
      const focus = focuses.get(id);
      if (capture != null && focus) {
        if (typeof source !== 'string' || !source.trim() || source.includes('\0') || Buffer.byteLength(source) > 16000) throw new Error('Enter a shell command up to 16 KB.');
        return runWorkspaceCommand(focus, capture, source, screen);
      }
      if (!focus?.terminalId) throw new Error('Open this tab’s shell first.');
      if (typeof source !== 'string') throw new TypeError('Shell input must be text.');
      sendTerminal({ type: 'run', id: focus.terminalId, source, transcript });
      return focus.terminalId;
    });
    handle('world:enter', async (id, name) => {
      const focus = focuses.get(id);
      if (!focus) throw new Error('Closed tab.');
      const folder = path.isAbsolute(name);
      const directory = folder ? worlds.directory(focus, name) : await worlds.enter(name);
      if (folder && !(await fs.stat(await worlds.physical(focus, directory))).isDirectory()) throw new Error('Choose a folder.');
      const previous = { worldRoot: focus.worldRoot, worldName: focus.worldName, previousDirectory: focus.previousDirectory };
      focus.previousDirectory ??= focus.cwd;
      focus.worldRoot = directory;
      focus.worldName = folder ? 'folder' : name;
      try { return await navigate(id, directory); }
      catch (error) { Object.assign(focus, previous); throw error; }
    });
    handle('world:leave', async id => {
      const focus = focuses.get(id);
      if (!focus) throw new Error('Closed tab.');
      let directory = focus.worldName === 'folder' ? focus.previousDirectory : null;
      focus.worldRoot = focus.worldName = focus.previousDirectory = null;
      if (directory && !await worlds.physical(focus, directory).then(path => fs.stat(path)).then(stat => stat.isDirectory(), () => false)) directory = null;
      return navigate(id, directory || os.homedir());
    });
    handle('world:books', name => worlds.books(name));
    handle('world:quotes', () => fs.readFile(require('../../lib/paths.cjs').etc('default', 'fan-mail.json'), 'utf8').then(JSON.parse));
    handle('verse:catalog', () => verses.catalog());
    handle('verse:chapter', (book, chapter) => verses.chapter(book, chapter));
    handle('verse:get', reference => verses.get(reference));
    handle('verse:random', () => verses.random('Genesis'));
    handle('verse:commentary', (id, text) => verses.saveCommentary(id, text));
    handle('navigate', navigate);
    handle('list', async id => {
      const focus = focuses.get(id);
      if (!focus) throw new Error(ui("closed-tab-"));
      const { cwd, worldName, worldRoot } = focus;
      const config = await configFor(cwd);
      const entries = await worlds.list({ cwd, worldName, worldRoot }, config.values.show_hidden === 'true');
      if (focus.cwd === cwd) focus.environment = config.environment;
      return { cwd, samuel, entries, config };
    });
    handle('directory:list', async (id, directory, { hidden } = {}) => {
      const focus = focuses.get(id); if (!focus) throw new Error('Closed tab.');
      const cwd = worlds.directory(focus, directory);
      const config = await configFor(cwd);
      return worlds.list({ ...focus, cwd }, hidden === true || config.values.show_hidden === 'true');
    });
    handle('grep:search', request => {
      const focus = focuses.get(request?.tabId);
      if (!focus) throw new Error('That tab has closed.');
      const { id, cwd, worldRoot, worldName } = focus;
      const progress = request.stream === true ? matches => send('terminal', { type: 'workspace-matches', id: request.id, matches }) : undefined;
      return grepJobs.start(request.id, id, signal => grep.search({ cwd, worldRoot, worldName }, request, signal, progress));
    });
    handle('grep:cancel', grepJobs.cancel);
    handle('chat', () => { throw new Error('Open tty to run your preferred shell command.'); });
    handle('file:info', async (filename, thumbnail) => {
      const logical = path.resolve(filename);
      const target = await fs.realpath(await sourcePath(logical));
      const info = await files.info(target);
      const url = thumbnail === true && info.viewer === 'image' ? await mediaURL(target, info.mime) : undefined;
      return { name: path.basename(logical), mime: info.mime, viewer: info.viewer, language: info.language, url };
    });
    handle('file:read', async (filename, options) => {
      const logical = path.resolve(filename);
      // The target supplies relative links and language detection; the tab keeps the path the user opened.
      const target = await fs.realpath(await sourcePath(logical));
      const config = await configFor(target);
      const file = await files.read(target, config.values, config.languageRules, { previewMedia: options?.previewMedia === true });
      if (file.kind === 'image' || file.kind === 'video') file.url = await mediaURL(target, file.mime);
      return { ...file, path: logical, name: path.basename(logical), linkPath: target === logical ? undefined : target, config };
    });
    handle('markdown:image', async (id, filename, source) => {
      const focus = focuses.get(id);
      if (!focus || typeof filename !== 'string' || !path.isAbsolute(filename)
          || typeof source !== 'string' || source.length > 8192) return null;
      const context = await imageContext(focus);
      focus.imagePaths ||= JSON.stringify(context);
      const match = await findDocumentImage(source, filename, context.roots);
      return match ? mediaURL(match) : null;
    });
    handle('editor:language-rule', (filename, language, scope) => appendEditorRecord(ruleFile, languageRuleLine(path.resolve(filename), language, scope)));
    handle('editor:language-feedback', feedback => appendEditorRecord(feedbackFile, languageFeedbackLine(feedback)));
    handle('path:stat', async filename => { const absolute = path.resolve(filename); const stat = await fs.stat(await sourcePath(absolute)); return { path: absolute, directory: stat.isDirectory() }; });
    handle('file:save', async (filename, ...args) => files.save(await destination(filename), ...args));
    handle('file:create', async (filename, directory) => files.create(await destination(filename), directory));
    handle('file:move', async (source, target, { rename } = {}) => {
      const physical = await sourcePath(source);
      if (!rename) return files.move(physical, await destination(target));
      if (path.dirname(path.resolve(source)) !== path.dirname(path.resolve(target))) throw new Error('Each name must stay in its current folder.');
      return files.move(physical, path.join(path.dirname(physical), path.basename(target)), { rename: true });
    });
    handle('file:copy', async (source, target) => { target = await destination(target); await fs.cp(await sourcePath(source), target, { recursive: true, errorOnExist: true, force: false }); return target; });
    handle('file:trash', filename => sourcePath(filename).then(value => require('../../lib/trash.cjs').trash(value, target => shell.trashItem(target))));
    handle('file:external', async filename => {
      const error = await shell.openPath(await sourcePath(filename));
      if (error) throw new Error(error);
    });
    handle('file:reveal', filename => sourcePath(filename).then(value => shell.showItemInFolder(value)));
    handle('clipboard:path', (filename, relativeTo) => clipboard.writeText(relativeTo ? path.relative(relativeTo, filename) || '.' : path.resolve(filename)));
    handle('clipboard:text', text => clipboard.writeText(text));
    handle('choose', platform.choose);
    handle('choose:save', platform.chooseSave);
    handle('settings:save', async (values, scope) => { await saveSettings(values, scope); configCache.clear(); });
    handle('config:reload', () => configCache.clear());
    handle('words:read', async () => JSON.parse(await fs.readFile(paths.etc('default', 'words.json'), 'utf8')));
    handle('mail', async (id, action, fields) => {
      const focus = focuses.get(id); if (!focus) throw new Error('Closed tab.');
      if (action !== 'draft') throw new Error('Electronic Mail opens a draft in your mail app.');
      const config = await configFor(focus.cwd);
      const letter = message(fields, config.values.mail_self);
      await shell.openExternal(draft(letter));
      return { drafted: true, to: letter.to };
    });
    handle('keys:save', async (id, value, action, command, expected, when) => {
      const focus = focuses.get(id); if (!focus) throw new Error('Closed tab.');
      await keys.saveHome(await configFor(focus.cwd), value, action, command, expected, when);
      configCache.clear();
    });
    handle('keys:run', async (id, combo, context = '', help = false, pane) => {
      const focus = focuses.get(id); if (!focus) throw new Error('Closed tab.');
      const config = await configFor(focus.cwd);
      const binding = pane === undefined ? config.keys.bindings.find(item => item.combo === combo)
        : require('../../lib/key-names.cjs').match(config.keys.bindings, combo, pane);
      if (!binding) throw new Error('Key binding no longer exists. Reload keys.');
      if (binding.kind !== 'exec') return binding;
      return keys.program(binding.filename, help === true ? ['--help'] : [], { cwd: await worlds.physical(focus), env: { ...config.environment, PATH: shellPath(config.environment.PATH), YHWH_KEY: combo, YHWH_PREFIX: binding.prefix, YHWH_TAB: id, YHWH_TAB_ANCHOR: focus.anchor.filename }, input: String(context) });
    });
    handle('keys:shell', async (id, command, directory = '') => {
      const focus = focuses.get(id); if (!focus) throw new Error('Closed tab.');
      const config = await configFor(focus.cwd);
      const view = keys.namespace(config.keys.bindings, `cd ${directory}`);
      if (/^cd(?:\s|$)/.test(command.trim())) { const next = keys.namespace(config.keys.bindings, command, directory); return { directory: next.directory, stdout: keys.listing(next.bindings), code: 0 }; }
      if (['ls', 'pwd'].includes(command.trim())) return { directory, stdout: command.trim() === 'pwd' ? `/${directory}\n` : keys.listing(view.bindings), code: 0 };
      return keys.program(process.env.YHWH_BASH || 'bash', ['--noprofile', '--norc', '-c', command], { cwd: await worlds.physical(focus), env: { ...config.environment, YHWH_KEYS_NAMESPACE: directory, YHWH_PREFIX: config.userDirectory }, input: keys.listing(view.bindings) });
    });
    handle('config:open', () => ensureUserRc());
    handle('words:save', async words => {
      const filename = require('../../lib/paths.cjs').etc('default', 'words.json');
      const original = JSON.parse(await fs.readFile(filename, 'utf8'));
      for (const [key, value] of Object.entries(words)) { if (!(key in original) || typeof value !== 'string') throw new Error(ui("unknown-text-entry-")); original[key] = value; }
      await fs.writeFile(filename, `${JSON.stringify(original, null, 2)}\n`);
      return original;
    });
    handle('plugins', async (configuration, origins = {}) => {
      const directories = [path.join(root, 'plugins', 'hello-world')];
      if (desktop) directories.push(path.join(root, 'plugins', 'highlight-mode'));
      if (desktop || three) {
        for (const name of ['workspace-commands', 'definitions']) directories.push(path.join(root, 'plugins', name));
      }
      let extra = [];
      try { extra = JSON.parse(configuration || '[]'); } catch { throw new Error(ui("plugins-must-be-a-json-array-of-plugin-directori")); }
      for (const value of extra) directories.push(path.resolve(origins.plugins || userDirectory(), value));
      const plugins = [];
      for (const directory of [...new Set(directories)]) {
        try { plugins.push({ directory, source: await fs.readFile(path.join(directory, 'main.js'), 'utf8') }); }
        catch (error) { plugins.push({ directory, error: error.message }); }
      }
      return plugins;
    });
    handle('circus', () => require('../../lib/circus.cjs').nextPair());
    handle('merch', platform.merch || (action => {
      if (action === 'mode') return 'unavailable';
      throw new Error('This interface needs an in-app service browser for merch. Use YHWH desktop or mobile.');
    }));
    handle('house:credentials', platform.houseCredentials || unavailableCredentials);
    handle('external', async url => {
      const parsed = new URL(url);
      if (!['https:', 'http:', 'mailto:'].includes(parsed.protocol)) throw new Error(ui("only-web-and-email-links-can-open-externally-"));
      await shell.openExternal(parsed.href);
    });
    handle('offering:piece', async directory => {
      const filename = await platform.choose('file', directory, ui("choose-a-piece-offering"));
      if (!filename) return null;
      // A mailto cannot attach files portably. State that explicitly; never claim
      // that choosing a file uploaded or emailed its contents.
      await shell.openExternal(pieceOfferingDraft(path.basename(filename)));
      return filename;
    });
    handle('window:close', confirmAndQuit);
  }

  function closeFocus(id) {
    grepJobs.cancelTab(id);
    for (const job of workspaceJobs.values()) if (job.owner === id) job.controller.abort();
    const focus = focuses.get(id); focus?.watcher?.close(); clearTimeout(focus?.watchTimer); focuses.delete(id);
    focus?.anchor?.close();
    publishTabs();
    for (const [terminalId, owner] of terminals) if (owner === id) {
      forgetTerminal(terminalId, focus);
      sendTerminal({ type: 'close', id: terminalId });
    }
  }

  async function prepareReload(id, filename) {
    const focus = focuses.get(id);
    if (focus) {
      const directory = await worlds.physical(focus);
      const candidate = typeof filename === 'string' && path.isAbsolute(filename) ? await sourcePath(filename) : directory;
      const opening = await fs.stat(candidate).then(() => candidate, () => directory);
      reloadOpening = { path: opening };
    }
    loaded = false;
    for (const id of focuses.keys()) closeFocus(id);
    configCache.clear();
  }

  function open(opening) {
    if (loaded) send('open', opening);
    else pendingOpens.push(opening);
  }

  function terminal(type, message) {
    if (!terminals.has(message?.id)) return;
    if (['write', 'resize'].includes(type)) sendTerminal({ ...message, type });
    if (type === 'glass' && typeof message.enabled === 'boolean'
        && focuses.get(terminals.get(message.id))?.terminalId === message.id) {
      sendTerminal({ type, id: message.id, enabled: message.enabled });
    }
  }

  function quit(closeFocus = false) {
    if (quitting || !loaded) return true;
    if (!quitAttempt) send('command', binnamon && closeFocus ? 'close-tab' : 'quit');
    return false;
  }

  function stop() {
    quitting = true;
    binnamon?.stop();
    systemTerminals?.stop();
    modeSongs.stop();
    grepJobs.cancelAll();
    for (const job of workspaceJobs.values()) job.controller.abort();
    windowSession?.close();
    windowSession = undefined;
    for (const focus of focuses.values()) {
      focus.anchor?.close();
      focus.watcher?.close(); clearTimeout(focus.watchTimer);
    }
    if (host?.connected) host.disconnect();
  }

  return { start, open, request, terminal, quit, stop, prepareReload, resetBinnamon() {
    grepJobs.cancelAll();
    systemTerminals?.layout();
    return binnamon?.reset();
  } };
};
