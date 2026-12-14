import './env-mode.css';

const prefixes = ['PREFIXES', 'PREFIX'];
const paths = ['PATH', 'LD_LIBRARY_PATH', 'PYTHONPATH', 'MANPATH'];
const directories = [...prefixes, ...paths, 'CDPATH'];
const views = [
  { id: 'all', label: 'All', variables: directories },
  { id: 'prefixes', label: 'Prefixes', variables: prefixes },
  { id: 'paths', label: 'Paths', variables: paths },
  { id: 'cdpath', label: 'CDPATH', variables: ['CDPATH'] },
  { id: 'rc', label: '~/.rc', variables: [] },
];
const descriptions = {
  PREFIXES: 'Places that supply commands, completions, libraries and manual pages.',
  PREFIX: 'Where commands such as make install put their files.',
  PATH: 'Directories searched for commands, in order.',
  LD_LIBRARY_PATH: 'Extra directories searched when programs load shared libraries.',
  PYTHONPATH: 'Extra directories where Python looks for modules.',
  MANPATH: 'Directories searched for manual pages.',
  CDPATH: 'Directories searched by cd when you enter a relative name.',
};
const emptyDirectory = name => name === 'MANPATH' ? 'System manual paths' : 'Current directory';

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, attributes);
  node.append(...children);
  return node;
}

function button(text, action, title = text) {
  return element('button', { type: 'button', textContent: text, onclick: action, title, ariaLabel: title });
}

function homePattern(home) {
  if (!home) return null;
  const windows = /^(?:[a-z]:[/\\]|\\\\)/i.test(home);
  const directory = home.replace(windows ? /[/\\]+$/ : /\/+$/, '');
  if (!directory || (windows && /^[a-z]:$/i.test(directory))) return null;
  const literal = directory.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const delimiters = String.raw`\s:;="'\x60,()\[\]{}<>`;
  const separators = windows ? String.raw`/\\` : '/';
  return new RegExp(`(?<=^|[${delimiters}])${literal}(?=$|[${delimiters}${separators}])`, windows ? 'gi' : 'g');
}

function homeDisplay(value, pattern) {
  const paths = [];
  const text = pattern ? value.replace(pattern, (path, start) => {
    paths.push({ start, end: start + path.length });
    return '~';
  }) : value;
  return {
    text,
    sourceOffset(offset) {
      for (const { start, end } of paths) {
        if (offset <= start) break;
        offset += end - start - 1;
      }
      return offset;
    },
    displayOffset(offset) {
      let hidden = 0;
      for (const { start, end } of paths) {
        if (offset <= start) break;
        hidden += Math.min(offset, end) - start - 1;
      }
      return offset - hidden;
    },
  };
}

function editHomeValue(input, value, pattern, changed) {
  let source, display, selection;
  function setValue(value) {
    source = value;
    display = homeDisplay(source, pattern);
    input.value = display.text;
  }
  setValue(value);
  input.onbeforeinput = () => { selection = [input.selectionStart, input.selectionEnd]; };
  input.oninput = () => {
    const text = input.value;
    const caret = input.selectionStart;
    const [selectedFrom, selectedTo] = selection ?? [caret, 0];
    selection = null;
    let start = 0, beforeEnd = display.text.length, afterEnd = text.length;
    const prefixEnd = Math.min(caret, selectedFrom);
    const suffixStart = Math.max(prefixEnd, selectedTo);
    while (start < prefixEnd && display.text[start] === text[start]) start++;
    while (beforeEnd > Math.max(start, suffixStart) && afterEnd > start && display.text[beforeEnd - 1] === text[afterEnd - 1]) {
      beforeEnd--;
      afterEnd--;
    }
    // Apply the edit to the original value so untouched paths and literal tildes keep their spelling.
    const from = display.sourceOffset(start), to = display.sourceOffset(beforeEnd);
    const inserted = text.slice(start, afterEnd);
    const sourceCaret = caret <= afterEnd ? from + caret - start
      : from + inserted.length + (display.sourceOffset(beforeEnd + caret - afterEnd) - to);
    source = source.slice(0, from) + inserted + source.slice(to);
    display = homeDisplay(source, pattern);
    if (display.text !== text) {
      input.value = display.text;
      const position = display.displayOffset(sourceCaret);
      input.setSelectionRange(position, position);
    }
    changed(source);
  };
  return setValue;
}

export function createEnvMode(host, { call, home }) {
  const states = new Map();
  let current;
  let dragging;
  const heading = element('h1', { textContent: 'Environment' });
  const search = element('input', { type: 'search', placeholder: 'Search names and values', ariaLabel: 'Search environment' });
  const feedback = element('p', { className: 'env-feedback', role: 'status' });
  const refresh = button('Reload', () => {
    if (current?.drafts.size) return;
    void load(current);
  });
  const toolbar = element('div', { className: 'env-toolbar' }, heading, search, refresh);
  const content = element('div', { id: 'env-content', className: 'env-content', role: 'tabpanel', tabIndex: 0 });
  const tabs = views.map(view => {
    const tab = button(view.label, () => selectView(view));
    tab.id = `env-tab-${view.id}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', content.id);
    return tab;
  });
  const tabList = element('div', { className: 'env-tabs', role: 'tablist', ariaLabel: 'Environment views' }, ...tabs);
  tabList.onkeydown = event => {
    const index = tabs.indexOf(event.target);
    if (index < 0) return;
    let next;
    if (event.key === 'ArrowLeft') next = (index + views.length - 1) % views.length;
    else if (event.key === 'ArrowRight') next = (index + 1) % views.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = views.length - 1;
    else return;
    event.preventDefault();
    selectView(views[next]);
    tabs[next].focus();
  };
  host.classList.add('env-mode');
  host.replaceChildren(element('header', { className: 'env-header' }, toolbar, tabList), feedback, content);
  search.oninput = () => {
    if (!current) return;
    current.queries.set(current.view.id, search.value);
    render();
  };

  function selectView(view) {
    if (!current || current.view === view) return;
    current.view = view;
    search.value = current.queries.get(view.id) || '';
    host.scrollTop = 0;
    render();
  }

  function display(value) {
    return current?.homePattern ? value.replace(current.homePattern, '~') : value;
  }

  function matches(name, values) {
    const query = search.value.trim().toLowerCase();
    return !query || name.toLowerCase().includes(query) || values.some(value =>
      value != null && (value.toLowerCase().includes(query) || display(value).toLowerCase().includes(query)));
  }

  function setStatus(text, error = false) {
    feedback.textContent = display(text);
    feedback.classList.toggle('env-error', error);
  }

  function stateFor(id) {
    if (!states.has(id)) states.set(id, { id, data: null, drafts: new Map(), queries: new Map(), view: views[0], busy: false, error: '' });
    return states.get(id);
  }

  async function load(state) {
    if (!state || state.busy || state.drafts.size) return;
    state.error = '';
    state.busy = true;
    if (current === state) render();
    try { state.data = await call('environment:get', state.id); }
    catch (error) { state.error = error.message; }
    finally {
      state.busy = false;
      if (current === state) render();
    }
  }

  async function save(name, draft, state = current) {
    if (state.busy) return;
    state.busy = true;
    state.error = '';
    refresh.disabled = true;
    content.inert = true;
    setStatus('Saving…');
    try {
      const expected = state.data.versions.rc;
      state.data = await call('environment:save', state.id, { name, expected, ...draft });
      state.drafts.delete(name);
      state.error = state.data.warning;
    } catch (error) { state.error = error.message; }
    finally {
      state.busy = false;
      if (state === current) render();
    }
  }

  function change(name, draft, redraw = true) {
    current.drafts.set(name, draft);
    refresh.disabled = true;
    if (redraw) render();
  }

  function controls(name, draft) {
    const dirty = current.drafts.has(name);
    const saveButton = button('Save', () => void save(name, draft));
    saveButton.disabled = current.busy || !dirty;
    const cancel = button('Undo changes', () => {
      current.drafts.delete(name);
      current.error = '';
      render();
    });
    cancel.hidden = !dirty;
    return element('div', { className: 'env-actions' }, saveButton, cancel);
  }

  function enableForm(name, draft, area) {
    change(name, draft, false);
    area.querySelector('.env-actions button').disabled = current.busy;
    area.querySelector('.env-actions button:nth-child(2)').hidden = false;
  }

  function chooseDirectory(callback) {
    const state = current;
    void call('choose', 'directory', state.data.cwd, 'Choose a directory').then(directory => {
      if (!directory || current !== state) return;
      callback(directory);
    }).catch(error => { if (current === state) setStatus(error.message, true); });
  }

  function directoryList(name, area) {
    const draft = current.drafts.get(name) || {
      rows: current.data.rows[name].map(row => ({ ...row })),
    };
    const rows = draft.rows;
    function move(from, to) {
      if (from === to || from < 0 || to < 0 || to >= rows.length) return;
      rows.splice(to, 0, ...rows.splice(from, 1));
      change(name, draft);
      host.querySelector(`[data-variable="${name}"] [data-index="${to}"] input[type=checkbox]`)?.focus();
    }
    const list = element('ol', { className: 'env-list', ariaLabel: name + ' directories' });
    rows.forEach((row, index) => {
      if (!matches(name, [row.directory])) return;
      const handle = element('span', {
        className: 'env-drag', textContent: '⋮⋮', draggable: true, title: 'Drag to reorder',
        ondragstart(event) {
          dragging = { state: current, name, index };
          event.dataTransfer.setData('text/plain', row.directory);
          event.dataTransfer.effectAllowed = 'move';
        },
        ondragend() { dragging = null; },
      });
      const rowLabel = () => `Enable ${display(row.directory) || emptyDirectory(name).toLowerCase()}`;
      const enabled = element('input', {
        type: 'checkbox', checked: row.enabled, ariaLabel: rowLabel(),
        onchange() { row.enabled = enabled.checked; enableForm(name, draft, area); },
      });
      const input = element('input', {
        type: 'text', className: 'env-path',
        placeholder: name === 'PREFIXES' ? 'Directory' : `${emptyDirectory(name)} (empty entry)`,
        ariaLabel: `${name} directory ${index + 1}`,
      });
      const warning = element('small', { className: 'env-directory-warning', textContent: display(row.warning || '') });
      if (row.projected) {
        const origin = row.prefix ? `From prefix ${display(row.prefix)}` : 'From PREFIXES';
        input.readOnly = true;
        input.value = display(row.directory);
        input.title = input.ariaDescription = origin;
      } else {
        editHomeValue(input, row.directory, current.homePattern, value => {
          row.directory = value;
          enabled.ariaLabel = rowLabel();
          delete row.warning;
          warning.textContent = '';
          enableForm(name, draft, area);
        });
      }
      const up = button('↑', () => move(index, index - 1), 'Move up');
      const down = button('↓', () => move(index, index + 1), 'Move down');
      up.disabled = index === 0;
      down.disabled = index === rows.length - 1;
      const remove = button('×', () => { rows.splice(index, 1); change(name, draft); }, 'Remove directory');
      if (row.projected) remove.classList.add('env-remove-projected');
      const droppable = () => dragging?.state === current && dragging.name === name;
      const item = element('li', {
        className: row.projected ? 'env-directory env-projected' : 'env-directory',
        ondragover(event) {
          if (!droppable()) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          event.currentTarget.classList.add('env-drop-target');
        },
        ondragleave(event) {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.classList.remove('env-drop-target');
        },
        ondrop(event) {
          if (!droppable()) return;
          event.preventDefault();
          move(dragging.index, index);
          dragging = null;
        },
      }, handle, enabled, element('div', { className: 'env-path-cell' }, input, warning), up, down, remove);
      item.dataset.index = index;
      list.append(item);
    });
    function addDirectory(directory) {
      rows.push({ directory, enabled: true });
      current.queries.delete(current.view.id);
      search.value = '';
      change(name, draft);
      host.querySelector(`[data-variable="${name}"] li:last-child .env-path`)?.focus();
    }
    const add = button('Add row', () => addDirectory(''));
    const choose = button('Choose folder…', () => chooseDirectory(addDirectory));
    area.append(list, element('div', { className: 'env-row-tools' }, add, choose, controls(name, draft)));
  }

  function rcSource(data) {
    const area = element('section', { className: 'env-group' });
    if (data.file) area.append(element('p', { textContent: display(data.file) }));
    if (data.source == null) area.append(element('p', { textContent: 'Save an environment change to create ~/.rc.' }));
    else area.append(element('pre', { className: 'env-source', tabIndex: 0, ariaLabel: '~/.rc source' },
      element('code', { textContent: data.source })));
    return area;
  }

  function prefix(area) {
    const name = 'PREFIX';
    const draft = current.drafts.get(name) || { value: current.data.prefix };
    const input = element('input', { type: 'text', className: 'env-path', ariaLabel: 'Installation directory' });
    const warning = element('small', { className: 'env-directory-warning', textContent: current.drafts.has(name) ? '' : display(current.data.prefixWarning) });
    const changed = value => {
      draft.value = value;
      warning.textContent = '';
      enableForm(name, draft, area);
    };
    const setValue = editHomeValue(input, draft.value, current.homePattern, changed);
    const choose = button('Choose folder…', () => chooseDirectory(directory => {
      setValue(directory);
      changed(directory);
    }));
    area.append(element('div', { className: 'env-prefix-path' }, input, choose, controls(name, draft)), warning);
  }

  function variable({ name, value, editable }) {
    const draft = current.drafts.get(name) || { value };
    const input = element('textarea', {
      className: 'env-value', readOnly: !editable, rows: value.includes('\n') ? 3 : 1, ariaLabel: name,
    });
    const summary = element('span', { className: 'env-value-summary', textContent: draft.value === null ? 'Unset' : display(draft.value) });
    const area = element('details', { className: 'env-variable', open: current.drafts.has(name) },
      element('summary', {}, element('code', { textContent: name }), summary));
    editHomeValue(input, (draft.value ?? '').replace(/\r\n?/g, '\n'), current.homePattern, value => {
      draft.value = value;
      summary.textContent = display(value);
      enableForm(name, draft, area);
    });
    area.append(input);
    if (editable) area.append(controls(name, draft), button('Unset', () => {
      draft.value = null;
      change(name, draft);
    }));
    return area;
  }

  function addVariable() {
    const form = element('form', { className: 'env-new-variable' });
    const name = element('input', { type: 'text', placeholder: 'NAME', ariaLabel: 'Variable name', required: true, pattern: '[a-zA-Z_][a-zA-Z0-9_]*' });
    const value = element('input', { type: 'text', placeholder: 'Value', ariaLabel: 'Variable value' });
    let entered = '';
    editHomeValue(value, entered, current.homePattern, text => { entered = text; });
    const submit = element('button', { type: 'submit', textContent: 'Add variable' });
    form.onsubmit = event => {
      event.preventDefault();
      if (directories.includes(name.value)) {
        setStatus('Use the directory controls above.', true);
        return;
      }
      void save(name.value, { value: entered });
    };
    form.append(name, value, submit);
    return form;
  }

  function render() {
    if (host.hidden || !current) return;
    const { busy, data, error, drafts, view } = current;
    current.homePattern = homePattern(data?.home || home());
    tabs.forEach((tab, index) => {
      const selected = views[index] === view;
      tab.ariaSelected = String(selected);
      tab.tabIndex = selected ? 0 : -1;
    });
    content.setAttribute('aria-labelledby', `env-tab-${view.id}`);
    search.hidden = view.id === 'rc';
    refresh.disabled = busy || drafts.size > 0;
    content.inert = busy;
    setStatus(error || (!data && busy ? 'Reading the environment…' : ''), Boolean(error));
    content.replaceChildren();
    if (!data) return;
    if (view.id === 'rc') {
      content.append(rcSource(data));
      return;
    }
    const query = search.value.trim().toLowerCase();
    let describedPaths = false;
    for (const name of view.variables) {
      const values = name === 'PREFIX' ? [drafts.get(name)?.value ?? data.prefix]
        : (drafts.get(name)?.rows ?? data.rows[name]).map(row => row.directory);
      if (!matches(name, values) && !drafts.has(name)) continue;
      const area = element('section', { className: 'env-group' },
        element('h2', { textContent: name }), element('p', { textContent: descriptions[name] }));
      area.dataset.variable = name;
      if (name === 'PREFIX') prefix(area);
      else {
        if (!describedPaths && data.rows[name].some(row => row.projected)) {
          area.append(element('p', { textContent: 'Grey entries come from PREFIXES. You can disable them or change their order.' }));
          describedPaths = true;
        }
        directoryList(name, area);
      }
      content.append(area);
    }
    if (view.id === 'all') {
      const entries = data.variables.filter(({ name, value }) => matches(name, [drafts.get(name)?.value ?? value]) || drafts.has(name));
      if (entries.length || !query) {
        const others = element('section', { className: 'env-group' }, element('h2', { textContent: 'Other variables' }));
        for (const entry of entries) others.append(variable(entry));
        if (!query) others.append(addVariable());
        content.append(others);
      }
    }
    if (!content.childElementCount) content.append(element('p', { textContent: 'No matching variables.' }));
  }

  return {
    show(id) {
      current = stateFor(id);
      search.value = current.queries.get(current.view.id) || '';
      host.hidden = false;
      render();
      void load(current);
    },
    focus() {
      const target = search.hidden ? tabs.find(tab => tab.ariaSelected === 'true') : search;
      target?.focus();
    },
    hide() { host.hidden = true; dragging = null; },
    close(id) { states.delete(id); },
  };
}
