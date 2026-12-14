import { createInitial, quote, asText, normalizeGesture, matchGesture, defaultRC, nameOK, gestureId } from '../../lib/initial.mjs';
import './initial.css';
import { fileIcons } from './file-icons.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const locations = { Initials: '~/.initialrc', Words: '~/bin', Atomics: '/bin', Builtins: '/usr/bin' };

export function installInitial(app, options) {
  const { mobile, platform, call, promptPath, displayPath, changeWorld } = options;
  let dialog, liveTimer, dialogRevision = 0;
  const button = (label, action, primary = false) => `<button type="button" data-initial="${action}"${primary ? ' class="primary"' : ''}>${label}</button>`;
  const buttons = items => items.map(([label, action]) => button(label, action)).join('');
  const guarded = fn => async (...args) => {
    try { return await fn(...args); }
    catch (error) { showError(error); }
  };
  function showError(error) {
    const target = dialog?.open && dialog.querySelector('[data-error]');
    if (target) target.textContent = error.message;
    else app.notice(error.message);
  }
  function modal(title, html, { back, drawing = false, command = false } = {}) {
    dialogRevision++;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'initial-dialog';
      dialog.setAttribute('aria-labelledby', 'initial-title');
      document.body.append(dialog);
    }
    dialog.classList.remove('initial-gesture-dialog');
    dialog.classList.toggle('initial-drawing', drawing);
    dialog.classList.toggle('initial-command-dialog', command);
    dialog.innerHTML = `<header>
      ${back ? '<button type="button" data-initial="back" aria-label="Back">←</button>' : ''}
      <h2 id="initial-title" tabindex="-1" autofocus>${escape(title)}</h2>
      <button type="button" data-close aria-label="Close">×</button>
    </header>${html}<p role="alert" data-error></p>`;
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    if (back) bind({ back });
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('h2').focus();
    dialog.scrollTop = 0;
  }
  function bind(actions) {
    for (const element of dialog.querySelectorAll('[data-initial]')) {
      const action = actions[element.dataset.initial];
      if (action) element.onclick = guarded(action);
    }
  }

  const root = () => {
    const tab = app.active();
    const directory = tab?.worldRoot || tab?.systemRoot;
    return directory === '/' ? null : directory;
  };
  const prefix = action => call('shell:prefix', app.active().id, action);
  const host = {
    get home() { return options.home; },
    ...(mobile ? { shellHome: '/' } : {}),
    cwd: () => app.active().cwd, root,
    read: path => call('file:read', path), save: (...args) => call('file:save', ...args),
    stat: path => call('path:stat', path), create: (...args) => call('file:create', ...args),
    createName: request => launchFull(() => app.createName(request)),
    list: path => call('directory:list', app.active().id, path),
    ...(mobile ? { listWords: () => prefix('words') } : {}),
    copy: (...args) => call('file:copy', ...args), move: (...args) => call('file:move', ...args), trash: path => call('file:trash', path),
    navigate: async path => {
      await app.navigate(path);
      if (mobile) await app.run('focus-files');
    },
    open: path => app.openFile(path), view: showView,
    displayMode: async mode => {
      const tab = app.active(), view = tab.initialView;
      if (view && !tab.showFiles && (view.value.kind === 'live' || view.value.entries)) {
        view.grid = mode === 'icons';
        await renderView(tab);
        return;
      }
      await app.run(mode === 'icons' ? 'files-view-icons' : 'files-view-list');
      if (mobile) await app.run('focus-files');
    },
    anchor: path => path === undefined ? call('@-get', app.active().id) : app.setAnchor(app.active(), path),
    reloadShell: () => {
      if (mobile) throw new Error('Sourcing a shell profile requires a Unix host.');
      return runShell('cwat --reload');
    },
    builtins: () => [...app.commands.values()].filter(item => !['initial', 'ted', 'initial-command', 'initial-draw', 'initial-new', 'initial-rc', 'logos', 'narrative', 'pause-walk'].includes(item.id)),
    chroot: async path => {
      const tab = app.active();
      await folderRoot(tab, path);
      return tab.cwd;
    },
  };
  const library = createInitial(host);
  library.reload().catch(error => app.notice(error.message));

  const userAction = item => item.kind === 'Words' || item.kind === 'Initials';
  const actionName = item => {
    const mark = gestureId.exec(item.name);
    return mark ? item.names?.[0] || `𐤔 ${mark[1]}` : item.name;
  };
  const coreNames = ['ls', 'find', 'cd', 'pwd', 'mkdir', 'touch', 'cp', 'mv', 'trash', 'cat', 'grep', 'sort', 'head', 'icon', 'list'];
  function actionItems() {
    const catalog = library.catalog();
    const items = catalog.filter(userAction).concat(catalog.filter(item => item.kind === 'Atomics' && coreNames.includes(item.name)));
    const names = new Set();
    return items.filter(item => {
      if (names.has(item.name)) return false;
      names.add(item.name);
      return true;
    });
  }

  async function openBin() {
    await library.reload();
    const items = actionItems();
    modal('bin', `<div class="shell-action-list">${items.map((item, index) => `<div>
      <button type="button" data-run-action="${index}"><code>${escape(actionName(item))}</code></button>
      ${userAction(item) ? `<button type="button" data-edit-action="${index}" aria-label="Edit ${escape(actionName(item))}">Edit</button>` : ''}
      </div>`).join('')}</div>`);
    for (const control of dialog.querySelectorAll('[data-run-action]')) {
      const item = items[Number(control.dataset.runAction)];
      control.onclick = guarded(() => userAction(item)
        ? execute(commandToken(item), openBin)
        : openCommand({ source: commandToken(item) + ' ' }));
    }
    for (const control of dialog.querySelectorAll('[data-edit-action]')) {
      control.onclick = guarded(() => editAction(items[Number(control.dataset.editAction)]));
    }
  }

  async function editAction(item) {
    await library.reload();
    const linked = item?.kind === 'Initials' && item.script === '~/bin/' + item.name;
    const word = (linked || item?.kind === 'Words') && await library.readWord(item.name);
    if (word && typeof word.content !== 'string') throw new Error('Actions are text files.');
    const gestureOnly = gestureId.test(item?.name || '');
    const state = {
      name: gestureOnly ? '' : item?.name || '',
      aliases: (item?.names || []).filter(name => name !== item.name).join(' '),
      script: word?.content ?? item?.script ?? '',
      gesture: item?.gesture,
    };
    const showEditor = () => {
      modal('#!', `<form class="shell-action-editor">
        ${gestureOnly ? '' : `<label>Name<input name="name" value="${escape(state.name)}" ${item ? 'readonly' : ''} autocapitalize="off" autocomplete="off" spellcheck="false"></label>`}
        <label>Short aliases<input name="aliases" value="${escape(state.aliases)}" autocapitalize="off" autocomplete="off" spellcheck="false"></label>
        <label>Commands<textarea name="script" required rows="6" autocapitalize="off" spellcheck="false">${escape(state.script)}</textarea></label>
        <div class="initial-tools">${mobile ? button(state.gesture ? 'Redraw 𐤔' : 'Draw 𐤔', 'gesture') : ''}
          ${state.gesture ? button('Clear gesture', 'clear-gesture') : ''}
          <button class="primary">Save</button>
        </div>
      </form>`, { back: openBin });
      const form = dialog.querySelector('form');
      const update = () => {
        state.name = form.elements.name?.value.trim() || '';
        state.aliases = form.elements.aliases.value.trim();
        state.script = form.elements.script.value;
      };
      bind({
        gesture: () => {
          update();
          return drawGlass(points => { state.gesture = points; showEditor(); }, showEditor);
        },
        'clear-gesture': () => { update(); state.gesture = undefined; showEditor(); },
      });
      form.onsubmit = guarded(async event => {
        event.preventDefault();
        update();
        const { script, gesture } = state;
        const catalog = library.catalog().filter(userAction);
        let name = item?.name || state.name;
        if (!name) {
          if (!gesture) throw new Error('Give the action a name or draw 𐤔.');
          let number = 1;
          while (catalog.some(entry => entry.name === `.gesture-${number}`)) number++;
          name = `.gesture-${number}`;
        }
        const names = [...new Set(state.aliases.split(/\s+/).filter(alias => alias && alias !== name))];
        if (!item && state.name && (!nameOK(name) || !/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*$/u.test(name))) throw new Error('Use letters, numbers, or hyphens in the action name.');
        if (!names.every(value => nameOK(value) && !gestureId.test(value))) throw new Error('Separate aliases with spaces.');
        if (gestureOnly && !gesture && !names.length) throw new Error('Give the action an alias or draw 𐤔.');
        if (!script.trim()) throw new Error('Add a command.');
        const used = new Set([name, ...names]);
        const conflict = catalog.filter(entry => entry.name !== item?.name)
          .flatMap(entry => [entry.name, ...(entry.names || [])]).find(value => used.has(value));
        if (conflict) throw new Error(`The name ${conflict} is already in bin.`);
        const save = form.querySelector('button.primary');
        if (save.disabled) return;
        save.disabled = true;
        try {
          if (item?.kind === 'Initials' && !linked) {
            await library.saveAlias({ name, script, gesture, names }, name);
          } else {
            await library.saveWord(name, script, word?.modified);
            if (gesture || names.length) await library.saveAlias({ name, script: '~/bin/' + name, gesture, names }, linked ? name : undefined);
            else if (linked) await library.removeAlias(name);
          }
          await openBin();
        } finally { save.disabled = false; }
      });
    };
    showEditor();
  }

  function commandToken(item) {
    const first = library.catalog().find(entry => entry.name === item.name || entry.names?.includes(item.name));
    const name = !first || first.kind === item.kind || item.kind === 'Initials' ? item.name : locations[item.kind] + '/' + item.name;
    return /^[\p{L}\p{N}_.\/~\-]+$/u.test(name) ? name : quote(name);
  }
  async function execute(source, back) {
    if (!source.trim()) return;
    const startingTab = app.active(), startDirectory = startingTab.cwd;
    if (dialog?.open) dialog.close();
    const revision = dialogRevision;
    let result;
    try {
      result = await library.run(source);
      await app.refresh();
    } catch (error) {
      if (revision !== dialogRevision || app.active() !== startingTab) { app.notice(error.message); return; }
      await back();
      throw error;
    }
    if (revision !== dialogRevision || app.active() !== startingTab) return;
    if (result.kind === 'text' && result.text) {
      const directory = app.active()?.cwd;
      if (directory === startDirectory || result.text !== directory) openCommand({ output: result.text });
    } else if (result.kind === 'entries') {
      await showView({ ...result, kind: 'snapshot', root: root() });
    }
  }

  function commandForm(source = '') {
    return `<form class="initial-command-line">
      <span aria-hidden="true">$</span>
      <input data-quick-input aria-label="Command" placeholder="sh" value="${escape(source)}"
        autocapitalize="off" autocomplete="off" spellcheck="false" enterkeyhint="go" required>
      <button class="primary">Run</button>
    </form>
    <div class="shell-command-completions" aria-label="Command suggestions"></div>`;
  }

  function bindCommand(container, ready, runCommand, report = showError) {
    const form = container.querySelector('form');
    const input = form.querySelector('input'), submit = form.querySelector('button');
    const suggestions = container.querySelector('.shell-command-completions');
    const complete = name => { input.value = name + ' '; suggestions.replaceChildren(); input.focus(); };
    input.oninput = () => {
      const prefix = input.value.toLocaleLowerCase();
      suggestions.replaceChildren();
      if (!prefix || /\s/.test(prefix)) return;
      const names = new Set(actionItems().flatMap(item => [item.name, ...(item.names || [])]).filter(name => !gestureId.test(name)));
      for (const name of [...names].filter(name => name.toLocaleLowerCase().startsWith(prefix) && name !== input.value).slice(0, 6)) {
        appendAction(suggestions, name, () => complete(name));
      }
    };
    input.onkeydown = event => {
      if (event.key !== 'Tab' || !suggestions.firstChild) return;
      event.preventDefault();
      complete(suggestions.firstChild.textContent);
    };
    form.onsubmit = async event => {
      event.preventDefault();
      const command = input.value.trim();
      if (!command || submit.disabled) return;
      submit.disabled = true;
      try {
        await library.reload();
        if (!form.isConnected || !ready()) return;
        if (command === '#!') await editAction();
        else await runCommand(command, input);
      } catch (error) { report(error); }
      finally { submit.disabled = false; }
    };
    library.reload().then(() => { if (form.isConnected) input.oninput(); }).catch(report);
    return input;
  }

  function openCommand({ source = '', output = '' } = {}) {
    clearTrace();
    modal('sh', commandForm(source) + (output
      ? `<pre class="initial-output" aria-label="Command output" role="status">${escape(output)}</pre>` : ''), { command: true });
    const input = bindCommand(dialog, () => dialog.open,
      (command, field) => execute(command, () => openCommand({ source: field.value })));
    if (!output || !mobile) input.focus();
  }

  function mountShell(tab) {
    const container = tab.terminalElement;
    if (container.firstChild) return;
    container.classList.add('initial-shell-pane');
    container.innerHTML = `<header class="pane-header"><span>sh</span><div>
      <button type="button" data-command="terminal-expand" aria-label="Maximize sh">⛶</button>
      <button type="button" data-command="terminal-collapse" aria-label="Reduce sh pane">−</button>
    </div></header>${commandForm()}<pre class="initial-output" aria-label="Command output" role="status" hidden></pre>`;
    const output = container.querySelector('.initial-output');
    bindCommand(container, () => app.active() === tab && tab.showTerminal, async (command, input) => {
      const result = await library.run(command);
      if (!app.tabs.includes(tab)) return;
      await app.refresh(tab);
      output.textContent = asText(result);
      output.hidden = !output.textContent;
      if (input.value.trim() === command) { input.value = ''; input.oninput(); }
    }, error => {
      output.textContent = error.message;
      output.hidden = false;
    });
  }

  async function runShell(source) {
    if (!source.trim()) throw new Error('Enter a command to run in the tab shell.');
    return launchFull(async () => {
      const tab = app.active();
      await app.run('tty');
      await call('terminal:run', tab.id, source);
    });
  }
  async function openPrefix(action, directory = true) {
    const path = await prefix(action), boundary = root();
    return launchFull(async () => {
      const outside = boundary && path !== boundary && !path.startsWith(boundary.replace(/\/$/, '') + '/');
      const tab = outside ? await app.newTab() : app.active();
      if (directory) await app.navigate(path, tab);
      else await app.openFile(path, tab, { edit: true });
    });
  }
  async function showPrefix() {
    const { prefix: installation, dirs, profile } = await prefix('layout');
    const pathLabel = filename => escape(displayPath(filename));
    modal(mobile ? 'Shell directories' : 'PREFIX', `<dl>
      ${installation ? `<dt>PREFIX</dt><dd>${pathLabel(installation)}</dd>` : ''}
      <dt>bin</dt><dd>${pathLabel(dirs.bin)}</dd><dt>lib</dt><dd>${pathLabel(dirs.lib)}</dd><dt>etc</dt><dd>${pathLabel(dirs.etc)}</dd>
      <dt>etc/profile</dt><dd>${pathLabel(profile)}</dd></dl>
      <div class="initial-tools">${buttons([['bin', 'bin'], ['lib', 'lib'], ['etc', 'etc'], ['etc/profile', 'profile'],
        ...(!mobile ? [['Manage ~/.rc', 'bshrc']] : [])])}</div>
      `);
    bind({ bin: () => openPrefix('bin'), lib: () => openPrefix('lib'), etc: () => openPrefix('etc'),
      profile: () => openPrefix('profile', false), bshrc: showBshrc });
  }
  async function showBshrc() {
    const [{ installed, exists }, installation] = await Promise.all([prefix('bshrc-status'), prefix('installation')]);
    modal('Shell & installation', `<dl><dt>PREFIX · ${escape(installation.source)}</dt><dd>${escape(displayPath(installation.prefix))}</dd>
      ${Object.entries(installation.dirs).map(([name, directory]) => `<dt>${name === 'man' ? 'Man pages' : name}</dt><dd>${escape(displayPath(directory))}</dd>`).join('')}
      <dt>App log</dt><dd>${escape(displayPath(installation.log))}</dd></dl>
      <p>Set <code>PREFIX</code> in Terminal settings for new launches. <code>make install</code> copies files here. <code>make develop</code> links to the checkout.</p>
      <p>${installed ? 'YHWH shell setup is installed.' : 'Set up ~/.rc as a link to ~/.global/etc/rc.'}</p>
      <div class="initial-tools">${button(installed ? 'Refresh shell setup' : 'Install shell setup', 'setup', true)}${buttons([
        [exists ? 'Edit ~/.rc' : 'Create and edit ~/.rc', 'edit'],
        ['Connect shell startup', 'connect'], ['Keyboard bindings', 'keys'],
        ...(installation.logExists ? [['Open app log', 'log']] : []),
        ...(installed ? [['Load in this shell', 'load']] : []),
      ])}</div><p>Source <code>. "$HOME/.rc"</code> in Bash or Zsh to load your setup. Connect shell startup adds this line for you.</p>`, { back: showPrefix });
    bind({ setup: async () => { await prefix('bshrc-install'); await showBshrc(); },
      edit: () => openPrefix('home-rc', false), keys: () => launchFull(() => app.run('hotkeys')),
      log: () => openPrefix('install-log', false),
      load: () => runShell('. "$HOME/.rc"'),
      connect: async () => {
        const { errors, files } = await prefix('install-path');
        if (errors.length) throw new Error(errors.join('\n'));
        await showBshrc();
        app.notice(`Connected ${files.map(displayPath).join(', ')}.`);
      },
    });
  }
  function launchFull(action) {
    if (dialog?.open) dialog.close();
    return action();
  }
  function appendAction(panel, label, run) {
    const control = document.createElement('button');
    control.type = 'button'; control.textContent = label; control.onclick = guarded(run);
    panel.append(control);
  }

  async function openRC() {
    if (dialog?.open) dialog.close();
    try { await host.stat(library.rcPath); }
    catch (error) {
      if (!/ENOENT|not found|does not exist/i.test(error.message)) throw error;
      await host.create(library.rcPath, false);
      const file = await host.read(library.rcPath);
      await host.save(library.rcPath, defaultRC, file.modified);
    }
    await app.openFile(library.rcPath, await app.newTab(host.shellHome || host.home));
  }
  function dotSettings() {
    modal('Gesture dot', `
      <label>Position<select data-position><option value="center">Center</option><option value="left">Left</option><option value="right">Right</option></select></label>
      <label>Visibility<input type="range" min="0.25" max="1" step="0.05" data-opacity value="${dotOpacity}"></label>
      ${button('Save', 'save', true)}`, { back: openBin });
    dialog.querySelector('[data-position]').value = dot.dataset.position || 'center';
    bind({ save: () => {
      const settings = { position: dialog.querySelector('[data-position]').value, opacity: dialog.querySelector('[data-opacity]').value };
      localStorage.setItem('yhwh:initial:dot', JSON.stringify(settings));
      applyDot(settings);
      dialog.close();
    } });
  }

  async function folderRoot(tab, path) {
    await changeWorld(tab, path);
    await app.navigate(tab.cwd, tab);
  }

  async function showView(value) {
    if (dialog?.open) dialog.close();
    const tab = await app.newTab(value.path || app.active().cwd);
    if (value.root) await folderRoot(tab, value.root);
    if (value.path) await app.navigate(value.path, tab);
    if (value.stream) value = { ...value, entries: [] };
    tab.initialView = { value, query: '', grid: value.layout !== 'list', selecting: false };
    tab.customTitle = value.kind === 'live' ? 'Files · ' + (value.path.split('/').at(-1) || '/') : 'Command output';
    await renderView(tab);
    if (mobile && tab.showFiles) await app.run('toggle-files');
    await app.run('focus-document');
    if (value.stream) renderStream(tab, value).catch(showError);
  }

  async function renderStream(tab, value) {
    let frame;
    for await (const entry of value.stream) {
      if (!app.tabs.includes(tab) || tab.initialView?.value !== value) break;
      value.entries.push(entry);
      frame ??= requestAnimationFrame(() => {
        frame = undefined;
        renderView(tab).catch(showError);
      });
    }
    if (frame !== undefined) cancelAnimationFrame(frame);
    await renderView(tab);
  }

  async function renderView(tab) {
    const state = tab.initialView;
    if (!state) return;
    const { value } = state;
    const live = value.kind === 'live';
    const cwd = tab.cwd;
    const entries = live ? await call('directory:list', tab.id, cwd) : value.entries;
    if (tab.initialView !== state || tab.cwd !== cwd || !app.tabs.includes(tab)) return;
    const boundary = tab.worldRoot;
    const key = JSON.stringify([cwd, boundary, entries, state.grid, state.selecting, [...tab.selected]]);
    if (key === state.rendered) return;
    state.rendered = key;

    const target = tab.document;
    const searchFocused = document.activeElement === target.querySelector('[data-view-search]');
    const directory = boundary ? cwd.slice(boundary.length) || '/' : cwd;
    target.innerHTML = `<section class="initial-file-view">
      <header><div><h2>${escape(live ? cwd.split('/').at(-1) || '/' : 'Command output')}</h2>
        <p${live ? ` title="${escape(displayPath(directory, tab))}"` : ''}>${live ? 'Live folder · ' + escape(promptPath(directory, tab)) : entries ? 'Fixed list · ' + entries.length + ' items' : 'Text output'}</p>
      </div>${live ? button('Add name', 'new', true) : ''}</header>
      ${entries ? `
        <div class="initial-tools initial-file-toolbar">
          ${live && cwd !== (boundary || (mobile ? '/' : host.home)) ? button(fileIcons.parent + ' Up', 'parent') : ''}
          ${button(state.grid ? fileIcons.list + ' List' : fileIcons.grid + ' Icons', 'layout')}
          ${button(state.selecting ? 'Done' : 'Select', 'select')}
          ${live ? button(fileIcons.refresh + ' Refresh', 'refresh') : ''}
          ${boundary ? button('Leave /', 'leave-root') : ''}
        </div>
        <input type="search" data-view-search aria-label="Filter files" placeholder="Filter files" value="${escape(state.query)}">
        ${state.selecting ? `<div class="initial-tools initial-file-actions">${buttons([['Copy', 'copy'], ['Cut', 'cut'], ['Paste', 'paste'], ['Rename', 'rename'], ['Trash', 'trash']])}<span role="status"></span></div>` : ''}
        <div class="initial-file-grid ${state.grid ? '' : 'as-list'} ${state.selecting ? 'is-selecting' : ''}">${entries.map((entry, i) => `<article>
          ${state.selecting ? `<input type="checkbox" aria-label="Select ${escape(entry.name)}" data-select="${i}" ${tab.selected.has(entry.path) ? 'checked' : ''}>` : ''}
          <button type="button" data-open="${i}">${entry.directory ? fileIcons.folder : fileIcons.file}<span>${escape(entry.name)}</span><small>${entry.directory ? 'Folder' : `${entry.size || 0} bytes`}</small></button>
        </article>`).join('')}
        <p class="initial-empty" data-empty>${entries.length ? 'No matching files.' : live ? 'An empty place. Make something.' : 'No files in this output.'}</p></div>`
        : `<pre class="initial-output">${escape(asText(value))}</pre>`}
    </section>`;

    const control = action => target.querySelector(`[data-initial="${action}"]`);
    const act = (action, fn) => { if (control(action)) control(action).onclick = guarded(fn); };
    if (entries) {
      const search = target.querySelector('[data-view-search]');
      const rows = [...target.querySelectorAll('.initial-file-grid article')];
      function filter() {
        state.query = search.value;
        const query = state.query.trim().toLocaleLowerCase();
        for (const [index, row] of rows.entries()) row.hidden = !entries[index].name.toLocaleLowerCase().includes(query);
        target.querySelector('[data-empty]').hidden = rows.some(row => !row.hidden);
      }
      search.oninput = filter;
      filter();
      if (searchFocused) search.focus();

      function updateSelection() {
        const count = tab.selected.size;
        target.querySelector('.initial-file-actions span').textContent = count + ' selected';
        for (const action of ['copy', 'cut', 'trash']) control(action).disabled = count === 0;
        control('rename').disabled = count !== 1;
      }
      for (const [index, row] of rows.entries()) {
        const entry = entries[index];
        const checkbox = row.querySelector('[data-select]');
        if (checkbox) checkbox.onchange = () => {
          if (checkbox.checked) tab.selected.add(entry.path);
          else tab.selected.delete(entry.path);
          updateSelection();
        };
        row.querySelector('[data-open]').onclick = guarded(async () => {
          if (checkbox) return checkbox.click();
          if (!entry.directory) return app.openFile(entry.path, tab);
          if (!live) return showView({ kind: 'live', path: entry.path, root: boundary });
          await app.navigate(entry.path, tab);
          await renderView(tab);
        });
      }
      if (state.selecting) updateSelection();
      for (const action of ['copy', 'cut', 'paste', 'rename', 'trash']) act(action, async () => {
        await app.run('files-' + action);
        await renderView(tab);
      });
      act('select', async () => {
        state.selecting = !state.selecting;
        if (!state.selecting) tab.selected.clear();
        await renderView(tab);
        control('select')?.focus();
      });
      act('layout', () => { state.grid = !state.grid; return renderView(tab); });
    }
    act('parent', async () => { await app.navigate(cwd.slice(0, cwd.lastIndexOf('/')) || '/', tab); await renderView(tab); });
    act('leave-root', async () => { await host.chroot(null); await renderView(tab); });
    act('refresh', () => renderView(tab));
    act('new', () => app.run('add-name'));
  }

  function scheduleView() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      const tab = app.active();
      if (tab?.initialView?.value.kind === 'live') renderView(tab).catch(showError);
    }, 150);
  }
  for (const event of ['focus', 'navigate', 'save', 'refresh']) app.on(event, scheduleView);
  window.yhwh.on('directory-changed', scheduleView);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleView(); });

  const dot = document.createElement('button');
  dot.id = 'initial-dot';
  dot.type = 'button';
  dot.title = 'Draw a gesture';
  dot.setAttribute('aria-label', 'Draw a gesture from the center');
  document.body.append(dot);

  let dotOpacity;
  function applyDot(settings = {}) {
    dot.dataset.position = ['center', 'left', 'right'].includes(settings.position) ? settings.position : 'center';
    dotOpacity = Math.max(0.25, Math.min(1, Number(settings.opacity) || 0.33));
    dot.style.setProperty('--initial-dot-opacity', dotOpacity);
  }
  try { applyDot(JSON.parse(localStorage.getItem('yhwh:initial:dot') || '{}')); }
  catch { applyDot(); }
  const trace = document.createElement('canvas');
  trace.id = 'initial-trace'; trace.hidden = true; trace.setAttribute('aria-hidden', 'true');
  const gestureResult = document.createElement('div');
  gestureResult.id = 'initial-gesture-result'; gestureResult.hidden = true; gestureResult.setAttribute('role', 'status');
  document.body.append(trace, gestureResult);
  let stroke, drew = false;
  const clearTrace = () => { trace.hidden = true; gestureResult.hidden = true; gestureResult.replaceChildren(); };
  dot.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    clearTrace(); drew = false;
    stroke = { pointer: event.pointerId, points: [[event.clientX, event.clientY]] };
    dot.setPointerCapture(event.pointerId);
    dot.classList.add('pressing');
  };
  dot.onpointermove = event => {
    if (!stroke || stroke.pointer !== event.pointerId) return;
    const point = [event.clientX, event.clientY], first = stroke.points[0];
    if (!drew && Math.hypot(point[0] - first[0], point[1] - first[1]) < 8) return;
    const context = trace.getContext('2d');
    if (!drew) {
      drew = true; trace.hidden = false;
      const dpr = window.devicePixelRatio || 1;
      trace.width = trace.clientWidth * dpr; trace.height = trace.clientHeight * dpr;
      context.scale(dpr, dpr); context.strokeStyle = getComputedStyle(dot).getPropertyValue('--purple');
      context.lineWidth = 4; context.lineCap = 'round'; context.lineJoin = 'round';
    }
    context.beginPath(); context.moveTo(...stroke.points.at(-1)); context.lineTo(...point); context.stroke();
    stroke.points.push(point);
  };
  dot.onpointerup = guarded(async event => {
    if (!stroke || stroke.pointer !== event.pointerId) return;
    const { points } = stroke; stroke = null;
    const end = [event.clientX, event.clientY];
    if (end.some((value, index) => value !== points.at(-1)[index])) points.push(end);
    dot.classList.remove('pressing');
    if (!drew && Math.hypot(end[0] - points[0][0], end[1] - points[0][1]) < 16) return drawGlass();
    gestureResult.hidden = false;
    const label = document.createElement('span');
    gestureResult.append(label);
    appendAction(gestureResult, 'Dismiss', clearTrace);
    try {
      const match = await gestureMatch(points);
      if (!label.isConnected) return;
      if (match.message) { label.textContent = match.message; return; }
      clearTrace();
      await runGesture(match.source);
    } catch (error) { label.textContent = error.message; return; }
  });
  dot.onpointercancel = dot.onlostpointercapture = event => {
    if (stroke?.pointer !== event.pointerId) return;
    stroke = null;
    dot.classList.remove('pressing');
    clearTrace();
  };
  dot.onclick = guarded(event => { if (event.detail === 0) drawGlass(); });
  document.addEventListener('pointerdown', event => { if (!event.target.closest('#initial-dot, #initial-gesture-result')) clearTrace(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') clearTrace(); });

  async function gestureMatch(points) {
    await library.reload();
    const match = matchGesture(points, library.catalog().filter(item => item.kind === 'Initials'));
    if (!match) return { message: 'No matching gesture' };
    if (match.ambiguous) return { message: 'Two matches. Draw again.' };
    return { source: quote(match.alias.name) };
  }

  function runGesture(source) {
    return execute(source, () => openCommand({ source }));
  }

  function drawGlass(done, back) {
    clearTrace();
    modal('𐤔', `<canvas aria-label="Gesture sketch pad"></canvas><p data-match role="status"></p>
      ${done ? `<div class="initial-tools">${button('Use gesture', 'use', true)}${button('Clear', 'clear')}</div>` : ''}`, { back, drawing: true });
    dialog.classList.add('initial-gesture-dialog');
    const canvas = dialog.querySelector('canvas');
    const context = canvas.getContext('2d');
    const status = dialog.querySelector('[data-match]');
    const use = dialog.querySelector('[data-initial="use"]');
    let points = [], pointer, mark;
    function clear() {
      points = [];
      mark = undefined;
      context.clearRect(0, 0, canvas.width, canvas.height);
      status.textContent = '';
      if (use) use.disabled = true;
    }
    function point(event) {
      const rect = canvas.getBoundingClientRect();
      return [event.clientX - rect.left, event.clientY - rect.top];
    }
    canvas.onpointerdown = event => {
      if (!event.isPrimary || event.button !== 0) return;
      clear();
      const { width, height } = canvas.getBoundingClientRect();
      const scale = window.devicePixelRatio || 1;
      canvas.width = width * scale;
      canvas.height = height * scale;
      context.scale(scale, scale);
      context.strokeStyle = getComputedStyle(canvas).color;
      context.lineWidth = 5;
      context.lineCap = context.lineJoin = 'round';
      pointer = event.pointerId;
      canvas.setPointerCapture(pointer);
      points = [point(event)];
    };
    canvas.onpointermove = event => {
      if (event.pointerId !== pointer) return;
      const next = point(event);
      context.beginPath();
      context.moveTo(...points.at(-1));
      context.lineTo(...next);
      context.stroke();
      points.push(next);
    };
    canvas.onpointerup = guarded(async event => {
      if (event.pointerId !== pointer) return;
      pointer = undefined;
      const end = point(event);
      if (end.some((value, index) => value !== points.at(-1)[index])) points.push(end);
      const drawn = points;
      try { mark = normalizeGesture(drawn); }
      catch (error) { status.textContent = error.message; return; }
      if (done) {
        use.disabled = false;
        return;
      }
      const match = await gestureMatch(drawn);
      if (points !== drawn || !canvas.isConnected || !dialog.open) return;
      if (match.source) await runGesture(match.source);
      else status.textContent = match.message;
    });
    canvas.onpointercancel = canvas.onlostpointercapture = event => {
      if (event.pointerId !== pointer) return;
      pointer = undefined;
      clear();
    };
    bind({ use: () => done(mark), clear });
    clear();
  }

  const practice = source => mobile ? openCommand({ source }) : app.workspaceShellInput?.(source);
  const shell = () => mobile ? openCommand() : app.run('workspace-shell');
  const bin = () => mobile ? openBin() : app.run('names-bin');
  app.addCommand({ id: 'initial', name: 'sh', run: shell, inPalette: false });
  app.addCommand({ id: 'initial-command', name: 'sh · Command', run: shell, inPalette: mobile });
  app.addCommand({ id: 'initial-actions', name: 'bin · Actions', run: bin, inPalette: mobile });
  if (!mobile) {
    app.addCommand({ id: 'ted', name: 'bin', run: bin, inPalette: false });

  }
  if (!mobile && platform !== 'win32') app.addCommand({ id: 'manage-bshrc', name: 'Manage ~/.rc', run: showBshrc });
  app.addCommand({ id: 'initial-draw', name: 'Draw a gesture', run: () => drawGlass(), inPalette: mobile });
  app.addCommand({ id: 'initial-new', name: '#! · New action', inPalette: mobile, run: () => editAction() });
  app.addCommand({ id: 'initial-rc', name: 'Edit aliases file', run: openRC });
  app.addCommand({ id: 'initial-dot-settings', name: 'Gesture dot settings', inPalette: false, run: dotSettings });
  return { ...library, open: openBin, openCommand, mountShell, practice, runShell, draw: () => drawGlass() };
}
