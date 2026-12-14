const topics = [
  ['ls', 'Files', 'Type ls and press Enter in an empty tab to open Files. Ctrl+L hides it while the file list has focus. Up and Down select files. Page Up and Page Down move by a screen. Enter opens the selection.\n\nTry /pipe ls | grep README | view in the Shell prompt for a filtered graphical listing.'],
  ['c', 'Named directories', 'Type c followed by a place name in an empty tab. Tab completes keys from dirs and paths from CDPATH. Press Tab again for a slash and subdirectories. Enter changes the directory in Files and the tab shell.'],
  ['cd', 'Change the shell directory', 'Type cd and press Enter to return to your home directory. The Shell prompt runs cd through your shell and updates Files and the tab shell. Type cd - to return to the previous directory.'],
  ['𐤔 + gestures', 'Shell and actions', 'The 𐤔 button draws gestures. Choose + to make an action.'],
  ['clear Ctrl+L', 'Clear command output', 'Type clear or press Ctrl+L to clear the current tab’s output. Ctrl+L closes Files when the output is empty.'],
  ['/find', 'Find files', 'Type /find followed by part of a filename or path. Bare /find starts at the current directory. Select a result to open it.'],
  ['/grep', 'Search file contents', 'Type /grep and a regular expression in the shell prompt. Select a match to open the file at that line.'],
  ['@', 'Working bookmark', 'Type @ and a named place. Enter goes there and sets @. Type @ by itself and press Enter to return to your bookmark.'],
  ['+', 'New shell action', 'Choose + to name and write an action. On mobile, you can also teach it a gesture.'],
  ['cp mv rm', 'File transfers', 'Right-click a row in Files. If it belongs to a multiselection, the menu acts on that selection. Choose cp to stage a copy or mv to stage a move. Browse to the destination, right-click the Files background, and choose the same command again. Confirm the destination for mv. Choosing the armed command in the source folder cancels it.\n\nChoose rm and confirm to send the selected items to Trash.'],
  ['bin lib etc', 'Prefix directories and pipes', `Choose ~/.global in the footer to find bin, lib, and etc in Files. Use Set installation prefix in /lib (Ctrl+P) to choose where new definitions go. To create files, use the Define actions in /lib or pipe text from the Shell prompt.

/pipe echo 'echo hello' | bin pipe-hello
/pipe echo 'message = "hello"' | lib python pipe_hello.py
/pipe echo 'theme=quiet' | etc pipe-demo.conf

With the default prefix, these write ~/.global/bin/pipe-hello, ~/.global/lib/python/pipe_hello.py, and ~/.global/etc/pipe-demo.conf. The bin file gets a Bash shebang and executable permissions. Run it with "$PREFIX/bin/pipe-hello".`],
  ['App action aliases', 'Name an action or a pipeline', `The gray line in the /lib menu shows the action ID and its implementation. Focus a row and press Alt+Enter to name it. Use /pipe NAME to run the saved alias.

/pipe echo toggle-files | alias files-view
/pipe files-view

/pipe echo 'ls | grep README | view' | alias readmes
/pipe readmes

App aliases are saved in ~/.initialrc.`],
];

export default function installMan(app) {
  const host = () => window.YHWH;
  const dialog = document.createElement('dialog');
  dialog.id = 'workspace-man';
  dialog.setAttribute('aria-labelledby', 'workspace-man-title');
  dialog.innerHTML = `<header><h2 id="workspace-man-title">Manuals</h2><button type="button" data-close aria-label="Close manuals">×</button></header>
    <div data-search-view><input type="search" role="combobox" aria-label="Search manuals" aria-expanded="false" aria-controls="workspace-man-results" autocomplete="off" placeholder="Find an app feature or man page">
    <div id="workspace-man-results" role="listbox" aria-label="Manuals"></div></div>
    <div data-reader hidden><button type="button" data-back>← Results</button><pre tabindex="0" aria-label="Manual page"></pre></div>
    <p role="status" data-status></p>`;
  document.body.append(dialog);
  const searchView = dialog.querySelector('[data-search-view]'), search = searchView.querySelector('input');
  const list = searchView.querySelector('[role=listbox]'), reader = dialog.querySelector('[data-reader]');
  const output = reader.querySelector('pre'), status = dialog.querySelector('[data-status]');
  let items = [], matches = [], index = 0;
  const css = app.injectCSS(`
    #workspace-man { width: min(640px, calc(100vw - 24px)); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; color: var(--text); background: var(--panel); }
    #workspace-man::backdrop { background: #0004; }
    #workspace-man header { display: flex; align-items: center; justify-content: space-between; margin-block-end: 8px; }
    #workspace-man h2 { margin: 0; font-size: 1rem; }
    #workspace-man input { width: 100%; }
    #workspace-man-results { max-height: min(55vh, 480px); overflow: auto; margin-block: 6px; }
    #workspace-man-results button { display: grid; text-align: start; width: 100%; background: transparent; border-color: transparent; }
    #workspace-man-results button[aria-selected=true] { background: var(--purple-bg); }
    #workspace-man :is(small, [data-status]) { color: var(--muted); }
    #workspace-man [data-status]:empty { display: none; }
    #workspace-man pre { max-height: 61vh; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; margin-block: 8px; font: .86rem/1.5 ui-monospace, monospace; }
  `);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ribbon-file-tool';
  button.textContent = 'man';
  button.setAttribute('aria-label', 'Manuals');
  button.title = 'Manuals';
  button.onclick = () => open();
  document.querySelector('.ribbon [data-command="man"]')?.before(button);
  const remove = app.addCommand({ id: 'man', name: 'Manuals', run: open });

  function select(next, scroll = true) {
    index = next;
    search.setAttribute('aria-activedescendant', matches.length ? `workspace-man-result-${index}` : '');
    [...list.children].forEach((row, i) => row.setAttribute('aria-selected', String(i === index)));
    if (scroll) list.children[index]?.scrollIntoView({ block: 'nearest' });
  }
  function render() {
    const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    matches = items.filter(item => terms.every(term => `${item.label} ${item.detail}`.toLowerCase().includes(term))).slice(0, 100);
    list.replaceChildren(...matches.map((item, i) => {
      const row = document.createElement('button');
      row.type = 'button'; row.tabIndex = -1; row.id = `workspace-man-result-${i}`;
      row.setAttribute('role', 'option');
      const label = document.createElement('strong'), detail = document.createElement('small');
      label.textContent = item.label; detail.textContent = item.detail;
      row.append(label, detail);
      row.onpointerdown = event => event.preventDefault();
      row.onclick = () => read(item);
      return row;
    }));
    search.setAttribute('aria-expanded', String(Boolean(matches.length)));
    status.textContent = matches.length ? '' : 'No matching manuals.';
    select(0, false);
  }
  function open(topic) {
    if (dialog.open) { search.focus(); return; }
    if (document.querySelector('dialog[open]')) return;
    const tab = host()?.active();
    if (!tab) return;
    search.value = '';
    reader.hidden = true;
    searchView.hidden = false;
    const bindings = tab.config.keys?.bindings || [];
    items = [...topics.map(([label, detail, body]) => ({ label, detail, body })),
      ...[...host().commands.values()].filter(command => command.inPalette !== false &&
        !['eternal', 'eternal-help'].includes(command.id)).map(({ id, name }) => {
        const keys = bindings.filter(binding => binding.command === id && binding.kind !== 'disabled').map(binding => binding.combo.replaceAll('/', '+'));
        return { label: name, detail: 'App action · ' + id, body: `App action\n  ${name}\n\nCommand name\n  ${id}${keys.length ? '\n\nKeyboard shortcuts\n  ' + keys.join('\n  ') : ''}` };
      })];
    dialog.showModal();
    render(); search.focus();
    if (topic) {
      const item = items.find(item => item.label === topic);
      if (item) void read(item);
    }
  }
  function read(item) {
    searchView.hidden = true;
    reader.hidden = false;
    output.textContent = '';
    output.scrollTop = 0;
    output.focus();
    output.textContent = item.label + '\n\n' + item.body;
    status.textContent = '';
  }
  function back() { reader.hidden = true; searchView.hidden = false; render(); search.focus(); }
  search.oninput = render;
  search.onkeydown = event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing || !matches.length) return;
    const { key } = event;
    if (key === 'Enter') { event.preventDefault(); read(matches[index]); return; }
    if (!['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(key)) return;
    event.preventDefault();
    const direction = key.endsWith('Up') ? -1 : 1, page = app.pageItem || host()?.pageItem;
    select(key.startsWith('Page') && page ? page([...list.children], index, direction, list.clientHeight)
      : Math.max(0, Math.min(matches.length - 1, index + direction)));
  };
  output.onkeydown = event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    if (!['PageUp', 'PageDown'].includes(event.key)) return;
    event.preventDefault();
    output.scrollTop += output.clientHeight * (event.key === 'PageUp' ? -.9 : .9);
  };
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.querySelector('[data-back]').onclick = back;
  dialog.oncancel = event => { if (!reader.hidden) { event.preventDefault(); back(); } };
  return () => { remove(); button.remove(); dialog.remove(); css(); };
}
