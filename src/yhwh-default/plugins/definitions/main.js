const types = {
  bin: { title: 'Define an executable', example: 'show-work', call: 'definitionFiles.open("bin")' },
  lib: { title: 'Define an importable', example: 'work-functions', call: 'definitionFiles.open("lib")' },
  etc: { title: 'Write a config file', example: 'work.conf', call: 'definitionFiles.open("etc")' },
};
const shebang = '#!/usr/bin/env bash\n';

export default function installDefinitions(app) {
  const host = () => window.YHWH;
  const call = (...args) => window.yhwh.call(...args);
  const preview = app.workspaceCommandPreview;
  const dialog = document.createElement('dialog');
  dialog.id = 'workspace-definitions';
  dialog.setAttribute('aria-labelledby', 'workspace-definitions-title');
  dialog.innerHTML = `<header><h2 id="workspace-definitions-title"></h2></header>
  <form data-definition>
    <p><code data-destination></code></p>
    <label class="field"><span>Name</span><input name="name" autocomplete="off" spellcheck="false" required></label>
    <label class="field" data-language><span>Language</span><input name="language" value="bash" autocomplete="off" spellcheck="false" list="definition-languages"></label>
    <datalist id="definition-languages"><option value="bash"><option value="javascript"><option value="python"><option value="ruby"><option value="typescript"></datalist>
    <label class="field"><span>Contents</span><textarea name="content" rows="6" spellcheck="false"></textarea></label>
    <p role="alert"></p>
    <div class="dialog-actions"><button type="button" data-cancel>Cancel</button><button type="submit" class="primary">Create</button></div>
  </form>
  <form data-prefix hidden>
    <label class="field"><span>Installation directory</span><input name="directory" autocomplete="off" spellcheck="false" required></label>
    <p class="muted">Choose where new definitions go.</p>
    <p role="alert"></p>
    <div class="dialog-actions"><button type="button" data-cancel>Cancel</button><button type="submit" class="primary">Save prefix</button></div>
  </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('[data-definition]'), fields = form.elements;
  const prefixForm = dialog.querySelector('[data-prefix]'), prefixInput = prefixForm.elements.directory;
  const submit = form.querySelector('[type="submit"]'), error = form.querySelector('[role="alert"]');
  const prefixSubmit = prefixForm.querySelector('[type="submit"]'), prefixError = prefixForm.querySelector('[role="alert"]');
  let kind, origin, pending = false, destination, openRequest = 0, editAfterSave = true;
  const css = app.injectCSS(`
    #workspace-definitions { width: min(540px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; padding: 16px; border: 1px solid var(--line); border-radius: 10px; color: var(--text); background: var(--panel); }
    #workspace-definitions::backdrop { background: #0004; }
    #workspace-definitions h2 { margin: 0; font-size: 1rem; }
    #workspace-definitions [data-destination] { color: var(--muted); }
    #workspace-definitions .field { display: grid; gap: 4px; margin-block: 8px; }
    #workspace-definitions .field[hidden], #workspace-definitions [role="alert"]:empty { display: none; }
    #workspace-definitions textarea { resize: vertical; font: .9rem ui-monospace, monospace; }
  `);

  function displayPrefix(directory) {
    const home = host()?.initial?.home?.replace(/[\\/]$/, '');
    if (directory === home || home && (directory.startsWith(home + '/') || directory.startsWith(home + '\\'))) {
      return '~' + directory.slice(home.length);
    }
    return directory;
  }

  const readPrefix = tab => preview ? preview.readDefinitionPrefix(tab) : call('shell:prefix', tab.id, 'definitions-prefix');
  const setPrefix = (tab, value) => preview ? preview.saveDefinitionPrefix(tab, value) : call('shell:prefix', tab.id, 'set-definitions-prefix', value);

  async function browse(type, newTab = false) {
    const tab = host()?.active();
    if (!tab || !Object.hasOwn(types, type)) return;
    const prefix = await readPrefix(tab);
    const path = prefix.replace(/[/\\]$/, '') + '/' + type;
    const entry = await call('path:stat', path).catch(error => {
      if (!error.message.includes('ENOENT')) throw error;
      throw new Error(`${displayPrefix(path)} does not exist.`);
    });
    if (!entry.directory) throw new Error(`${displayPrefix(path)} is not a directory.`);
    await app.showFilesAt(entry.path, { tab, newTab });
  }

  async function create(type, { name, language = 'bash', content, tab = host()?.active() } = {}) {
    if (!Object.hasOwn(types, type)) throw new Error('Choose bin, lib, or etc.');
    if (content !== undefined && (typeof content !== 'string' || content.includes('\0'))) throw new Error('Enter plain text for the file.');
    if (!tab) throw new Error('Open a workspace tab first.');
    const directory = await readPrefix(tab);
    try { await call('file:create', directory, true); }
    catch (failure) {
      const entry = await call('path:stat', directory).catch(() => null);
      if (!entry?.directory) throw failure;
    }
    const result = await call('name:create', tab.id, { directory, kind: 'thing', type, name, language, content });
    if (preview && content !== undefined) {
      const empty = type === 'bin' ? shebang : '';
      const source = type === 'bin' && !content.startsWith('#!') ? empty + content : content;
      const file = await app.files.read(result.path);
      if (file.content !== source) {
        if (file.content !== empty) throw new Error('The new file changed. Open it to review the contents.');
        await app.files.save(result.path, source, file.modified);
      }
    }
    return result;
  }

  function showDestination() {
    const language = fields.language.value.trim();
    const subdirectory = kind === 'lib' && language ? `${language}/` : '';
    form.querySelector('[data-destination]').textContent = destination
      ? `${displayPrefix(destination).replace(/[\\/]$/, '')}/${kind}/${subdirectory}` : 'Reading PREFIX…';
  }

  async function open(type, { name = '', language = 'bash', content, edit = true } = {}) {
    if (!Object.hasOwn(types, type) || document.querySelector('dialog[open]')) return;
    const tab = host()?.active();
    if (!tab) return;
    origin = tab;
    kind = type;
    editAfterSave = edit;
    const request = ++openRequest;
    form.hidden = false;
    prefixForm.hidden = true;
    dialog.querySelector('h2').textContent = types[type].title;
    form.querySelector('[data-language]').hidden = type !== 'lib';
    fields.language.required = type === 'lib';
    fields.language.value = language;
    fields.name.placeholder = types[type].example;
    fields.name.value = name;
    fields.content.value = content ?? (type === 'bin' ? shebang : '');
    error.textContent = '';
    destination = undefined;
    submit.disabled = true;
    showDestination();
    dialog.showModal();
    fields.name.focus();
    try {
      const prefix = await readPrefix(tab);
      if (request !== openRequest || !dialog.open) return;
      destination = prefix;
      showDestination();
      submit.disabled = false;
    } catch (failure) {
      if (request === openRequest && dialog.open) error.textContent = report(failure);
    }
  }

  function report(error) { return error.message.replace(/^Error invoking remote method '[^']+': Error: /, ''); }

  async function openPrefix() {
    if (document.querySelector('dialog[open]')) return;
    const tab = host()?.active();
    if (!tab) return;
    const request = ++openRequest;
    origin = tab;
    form.hidden = true;
    prefixForm.hidden = false;
    dialog.querySelector('h2').textContent = '$PREFIX';
    prefixInput.value = '';
    prefixSubmit.disabled = true;
    prefixError.textContent = '';
    dialog.showModal();
    prefixInput.focus();
    try {
      const prefix = await readPrefix(tab);
      if (request !== openRequest || !dialog.open) return;
      if (!prefixInput.value) prefixInput.value = displayPrefix(prefix);
      prefixSubmit.disabled = false;
    } catch (failure) {
      if (request === openRequest && dialog.open) prefixError.textContent = report(failure);
    }
  }

  fields.language.oninput = showDestination;
  for (const cancel of dialog.querySelectorAll('[data-cancel]')) cancel.onclick = () => { if (!pending) dialog.close(); };
  dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
  form.onsubmit = async event => {
    event.preventDefault();
    if (pending || submit.disabled) return;
    const tab = origin;
    const { name, language, content } = fields;
    error.textContent = '';
    pending = submit.disabled = true;
    form.querySelector('[data-cancel]').disabled = true;
    try {
      const result = await create(kind, { name: name.value.trim(), language: language.value.trim(), content: content.value, tab });
      dialog.close();
      if (!editAfterSave) {
        window.dispatchEvent(new Event('yhwh:bin-change'));
        return;
      }
      if (!host().tabs.includes(tab)) return;
      const separateTab = Boolean(tab.file || tab.worldRoot || tab.dirty || tab !== host().active());
      await host().openFile(result.path, tab, { edit: true, keepDirectory: true, newTab: separateTab });
    } catch (failure) {
      if (dialog.open) error.textContent = report(failure);
      else app.notice(failure.message);
    } finally {
      pending = submit.disabled = form.querySelector('[data-cancel]').disabled = false;
    }
  };
  prefixForm.onsubmit = async event => {
    event.preventDefault();
    if (pending || prefixSubmit.disabled) return;
    pending = prefixSubmit.disabled = prefixInput.disabled = true;
    const cancel = prefixForm.querySelector('[data-cancel]');
    cancel.disabled = true;
    prefixError.textContent = '';
    try {
      const directory = await setPrefix(origin, prefixInput.value);
      dialog.close();
      app.notice(`Definitions will be saved under ${displayPrefix(directory)}.`);
    } catch (failure) { prefixError.textContent = report(failure); }
    finally { pending = prefixSubmit.disabled = prefixInput.disabled = cancel.disabled = false; }
  };

  const api = { create, open, openPrefix, browse };
  function expose() { if (host()) host().definitionFiles = api; }
  expose();
  window.addEventListener('yhwh:ready', expose, { once: true });
  const removers = [app.addCommand({ id: 'define-prefix', name: 'Set installation prefix', implementation: 'definitionFiles.openPrefix()', run: openPrefix })];
  if (app.interface !== 'mobile') removers.push(app.addCommand({ id: 'write-shell-action', name: '#! · Write an action', run: () => open('bin', { edit: false }) }));
  for (const [type, { title, call: implementation }] of Object.entries(types)) {
    const id = `browse-prefix-${type}`, name = `Open $PREFIX/${type} in Files`;
    removers.push(app.addCommand({ id, name, implementation: `definitionFiles.browse(${JSON.stringify(type)})`, run: () => browse(type) }));
    removers.push(app.addCommand({ id: `define-${type}`, name: title, implementation, run: () => open(type) }));
  }
  return () => {
    if (host()?.definitionFiles === api) delete host().definitionFiles;
    window.removeEventListener('yhwh:ready', expose);
    for (const remove of removers) remove();
    dialog.remove(); css();
  };
}
