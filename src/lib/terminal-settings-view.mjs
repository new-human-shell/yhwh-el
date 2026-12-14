export function mountTerminalSettings(parent, { request, openFile, livePath, unavailable, openShell, openEnvironment, places, report }) {
  const doc = parent.ownerDocument;
  function add(container, tag, text, className) {
    const node = doc.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    container.append(node);
    return node;
  }
  function button(container, title, callback) {
    const node = add(container, 'button', title);
    node.type = 'button';
    node.onclick = () => Promise.resolve().then(callback).catch(report);
    return node;
  }
  function field(container, label, description, type, value, id) {
    const row = add(container, 'label', '', 'shell-setting-field');
    add(row, 'strong', label);
    add(row, 'small', description);
    const input = add(row, type);
    input.value = value;
    input.dataset.shellField = id;
    input.spellcheck = false;
    input.autocapitalize = 'off';
    if (type === 'textarea') input.rows = 3;
    return input;
  }

  if (unavailable) {
    add(parent, 'p', unavailable);
    const actions = add(parent, 'div', '', 'shell-settings-actions');
    if (openShell) button(actions, 'Open tty', openShell);
    if (places) button(actions, 'Places', places);
    return;
  }

  const controls = add(parent, 'div', '', 'shell-settings-actions');
  const reload = button(controls, 'Reload shell settings', () => load());
  const status = add(parent, 'p', '', 'shell-settings-status');
  status.setAttribute('role', 'status');
  status.tabIndex = -1;
  const body = add(parent, 'div');

  async function load(message = '') {
    status.textContent = message || 'Reading the account’s shell settings…';
    reload.disabled = true;
    body.replaceChildren();
    try {
      const state = await request('read');
      render(state);
      status.textContent = message;
    } catch (error) {
      status.textContent = error.message;
    } finally { reload.disabled = false; }
  }

  function render({ login, shell, shells, changeable, startup }) {
    const account = add(body, 'p');
    account.append('Login shell · ', add(account, 'code', login || 'Unavailable'));
    if (shell !== login) {
      const current = add(body, 'p');
      current.append('YHWH terminal shell · ', add(current, 'code', shell), ' (launcher override)');
    }
    if (changeable && shells.some(item => item !== login)) {
      const choices = add(body, 'div', '', 'shell-settings-actions');
      const select = add(choices, 'select');
      select.setAttribute('aria-label', 'New login shell');
      add(select, 'option', 'Choose a login shell').value = '';
      for (const item of shells.filter(item => item !== login)) add(select, 'option', item).value = item;
      const change = button(choices, 'Change login shell…', async () => {
        change.disabled = true;
        select.disabled = true;
        status.textContent = '';
        try {
          await request('change', select.value);
          status.textContent = 'Finish chsh in the system terminal, then reload here to see the account’s choice.';
        } catch (error) { status.textContent = error.message; }
        finally {
          select.disabled = false;
          change.disabled = !select.value;
        }
      });
      change.disabled = true;
      select.onchange = () => { change.disabled = !select.value; };
    } else add(body, 'p', 'Changing the login shell needs chsh and an alternative installed shell listed in /etc/shells.');

    if (livePath) {
      const details = add(body, 'details', '', 'unix-lesson');
      add(details, 'summary', 'Current PATH');
      const output = add(details, 'pre');
      details.ontoggle = async () => {
        if (!details.open) return;
        try { output.textContent = (await livePath()).split(':').join('\n'); }
        catch (error) { output.textContent = error.message; }
      };
    }

    if (!startup) {
      add(body, 'p', 'Choose Bash, Zsh, Fish, or sh for guided startup file editing.');
      return;
    }
    const heading = add(body, 'p');
    heading.append('Startup file · ', add(heading, 'code', startup.filename));
    if (startup.problem) add(body, 'p', startup.problem);
    const tools = add(body, 'div', '', 'shell-settings-actions');
    button(tools, startup.exists === false ? 'Create and edit startup file' : 'Edit startup file', async () =>
      openFile(await request('edit', { filename: startup.filename })));
    if (places) button(tools, 'Places', places);
    if (openEnvironment) {
      button(tools, 'Open env', openEnvironment);
      return;
    }
    if (!startup.values) return;

    const fields = add(body, 'div', '', 'shell-settings-fields');
    const prefix = field(fields, 'Installation prefix · PREFIX', 'YHWH’s installation directory. Leave blank to use your shell’s default.', 'input', startup.values.prefix, 'prefix');
    const prefixes = field(fields, 'Additional prefixes', 'Each directory contributes its bin directory. Enter one prefix per line.', 'textarea', startup.values.prefixes.join('\n'), 'prefixes');
    const paths = field(fields, 'PATH directories', 'Enter one directory per line, in search order. These are searched before prefix bin directories.', 'textarea', startup.values.paths.join('\n'), 'paths');
    const actions = add(body, 'div', '', 'shell-settings-actions');
    const save = button(actions, 'Save to startup file', async () => {
      save.disabled = true;
      reload.disabled = true;
      status.textContent = '';
      try {
        const updated = await request('save', {
          filename: startup.filename, version: startup.version, prefix: prefix.value,
          prefixes: prefixes.value.split('\n'), paths: paths.value.split('\n'),
        });
        await load(`Saved to ${updated.filename}. Open a new shell to load these changes.`);
      } catch (error) {
        status.textContent = error.message;
        status.focus();
        reload.disabled = false;
        save.disabled = false;
      }
    });
  }

  void load();
}
