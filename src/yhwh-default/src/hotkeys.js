import { filter, fromEvent, keyLabel, match } from '../../lib/key-names.cjs';
import { effectiveKeys, filesNavigationKeys } from '../../lib/workspace-keys.cjs';
import { matchesShortcut, publisherWebsiteButtons, shortcutQuery } from './shell-controls.js';

const actionAliases = { help: 'hotkeys', 'shortcut-guide': 'hotkeys', 'files-back': 'undo-interface', forward: 'redo-interface' };
export const hotkeyAction = id => Object.hasOwn(actionAliases, id) ? actionAliases[id] : id;

export function mountHotkeys(root, { active, call, refresh, commands, escape, notice, openFile, newTab, mobile, videoKeys, workspaceKeys }) {
  const actions = [...commands.values()]
    .filter(command => hotkeyAction(command.id) === command.id)
    .filter(command => !mobile || !['terminal-bottom', 'terminal-copy', 'terminal-paste', 'clear-terminal', 'close-terminal'].includes(command.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const names = new Map(actions.map(({ id, name }) => [id, name]));
  const scopes = { '': 'Any pane', files: 'Files', editor: 'Editor', terminal: 'Terminal pane', video: 'Video player' };
  const contexts = Object.keys(scopes);
  const title = binding => names.get(hotkeyAction(binding.command)) || binding.command
    || ({ disabled: 'Disabled', exec: 'Executable', js: 'Custom module' })[binding.kind] || binding.kind;
  root.innerHTML = `
    ${mobile ? '<p class="muted">Hotkeys use a hardware keyboard. Changes are saved in <code>/.rc</code>.</p>' : ''}
    <div class="key-toolbar">
      <input type="search" data-hotkey-search aria-label="Search commands or shortcuts" placeholder="Search commands or shortcuts…" spellcheck="false">
      <button type="button" data-assigned aria-pressed="false">Assigned only</button>
      <button type="button" data-record>Capture key</button>
      <button type="button" data-command="recent-shortcuts">Recent shortcuts</button>
    </div>
    <p class="key-status" role="status"></p>
    <fieldset class="key-edit" hidden>
      <legend>Set hotkey</legend>
      <label class="field"><span>Keyboard combination</span><input data-capture readonly placeholder="Press a combination" aria-label="Press a keyboard combination"></label>
      <label class="field"><span>Command</span><select data-action><option value="">Choose a command</option>${actions.map(({ id, name }) => `<option value="${escape(id)}">${escape(name)}</option>`).join('')}</select></label>
      <label class="field"><span>When focused</span><select data-when>${contexts.map(id => `<option value="${id}">${scopes[id]}</option>`).join('')}</select></label>
      <p class="key-conflict" id="hotkey-conflict" role="status"></p>
      <div class="key-toolbar">
        <button type="button" class="primary" data-bind aria-describedby="hotkey-conflict">Save binding</button>
        <button type="button" data-disable>Disable</button>
        <button type="button" data-reset>Restore inherited</button>
        <button type="button" data-cancel-edit>Cancel</button>
      </div>
    </fieldset>
    <details class="key-guides"><summary>Help guides</summary><div class="key-toolbar">
      <button type="button" data-command="nsh-guide">NSH guide</button>
      <button type="button" data-command="dictionary-help">Dictionary scopes</button>
      <button type="button" data-command="shell-directory-help">Shell directories (~ . @ /)</button>
      ${publisherWebsiteButtons}
    </div></details>
    <details class="key-advanced">
      <summary data-advanced>Advanced</summary>
      <div class="key-toolbar">
        <input data-query spellcheck="false" placeholder="ctrl · ctrl/*/k · /ctrl.*shift/" aria-label="Advanced key search">
        ${mobile ? '' : '<button type="button" data-shell>Run shell</button><code data-namespace>/</code>'}
        <button type="button" data-reload>Reload keys</button>
      </div>
      <p class="key-error" role="status"></p>
      <pre class="key-output" data-output hidden></pre>
      <div class="key-advanced-results"></div>
      <details><summary>Configuration prefixes</summary><pre data-prefixes></pre></details>
    </details>
    <div class="key-results"></div>`;
  const $ = selector => root.querySelector(selector);
  const search = $('[data-hotkey-search]'), query = $('[data-query]'), advanced = $('.key-advanced');
  const edit = $('.key-edit'), capture = $('[data-capture]'), command = $('[data-action]'), when = $('[data-when]');
  const status = $('.key-status'), conflict = $('.key-conflict'), output = $('[data-output]'), error = $('.key-error');
  const bind = $('[data-bind]'), disable = $('[data-disable]'), reset = $('[data-reset]');
  let combo = '', directory = '', busy = false, assigned = false, inspecting = false, origin, expected;
  const raw = () => active().config.keys?.bindings || [];
  const current = key => raw().find(binding => binding.combo === key);
  function bindingsByContext() {
    const config = active().config;
    const result = new Map(contexts.map(context => [context, new Map(effectiveKeys(config, context, {
      markdown: true, commandsOnly: mobile,
    }).map(binding => [binding.combo, binding.action && binding.action !== binding.command
      ? { ...binding, command: binding.action, when: binding.when || context } : binding]))]));
    const files = result.get('files');
    for (const [combo, command] of Object.entries(filesNavigationKeys)) {
      if (!files.has(combo)) files.set(combo, { combo, command, kind: 'js', when: 'files' });
    }
    const global = result.get('');
    for (const [combo, command] of Object.entries(workspaceKeys)) {
      if (!global.has(combo)) global.set(combo, { combo, command, kind: 'js' });
    }
    const video = result.get('video');
    for (const { action, combos } of videoKeys()) for (const combo of combos) {
      if (video.get(combo)?.command !== action) {
        video.set(combo, { combo, command: action, when: 'video', kind: 'js' });
      }
    }
    return result;
  }
  const bindingId = binding => [binding.combo, binding.when || '', hotkeyAction(binding.command) || binding.kind].join(':');
  function bindings() {
    const unique = new Map();
    for (const bindings of bindingsByContext().values()) for (const binding of bindings.values()) {
      unique.set(bindingId(binding), binding);
    }
    return [...unique.values()];
  }
  function scopedBinding(key, scope) {
    const contexts = bindingsByContext();
    return contexts.get(scope)?.get(key) || match(raw(), key, scope)
      || [...contexts.values()].map(bindings => bindings.get(key)).find(Boolean);
  }
  const parts = key => key.split('/').map(part => `<kbd>${escape(keyLabel(part))}</kbd>`).join('');
  const button = (type, value, label, symbol, scope = '') => `<button type="button" class="key-icon" data-${type}="${escape(value)}" data-key-scope="${escape(scope)}" title="${escape(label)}" aria-label="${escape(label)}">${symbol}</button>`;
  const badge = binding => {
    const key = keyLabel(binding.combo), label = title(binding);
    const scope = binding.when ? ` (${escape(scopes[binding.when])})` : '';
    return `<span class="key-badge"><button type="button" class="key-chord" data-edit-key="${escape(binding.combo)}" data-key-scope="${escape(binding.when || '')}" aria-label="Edit ${escape(key)} for ${escape(label)}${scope}">${parts(binding.combo)}${binding.when ? `<small>${escape(scopes[binding.when])}</small>` : ''}</button>
      ${button('remove-key', binding.combo, `Disable ${key} for ${label}`, '×', binding.when)}
      ${binding.bshrc ? button('reset-key', binding.combo, `Restore inherited ${key}`, '↶') : ''}</span>`;
  };
  function otherRow(binding, showPath = false) {
    const key = keyLabel(binding.combo), label = title(binding);
    return `<div class="key-row"><span>${escape(label)}${showPath ? `<small>${escape(binding.filename || 'Bundled')} · ${scopes[binding.when || '']}</small>` : ''}</span>
      <div class="key-row-actions">
        <button type="button" class="key-chord" data-edit-key="${escape(binding.combo)}" data-key-scope="${escape(binding.when || '')}" aria-label="Edit ${escape(key)}">${parts(binding.combo)}</button>
        ${binding.bshrc ? button('reset-key', binding.combo, `Restore inherited ${key}`, '↶') : ''}
        ${binding.filename && (!mobile || binding.bshrc) && showPath ? `<button type="button" data-source="${escape(binding.filename)}">Open source</button>` : ''}
        ${binding.kind === 'exec' && !mobile && showPath ? `<button type="button" data-exec-help="${escape(binding.combo)}">--help</button>` : ''}
      </div></div>`;
  }
  function render() {
    const list = bindings(), byCommand = new Map();
    for (const binding of list) {
      if (binding.kind === 'disabled') continue;
      const action = hotkeyAction(binding.command);
      if (!byCommand.has(action)) byCommand.set(action, []);
      byCommand.get(action).push(binding);
    }
    const query = shortcutQuery(search.value);
    const searchable = (name, id, keys) => matchesShortcut(query, name, id, ...keys.flatMap(binding =>
      [binding.command, binding.combo, keyLabel(binding.combo), scopes[binding.when || '']]));
    const rows = actions.flatMap(({ id, name }) => {
      const keys = byCommand.get(id) || [];
      if ((assigned && !keys.length) || !searchable(name, id, keys)) return [];
      return `<div class="key-row" data-key-command="${escape(id)}">
        <span>${escape(name)}</span>
        <div class="key-row-actions">${keys.map(badge).join('')}${button('add-key', id, `Add hotkey for ${name}`, '+')}</div>
      </div>`;
    });
    const other = list.filter(binding => (binding.kind === 'disabled' || !names.has(hotkeyAction(binding.command)))
      && (!assigned || binding.kind !== 'disabled') && searchable(title(binding), binding.command, [binding]));
    if (other.length) rows.push('<h4>Other shortcuts</h4>', ...other.map(binding => otherRow(binding)));
    $('.key-results').innerHTML = rows.join('') || '<p>No matching commands.</p>';
    $('[data-prefixes]').textContent = [
      ...(active().config.keys?.directories || []), ...(active().config.keys?.warnings || []),
    ].join('\n');
    if (advanced.open) renderAdvanced();
  }
  function renderAdvanced() {
    try {
      const scope = directory.split('/').filter(Boolean);
      const rows = filter(bindings().filter(binding => scope.every(part => binding.combo.split('/').includes(part))), query.value);
      $('.key-advanced-results').innerHTML = rows.map(binding => otherRow(binding, true)).join('') || '<p>No matching shortcuts.</p>';
      error.textContent = '';
    } catch (failure) { error.textContent = failure.message; }
  }
  function updateEdit() {
    const scope = when.value, action = command.value, key = keyLabel(combo);
    expected = current(combo) || null;
    const byContext = bindingsByContext();
    const affected = (scope ? [scope] : contexts).map(context => byContext.get(context).get(combo)).filter(Boolean);
    const replacesOverride = expected?.bshrc && scope !== (expected.when || '');
    if (replacesOverride) affected.push(expected);
    const collisions = new Map();
    let alreadyAssigned = false;
    for (const binding of affected) {
      const sameAction = action && (binding.kind === 'panel' || binding.action || !binding.filename)
        && hotkeyAction(binding.command) === action;
      if (sameAction && scope === (binding.when || '')) alreadyAssigned = true;
      if ((binding === expected && replacesOverride) || (binding.kind !== 'disabled' && !sameAction)) {
        collisions.set(bindingId(binding), `${title(binding)} (${scopes[binding.when || '']})`);
      }
    }
    const duplicate = alreadyAssigned && !collisions.size;
    capture.value = key;
    bind.disabled = !combo || !action || duplicate;
    bind.textContent = collisions.size ? 'Replace binding' : 'Save binding';
    disable.disabled = !combo || (byContext.get(scope).get(combo)?.kind === 'disabled' && !replacesOverride);
    disable.textContent = replacesOverride ? 'Replace with disabled binding' : 'Disable';
    reset.disabled = !expected?.bshrc || replacesOverride;
    conflict.classList.toggle('warning', !!collisions.size);
    conflict.textContent = collisions.size ? `${key} conflicts with ${[...collisions.values()].join(', ')}.`
      : duplicate ? `${key} is already assigned to ${names.get(action)}.`
      : disable.disabled && combo ? `${key} is disabled.` : '';
  }
  function start(trigger, key = '', action = '', scope) {
    origin = trigger;
    combo = key;
    inspecting = !key && !action;
    const prior = key ? scopedBinding(key, scope || '') : undefined;
    const chosen = hotkeyAction(action || prior?.command);
    command.value = names.has(chosen) ? chosen : '';
    when.value = scope ?? (commands.get(chosen)?.when || prior?.when || '');
    edit.hidden = false;
    status.textContent = '';
    updateEdit();
    capture.focus();
  }
  function finish() {
    edit.hidden = true;
    (origin?.isConnected ? origin : search).focus();
  }
  async function persist(action, key, scope, previous) {
    if (!key || busy) return;
    busy = true;
    edit.disabled = true;
    try {
      await call('keys:save', active().id, key, action, command.value, previous, scope);
      await refresh();
      render();
      if (!edit.hidden) finish();
      else search.focus();
      status.textContent = `${keyLabel(key)} ${({ bind: 'saved', disable: 'disabled', reset: 'restored' })[action]}.`;
    } catch (failure) {
      status.textContent = failure.message;
      if (!edit.hidden) conflict.textContent = failure.message;
    } finally { busy = false; edit.disabled = false; }
  }
  function showOutput(result) {
    output.hidden = false;
    output.textContent = (result.stdout || '') + (result.stderr || '') + (result.code ? `\nExit ${result.code}` : '');
  }
  search.oninput = () => { advanced.open = false; render(); };
  query.oninput = () => { output.hidden = true; renderAdvanced(); };
  for (const input of [search, query]) input.onkeydown = event => {
    if (event.key === 'Enter') event.preventDefault();
    if (event.key === 'Escape') { event.preventDefault(); root.closest('dialog')?.close(); }
  };
  advanced.ontoggle = () => { if (advanced.open) renderAdvanced(); };
  command.onchange = () => {
    if (commands.get(command.value)?.when) when.value = commands.get(command.value).when;
    updateEdit();
  };
  when.onchange = updateEdit;
  capture.onkeydown = event => {
    if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === 'Escape') return finish();
    const key = fromEvent(event);
    if (!key || event.isComposing) return;
    combo = key;
    if (inspecting) {
      const prior = scopedBinding(key, when.value);
      const action = hotkeyAction(prior?.command);
      command.value = names.has(action) ? action : '';
      when.value = prior?.when || '';
    }
    updateEdit();
  };
  $('[data-record]').onclick = event => start(event.currentTarget);
  $('[data-assigned]').onclick = event => {
    assigned = !assigned;
    advanced.open = false;
    event.currentTarget.setAttribute('aria-pressed', String(assigned));
    render();
  };
  $('[data-cancel-edit]').onclick = finish;
  for (const action of ['bind', 'disable', 'reset']) $(`[data-${action}]`).onclick = () => persist(action, combo, when.value, expected);
  $('[data-reload]').onclick = async () => {
    try { await call('config:reload'); await refresh(); render(); updateEdit(); status.textContent = 'Hotkeys reloaded.'; }
    catch (failure) { error.textContent = failure.message; }
  };
  if (!mobile) $('[data-shell]').onclick = async () => {
    try {
      const result = await call('keys:shell', active().id, query.value, directory);
      if (result.directory !== undefined) {
        directory = result.directory;
        $('[data-namespace]').textContent = '/' + directory;
        renderAdvanced();
      }
      showOutput(result);
    } catch (failure) { error.textContent = failure.message; }
  };
  root.onclick = async event => {
    const control = event.target.closest('button');
    if (!control) return;
    const { addKey, editKey, keyScope, removeKey, resetKey, source, execHelp } = control.dataset;
    if (addKey || editKey) start(control, editKey, addKey, editKey ? keyScope : undefined);
    else if (removeKey || resetKey) {
      const key = removeKey || resetKey, binding = current(key) || null;
      if (removeKey && binding?.bshrc && (binding.when || '') !== keyScope) start(control, key, '', keyScope);
      else await persist(removeKey ? 'disable' : 'reset', key, keyScope, binding);
    }
    else if (source) {
      root.closest('dialog').close();
      try { await openFile(source, await newTab()); } catch (failure) { notice(failure.message); }
    } else if (execHelp) {
      try { showOutput(await call('keys:run', active().id, execHelp, '', true)); }
      catch (failure) { error.textContent = failure.message; }
    }
  };
  render();
  return entry => entry ? start(search, entry.combo, entry.action, entry.when) : search.focus();
}
