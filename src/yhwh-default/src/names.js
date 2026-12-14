const placeTypes = [
  ['none', 'Anarchic · ordinary directory'],
  ['civ', 'Civilized · bin, lib, etc'],
  ['custom', 'Custom architecture'],
];
const thingTypes = [
  ['skill', 'Skill · SKILL.md'],
  ['bin', 'bin · Executable'],
  ['lib', 'lib · Importable'],
  ['etc', 'etc · Text'],
  ['all', 'all · Bash'],
  ['custom', 'Custom type'],
];

export function namesUI({ modal, call, active, escape, open, resolveDirectory, enteredDirectory, displayDirectory, within, mobile, notice }) {
  const options = types => types.map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
  const report = (form, message = '') => {
    form.querySelector('[role="alert"]').textContent = message;
  };
  async function create(request, tab = active()) {
    const directory = resolveDirectory(request.directory || tab.cwd, tab);
    const result = await call('name:create', tab.id, { ...request, directory });
    await open(result, tab);
    return result.path;
  }
  async function createNameless() {
    const tab = active(), directory = tab.cwd;
    const existing = new Set(tab.entries.map(entry => entry.name));
    for (let number = 0; ; number++) {
      const name = number ? `Nameless ${number}` : 'Nameless';
      if (existing.has(name)) continue;
      let result;
      try { result = await call('name:create', tab.id, { directory, kind: 'thing', type: 'plain', name }); }
      catch (error) {
        if (error.code === 'EEXIST' || /\bEEXIST:|A file with that name already exists\.$/.test(error.message)) continue;
        throw error;
      }
      await open(result, tab, { keepDirectory: true, keepDraft: true });
      return result.path;
    }
  }
  function add({ directory, kind = 'thing', type: initialType, agent = 'codex' } = {}) {
    const tab = active(), here = directory || tab.cwd;
    const label = path => displayDirectory(path, tab);
    const dialog = modal(initialType && kind === 'place' ? 'Add place' : 'Add name', `<form class="names-form">
      <label class="field"><span>Add a</span><select name="kind"><option value="thing">Thing</option><option value="place">Place</option></select></label>
      <label class="field"><span data-type-label>Type</span><select name="type"></select></label>
      <label class="field" data-custom hidden><span>Custom type</span><input name="custom" autocomplete="off"></label>
      <label class="field" data-language hidden><span>Library language</span><input name="language" value="bash" autocomplete="off"></label>
      <label class="field"><span>Name</span><input name="name" required autofocus autocomplete="off"></label>
      <label class="field" data-skill hidden><span>When to use this skill</span><input name="description" maxlength="1024" autocomplete="off"></label>
      <label class="field" data-agent hidden><span>Agent</span><select name="agent"><option value="codex">Codex</option><option value="claude">Claude Code</option></select></label>
      <label class="field"><span data-directory-label>In directory</span><input name="directory" list="name-places" value="${escape(label(here))}" required autocomplete="off"></label>
      <datalist id="name-places"></datalist>
      <p class="muted" data-description></p>
      <p role="alert"></p>
      <div class="dialog-actions"><button type="button" data-cancel>Cancel</button><button type="submit" class="primary">Create</button></div>
    </form>`);
    const form = dialog.querySelector('form'), fields = form.elements;
    const create = form.querySelector('[type="submit"]');
    let prefixes = [], suggested = label(here);
    function describe() {
      const place = fields.kind.value === 'place', type = fields.type.value;
      const custom = type === 'custom', library = !place && type === 'lib';
      const skill = !place && type === 'skill', named = !place && type !== 'plain' && !skill;
      form.querySelector('[data-custom]').hidden = !custom;
      form.querySelector('[data-language]').hidden = !library;
      form.querySelector('[data-skill]').hidden = form.querySelector('[data-agent]').hidden = !skill;
      fields.custom.required = custom;
      fields.language.required = library;
      fields.description.required = skill;
      fields.name.placeholder = skill ? 'review-changes' : '';
      form.querySelector('[data-directory-label]').textContent = named ? 'In place' : 'In directory';
      const best = named && !directory
        ? prefixes.filter(prefix => within(here, prefix)).sort((a, b) => b.length - a.length)[0] || here : here;
      if (fields.directory.value === suggested) fields.directory.value = label(best);
      suggested = label(best);
      form.querySelector('[data-description]').textContent = ({
        none: 'An ordinary directory.',
        civ: 'A directory with bin, lib and etc. Enable it from Places.',
        plain: 'A file in this directory.',
        skill: `Reusable instructions in ${fields.agent.value === 'claude' ? '.claude' : '.agents'}/skills/NAME/SKILL.md.`,
        bin: 'An executable file in bin/.',
        lib: 'An importable file in lib/ for the selected language.',
        etc: 'A text file in etc/.',
        all: 'One Bash definition with entries in bin, lib/bash and etc.',
        custom: place ? 'An architecture name for this place.' : 'A text file under the directory named for this type.',
      })[type];
    }
    function chooseKind(type) {
      const place = fields.kind.value === 'place';
      form.querySelector('[data-type-label]').textContent = place ? 'Architecture' : 'Type';
      fields.type.innerHTML = place ? options(placeTypes)
        : `<option value="plain">Plain file</option><optgroup label="Name">${options(thingTypes)}</optgroup>`;
      if (type) fields.type.value = type;
      describe();
    }
    fields.kind.value = kind;
    fields.agent.value = agent === 'claude' ? 'claude' : 'codex';
    fields.agent.onchange = describe;
    fields.kind.onchange = () => chooseKind();
    fields.type.onchange = describe;
    chooseKind(initialType);
    fields.name.focus();
    call('prefix:list', tab.id).then(directories => {
      if (!form.isConnected || !dialog.open) return;
      prefixes = directories;
      form.querySelector('datalist').replaceChildren(...directories.map(path => new Option(label(path), label(path))));
      describe();
    }).catch(() => {});
    form.querySelector('[data-cancel]').onclick = () => dialog.close();
    form.onsubmit = async event => {
      event.preventDefault();
      if (create.disabled) return;
      report(form);
      create.disabled = true;
      try {
        const path = await enteredDirectory(fields.directory.value, tab);
        if (!form.isConnected || !dialog.open) return;
        const request = {
          directory: path, kind: fields.kind.value, name: fields.name.value,
          type: fields.type.value === 'custom' ? fields.custom.value.trim() : fields.type.value,
          language: fields.type.value === 'lib' ? fields.language.value.trim() : 'bash',
          agent: fields.agent.value, description: fields.description.value,
        };
        const result = await call('name:create', tab.id, request);
        if (form.isConnected && dialog.open) dialog.close();
        await open(result, tab, { keepDirectory: request.type === 'skill' });
      } catch (error) {
        if (form.isConnected && dialog.open) report(form, error.message);
        else notice(error.message);
      } finally { create.disabled = false; }
    };
  }

  async function places() {
    const tab = active();
    const label = path => escape(displayDirectory(path, tab));
    const prefixes = await call('prefix:list', tab.id);
    if (active() !== tab) return;
    const dialog = modal('Places', `<form class="names-form">
      <p class="muted">${mobile()
        ? 'Initial searches these bin folders for its scripts. Native commands run on a Unix host.'
        : 'Enabled places add their bin, lib and etc search paths to Bash.'}</p>
      <div class="place-list"></div>
      <nav class="place-kinds" aria-label="Find names by type">
        <button type="button" data-browse="bin" title="Executables">bin</button>
        <button type="button" data-browse="lib" title="Importable files">lib</button>
        <button type="button" data-browse="etc" title="Text files">etc</button>
      </nav>
      <label class="field"><span>Civilized place</span><input name="directory" value="${label(tab.cwd)}" required autocomplete="off"></label>
      <p role="alert"></p>
      <div class="dialog-actions"><button type="button" data-add-place>Add place</button><button type="submit" class="primary">Enable</button></div>
    </form>`);
    const form = dialog.querySelector('form'), list = form.querySelector('.place-list');
    function render(directories) {
      list.innerHTML = directories.length ? directories.map((path, index) => `<div class="place-row">
        <code title="${label(path)}">${label(path)}</code>
        <button type="button" data-open-place="${index}" aria-label="Open ${label(path)}">Open</button>
        <button type="button" data-disable-place="${index}" aria-label="Disable ${label(path)}">Disable</button>
      </div>`).join('') : '<p class="muted">No enabled places.</p>';
      for (const button of list.querySelectorAll('[data-open-place]')) button.onclick = async () => {
        try {
          await open({ path: directories[Number(button.dataset.openPlace)], directory: true }, tab);
          if (form.isConnected && dialog.open) dialog.close();
        } catch (error) { report(form, error.message); }
      };
      for (const button of list.querySelectorAll('[data-disable-place]')) button.onclick = () => update(directories[Number(button.dataset.disablePlace)], false);
    }
    async function update(path, enabled) {
      const controls = [...form.querySelectorAll('button')];
      for (const button of controls) button.disabled = true;
      report(form);
      try { render(await call('prefix:set', tab.id, path, enabled)); }
      catch (error) { report(form, error.message); }
      finally { for (const button of controls) button.disabled = false; }
    }
    form.querySelector('[data-add-place]').onclick = () => add({ kind: 'place' });
    for (const button of form.querySelectorAll('[data-browse]')) button.onclick = () => browse(button.dataset.browse).catch(error => report(form, error.message));
    form.onsubmit = async event => {
      event.preventDefault();
      try {
        const directory = await enteredDirectory(form.elements.directory.value, tab);
        if (form.isConnected && dialog.open) await update(directory, true);
      } catch (error) { report(form, error.message); }
    };
    render(prefixes);
  }

  async function browse(type) {
    const tab = active();
    const places = await call('prefix:list', tab.id);
    const definitions = type === 'bin' && !mobile()
      ? await call('shell:prefix', tab.id, 'definitions-prefix').catch(() => null)
      : null;
    if (active() !== tab) return;
    const folders = [...new Set([definitions, ...places].filter(Boolean))]
      .map(path => resolveDirectory(path.replace(/[/\\]$/, '') + '/' + type, tab))
      .filter(path => !tab.worldRoot || within(path, tab.worldRoot));
    const dialog = modal(`Find names in ${type}`, `<form class="names-form">
      <label class="field"><span>Find by name</span><input type="search" autocomplete="off" autofocus></label>
      <p role="alert"></p>
      <div class="place-list" aria-live="polite"><p class="muted">Looking in enabled places…</p></div>
    </form>`);
    const form = dialog.querySelector('form'), list = form.querySelector('.place-list');
    const search = form.querySelector('input');
    search.focus();
    form.onsubmit = event => { event.preventDefault(); list.querySelector('button')?.click(); };
    async function entries(folder) {
      try { return (await call('directory:list', tab.id, folder)).filter(entry => !entry.broken); }
      catch { return []; }
    }
    const groups = await Promise.all(folders.map(async folder => {
      const items = await entries(folder);
      if (type === 'lib') {
        const scoped = await Promise.all(items.filter(item => item.directory).map(item => entries(item.path)));
        items.push(...scoped.flat());
      }
      return items;
    }));
    const items = groups.flat();
    function render() {
      const query = search.value.toLocaleLowerCase();
      const matches = items.filter(item => item.name.toLocaleLowerCase().includes(query)).slice(0, 100);
      list.innerHTML = matches.map((item, index) => `<div class="place-row">
        <button type="button" data-open-name="${index}">${escape(item.name)}${item.directory ? '/' : ''}</button>
        <code title="${escape(displayDirectory(item.path, tab))}">${escape(displayDirectory(item.path, tab))}</code>
      </div>`).join('') || '<p class="muted">No matching names.</p>';
      for (const button of list.querySelectorAll('[data-open-name]')) button.onclick = async () => {
        try {
          await open(matches[Number(button.dataset.openName)], tab);
          if (dialog.open && form.isConnected) dialog.close();
        } catch (error) { report(form, error.message); }
      };
    }
    if (form.isConnected && dialog.open) { search.oninput = render; render(); }
  }

  return { add, create, createNameless, places, browse };
}
