import { fileIcons } from './file-icons.js';

const views = { icons: 'Icons', list: 'List', details: 'Details' };
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function createCdMode(container, { changeDirectory, openFile, fileMenu, travel, parent, home, root, toggleHidden, notice, size }) {
  container.innerHTML = `
    <div class="cd-toolbar">
      <div class="cd-places" role="group" aria-label="Directory navigation">
        <button type="button" data-cd="back" aria-label="Back" title="Back">←</button>
        <button type="button" data-cd="forward" aria-label="Forward" title="Forward">→</button>
        <button type="button" data-cd="parent" aria-label="Parent directory" title="Parent directory">↑</button>
        <button type="button" data-cd="home">Home</button>
        <button type="button" data-cd="root" aria-label="Root directory">/</button>
      </div>
      <form class="cd-location"><input aria-label="cd location" spellcheck="false" autocomplete="off"></form>
      <button type="button" data-cd="hidden" aria-pressed="false" title="Show hidden files">Hidden</button>
      <div class="cd-views" role="group" aria-label="Directory view">
        ${Object.entries(views).map(([view, label], index) => `<button type="button" data-cd-view="${view}" aria-keyshortcuts="Control+${index + 1}" title="${label} (Ctrl+${index + 1})">${label}</button>`).join('')}
      </div>
    </div>
    <div class="cd-scroll">
      <div class="cd-columns" aria-hidden="true"><span>Name</span><span>Size</span><span>Modified</span></div>
      <div class="cd-entries" aria-label="Directory entries"></div>
      <p class="cd-empty" hidden>This directory is empty.</p>
    </div>`;
  const find = selector => container.querySelector(selector);
  const form = find('form'), input = find('input'), list = find('.cd-entries'), scroll = find('.cd-scroll');
  let tab, entries, directory, version;
  let pending;

  async function go(action) {
    if (!tab || pending === tab) return;
    const current = tab;
    pending = current;
    try { await action(current); }
    catch (error) { notice(error.message); }
    finally { if (pending === current) pending = undefined; }
  }

  form.onsubmit = event => {
    event.preventDefault();
    const source = input.value;
    void go(current => changeDirectory(source, current));
  };
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') { input.value = directory; input.select(); }
  });
  const actions = {
    back: current => travel('back', current),
    forward: current => travel('forward', current),
    parent: current => changeDirectory(parent(current), current, true),
    home: current => changeDirectory(home(current), current, true),
    root: current => changeDirectory(root(current), current, true),
    hidden: toggleHidden,
  };
  container.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.cd) void go(actions[button.dataset.cd]);
    if (button.dataset.cdView) setView(button.dataset.cdView);
    if (button.dataset.index !== undefined) {
      const entry = entries[Number(button.dataset.index)];
      if (entry.directory) void go(current => changeDirectory(entry.path, current, true));
      else if (!entry.broken && event.detail <= 1) {
        void openFile(entry.path, tab, event.detail === 0 ? 'external' : 'preview').catch(error => notice(error.message));
      }
    }
  });

  list.addEventListener('dblclick', event => {
    const button = event.target.closest('.cd-entry:enabled');
    if (!tab || !button || button.dataset.directory === 'true' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    void openFile(entries[Number(button.dataset.index)].path, tab, 'external').catch(error => notice(error.message));
  });
  list.addEventListener('contextmenu', event => {
    const button = event.target.closest('.cd-entry:enabled');
    if (!tab || !button || button.dataset.directory === 'true') return;
    event.preventDefault();
    void fileMenu(entries[Number(button.dataset.index)].path, event.clientX, event.clientY).catch(error => notice(error.message));
  });

  list.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const button = event.target.closest('.cd-entry');
    if (!button || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const buttons = [...list.querySelectorAll('button:enabled')];
    const index = buttons.indexOf(button);
    const columns = tab.cdView === 'icons' ? getComputedStyle(list).gridTemplateColumns.split(' ').length : 1;
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : index + offset;
    event.preventDefault();
    buttons[Math.max(0, Math.min(next, buttons.length - 1))]?.focus();
  });

  function row(entry, index) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cd-entry';
    button.dataset.index = index;
    button.dataset.directory = String(entry.directory);
    button.disabled = Boolean(entry.broken);
    button.title = entry.broken ? 'Destination unavailable' : entry.name;
    const label = document.createElement('span');
    label.className = 'cd-entry-name';
    const icon = document.createElement('span');
    icon.className = 'cd-entry-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = entry.directory ? fileIcons.folder : fileIcons.file;
    const name = document.createElement('span');
    name.textContent = entry.name;
    label.append(icon, name);
    const bytes = document.createElement('span');
    bytes.textContent = entry.directory ? '—' : size(entry.size);
    const modified = document.createElement('span');
    modified.textContent = entry.modified ? date.format(entry.modified) : '—';
    button.setAttribute('aria-label', entry.name);
    button.append(label, bytes, modified);
    return button;
  }

  function show(current) {
    const switched = tab !== current || directory !== current.cwd;
    if (switched && tab) tab.cdScroll = scroll.scrollTop;
    tab = current;
    directory = current.cwd;
    if (switched || document.activeElement !== input) input.value = directory;
    find('[data-cd="back"]').disabled = !current.directoryHistory.back.length;
    find('[data-cd="forward"]').disabled = !current.directoryHistory.forward.length;
    find('[data-cd="parent"]').disabled = directory === root(current);
    find('[data-cd="hidden"]').setAttribute('aria-pressed', String(current.config.values.show_hidden === 'true'));
    setView(current.cdView || 'icons');
    if (version !== current.entries) {
      version = current.entries;
      entries = current.entries.filter(entry => !entry.parent);
      const contents = document.createDocumentFragment();
      for (const [index, entry] of entries.entries()) contents.append(row(entry, index));
      list.replaceChildren(contents);
      find('.cd-empty').hidden = Boolean(entries.length);
    }
    if (switched) {
      scroll.scrollTop = current.cdDirectory === directory ? current.cdScroll || 0 : 0;
      current.cdDirectory = directory;
    }
  }

  function setView(view) {
    tab.cdView = view;
    container.dataset.view = view;
    for (const button of container.querySelectorAll('[data-cd-view]')) {
      button.setAttribute('aria-pressed', String(button.dataset.cdView === view));
    }
  }

  return {
    show,
    hide() {
      if (!tab) return;
      tab.cdScroll = scroll.scrollTop;
      tab = null;
    },
    setView: index => setView(Object.keys(views)[index - 1]),
    focus: (location = false) => {
      if (location) { input.focus(); input.select(); }
      else (list.querySelector('button:enabled') || input).focus({ preventScroll: true });
    },
  };
}
