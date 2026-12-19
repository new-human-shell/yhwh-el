import { fileIcons, fileIconFor } from './file-icons.js';
import './clouds.css';

export function showClouds({ modal, escape, humanSize, request, pick, openLocal, openWebsite }) {
  const dialog = modal('Connect to a cloud', '<section class="cloud-view"><div class="cloud-content"></div><div role="status"></div><div role="alert"></div></section>');
  const view = dialog.querySelector('.cloud-view'), content = view.querySelector('.cloud-content');
  const progress = view.querySelector('[role="status"]'), warning = view.querySelector('[role="alert"]');
  let refresh, busy = false;
  const active = () => view.isConnected && dialog.open;
  // The command palette reuses this dialog. Its queued close event may
  // fire just after the cloud menu opens.
  function closed() {
    if (active()) return;
    dialog.removeEventListener('close', closed);
    clearInterval(refresh);
    view.replaceChildren();
  }
  dialog.addEventListener('close', closed);

  async function run(task, message = '') {
    if (busy || !active()) return;
    warning.textContent = '';
    progress.textContent = message;
    busy = true;
    content.inert = true;
    try { await task(); }
    catch (error) { warning.textContent = error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''); }
    finally {
      busy = content.inert = false;
      progress.textContent = '';
      content.querySelector('[autofocus]')?.focus();
    }
  }

  function render(html) {
    clearInterval(refresh);
    content.innerHTML = html;
    if (active()) view.closest('.dialog-body').scrollTop = 0;
  }

  function on(selector, task, message) {
    const button = content.querySelector(selector);
    if (button) button.onclick = () => run(task, message);
  }

  async function list() {
    const { entries, secure } = await request('list');
    if (!entries.length) return login(secure);
    render(entries.map((entry, index) => `
      <div class="cloud-entry" data-index="${index}">
        <button class="cloud-title" data-browse>${fileIcons.cloud}<span>${escape(entry.label)}
          <small>${escape(entry.username)} · ${escape(entry.url)}</small></span>${fileIcons.expand}</button>
        ${entry.local ? `<button class="cloud-title" data-local>${fileIcons.folder}<span>${escape(entry.local)}
          <small>${escape(entry.remote)}</small></span></button>` : ''}
        <div class="cloud-controls">
          <small data-status>${escape(entry.status)}</small>
          ${entry.local && !entry.locked ? `<button data-toggle>${entry.watching ? 'Pause' : 'Resume'}</button>` : ''}
          <button data-web>Website</button><button data-login>Sign in</button><button data-forget>Forget</button>
        </div>
      </div>`).join('') + '<div class="dialog-actions"><button class="primary" data-add>Add a cloud</button></div>');
    on('[data-add]', () => login(secure, null, true));
    for (const [index, entry] of entries.entries()) {
      const row = '[data-index="' + index + '"] ';
      const { id, local, locked, watching, url } = entry;
      on(row + '[data-browse]', () => locked ? login(secure, entry, true) : browse(entry), locked ? '' : 'Reading WebDAV…');
      on(row + '[data-web]', () => openWebsite(new URL('/.dashboard/', url).href));
      on(row + '[data-login]', () => login(secure, entry, true));
      on(row + '[data-local]', async () => { await openLocal(local); if (active()) dialog.close(); });
      on(row + '[data-toggle]', async () => { await request(watching ? 'pause' : 'resume', { id }); await list(); });
      on(row + '[data-forget]', () => {
        render(`<p>Forget ${escape(entry.label)}? This stops sync. All files on disk and on the server stay where they are.</p>
          <div class="dialog-actions"><button data-cancel>Cancel</button><button class="primary" data-remove>Forget cloud</button></div>`);
        on('[data-cancel]', list);
        on('[data-remove]', async () => { await request('forget', { id }); await list(); });
      });
    }
    if (!active()) return;
    refresh = setInterval(async () => {
      if (!active() || busy) return;
      try {
        const current = await request('list');
        for (const item of current.entries) {
          const row = content.querySelector('[data-index="' + entries.findIndex(saved => saved.id === item.id) + '"]');
          if (!row) continue;
          row.querySelector('[data-status]').textContent = item.status;
          const old = entries.find(saved => saved.id === item.id);
          if (item.watching !== old.watching) return run(list);
        }
      } catch (error) { warning.textContent = error.message; }
    }, 2000);
  }

  function login(secure, entry = null, back = false) {
    render(`<form autocomplete="off">
      ${entry ? `<p>${escape(entry.username)} · ${escape(entry.url)}</p>` : `
        <label class="field"><span>Server or WebDAV folder</span><input autofocus name="url" required value="https://yhwhs.cloud" placeholder="https://notes.example.org/dav/" autocapitalize="none" spellcheck="false"></label>
        <label class="field"><span>Name (optional)</span><input name="label" placeholder="My cloud"></label>
        <label class="field"><span>Username</span><input required name="username" autocapitalize="none" spellcheck="false"></label>`}
      <label class="field"><span>Password</span><input required type="password" name="password" ${entry ? 'autofocus' : ''}></label>
      ${secure ? '<label><input name="remember" type="checkbox"> Remember with the system keyring</label>'
        : '<small>System keyring unavailable. Sign in again after restarting El.</small>'}
      <p>Browse over HTTPS. Choose a folder to sync when you’re ready.</p>
      <div class="dialog-actions">${back ? '<button type="button" data-back>Clouds</button>' : ''}<button class="primary">Connect</button></div>
    </form>`);
    on('[data-back]', list);
    content.querySelector('form').onsubmit = event => {
      event.preventDefault();
      const form = event.currentTarget;
      const input = Object.fromEntries(new FormData(form));
      form.elements.password.value = '';
      run(async () => {
        const result = await request(entry ? 'login' : 'add', { id: entry?.id, ...input });
        const account = (await request('list')).entries.find(saved => saved.id === result.id);
        await browse(account, [], result.items);
      }, 'Connecting…');
    };
  }

  async function browse(entry, parts = [], cached) {
    const { id, url, label } = entry;
    const items = cached || await request('listFiles', { id, parts });
    const canSync = parts.length || new URL(url).pathname !== '/dav/';
    render(`<div class="cloud-controls">
      <button data-back>‹ Clouds</button>
      <button data-refresh title="Refresh" aria-label="Refresh">${fileIcons.refresh}</button>
      ${canSync ? '<button data-sync class="primary">Sync this folder</button>' : '<small>Choose a remote folder</small>'}
    </div>
    <div class="cloud-path">${[label, ...parts].map((part, i) => `<button data-depth="${i}">${escape(part)}</button>`).join(' / ')}</div>
    <div class="cloud-files">${items.map((item, i) => `
      <button data-item="${i}">${fileIconFor(item)}<span>${escape(item.name)}</span>
        ${item.directory ? fileIcons.expand : item.size == null ? '' : '<small>' + escape(humanSize(item.size)) + '</small>'}
      </button>`).join('') || '<p>Empty directory.</p>'}</div>`);
    on('[data-back]', list);
    on('[data-refresh]', () => browse(entry, parts), 'Refreshing…');
    on('[data-sync]', () => pair(entry, parts, items));
    for (const button of content.querySelectorAll('[data-depth]'))
      button.onclick = () => run(() => browse(entry, parts.slice(0, Number(button.dataset.depth))), 'Reading WebDAV…');
    for (const button of content.querySelectorAll('[data-item]')) {
      const file = items[Number(button.dataset.item)], path = [...parts, file.name];
      button.onclick = () => run(async () => {
        if (file.directory) return browse(entry, path);
        const { image, text } = await request('preview', { id, parts: path });
        render(`<div class="cloud-controls"><button data-back>‹ Back</button><small>Remote · Read only</small></div>
          <h3>${escape(file.name)}</h3>${image ? '<img alt="Remote preview">' : '<pre></pre>'}`);
        if (image) content.querySelector('img').src = image;
        else content.querySelector('pre').textContent = text;
        on('[data-back]', () => browse(entry, parts, items));
      }, 'Reading WebDAV…');
    }
  }

  async function pair(entry, parts, items) {
    const { id } = entry;
    const { remote, suggested } = await request('suggest', { id, parts });
    let local = entry.remote === remote && entry.local || suggested;
    render(`<small>Remote</small><code>${escape(remote)}</code>
      <small>Local</small><code data-folder>${escape(local)}</code>
      <button data-choose>${fileIcons.folder} Choose folder…</button>
      <p>Files in both folders will sync in the background while El is running. Existing local files may be uploaded.
      ${entry.local ? 'This replaces the previous pairing. Local files stay in place.' : ''}</p>
      <div class="dialog-actions"><button data-back>Cancel</button><button class="primary" data-start>Start sync</button></div>`);
    on('[data-back]', () => browse(entry, parts, items));
    on('[data-choose]', async () => {
      const chosen = await pick();
      if (chosen) content.querySelector('[data-folder]').textContent = local = chosen;
    });
    on('[data-start]', async () => {
      await request('sync', { id, parts, local });
      await list();
    }, 'Checking folders…');
  }

  return run(list);
}
