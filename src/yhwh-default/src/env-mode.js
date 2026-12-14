import './env-mode.css';

const directories = ['PREFIXES', 'PREFIX', 'PATH'];
const descriptions = {
  PREFIXES: 'Places that supply commands, libraries and manual pages.',
  PREFIX: 'Where commands such as make install install files.',
  PATH: 'Directories searched for commands, in order.',
};

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, attributes);
  node.append(...children);
  return node;
}

function button(text, action, title = text) {
  return element('button', { type: 'button', textContent: text, onclick: action, title });
}

export function createEnvMode(host, { call }) {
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
  const toolbar = element('header', { className: 'env-toolbar' }, heading, search, refresh);
  const content = element('div', { className: 'env-content' });
  host.classList.add('env-mode');
  host.replaceChildren(toolbar, feedback, content);
  search.oninput = () => {
    if (!current) return;
    current.query = search.value;
    render();
  };

  function setStatus(text, error = false) {
    feedback.textContent = text;
    feedback.classList.toggle('env-error', error);
  }

  function stateFor(id) {
    if (!states.has(id)) states.set(id, { id, data: null, drafts: new Map(), query: '', busy: false, error: '' });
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
      const expected = state.data.versions[name === 'PREFIXES' ? 'prefixes' : 'rc'];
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
      host.querySelectorAll(`[data-variable="${name}"] .env-list li`)[to]?.querySelector('input[type=checkbox]')?.focus();
    }
    const list = element('ol', { className: 'env-list', ariaLabel: name + ' directories' });
    const query = search.value.trim().toLowerCase();
    rows.forEach((row, index) => {
      if (query && !name.toLowerCase().includes(query) && !row.directory.toLowerCase().includes(query)) return;
      const handle = element('span', {
        className: 'env-drag', textContent: '⋮⋮', draggable: true, title: 'Drag to reorder',
        ondragstart(event) {
          dragging = { state: current, name, index };
          event.dataTransfer.setData('text/plain', row.directory);
          event.dataTransfer.effectAllowed = 'move';
        },
        ondragend() { dragging = null; },
      });
      const enabled = element('input', {
        type: 'checkbox', checked: row.enabled, ariaLabel: `Enable ${row.directory || 'current directory'}`,
        onchange() { row.enabled = enabled.checked; enableForm(name, draft, area); },
      });
      const input = element('input', {
        type: 'text', className: 'env-path', value: row.directory,
        placeholder: name === 'PATH' ? 'Current directory (empty entry)' : 'Directory',
        ariaLabel: `${name} directory ${index + 1}`,
        oninput() {
          row.directory = input.value;
          delete row.warning;
          warning.textContent = '';
          enableForm(name, draft, area);
        },
      });
      const warning = element('small', { className: 'env-directory-warning', textContent: row.warning || '' });
      const up = button('↑', () => move(index, index - 1), 'Move up');
      const down = button('↓', () => move(index, index + 1), 'Move down');
      up.disabled = index === 0;
      down.disabled = index === rows.length - 1;
      const remove = button('×', () => { rows.splice(index, 1); change(name, draft); }, 'Remove directory');
      const droppable = () => dragging?.state === current && dragging.name === name;
      list.append(element('li', {
        className: 'env-directory',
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
      }, handle, enabled, element('div', { className: 'env-path-cell' }, input, warning), up, down, remove));
    });
    const add = button('Add row', () => {
      rows.push({ directory: '', enabled: true });
      current.query = search.value = '';
      change(name, draft);
      host.querySelector(`[data-variable="${name}"] li:last-child .env-path`)?.focus();
    });
    const choose = button('Choose folder…', () => chooseDirectory(directory => {
      rows.push({ directory, enabled: true });
      change(name, draft);
    }));
    area.append(list, element('div', { className: 'env-row-tools' }, add, choose, controls(name, draft)));
  }

  function prefix(area) {
    const name = 'PREFIX';
    const draft = current.drafts.get(name) || { value: current.data.prefix };
    const input = element('input', { type: 'text', className: 'env-path', value: draft.value, ariaLabel: 'Installation directory' });
    const warning = element('small', { className: 'env-directory-warning', textContent: current.drafts.has(name) ? '' : current.data.prefixWarning });
    const changed = () => {
      draft.value = input.value;
      warning.textContent = '';
      enableForm(name, draft, area);
    };
    input.oninput = changed;
    const choose = button('Choose folder…', () => chooseDirectory(directory => {
      input.value = directory;
      changed();
    }));
    area.append(element('div', { className: 'env-prefix-path' }, input, choose, controls(name, draft)), warning);
  }

  function variable({ name, value, editable }) {
    const draft = current.drafts.get(name) || { value };
    const input = element('textarea', {
      className: 'env-value', value: draft.value ?? '', readOnly: !editable, rows: value.includes('\n') ? 3 : 1, ariaLabel: name,
    });
    const area = element('details', { className: 'env-variable', open: current.drafts.has(name) },
      element('summary', {}, element('code', { textContent: name }), element('span', { className: 'env-value-summary', textContent: draft.value ?? 'Unset' })));
    input.oninput = () => {
      draft.value = input.value;
      enableForm(name, draft, area);
    };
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
    const submit = element('button', { type: 'submit', textContent: 'Add variable' });
    form.onsubmit = event => {
      event.preventDefault();
      if (directories.includes(name.value)) {
        setStatus('Use the directory controls above.', true);
        return;
      }
      void save(name.value, { value: value.value });
    };
    form.append(name, value, submit);
    return form;
  }

  function render() {
    if (host.hidden || !current) return;
    const { busy, data, error, drafts } = current;
    refresh.disabled = busy || drafts.size > 0;
    content.inert = busy;
    setStatus(error || (!data && busy ? 'Reading the environment…' : ''), Boolean(error));
    content.replaceChildren();
    if (!data) return;
    const query = search.value.trim().toLowerCase();
    const matches = (name, values) => !query || [name, ...values].some(value => value?.toLowerCase().includes(query));
    for (const name of directories) {
      const values = name === 'PREFIX' ? [drafts.get(name)?.value ?? data.prefix]
        : (drafts.get(name)?.rows ?? data.rows[name]).map(row => row.directory);
      if (!matches(name, values) && !drafts.has(name)) continue;
      const area = element('section', { className: 'env-group' },
        element('h2', { textContent: name }), element('p', { textContent: descriptions[name] }));
      area.dataset.variable = name;
      if (name === 'PREFIX') prefix(area);
      else directoryList(name, area);
      content.append(area);
    }
    const entries = data.variables.filter(({ name, value }) => matches(name, [drafts.get(name)?.value ?? value]) || drafts.has(name));
    if (entries.length || !query) {
      const others = element('section', { className: 'env-group' }, element('h2', { textContent: 'Other variables' }));
      for (const entry of entries) others.append(variable(entry));
      if (!query) others.append(addVariable());
      content.append(others);
    }
    if (!content.childElementCount) content.append(element('p', { textContent: 'No matching variables.' }));
  }

  return {
    show(id) {
      current = stateFor(id);
      search.value = current.query;
      host.hidden = false;
      render();
      void load(current);
    },
    hide() { host.hidden = true; dragging = null; },
    close(id) { states.delete(id); },
  };
}
