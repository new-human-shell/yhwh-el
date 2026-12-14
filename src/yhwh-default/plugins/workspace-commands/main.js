const commands = [
  ['find', 'Find files by name or path'],
  ['grep', 'Search inside files with a regular expression'],
  ['cd', 'Go to a directory or a named place'],
  ['pipe', 'Pipe output between app operations'],
  ['rc', 'Edit your app rc'],
  ['settings', 'Open Settings'],
  ['ps', 'Switch to an open workspace tab'],
  ['stop', 'Stop the running command'],
  ['name', 'Add a skill or a named Unix thing'],
  ['place', 'Create or enable a place'],
];
const shellExamples = new Map([
  ['cd', 'Change the shell directory'], ['grep', 'Match text'], ['find', 'Find files'], ['sed', 'Transform text'], ['git', 'Work with a repository'],
  ['gits', 'List Git repositories'], ['makes', 'Find Makefiles'], ['lord', 'Run Lord'], ['sl', 'Watch a steam locomotive'],
]);
const lower = value => value.toLocaleLowerCase();
const parts = path => path.split('/').filter(Boolean);
const basename = path => parts(path).at(-1) || '/';
const parent = path => path.slice(0, path.lastIndexOf('/')) || '/';
const join = (directory, name) => directory.replace(/\/$/, '') + '/' + name;
const literal = value => value.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
const unsafeLink = /[\]|#^\r\n]/;

function shellDirectoryWord(value) {
  const head = /^\s*cd[ \t]+(?:(?:--|-[LPe@]+)[ \t]+)*/.exec(value)?.[0];
  if (!head) return null;
  const source = value.slice(head.length);
  let path = '', quote = '';
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (char === '\\' && quote !== "'") {
      const next = source[index + 1];
      if (!next) return null;
      if (quote && !/[\\"$`]/.test(next)) path += char;
      path += next;
      index++;
    } else if (quote) {
      if (char === quote) quote = '';
      else if (quote === '"' && /[$`]/.test(char)) return null;
      else path += char;
    } else if (char === '"' || char === "'") quote = char;
    else if (/[\s$`;&|<>()*?\[\]{}]/.test(char) || index === 0 && char === '#') return null;
    else path += char;
  }
  return { head, path, home: source === '~' || source.startsWith('~/') };
}

function shellDirectorySource(word, completion) {
  const home = word.home && completion.startsWith('~/') ? '~' : '';
  const options = completion.startsWith('-') && !/(?:^|\s)--[ \t]+$/.test(word.head) ? '-- ' : '';
  const argument = completion.slice(home.length).replace(/[\s\\'"$`;&|<>()*?\[\]{}#!~]/g, '\\$&');
  return word.head + options + home + argument;
}

function pipeDestination(source) {
  let quoting = '', nesting = 0, lastPipe = -1, end = source.length;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (char === '\\' && quoting !== "'") { index++; continue; }
    if (quoting) { if (char === quoting) quoting = ''; continue; }
    if (char === "'" || char === '"') { quoting = char; continue; }
    if (char === '$' && source[index + 1] === '(') { nesting++; index++; continue; }
    if (nesting) {
      if (char === '(') nesting++;
      if (char === ')') nesting--;
      continue;
    }
    if (char === '#' && (!index || /\s/.test(source[index - 1]))) {
      const newline = source.indexOf('\n', index);
      if (newline === -1) { end = index; break; }
      index = newline;
      lastPipe = -1;
      continue;
    }
    if (char === '|') lastPipe = index;
    if (char === ';' || char === '\n') lastPipe = -1;
  }
  if (lastPipe < 0) return { script: source };
  const [type, ...args] = source.slice(lastPipe + 1, end).trim().split(/\s+/);
  if (!['alias', 'bin', 'lib', 'etc'].includes(type)) return { script: source };
  const [language, name] = type === 'lib' ? args : [undefined, args[0]];
  if (!name || args.length !== (type === 'lib' ? 2 : 1)) {
    throw new Error(`Use ${type === 'lib' ? 'lib LANGUAGE NAME' : type + ' NAME'} as the final pipe stage.`);
  }
  const script = source.slice(0, lastPipe).trim();
  if (!script) throw new Error('Choose a command before the pipe.');
  return { script, destination: { type, name, language } };
}

const pipeText = result => result?.kind === 'entries' ? result.entries.map(entry => entry.path).join('\n') : result?.text || '';

function relative(base, target) {
  const left = parts(base), right = parts(target);
  let common = 0;
  while (common < left.length && left[common] === right[common]) common++;
  return [...Array(left.length - common).fill('..'), ...right.slice(common)].join('/') || '.';
}

function rank(items, query, limit = 40) {
  const word = lower(query);
  const score = item => {
    if (item.label === query) return 0;
    const name = lower(item.label);
    if (name === word) return 1;
    if (name.startsWith(word)) return 2;
    if (name.includes(word)) return 3;
    if (lower(item.detail).includes(word)) return 4;
    return 5;
  };
  return items.sort((a, b) => score(a) - score(b) || a.depth - b.depth
    || a.label.localeCompare(b.label) || a.detail.localeCompare(b.detail)).slice(0, limit);
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

function results(id) {
  const list = element('div');
  list.id = id;
  list.className = 'workspace-matches';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Suggestions');
  return { list, items: [], index: 0, generation: 0 };
}

function select(surface, index, scroll = true) {
  surface.list.children[surface.index]?.setAttribute('aria-selected', 'false');
  surface.index = index;
  const row = surface.list.children[index];
  surface.input?.setAttribute('aria-activedescendant', row?.id || '');
  row?.setAttribute('aria-selected', 'true');
  if (scroll) row?.scrollIntoView({ block: 'nearest' });
}

function populate(surface, items) {
  surface.items = items;
  surface.index = 0;
  surface.input?.setAttribute('aria-expanded', String(Boolean(items.length)));
  surface.list.replaceChildren(...items.map((item, index) => {
    const row = element('button');
    row.type = 'button';
    row.id = surface.list.id + '-' + index;
    row.tabIndex = -1;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', 'false');
    row.append(element('strong', item.label), element('small', item.detail));
    if (item.text) row.append(element('span', item.text));
    row.onpointerdown = event => event.preventDefault();
    row.onclick = () => surface.choose(item);
    return row;
  }));
  select(surface, 0, false);
}

export default function installWorkspaceCommands(app) {
  const host = () => window.YHWH;
  const call = (...args) => window.yhwh.call(...args);
  const displayPath = path => {
    const home = host()?.initial?.home?.replace(/\/$/, '');
    return home && (path === home || path?.startsWith(home + '/')) ? '~' + path.slice(home.length) : path;
  };
  const preview = app.workspaceCommandPreview;
  const streaming = app.workspaceCommandStreams || Boolean(preview);
  const desktop = app.interface !== 'mobile' && !preview && app.workspaceCommandStreams;
  const dialog = element('dialog');
  dialog.id = 'workspace-commands';
  dialog.setAttribute('aria-label', 'Shell prompt');
  const surface = element('section');
  surface.className = 'workspace-command-surface';
  surface.setAttribute('aria-label', 'Shell prompt');
  const input = element('input');
  input.type = 'text';
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.setAttribute('aria-label', 'Workspace command');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'workspace-command-results');
  input.setAttribute('aria-expanded', 'false');
  const liveInput = element('textarea');
  liveInput.rows = 1;
  liveInput.hidden = true;
  liveInput.spellcheck = false;
  liveInput.autocomplete = 'off';
  liveInput.setAttribute('aria-label', 'Big Shell');
  liveInput.setAttribute('aria-controls', 'big-shell-completions');
  liveInput.setAttribute('aria-autocomplete', 'list');
  const prompt = element('span');
  prompt.className = 'workspace-command-prompt';
  prompt.setAttribute('aria-hidden', 'true');
  const header = element('div');
  header.className = 'workspace-command-input';
  header.append(prompt, input, liveInput);
  const palette = { ...results('workspace-command-results'), input };
  const livePalette = { ...results('big-shell-completions'), input: liveInput };
  livePalette.choose = item => {
    liveInput.value = item.source;
    populate(livePalette, []);
    liveInput.focus({ preventScroll: true });
  };
  const output = element('div');
  output.className = 'workspace-command-output';
  output.setAttribute('role', 'region');
  output.setAttribute('aria-label', 'Standard output');
  output.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown PageUp PageDown Home End Control+D Control+U J K G Shift+G Q');
  output.tabIndex = 0;
  output.hidden = true;
  const hint = element('p');
  hint.className = 'workspace-command-hint';
  hint.setAttribute('role', 'status');
  const aliasForm = element('form');
  aliasForm.className = 'workspace-command-alias';
  aliasForm.hidden = true;
  aliasForm.innerHTML = `<h3>New shell alias</h3>
    <label>Name<input name="name" required autocomplete="off" spellcheck="false" placeholder="git-status"></label>
    <label><span data-alias-label>Shell command</span><textarea name="source" required spellcheck="false" placeholder="git status --short"></textarea></label>
    <div><button class="primary" type="submit">Save alias</button><button type="button" data-other-name>Add another kind of name</button></div>`;
  let actionAlias = false;
  function aliasMode(action) {
    if (!actionAlias && !action) return;
    actionAlias = Boolean(action);
    aliasForm.querySelector('h3').textContent = action ? 'Name an App action' : 'New shell alias';
    aliasForm.querySelector('[data-alias-label]').textContent = action ? 'App action' : 'Shell command';
    aliasForm.elements.name.placeholder = action ? 'files-view' : 'git-status';
    aliasForm.elements.source.value = action || '';
  }
  aliasForm.querySelector('[data-other-name]').onclick = () => {
    closeSurface();
    host().run('add-name');
  };
  aliasForm.onsubmit = async event => {
    event.preventDefault();
    const current = tab, submit = aliasForm.querySelector('[type="submit"]');
    const name = aliasForm.elements.name.value.trim(), source = aliasForm.elements.source.value, appAction = actionAlias;
    submit.disabled = true;
    try {
      if (appAction) await host().initial.saveAlias({ name, script: source });
      else if (preview) await preview.writeAlias(current, { name, source });
      else if (host()?.workspaceRc) await host().workspaceRc.writeAlias(current, { name, source });
      else await call('shell:prefix', current.id, 'write-rc-alias', { name, source });
      catalogs.delete(current);
      if (tab === current && visible() && input.value === '+' && actionAlias === appAction) {
        aliasForm.reset();
        setInput(appAction ? '/pipe ' + name : name + ' ');
        hint.textContent = `Saved ${name} in ${appAction ? '~/.initialrc' : '~/.rc'} · Enter runs`;
      }
    } catch (error) { hint.textContent = error.message.replace(/^Error invoking remote method '[^']+': Error: /, ''); }
    finally { submit.disabled = false; }
  };
  surface.append(header, palette.list, livePalette.list, output, aliasForm, hint);
  dialog.append(surface);

  const popup = element('div');
  popup.className = 'wiki-file-suggestions';
  popup.hidden = true;
  const links = results('wiki-file-results');
  const linkHint = element('p', '↑ ↓ choose · Enter or Tab links · Esc closes');
  linkHint.className = 'workspace-command-hint';
  popup.append(links.list, linkHint);
  document.body.append(dialog, popup);
  const removeCSS = app.injectCSS(`
    #workspace-commands, .wiki-file-suggestions { color: var(--text); background: var(--panel); border: 1px solid var(--line); border-radius: 11px; box-shadow: 0 10px 28px #0004; }
    #workspace-commands { width: min(680px, calc(100vw - 24px)); max-height: min(72vh, 650px); overflow: hidden; padding: 0; margin-top: var(--command-top, 68px); }
    #workspace-commands::backdrop { background: transparent; }
    #workspace-commands[data-live] { width: calc(100vw - 24px); background: transparent; border-color: transparent; box-shadow: none; }
    .workspace-command-surface { display: flex; min-height: 0; flex-direction: column; padding: 6px 12px; position: relative; overflow: hidden; }
    .workspace-command-surface[data-docked] { position: absolute; inset: 0; z-index: 1; background: transparent; padding: 8px clamp(12px, 3vw, 40px); }
    .workspace-command-input { display: flex; align-items: baseline; gap: .45em; padding: 5px 0; font: 1.1rem/1.2 ui-monospace, monospace; }
    .workspace-command-prompt { max-width: 58%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--purple); }
    .workspace-command-input input { width: 0; flex: 1; min-width: 0; border: 0; background: transparent; color: var(--text); padding: .45em 0; font: inherit; }
    .workspace-command-input input:focus { outline: 0; }
    .workspace-command-input textarea { width: 100%; min-height: 1.5em; max-height: 35vh; field-sizing: content; resize: none; border: 0; outline: 0; padding: .22em 0; background: transparent; color: var(--text); font: inherit; }
    .workspace-command-surface[data-live] .workspace-command-input { font-size: clamp(1.75rem, 4vw, 3.25rem); }
    .workspace-command-surface[data-live] .workspace-command-prompt { display: none; }
    .workspace-command-surface[data-live] .workspace-command-output pre { font-size: clamp(1rem, 2vw, 1.5rem); }
    .workspace-command-surface[data-docked] .workspace-command-input { font-size: clamp(1.75rem, 4vw, 3.25rem); }
    .workspace-command-surface[data-authenticating] > :not(.workspace-command-password) { display: none; }
    .workspace-command-password label { flex: none; }
    .workspace-command-surface[data-docked] .workspace-command-prompt { display: none; }
    .workspace-command-surface[data-docked] [data-cursor='block'] { caret-shape: block; }
    .workspace-command-surface[data-docked] input[role='combobox'] { padding-block: .22em; }
    .workspace-matches { display: grid; align-content: start; gap: 2px; max-height: min(42vh, 355px); overflow-y: auto; margin-block: 6px; }
    .workspace-matches:empty { display: none; }
    .workspace-command-surface[data-docked] .workspace-matches[data-output] { max-height: none; flex: 1; }
    .workspace-matches button { text-align: left; min-width: 0; padding: 6px 8px; display: grid; gap: 1px; border-color: transparent; background: transparent; border-radius: 6px; }
    .workspace-matches button[aria-selected='true'] { color: var(--text); background: var(--active-line, var(--purple-bg)); }
    .workspace-matches :is(strong, small, span) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .workspace-matches :is(small, span), .workspace-command-hint { color: var(--muted); font-size: .81rem; }
    .workspace-command-hint { margin: 6px 0; min-height: 1.4em; }
    .workspace-command-hint:empty { display: none; }
    .workspace-command-output { min-height: 0; overflow: auto; max-height: 44vh; }
    .workspace-command-output:focus-visible { outline: none; }
    .workspace-command-surface[data-docked] .workspace-command-output { flex: 1; max-height: none; }
    .workspace-command-screen { height: 100%; min-height: 160px; overflow: hidden; color: var(--text); }
    .workspace-command-output pre { margin: 0; padding: 8px 0; color: var(--text); white-space: pre-wrap; overflow-wrap: anywhere; font: .91rem/1.5 ui-monospace, monospace; }
    .workspace-command-output .stderr { color: var(--danger); }
    .workspace-command-alias { width: min(420px, 100%); padding-block: 8px; }
    .workspace-command-alias h3 { margin: 0 0 8px; font-size: 1rem; }
    .workspace-command-alias label { display: grid; gap: 4px; margin-block: 8px; color: var(--muted); }
    .workspace-command-alias textarea { min-height: 4.5em; resize: vertical; font: .9rem ui-monospace, monospace; }
    .workspace-command-alias div { display: flex; flex-wrap: wrap; gap: 6px; }
    .wiki-file-suggestions { width: min(460px, calc(100vw - 18px)); padding: 5px; position: fixed; z-index: 30; }
    .wiki-file-suggestions .workspace-matches { max-height: min(31vh, 265px); margin: 0; }
    #documents .document-content[data-mode='live'][data-language='markdown'] .cm-gutters { display: none; }
    #documents .document-content[data-mode='live'][data-language='markdown'] { --write-active: transparent; }
    #documents .document-content[data-mode='live'][data-language='markdown'] .cm-activeLine { background: transparent !important; }
    @media (prefers-reduced-motion: no-preference) {
      #workspace-commands[open] { animation: workspace-command-drop 140ms ease-out; }
      @keyframes workspace-command-drop { from { opacity: 0; transform: translateY(-7px); } }
    }
  `);
  let original, originalWorkspaceShell, originalNameAction, command, workspaceShell, tab, locationPromise, linkContext, passwordPrompt;
  const transcripts = new Map(), catalogs = new WeakMap();
  const liveTabs = new Map(), liveCommands = new Map(), liveNames = new WeakMap();
  const isLive = () => surface.hasAttribute('data-live');
  const visible = () => !!tab && (dialog.open || ((isLive() || !tab.file) && !tab.initialView && tab.focusView === 'document'
    && surface.parentElement === tab.document));

  function cancel(surface) {
    clearTimeout(surface.timer);
    if (surface.request) {
      if (surface === palette && preview) preview.stop(surface.request);
      else call('grep:cancel', surface.request).catch(() => {});
    }
    surface.request = undefined;
    surface.progress = undefined;
    surface.startPending = undefined;
    return ++surface.generation;
  }

  async function search(surface, base, query, mode = 'path', stream = false) {
    const id = crypto.randomUUID?.() || String(Math.random());
    surface.request = id;
    const pattern = mode === 'path' ? query.trim().split(/\s+/).map(literal).join('.*') : query;
    try {
      const request = { id, tabId: base.id, cwd: base.cwd, mode, type: 'file', pattern, ignoreCase: true, stream,
        ...(stream && mode === 'path' ? { quickPathQuery: query } : {}),
        hidden: base.config?.values.show_hidden === 'true' || mode === 'path' && /(?:^|\/)\./.test(query) };
      if (stream && preview) return await preview.search(base, request, matches => receive({ type: 'workspace-matches', id, matches }));
      return await call('grep:search', request);
    } finally { if (surface.request === id) surface.request = undefined; }
  }

  function register() {
    original = host().commands.get('slash-commands');
    originalWorkspaceShell = host().commands.get('workspace-shell');
    originalNameAction = host().nameWorkspaceAction;
    host().nameWorkspaceAction = nameWorkspaceAction;
    host().requestWorkspacePassword = requestWorkspacePassword;
    if (desktop) host().workspaceShellInput = source => open(source, true);
    command = { id: 'slash-commands', name: 'Shell prompt', run: open };
    app.addCommand(command);
    if (!app.openFullShell) {
      workspaceShell = { id: 'workspace-shell', name: 'Open workspace shell', run: () => openWorkspaceShell() };
      app.addCommand(workspaceShell);
    }

  }

  function nameWorkspaceAction(id) {
    if (!host()?.commands.has(id)) return;
    open('+');
    if (visible() && input.value === '+') aliasMode('/usr/bin/' + id);
  }

  async function namedPlaces(current) {
    const [live, prefixes] = await Promise.all([
      call('shell:prefix', current.id, 'locations').catch(() => ({})),
      call('prefix:list', current.id).catch(() => []),
    ]);
    const home = host().initial?.home;
    const aliases = new Map([['.', current.cwd], ['..', parent(current.cwd)], ['@', current.anchor],
      ['~', home], ['/', current.worldRoot || '/']]);
    for (const path of prefixes) aliases.set(basename(path), path);
    for (const [key, value] of Object.entries(live)) if (typeof value === 'string' && key && value) aliases.set(key, value);
    return aliases;
  }

  function places(current) { return locationPromise ||= namedPlaces(current); }

  function resolveDirectory(value, cwd, aliases) {
    if (value.startsWith('/') || /^[a-z]:[\\/]/i.test(value)) return value;
    let key = value;
    while (key && !aliases.get(key) && key.includes('/')) key = key.slice(0, key.lastIndexOf('/'));
    const prefix = aliases.get(key);
    return prefix ? prefix + value.slice(key.length) : join(cwd, value);
  }

  async function directories(query, current, prefixCommand = '/cd', expandHome = true) {
    const shell = prefixCommand === 'cd';
    const last = query.lastIndexOf('/');
    const prefix = query.slice(0, last + 1);
    const needle = shell ? query.slice(last + 1) : lower(query.slice(last + 1));
    const relative = shell ? !/^(?:\/|\.{1,2}(?:\/|$)|[a-z]:[\\/])/i.test(query) && !(expandHome && query.startsWith('~'))
      : !/^(?:[/~@]|\.{1,2}(?:\/|$)|[a-z]:[\\/])/i.test(query);
    const cdpath = relative ? (preview?.cdpath ? preview.cdpath(current) : call('shell:prefix', current.id, 'cdpath'))
      .catch(() => host()?.workspaceCdpath?.(current)).catch(() => []) : [];
    const namesForPath = shell ? new Map(expandHome ? [['~', host()?.initial?.home]] : []) : places(current);
    const [aliases, configuredRoots] = await Promise.all([namesForPath, cdpath]);
    const directory = prefix ? resolveDirectory(prefix, current.cwd, aliases) : current.cwd;
    const named = prefix && [...aliases.keys()].some(key => key !== '' && prefix.startsWith(key + '/') && aliases.get(key));
    const roots = relative && !named && Array.isArray(configuredRoots)
      ? [...configuredRoots.map(path => prefix ? join(path, prefix) : path), directory] : [directory];
    const listings = await Promise.all([...new Set(roots)].map(path => call('directory:list', current.id, path, { hidden: needle.startsWith('.') })
      .then(entries => ({ path, entries })).catch(() => null)));
    const complete = name => shell ? name + '/' : prefixCommand === 'c' ? displayPath(name) : displayPath(name).replace(/\/$/, '') + '/';
    const names = (shell ? [] : [...aliases]).filter(([name, path]) => path && (!prefix ? lower(name).includes(needle) : lower(name).startsWith(lower(query))))
      .map(([label, path]) => ({ label, detail: displayPath(path), path, completion: complete(label), depth: 0 }));
    const shadowed = new Set(names.map(item => item.completion));
    const rows = [];
    for (const listing of listings) for (const item of listing?.entries || []) {
      const matched = shell ? item.name.startsWith(needle) && !/[\r\n]/.test(item.name) : lower(item.name).includes(needle);
      if (!item.directory || item.broken || !matched) continue;
      const completion = complete(prefix + item.name);
      if (shadowed.has(completion)) continue;
      shadowed.add(completion);
      rows.push({ label: item.name, detail: displayPath(item.path), path: item.path, completion, depth: 1 });
    }
    if (shell) return rank(rows, needle, rows.length);
    if (prefix && !needle) {
      const target = listings.find(Boolean)?.path || directory;
      rows.unshift({ label: basename(target.replace(/\/$/, '')), detail: displayPath(target), path: target, depth: -1 });
    }
    if (!names.length && !rows.length && query) {
      const path = resolveDirectory(query, current.cwd, aliases);
      return [{ label: 'Go to ' + displayPath(query), detail: displayPath(path), path }];
    }
    return rank([...names, ...rows], needle);
  }

  function matchRows(matches, scope, grep) {
    return matches.map(match => {
      const name = basename(match.path);
      const detail = relative(scope, parent(match.path));
      return { ...match, label: grep && match.line ? name + ':' + match.line : name,
        detail: detail + '/', depth: parts(detail).length };
    });
  }

  function hideLinks() {
    cancel(links);
    popup.hidden = true;
    linkContext = undefined;
  }

  function wikiToken(editor) {
    const cursor = editor.state.selection.main;
    if (!cursor.empty) return null;
    const line = editor.state.doc.lineAt(cursor.head);
    const match = editor.state.sliceDoc(line.from, cursor.head).match(/\[\[([^\[\]|#^]*)$/u);
    if (!match) return null;
    const from = cursor.head - match[0].length;
    const dom = editor.domAtPos(from).node;
    if ((dom.nodeType === 1 ? dom : dom.parentElement)?.closest('.live-fence, .live-code')) return null;
    return { from, to: cursor.head, query: match[1] };
  }

  function updateLinks() {
    hideLinks();
    const current = host()?.active(), editor = current?.editor;
    if (visible() || current?.file?.language !== 'markdown' || current.file.mode !== 'live'
        || !editor?.hasFocus || current.focusView !== 'document') return;
    const token = wikiToken(editor);
    if (!token) return;
    const anchor = current.anchor?.replace(/\/$/, '');
    const insideAnchor = anchor && current.file.path.startsWith(anchor + '/');
    const base = { id: current.id, cwd: current.worldRoot || (insideAnchor ? current.anchor : current.cwd) };
    const generation = links.generation;
    links.timer = setTimeout(async () => {
      try {
        const { matches } = await search(links, base, token.query);
        const now = wikiToken(editor);
        if (generation !== links.generation || current !== host().active() || !editor.hasFocus
            || now?.from !== token.from || now.query !== token.query) return;
        const position = editor.coordsAtPos(token.from);
        const rows = rank(matchRows(matches, base.cwd, false)
          .filter(item => item.path !== current.file.path && !unsafeLink.test(relative(parent(current.file.path), item.path)))
          .map(item => ({ ...item, label: item.label.replace(/\.md$/i, '') })), token.query);
        if (!rows.length || !position) return;
        popup.style.left = Math.max(9, Math.min(position.left, innerWidth - Math.min(460, innerWidth - 18) - 9)) + 'px';
        const above = position.bottom > innerHeight * .6;
        popup.style.top = above ? 'auto' : position.bottom + 4 + 'px';
        popup.style.bottom = above ? innerHeight - position.top + 4 + 'px' : 'auto';
        linkContext = { current, editor, ...token };
        populate(links, rows);
        popup.hidden = false;
      } catch { if (generation === links.generation) hideLinks(); }
    }, 130);
  }

  links.choose = item => {
    const { current, editor, from, to, query } = linkContext || {};
    const now = editor && wikiToken(editor);
    if (!now || current !== host().active() || now.from !== from || now.to !== to || now.query !== query) return hideLinks();
    const target = relative(parent(current.file.path), item.path);
    const name = basename(item.path).replace(/\.md$/i, '');
    const href = target.startsWith('../') ? target : './' + target;
    const insert = '[[' + href + '|' + name + ']]';
    const end = editor.state.sliceDoc(to, to + 2) === ']]' ? to + 2 : to;
    hideLinks();
    editor.dispatch({ changes: { from, to: end, insert }, selection: { anchor: from + insert.length }, userEvent: 'input.complete' });
    editor.focus();
  };

  function mist() {
    const values = tab?.config?.values || {};
    if (app.interface !== 'three' || document.hidden || values.spatial_effects === 'false' || ['0', 'false'].includes(values.motion)) return;
    surface.removeAttribute('data-mist');
    void surface.offsetWidth;
    surface.setAttribute('data-mist', '');
  }

  function setOutput(job) {
    output.hidden = !job || Boolean(job.dismissed);
    if (!output.hidden && job.transcript.parentNode !== output) {
      output.replaceChildren(job.transcript);
      output.scrollTop = job.follow ? output.scrollHeight : 0;
    }
  }

  function appendOutput(job, stream, data) {
    if (!data || job.dismissed) return;
    if (job.screen) {
      const codes = (job.screenTail || '') + data;
      job.alternateScreen ||= codes.includes('\x1b[?1049h');
      job.screenRestored ||= job.alternateScreen && codes.includes('\x1b[?1049l');
      job.screenTail = codes.slice(-7);
      job.display?.write(data);
      return;
    }
    const last = job.transcript.lastElementChild;
    if (last?.className === stream) last.firstChild.appendData(data);
    else {
      const chunk = element('span', data);
      chunk.className = stream;
      job.transcript.append(chunk);
    }
    if (job.follow && job.transcript.parentNode === output) output.scrollTop = output.scrollHeight;
  }

  async function runJob(source, shell, execute, screen = false) {
    const current = tab;
    source = source.trim();
    if (!source || !current) return;
    const running = transcripts.get(current.id);
    if (running?.running) { hint.textContent = `A command is running.${running.shell && streaming ? ' Use /stop to stop it.' : ''}`; return; }
    const docked = surface.hasAttribute('data-docked');
    cancel(palette);
    populate(palette, []);
    const transcript = element(screen ? 'div' : 'pre');
    if (screen) transcript.className = 'workspace-command-screen';
    const job = { id: crypto.randomUUID(), transcript, running: true, shell, screen, source, status: 'Running…' };
    transcripts.set(current.id, job);
    setOutput(job);
    output.focus({ preventScroll: true });
    hint.textContent = screen ? 'Ctrl+C stops' : 'Running… · PgUp/PgDn page';
    mist();
    let changedDirectory = false;
    try {
      if (screen) job.display = app.mountWorkspaceCommandScreen(transcript);
      const startingDirectory = current.cwd;
      const result = await execute(current, job);
      if (shell && result?.directory && current.cwd === startingDirectory && host()?.tabs.includes(current)) {
        await app.navigate(result.directory, current);
        changedDirectory = current.cwd !== startingDirectory;
      }
      // Some sl builds return 1 after drawing and restoring the terminal normally.
      const code = screen && job.screenRestored && result?.code === 1 ? 0 : result?.code;
      job.status = result?.cancelled ? 'Stopped' : screen && code === 127 ? 'sl is unavailable on PATH.' : code ? `Exited with status ${code}` : '';
      if (!screen && !docked && !job.dismissed && !job.status && !transcript.firstChild) job.status = changedDirectory ? displayPath(current.cwd) : 'Completed with no output';
    } catch (error) { job.status = error.message.replace(/^Error invoking remote method '[^']+': Error: /, ''); }
    finally {
      job.running = false;
      if (screen) {
        job.display?.dispose();
        if (transcripts.get(current.id) === job) {
          transcripts.delete(current.id);
          if (tab === current && visible()) {
            const hadFocus = output.contains(document.activeElement) || document.activeElement === input;
            if (input.value.trim() === source) input.value = '';
            refresh();
            if (hadFocus) input.focus({ preventScroll: true });
            if (!input.value) hint.textContent = job.status;
          }
        }
      } else if (job.dismissed) {
        if (transcripts.get(current.id) === job) transcripts.delete(current.id);
        if (tab === current && visible() && input.value.trim() === source) hint.textContent = job.status;
      } else if (docked && !job.status && !transcript.firstChild) {
        transcripts.delete(current.id);
        if (tab === current && visible()) {
          const refocus = output.contains(document.activeElement);
          setOutput(null);
          if (input.value.trim() === source) {
            input.value = '';
            hint.textContent = '';
          }
          if (refocus) input.focus({ preventScroll: true });
        }
      } else if (tab === current && visible()) {
        if (changedDirectory && !transcript.firstChild && input.value.trim() === source) {
          transcripts.delete(current.id);
          setInput('');
          hint.textContent = job.status;
        } else if (input.value.trim() === source || input.value === '/stop') hint.textContent = job.status || 'Ctrl+D / Ctrl+U scroll · q quits';
      }
      if (host()?.tabs.includes(current)) host().refresh(current).catch(error => app.notice(error.message));
    }
  }

  function runShell(source) {
    // A running renderer can load this plugin before its command runner is upgraded.
    if (source.trim() === 'cd' && !app.workspaceCommandDirectory) {
      const current = tab;
      return call('terminal:run', current.id, 'cd').then(() => {
        if (tab === current && visible() && input.value.trim() === 'cd') setInput('');
      }).catch(error => { if (tab === current && visible()) hint.textContent = error.message; });
    }
    const screen = !preview && streaming && Boolean(app.mountWorkspaceCommandScreen) && surface.hasAttribute('data-docked')
      && /^sl(?:[ \t]+-[A-Za-z]+)*$/.test(source.trim());
    return runJob(source, true, async (current, job) => {
      const command = host()?.workspaceRc?.prepare(job.source) ?? job.source;
      if (screen) {
        const { cols, rows } = job.display;
        return call('terminal:run', current.id, command, job.id, { cols, rows });
      }
      if (streaming) return preview ? preview.run(current, job.id, command, (stream, data) => appendOutput(job, stream, data))
        : call('terminal:run', current.id, command, job.id);
      const result = await call('keys:shell', current.id, "eval -- '" + command.replaceAll("'", "'\\''") + "' </dev/null");
      appendOutput(job, 'stdout', result.stdout);
      appendOutput(job, 'stderr', result.stderr);
      return result;
    }, screen);
  }

  function runPipeline(source) {
    const expression = source.trim().slice('/pipe'.length).trim();
    if (!expression) return setInput('/pipe ');
    return runJob(source, false, async (current, job) => {
      const initial = host()?.initial;
      if (!initial) throw new Error('Wait for the app commands to load.');
      const { script, destination } = pipeDestination(expression);
      const display = {
        builtin: item => { if (host()?.active() === current) { closeSurface(); return item.run(); } },
        open: path => { if (host()?.active() === current) { closeSurface(); return app.openFile(path); } },
      };
      const result = await initial.run(script, { preview: Boolean(destination), collectOutput: true, display });
      const content = pipeText(result);
      if (!destination) { appendOutput(job, 'stdout', content); return; }
      const { type, name, language } = destination;
      if (type === 'alias') {
        const aliasScript = content.trim();
        if (!aliasScript || aliasScript.includes('\n')) throw new Error('An app alias needs one line of commands.');
        await initial.saveAlias({ name, script: aliasScript });
        appendOutput(job, 'stdout', `Saved ${name} in ~/.initialrc. Run /pipe ${name}.`);
        return;
      }
      if (!host()?.definitionFiles) throw new Error('Wait for the definition tools to load.');
      const created = await host().definitionFiles.create(type, { name, language, content, tab: current });
      appendOutput(job, 'stdout', displayPath(created.path));
    });
  }

  function stopCommand(current = tab) {
    const job = transcripts.get(current?.id);
    if (!job?.running || !job.shell || !streaming) return;
    if (preview) return preview.stop(job.id);
    call('terminal:close', current.id, job.id).catch(error => { if (current === tab) hint.textContent = error.message; });
  }

  function shellSuggestions(value, suggest) {
    const current = tab, job = transcripts.get(current.id);
    const prefix = value.trimStart();
    setOutput(job);
    palette.list.removeAttribute('data-output');
    prompt.textContent = surface.hasAttribute('data-docked') ? '' : `${displayPath(current.cwd) || '~'} $`;
    if (!prefix && !suggest) {
      hint.textContent = job?.status || '';
      return;
    }
    if (job?.source === value) { hint.textContent = job.status || '/find · /grep · /cd'; return; }
    const token = /^[\w.-]*$/.test(prefix);
    let catalog = catalogs.get(current);
    if (token && suggest && (!catalog || catalog.cwd !== current.cwd)) {
      catalog = { cwd: current.cwd, names: [] };
      catalogs.set(current, catalog);
      const liveNames = call('shell:prefix', current.id, 'commands');
      const aliases = preview || host()?.workspaceRc;
      (aliases ? Promise.all([liveNames, aliases.aliases(current)]).then(names => names.flat()) : liveNames).then(names => {
        catalog.names = names;
        if (tab === current && visible() && palette.completeQuery === input.value) refresh({ suggest: true });
      }).catch(() => {});
    }
    if (token && suggest) {
      palette.completeQuery = value;
      const needle = lower(prefix);
      const names = [...new Set([...shellExamples.keys(), ...catalog.names])];
      const hits = names.filter(name => lower(name).startsWith(needle));
      if (!hits.length) hits.push(...names.filter(name => lower(name).includes(needle)));
      const rows = hits.slice(0, 16).map(label => ({ label, detail: shellExamples.get(label) || 'Shell command', shell: true }));
      populate(palette, rows);
    }
    hint.textContent = job?.running ? job.shell && streaming ? 'Running · /stop' : 'Running…' : '';
  }

  async function placeChoices(current, query) {
    const anchor = current.anchor && { label: '@', detail: displayPath(current.anchor), path: current.anchor, bookmark: true };
    const aliases = await places(current), needle = lower(query);
    const rows = [...aliases].filter(([name, path]) => name !== '@' && path && lower(name).startsWith(needle))
      .map(([name, path]) => ({ label: '@' + name, detail: displayPath(path), path, bookmark: true, depth: 1 }));
    const choices = rank(rows, '@' + query);
    return !query && anchor ? [anchor, ...choices] : choices;
  }

  function suggestPlaces(value, generation) {
    setOutput(null);
    const current = tab, query = value.slice(1).trim();
    hint.textContent = query ? 'Finding places…' : 'Enter returns to @ · type a place name';
    placeChoices(current, query).then(choices => {
      if (generation !== palette.generation || current !== tab || !visible()) return;
      populate(palette, choices);
      if (query) hint.textContent = choices.length ? '↑ ↓ choose · Tab completes · Enter goes there and sets @' : 'No matching places';
    }).catch(error => { if (generation === palette.generation) hint.textContent = error.message; });
  }

  function shellCommands(verb, running) {
    const builtins = commands.filter(([name]) => name.startsWith(verb) && (name !== 'stop' || running))
      .map(([name, detail]) => ({ label: '/' + name, detail, verb: name }));
    if (builtins.length || !verb) return builtins;
    const matches = [...host().commands.values()].filter(item => item.inPalette !== false && !commands.some(([name]) => name === item.id)
      && (item.id.startsWith(verb) || lower(item.name).includes(verb)))
      .map(item => ({ label: '/' + item.id, detail: 'App action · ' + item.name, action: item.id, depth: 0 }));
    return rank(matches, '/' + verb);
  }

  function refresh({ submit = false, suggest = false } = {}) {
    const generation = cancel(palette);
    palette.completeQuery = undefined;
    palette.picked = false;
    populate(palette, []);
    if (!tab) return;
    const value = input.value.trimStart();
    input.dataset.cursor = tab.config.values.workspace_shell_cursor || 'ibeam';
    aliasForm.hidden = value !== '+';
    if (!aliasForm.hidden) { setOutput(null); hint.textContent = ''; aliasForm.elements.name.focus(); return; }
    aliasMode(false);
    const complete = !surface.hasAttribute('data-docked') || suggest;
    if (value.startsWith('@') && complete) return suggestPlaces(value, generation);
    if (/^c\s/.test(value) && complete) return suggestDirectories(value.slice(2).trim(), generation, 'c');
    if (!value.startsWith('/')) return shellSuggestions(input.value, suggest);
    if (/^\/pipe\s/.test(value)) {
      setOutput(transcripts.get(tab.id));
      hint.textContent = 'Enter runs · | passes output to the next app operation';
      return;
    }
    setOutput(null);
    const job = transcripts.get(tab.id), hasJob = job?.running && job.shell && streaming;
    palette.list.removeAttribute('data-output');
    const match = value.match(/^\/*([a-z0-9-]*)(\s+([\s\S]*))?$/i);
    const verb = match?.[1].toLowerCase() || '';
    const argument = match?.[3]?.trim() || '';
    const defaultFind = verb === 'find' && (!argument || argument === '.');
    const query = defaultFind ? '' : argument;
    const action = commands.find(([name]) => name === verb);
    if (!action || (!match?.[2] && verb !== 'ps' && !(defaultFind && submit))) {
      const rows = shellCommands(verb, hasJob);
      populate(palette, rows);
      hint.textContent = rows.length ? '↑ ↓ choose · Enter opens · Esc closes' : 'Try /find, /grep, /cd, or /rc.';
      return;
    }
    if (verb === 'ps') {
      populate(palette, host().tabs.map(item => ({ label: item.file?.name || basename(item.cwd),
        detail: displayPath(item.cwd), tabId: item.id })));
      hint.textContent = '↑ ↓ choose · Enter switches tabs';
      return;
    }
    if (['rc', 'settings', 'name', 'place', 'stop'].includes(verb)) {
      populate(palette, [{ label: '/' + verb, detail: action[1], verb }]);
      return;
    }
    if (verb === 'grep' && !query.trim()) { hint.textContent = 'Type a regular expression to search file contents.'; return; }
    if (defaultFind && !submit) { hint.textContent = 'Enter lists files under .'; return; }
    if (verb === 'cd') return suggestDirectories(query, generation, '/cd');
    hint.textContent = 'Searching ' + displayPath(tab.cwd) + '…';
    const current = tab;
    palette.list.setAttribute('data-output', '');
    palette.progress = { current, verb, query, matches: [] };
    palette.startPending = async () => {
      clearTimeout(palette.timer);
      palette.startPending = undefined;
      try {
        const response = await search(palette, current, query, verb === 'grep' ? 'contents' : 'path', true);
        const rows = matchRows(response.matches, current.cwd, verb === 'grep');
        if (generation !== palette.generation || !visible() || current !== host().active()) return;
        const count = displayMatches(rows, verb, query);
        hint.textContent = count ? '↑ ↓ choose · PgUp/PgDn page · Enter opens' : 'No matches in ' + displayPath(current.cwd);
      } catch (error) {
        if (generation === palette.generation) hint.textContent = error.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
      }
    };
    if (submit) void palette.startPending();
    else palette.timer = setTimeout(palette.startPending, 130);
  }

  function suggestDirectories(query, generation, prefixCommand) {
    const current = tab;
    setOutput(null);
    palette.list.removeAttribute('data-output');
    hint.textContent = 'Finding directories…';
    directories(query, current, prefixCommand).then(rows => {
      if (generation !== palette.generation || !visible() || current !== tab) return;
      populate(palette, rows.map(item => ({ ...item, verb: 'cd', prefixCommand })));
      hint.textContent = 'Tab completes · Enter changes directory';
    }).catch(error => { if (generation === palette.generation) hint.textContent = error.message; });
  }

  function displayMatches(rows, verb, query) {
    const previous = palette.items[palette.index];
    const limit = surface.hasAttribute('data-docked') && verb !== 'cd' ? 500 : 40;
    const items = verb === 'find' ? rank(rows, query, limit) : rows.slice(0, limit);
    populate(palette, items.map(item => ({ ...item, verb })));
    const index = previous && items.findIndex(item => item.path === previous.path && item.line === previous.line);
    if (index >= 0) select(palette, index, false);
    return items.length;
  }

  function receive(message) {
    if (message.type === 'workspace-live-output') {
      const job = liveCommands.get(message.transcript);
      if (!job) return;
      if (message.clear) job.transcript.replaceChildren();
      appendOutput(job, 'stdout', message.data);
      if (tab?.id === job.tabId && isLive() && visible()) setOutput(job.transcript.firstChild ? job : null);
    } else if (message.type === 'workspace-live-done') {
      const job = liveCommands.get(message.transcript);
      if (!job) return;
      liveCommands.delete(message.transcript);
      if (tab?.id === job.tabId && isLive() && visible()) hint.textContent = message.error || '';
    } else if (message.type === 'workspace-stdout') {
      const job = [...transcripts.values()].find(job => job.id === message.id);
      if (job) appendOutput(job, message.stream, message.data);
    } else if (message.type === 'workspace-matches' && message.id === palette.request && palette.progress && visible()) {
      const { current, verb, query, matches } = palette.progress;
      if (current !== host().active()) return;
      matches.push(...message.matches);
      displayMatches(matchRows(matches, current.cwd, verb === 'grep'), verb, query);
      hint.textContent = `Searching… ${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`;
    }
  }

  function setInput(value) { input.value = value; input.focus(); refresh(); }

  async function openWorkspaceShell({ legacy = false } = {}) {
    const workspace = host(), current = workspace?.active();
    if (!current) return;
    if (desktop && !legacy) {
      if (visible() && current === tab && isLive()) liveInput.focus({ preventScroll: true });
      else open(liveTabs.get(current.id)?.draft || '', true);
      return;
    }
    if (visible() && current === tab && !isLive() && surface.hasAttribute('data-docked')) { input.focus(); return; }
    if (current.file || current.initialView || current.focusView !== 'document'
        || workspace.workspaceClearMode?.(current) === 'app') await workspace.newTab(current.cwd);
    await workspace.run('focus-editor');
    open('');
  }

  async function requestWorkspacePassword({ submit, cancel }) {
    await openWorkspaceShell({ legacy: true });
    if (!tab || !visible() || !surface.hasAttribute('data-docked')) throw new Error('Could not open the workspace shell.');
    const form = element('form');
    form.className = 'workspace-command-input workspace-command-password';
    const label = element('label', 'Password:');
    const field = element('input');
    field.id = 'workspace-password';
    field.type = 'password';
    field.autocomplete = 'off';
    label.htmlFor = field.id;
    form.append(label, field);
    const request = {
      tab,
      focus() { if (request === passwordPrompt) field.focus({ preventScroll: true }); },
      enable(enabled) {
        if (request !== passwordPrompt) return;
        field.readOnly = !enabled;
        if (enabled && field !== document.activeElement) request.focus();
      },
      close(restore = true) {
        if (request !== passwordPrompt) return;
        passwordPrompt = undefined;
        field.value = '';
        form.remove();
        surface.removeAttribute('data-authenticating');
        if (restore && tab === host()?.active() && visible()) input.focus({ preventScroll: true });
      },
      cancel() { cancel(); request.close(); },
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (field.readOnly) return;
      const password = field.value;
      field.value = '';
      request.enable(false);
      try { await submit(password); }
      catch (error) { request.enable(true); app.notice(error.message); }
    };
    passwordPrompt = request;
    surface.setAttribute('data-authenticating', '');
    surface.prepend(form);
    request.enable(false);
    request.focus();
    return request;
  }

  async function showFilesFromShell() {
    const workspace = host(), current = tab;
    await workspace.run('focus-files');
    if (tab !== current || workspace.active() !== current || !visible()) return;
    if (!transcripts.get(current.id)?.running) clearOutput(current);
    setInput('');
    const files = document.querySelector('#files');
    if (!files?.getClientRects().length || current.config.values.files_focus_pulse === 'false'
        || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    files.animate([
      { outline: '1px solid transparent', outlineOffset: '-1px' },
      { outline: '2px solid var(--purple)', outlineOffset: '-2px', offset: .22 },
      { outline: '2px solid transparent', outlineOffset: '-2px' },
    ], { duration: 450, easing: 'ease-out' });
  }

  function open(value = '/', live = false) {
    if (typeof value !== 'string') value = '/';
    const current = host()?.active();
    if (!current) return;
    if (visible() && tab === current && live === isLive()) {
      if (live) setLiveInput(value);
      else setInput(value);
      return;
    }
    if (tab) closeSurface({ restore: false });
    if (document.querySelector('dialog[open]')) return;
    hideLinks();
    tab = current;
    locationPromise = undefined;
    const docked = !app.terminalGlassVisible?.() && (live || !tab.file) && !tab.initialView
      && tab.focusView === 'document' && tab.document.getClientRects().length > 0;
    surface.toggleAttribute('data-docked', docked);
    surface.toggleAttribute('data-live', live);
    dialog.toggleAttribute('data-live', live);
    input.hidden = live;
    liveInput.hidden = !live;
    if (docked) {
      tab.document.setAttribute('data-welcome-dismissed', '');
      tab.document.querySelector(':scope > .welcome')?.setAttribute('inert', '');
      tab.document.append(surface);
    }
    else {
      const top = document.querySelector('#center-panels')?.getBoundingClientRect().top;
      dialog.style.setProperty('--command-top', `${Math.max(8, top || 62)}px`);
      dialog.append(surface);
      dialog.showModal();
    }
    if (live) setLiveInput(value);
    else setInput(value);
    mist();
  }

  function closeSurface({ restore = true } = {}) {
    if (!tab) return;
    const current = tab, live = isLive(), docked = surface.hasAttribute('data-docked');
    if (live) liveTab(current).draft = liveInput.value;
    tab = undefined;
    passwordPrompt?.cancel();
    aliasMode(false);
    cancel(palette);
    populate(livePalette, []);
    if (docked) {
      current.document.removeAttribute('data-welcome-dismissed');
      current.document.querySelector(':scope > .welcome')?.removeAttribute('inert');
    }
    if (dialog.open) dialog.close();
    else if (docked) {
      dialog.append(surface);
      if (restore && current === host()?.active()) {
        const target = live && (current.editor?.contentDOM || current.viewer?.root || current.document.querySelector('.reading-view'));
        (target || current.document).focus({ preventScroll: true });
      }
    }
  }

  function liveTab(current) {
    let job = liveTabs.get(current.id);
    if (!job) {
      job = { tabId: current.id, transcript: element('pre'), follow: true };
      liveTabs.set(current.id, job);
    }
    return job;
  }

  function setLiveInput(value) {
    const job = liveTab(tab);
    liveInput.value = value;
    liveInput.dataset.cursor = tab.config.values.workspace_shell_cursor || 'ibeam';
    aliasForm.hidden = true;
    populate(palette, []);
    populate(livePalette, []);
    setOutput(job.transcript.firstChild ? job : null);
    hint.textContent = '';
    liveInput.focus({ preventScroll: true });
  }

  async function submitLiveCommand() {
    const source = liveInput.value;
    const current = tab, job = liveTab(current), transcript = crypto.randomUUID();
    setLiveInput('');
    job.draft = '';
    liveCommands.set(transcript, job);
    try {
      await app.ensureTerminal(current);
      job.terminal = await call('terminal:run', current.id, source, undefined, undefined, transcript);
    } catch (error) {
      liveCommands.delete(transcript);
      if (current === tab && isLive() && visible()) hint.textContent = error.message;
    }
  }

  async function suggestLiveActions() {
    const source = liveInput.value, current = tab;
    const word = source.match(/^([ \t]*)([\w.-]+)$/);
    populate(livePalette, []);
    if (!word || !current) return;
    if (!liveNames.has(current)) liveNames.set(current, call('shell:prefix', current.id, 'commands').catch(() => []));
    const names = await liveNames.get(current);
    if (current !== tab || source !== liveInput.value || !isLive() || !visible()) return;
    const prefix = word[2];
    populate(livePalette, [...new Set(names)].filter(name => name !== prefix && name.startsWith(prefix)).slice(0, 8)
      .map(name => ({ label: name, source: word[1] + name + ' ' })));
  }

  async function chooseCommand(item) {
    const current = tab;
    if (!current || current !== host().active()) return closeSurface();
    if (item.shellDirectory) return setInput(item.shellDirectory);
    if (item.shell) return setInput(item.label + ' ');
    if (item.verb === 'stop') {
      const job = transcripts.get(current.id);
      if (job?.running) { setInput(job.source); stopCommand(); }
      return;
    }
    if (!item.path && item.verb === 'find') {
      input.value = '/find';
      input.focus();
      refresh({ submit: true });
      return;
    }
    if (!item.path && ['grep', 'cd', 'pipe'].includes(item.verb)) return setInput('/' + item.verb + ' ');
    if (item.verb === 'cd' || item.bookmark) {
      const entry = await call('path:stat', item.path);
      if (!entry.directory) throw new Error('Choose a directory.');
      const docked = surface.hasAttribute('data-docked');
      if (!docked) closeSurface();
      await app.navigate(item.path, current);
      if (item.bookmark && item.label !== '@') await host().setAnchor(current, current.cwd);
      if (docked && current === tab && visible()) setInput('');
      return;
    }
    closeSurface();
    if (item.tabId) return document.querySelector('#tabs [data-tab="' + CSS.escape(item.tabId) + '"]')?.click();
    if (item.verb === 'rc') return host().run('edit-config');
    if (item.verb === 'settings') return host().run('settings');
    if (item.action) return host().run(item.action);
    const directory = current.cwd;
    if (item.verb === 'name') return app.addName ? app.addName({ type: 'skill', directory }) : host().run('add-name');
    if (item.verb === 'place') return app.addName ? app.addName({ kind: 'place', type: 'none', directory }) : host().run('places');
    await host().openFile(item.path, current, { keepDirectory: true, edit: Boolean(item.line) });
    if (item.line && current.editor && current.file?.path === item.path) {
      const line = current.editor.state.doc.line(Math.min(item.line, current.editor.state.doc.lines));
      current.editor.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
    }
  }
  palette.choose = item => chooseCommand(item).catch(error => { if (visible()) hint.textContent = error.message; else app.notice(error.message); });

  function completeDirectory() {
    const current = tab, value = input.value.trimStart(), query = value.slice(1).trim();
    if ((!query && !palette.items.length) || query.endsWith('/') && !palette.picked) {
      if (value === 'c') input.value = 'c ';
      return refresh({ suggest: true });
    }
    const complete = item => {
      if (tab !== current || input.value.trimStart() !== value || !item?.completion) return;
      const name = item.completion;
      if (name === query && !query.endsWith('/')) {
        input.value = 'c ' + name + '/';
        refresh({ suggest: true });
      } else setInput('c ' + name);
    };
    const item = palette.items[palette.index];
    if (item?.prefixCommand === 'c') return complete(item);
    directories(query, current, 'c').then(([first]) => complete(first))
      .catch(error => { if (tab === current) hint.textContent = error.message; });
  }

  async function completeShellDirectory() {
    const current = tab, value = input.value;
    if (/^\s*cd$/.test(value)) return setInput(value + ' ');
    const word = shellDirectoryWord(value);
    if (!word || input.selectionStart !== value.length || input.selectionEnd !== value.length) return;
    if (word.home && word.path === '~') return setInput(word.head + '~/');
    const choice = palette.picked && palette.items[palette.index]?.shellDirectory;
    if (choice) return setInput(choice);
    cancel(palette);
    const generation = palette.generation;
    hint.textContent = 'Finding directories…';
    try {
      const rows = await directories(word.path, current, 'cd', word.home);
      if (tab !== current || !visible() || generation !== palette.generation || input.value !== value || document.activeElement !== input) return;
      if (rows.length === 1) return setInput(shellDirectorySource(word, rows[0].completion));
      let common = rows[0]?.completion || '';
      for (const { completion } of rows) {
        while (!completion.startsWith(common)) common = common.replace(/.$/su, '');
      }
      if (common.length > word.path.length) input.value = shellDirectorySource(word, common);
      if (rows.length) setOutput(null);
      palette.list.removeAttribute('data-output');
      palette.picked = false;
      populate(palette, rows.slice(0, 40).map(item => ({ ...item, shellDirectory: shellDirectorySource(word, item.completion) })));
      hint.textContent = rows.length ? '↑ ↓ choose · Tab completes · Enter runs' : 'No matching directories';
    } catch (error) {
      if (generation === palette.generation) hint.textContent = error.message;
    }
  }

  const isPage = key => key === 'PageUp' || key === 'PageDown';
  const pageDirection = key => key === 'PageUp' ? -1 : 1;
  function navigateKeys(event, surface) {
    if (!surface.items.length || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return false;
    if (isPage(event.key)) {
      const rows = [...surface.list.children], direction = pageDirection(event.key);
      const step = app.pageItem || host()?.pageItem;
      const index = step ? step(rows, surface.index, direction, surface.list.clientHeight)
        : Math.max(0, Math.min(rows.length - 1, surface.index + direction));
      select(surface, index);
      surface.picked = true;
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      select(surface, (surface.index + (event.key === 'ArrowDown' ? 1 : -1) + surface.items.length) % surface.items.length);
      surface.picked = true;
    } else if (event.key === 'Enter' || event.key === 'Tab' && !event.shiftKey) {
      const item = surface.items[surface.index];
      if (event.key === 'Tab' && surface === palette && item.bookmark) setInput(item.label);
      else if (event.key === 'Tab' && surface === palette && item.completion) setInput((item.prefixCommand || '/cd') + ' ' + item.completion);
      else surface.choose(item);
    } else return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  }

  function pageOutput(event) {
    if (event.altKey || event.metaKey || event.isComposing || event.ctrlKey && event.shiftKey) return false;
    const job = transcripts.get(tab?.id);
    if (!job || job.screen || output.hidden) return false;
    const key = event.ctrlKey ? `Control+${event.key.toLowerCase()}` : event.key;
    if (key === 'q') {
      job.dismissed = true;
      if (!job.running) transcripts.delete(tab.id);
      setOutput(null);
      job.transcript.replaceChildren();
      job.transcript.remove();
      hint.textContent = job.running ? job.shell && streaming ? 'Running · /stop' : 'Running…' : job.status;
      input.focus({ preventScroll: true });
    } else if (['Home', 'End', 'g', 'G'].includes(key)) {
      job.follow = key === 'End' || key === 'G' || key === 'g' && event.shiftKey;
      output.scrollTop = job.follow ? output.scrollHeight : 0;
    } else {
      const page = output.clientHeight;
      const line = Number.parseFloat(getComputedStyle(job.transcript).lineHeight) || 16;
      let distance;
      if (['PageDown', 'f', 'Control+f', ' '].includes(key)) distance = key === ' ' && event.shiftKey ? -.9 * page : .9 * page;
      else if (['PageUp', 'b', 'Control+b'].includes(key)) distance = -.9 * page;
      else if (['d', 'Control+d'].includes(key)) distance = .5 * page;
      else if (['u', 'Control+u'].includes(key)) distance = -.5 * page;
      else if (['ArrowDown', 'j', 'Control+e', 'Control+n'].includes(key)) distance = line;
      else if (['ArrowUp', 'k', 'Control+y', 'Control+p'].includes(key)) distance = -line;
      else return false;
      job.follow = false;
      output.scrollTop += distance;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  }

  function clearOutput(current, { shownOnly = false } = {}) {
    const job = transcripts.get(current?.id);
    const showing = current && tab === current && visible();
    if (shownOnly && !showing) return false;
    const searchOutput = showing && palette.list.hasAttribute('data-output') && palette.items.length > 0;
    const hadOutput = Boolean(job?.screen || job?.transcript.textContent || searchOutput);
    if (job) {
      if (job.screen && job.running) stopCommand(current);
      job.display?.dispose();
      job.display = null;
      job.transcript.replaceChildren();
      job.follow = false;
      if (job.screen || !job.running) transcripts.delete(current.id);
    }
    if (showing && hadOutput) {
      const refocus = output.contains(document.activeElement);
      input.value = '';
      refresh();
      if (refocus) input.focus({ preventScroll: true });
    }
    return hadOutput;
  }

  async function clearWorkspaceView(current) {
    const clear = app.clearWorkspaceView || host()?.clearWorkspaceView;
    if (!await clear?.(current)) return;
    clearOutput(current);
    if (tab === current) closeSurface({ restore: false });
    if (host()?.active() !== current) return;
    if (app.openFullShell) await app.openFullShell();
    else open('', desktop);
  }

  function liveKeys(event) {
    if (event.isComposing || event.altKey || event.metaKey) return;
    const job = liveTab(tab);
    if (event.ctrlKey && !event.shiftKey && event.key.toLowerCase() === 'c' && job.terminal
        && liveInput.selectionStart === liveInput.selectionEnd && window.getSelection()?.isCollapsed
        && [...liveCommands.values()].includes(job)) {
      window.yhwh.terminal('write', { id: job.terminal, data: '\x03' });
    } else if (event.ctrlKey && !event.shiftKey && event.key.toLowerCase() === 'l') {
      if (!job.transcript.firstChild) {
        const current = tab;
        void host().run('toggle-files').then(() => {
          if (tab === current && visible() && isLive()) liveInput.focus({ preventScroll: true });
        });
      } else {
        job.transcript.replaceChildren();
        setOutput(null);
      }
    } else if (event.ctrlKey || event.shiftKey) return;
    else if (event.key === 'Escape') closeSurface();
    else if (event.target === liveInput && event.key === 'Enter') void submitLiveCommand();
    else if (event.target === liveInput && navigateKeys(event, livePalette)) return;
    else if (event.target === liveInput && event.key === 'ArrowDown' && !liveInput.value && surface.hasAttribute('data-docked')) {
      const files = document.querySelector('#file-list');
      if (!files?.getClientRects().length) return;
      files.focus({ preventScroll: true });
      host().run('move-down');
    } else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function keys(event) {
    if (event.target.closest?.('#db-workspace')) return;
    if (passwordPrompt) {
      if (event.target.id === 'workspace-password' && event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopImmediatePropagation();
        passwordPrompt.cancel();
      }
      return;
    }
    if (tab && isLive() && (event.target === liveInput || output.contains(event.target))) return liveKeys(event);
    const job = transcripts.get(tab?.id);
    const interrupt = event.ctrlKey && !event.shiftKey && event.key.toLowerCase() === 'c'
      && window.getSelection()?.isCollapsed && (event.target !== input || input.selectionStart === input.selectionEnd);
    if (job?.running && job.shell && streaming && surface.contains(event.target) && !event.isComposing && !event.altKey && !event.metaKey
        && (interrupt || job.screen && event.key === 'Escape')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      stopCommand();
      return;
    }
    if (!event.isComposing && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey
        && event.key.toLowerCase() === 'l' && !event.target.closest?.('#files, #terminals')
        && (event.target === input || !event.target.closest?.('input, textarea, select, [contenteditable="true"]'))
        && !document.querySelector('dialog[open]:not(#workspace-commands), :popover-open, .highlight-mode-selected')) {
      const current = host()?.active(), files = document.querySelector('#files');
      const mode = (app.workspaceClearMode || host()?.workspaceClearMode)?.(current);
      if (mode === 'app') return;
      const clearView = mode === 'preview' || mode === 'confirm';
      const cleared = !clearView && !event.repeat && clearOutput(current, { shownOnly: true });
      const filesShown = files?.getClientRects().length > 0;
      const dockedShell = mode === 'shell' && current === tab && visible() && surface.hasAttribute('data-docked')
        && surface.getClientRects().length > 0;
      if (clearView || cleared || filesShown || dockedShell) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat || cleared) return;
        if (clearView) clearWorkspaceView(current).catch(error => app.notice(error.message));
        else {
          const refocus = dockedShell && event.target === input;
          const toggle = host().run(filesShown ? 'toggle-files' : 'focus-files');
          if (refocus) void toggle.then(() => {
            if (current === tab && host()?.active() === current && visible()) input.focus({ preventScroll: true });
          });
        }
        return;
      }
    }
    if (aliasForm.contains(event.target) && event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeSurface();
      return;
    }
    if (output.contains(event.target)) {
      if (pageOutput(event)) return;
      if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
      if (['Escape', 'Enter'].includes(event.key) || [...event.key].length === 1) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (['Escape', 'Enter'].includes(event.key)) input.select();
        else setInput(event.key);
      }
      return;
    }
    if (event.target === input) {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeSurface();
        return;
      }
      const submit = event.key === 'Enter' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.isComposing;
      if (submit && /^\s*\/pipe(?:\s|$)/.test(input.value)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return runPipeline(input.value);
      }
      if (!event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && !event.isComposing
          && event.key === 'Tab' && /^\s*cd?(?:[ \t]|$)/.test(input.value)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return /^\s*cd(?:[ \t]|$)/.test(input.value) ? completeShellDirectory() : completeDirectory();
      }
      if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && !event.isComposing
          && (!input.value.trim() || /^[\w.-]+$/.test(input.value.trimStart()) || /^\s*@/.test(input.value)) && !palette.items.length) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return refresh({ suggest: true });
      }
      if (submit && /^\s*@/.test(input.value) && !palette.items.length) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const current = tab, query = input.value.trim().slice(1).trim();
        if (!query && current.anchor) return palette.choose({ label: '@', path: current.anchor, bookmark: true });
        void placeChoices(current, query).then(([match]) => {
          if (current !== tab || input.value.trim().slice(1).trim() !== query) return;
          if (match) void palette.choose(match);
          else hint.textContent = 'No matching places';
        }).catch(error => { if (current === tab) hint.textContent = error.message; });
        return;
      }
      if (submit && !palette.picked && /^\s*\/(?:find(?:\s|$)|grep\s+\S)/i.test(input.value)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (palette.startPending) void palette.startPending();
        else if (!palette.request && (!palette.list.hasAttribute('data-output') || !palette.items.length)) refresh({ submit: true });
        return;
      }
      const directoryCommand = submit && /^\s*(c|\/cd)(?:\s|$)/.exec(input.value);
      if (directoryCommand) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const current = tab, value = input.value.trimStart(), prefixCommand = directoryCommand[1];
        const query = value.slice(prefixCommand.length).trim();
        if (!query) return setInput(prefixCommand + ' ');
        const item = palette.items[palette.index];
        if (item?.prefixCommand === prefixCommand) return palette.choose(item);
        void directories(query, current, prefixCommand).then(([match]) => {
          if (tab !== current || input.value.trimStart() !== value) return;
          if (match) void palette.choose({ ...match, verb: 'cd', prefixCommand });
          else hint.textContent = 'No matching directories';
        }).catch(error => { if (tab === current) hint.textContent = error.message; });
        return;
      }
      const bare = !/^[\s]*[@/]/.test(input.value);
      if (bare && submit) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (input.value.trim() === 'clear') {
          clearOutput(tab);
          return setInput('');
        }
        if (input.value.trim() === 'ls' && surface.hasAttribute('data-docked')) return showFilesFromShell();
        const selected = palette.items[palette.index];
        if (selected && !input.value.includes(' ') && input.value !== selected.label) setInput(selected.label + ' ');
        else {
          if (palette.picked && selected?.shellDirectory) input.value = selected.shellDirectory;
          runShell(input.value);
        }
        return;
      }
      if (isPage(event.key) && !palette.items.length && pageOutput(event)) return;
      return navigateKeys(event, palette);
    }
    if (!popup.hidden && linkContext?.editor.contentDOM.contains(event.target)) {
      if (navigateKeys(event, links)) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); hideLinks(); }
      else if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) hideLinks();
      return;
    }
    if ((event.key !== 'ArrowDown' && [...event.key].length !== 1) || event.ctrlKey || event.altKey || event.metaKey || event.isComposing
        || document.querySelector('dialog[open], :popover-open, .highlight-mode-selected')) return;
    const current = host()?.active();
    const target = event.target;
    const files = document.querySelector('#file-list');
    const emptyDocument = current?.mode === 'ls' && !current.file && !current.initialView && current.focusView === 'document';
    const welcome = emptyDocument && current.config.values.workspace_shell !== 'false' && current.document.getClientRects().length > 0
      && !target.closest?.('input, textarea, select, [contenteditable], #terminal-panel, #file-list, .workspace-command-surface');
    if (event.key === 'ArrowDown') {
      if (event.shiftKey || !welcome || !files?.getClientRects().length) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      files.focus({ preventScroll: true });
      host().run('move-down');
      return;
    }
    if (!welcome) return;
    if (event.key === ' ' && target.closest?.('button, a, summary, [role="button"]')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (desktop && app.openFullShell) app.openFullShell(event.key).catch(error => app.notice(error.message));
    else open(event.key, desktop);
  }

  input.addEventListener('input', refresh);
  liveInput.addEventListener('input', suggestLiveActions);
  dialog.addEventListener('click', event => { if (event.target === dialog) closeSurface(); });
  dialog.addEventListener('close', () => { if (!dialog.open && surface.parentElement === dialog) closeSurface(); });
  const outsideLinks = event => { if (!popup.hidden && !popup.contains(event.target)) hideLinks(); };
  window.addEventListener('keydown', keys, true);
  window.addEventListener('scroll', outsideLinks, true);
  window.addEventListener('resize', hideLinks);
  const clearLiveNames = () => liveNames.delete(host()?.active());
  window.addEventListener('yhwh:bin-change', clearLiveNames);
  const stops = [window.yhwh.on('terminal', receive), app.on('change', () => queueMicrotask(updateLinks)),
    app.on('mode', current => { if (tab === current) closeSurface({ restore: false }); }),
    app.on('before-welcome', current => {
      if (tab === current && surface.hasAttribute('data-docked')) closeSurface({ restore: false });
    }),
    app.on('workspace-shell-fullscreen', current => { if (tab === current) closeSurface({ restore: false }); }),
    ...['tab', 'focus', 'open', 'view', 'close'].map(name => app.on(name, () => {
      hideLinks();
      if (tab && (tab !== host()?.active() || !visible())) closeSurface({ restore: false });
      if (name === 'close') {
        const activeIds = new Set(host()?.tabs.map(tab => tab.id));
        for (const id of transcripts.keys()) if (!activeIds.has(id)) transcripts.delete(id);
        for (const id of liveTabs.keys()) if (!activeIds.has(id)) liveTabs.delete(id);
        for (const [id, job] of liveCommands) if (!activeIds.has(job.tabId)) liveCommands.delete(id);
      }
    })),
    app.on('shell-commands', current => {
      catalogs.delete(current);
      liveNames.delete(current);
      if (current === tab && !isLive() && visible() && /^(?:c\s|\/cd\s|@)/.test(input.value.trimStart())) {
        locationPromise = undefined;
        refresh();
      }
    }),
    app.on('navigate', state => {
      if (visible() && tab.id === state.id) {
        liveNames.delete(tab);
        if (!isLive()) { locationPromise = undefined; refresh(); }
      }
    }),
  ];
  if (host()) register();
  else window.addEventListener('yhwh:ready', register, { once: true });
  return () => {
    closeSurface({ restore: false });
    for (const [tabId, job] of transcripts) {
      job.display?.dispose();
      job.display = null;
      if (!job.running || !job.shell) continue;
      if (preview) preview.stop(job.id);
      else if (app.workspaceCommandStreams) call('terminal:close', tabId, job.id).catch(() => {});
    }
    hideLinks();
    for (const stop of stops) stop();
    if (workspaceShell && host()?.commands.get('workspace-shell') === workspaceShell) {
      if (originalWorkspaceShell) host().commands.set('workspace-shell', originalWorkspaceShell);
      else host().commands.delete('workspace-shell');
    }
    if (host()?.commands.get('slash-commands') === command && original) host().commands.set('slash-commands', original);
    if (host()?.nameWorkspaceAction === nameWorkspaceAction) {
      if (originalNameAction) host().nameWorkspaceAction = originalNameAction;
      else delete host().nameWorkspaceAction;
    }
    if (host()?.requestWorkspacePassword === requestWorkspacePassword) delete host().requestWorkspacePassword;
    if (desktop) delete host()?.workspaceShellInput;
    window.removeEventListener('yhwh:ready', register);
    window.removeEventListener('keydown', keys, true);
    window.removeEventListener('scroll', outsideLinks, true);
    window.removeEventListener('resize', hideLinks);
    window.removeEventListener('yhwh:bin-change', clearLiveNames);
    dialog.remove();
    popup.remove();
    removeCSS();
  };
}
