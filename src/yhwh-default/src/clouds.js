import { createElement, File, Folder } from 'lucide';
import { imageName } from '../../lib/file-mime.cjs';
import { mountViewer } from './viewers.js';
import './clouds.css';

function append(parent, tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

function address(url) {
  return decodeURIComponent(url.replace(/^https:\/\//, ''));
}

export function showClouds({ modal, request, openFolder, readPreview, openExternal }) {
  const dialog = modal('Connect to a cloud', '<section class="clouds"></section>');
  const panel = dialog.querySelector('.clouds');
  const error = append(panel, 'div');
  error.setAttribute('role', 'alert');
  const progress = append(panel, 'div');
  progress.setAttribute('role', 'status');
  const page = append(panel, 'div');
  let busy = false, viewer, browsing, poll;
  const active = () => dialog.open && panel.isConnected;
  const controls = parent => append(parent, 'div', '', 'cloud-actions');

  function button(parent, text, run, primary = false) {
    const node = append(parent, 'button', text, primary ? 'primary' : '');
    node.type = 'button';
    node.onclick = run;
    return node;
  }

  function clear() {
    clearInterval(poll);
    viewer?.dispose();
    viewer = null;
    page.replaceChildren();
    error.textContent = '';
    panel.closest('.dialog-body').scrollTop = 0;
  }

  function leave() {
    if (browsing) request('leave', browsing.url).catch(() => {});
    browsing = null;
  }

  // The same dialog node is also used by the palette and other tools.
  function closed() {
    if (active()) return;
    dialog.removeEventListener('close', closed);
    clearInterval(poll);
    viewer?.dispose();
    leave();
    page.replaceChildren();
  }
  dialog.addEventListener('close', closed);

  async function perform(label, action) {
    if (busy || !active()) return;
    busy = true;
    error.textContent = '';
    progress.textContent = label;
    page.inert = true;
    try {
      await action();
    } catch (failure) {
      error.textContent = failure.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
      if (active()) error.scrollIntoView({ block: 'nearest' });
    } finally {
      progress.textContent = '';
      page.inert = false;
      busy = false;
      if (active()) viewer?.root.focus({ preventScroll: true });
    }
  }

  const load = () => perform('Loading clouds…', async () => render(await request('list')));

  function render(rows) {
    if (!active()) return;
    leave();
    clear();
    const form = append(page, 'form');
    form.innerHTML = `
      <label for="cloud-address">WebDAV address</label>
      <div class="cloud-actions">
        <input id="cloud-address" type="text" spellcheck="false" autocomplete="off" placeholder="https://yhwhs.cloud/dav/main/" required>
        <button class="primary" type="submit">Add cloud</button>
      </div>
      <small>Add a server or a collection. Browse it here, then choose which folder to sync.</small>`;
    const input = form.querySelector('input');
    form.onsubmit = event => {
      event.preventDefault();
      perform('Adding cloud…', async () => render(await request('save', input.value)));
    };

    const cards = append(page, 'div');
    function display(current) {
      cards.replaceChildren();
      for (const row of current) cloudCard(cards, row);
    }
    display(rows);
    if (rows.some(row => row.paired)) {
      // Poll only while the list is open. Keep the address field and its selection intact.
      const snapshot = items => JSON.stringify(items, (key, value) => key === 'lastSync' ? undefined : value);
      let last = snapshot(rows);
      poll = setInterval(async () => {
        if (busy || !active() || !form.isConnected) return;
        const current = await request('list').catch(() => null);
        if (!current || busy || !active() || !form.isConnected) return;
        const next = snapshot(current);
        if (next !== last) {
          display(current);
          last = next;
        }
      }, 2500);
    }
  }

  function cloudCard(cards, row) {
    const { url, local, saved, connected, paired, username, status, error: reason } = row;
    const entry = append(cards, 'article');
    append(entry, 'strong', address(url));
    if (local) append(entry, 'code', local);
    if (paired) {
      const state = append(entry, 'small', [username, status].filter(Boolean).join(' · '));
      state.setAttribute('role', 'status');
      if (reason) append(entry, 'small', reason, 'cloud-error');
      if (!row.persistent && status !== 'Sign in')
        append(entry, 'small', 'This session only. Sign in again after restarting El.');
    } else if (connected) {
      append(entry, 'small', 'Managed by YHWH Cloud. Stop its sync before linking this folder in El.');
    }
    const actions = controls(entry);
    if (local) button(actions, 'Local files', () => perform('Opening folder…', async () => {
      await openFolder(local);
      if (active()) dialog.close();
    }), true);
    button(actions, 'Browse WebDAV', () => {
      if (paired && status !== 'Sign in') browse(row);
      else login(row);
    }, !local);
    if (paired) {
      if (status === 'Sign in') button(actions, 'Sign in', () => login(row));
      else if (row.pendingDeletes?.length) button(actions, 'Review deletions', () => review(row, true));
      else button(actions, 'Sync now', () => perform('Syncing…', async () => render(await request('sync', url, local))));
      button(actions, 'Disconnect', () => review(row, false));
    } else {
      if (connected) button(actions, 'YHWH Cloud', () => perform('Opening YHWH Cloud…', () => request('sync', url, local)));
      button(actions, 'Website', () => perform('Opening website…', () => request('website', url)));
      if (saved) button(actions, 'Forget shortcut', () => perform('Removing shortcut…', async () =>
        render(await request('forget', url))));
    }
  }

  function review(row, deletes) {
    clear();
    append(page, 'strong', address(row.url));
    append(page, 'code', row.local);
    if (deletes) {
      append(page, 'p', 'Sync paused. Review these deletions before applying them.');
      append(page, 'pre', row.pendingDeletes.join('\n'));
    } else append(page, 'p', 'Stop syncing and remove the sign-in from El? Local and remote files will stay in place.');
    const actions = controls(page);
    button(actions, 'Cancel', load);
    button(actions, deletes ? 'Apply deletions' : 'Stop sync', () => perform('Updating…', async () =>
      render(await request(deletes ? 'confirmDeletes' : 'disconnect', row.url, row.local))), true);
  }

  function login(row) {
    clear();
    button(page, '← All clouds', load);
    append(page, 'strong', address(row.url));
    const form = append(page, 'form', '', 'cloud-login');
    form.innerHTML = `
      <label>Username<input name="username" required autocomplete="username" spellcheck="false"></label>
      <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
      <button class="primary" type="submit">Sign in</button>`;
    const { username, password } = form.elements;
    username.value = row.username || '';
    (username.value ? password : username).focus();
    form.onsubmit = event => {
      event.preventDefault();
      const auth = { username: username.value, password: password.value };
      password.value = '';
      if (row.paired) perform('Reconnecting…', async () => render(await request('connect', row.url, { ...auth, local: row.local })));
      else browse(row, [], auth);
    };
  }

  function browse(row, trail = [], auth = {}) {
    const path = trail.at(-1) || '';
    const local = row.paired ? row.local : undefined;
    return perform('Reading remote folder…', async () => {
      const result = await request('inspect', row.url, { ...auth, path, local });
      if (!active()) { await request('leave', row.url); return; }
      browsing = row;
      directory({ row, trail, path, local, folder: result.url, entries: result.entries });
    });
  }

  function directory(view) {
    if (!active()) return;
    const { row, trail, folder, entries } = view;
    clear();
    const nav = controls(page);
    button(nav, '← All clouds', load);
    if (trail.length) button(nav, 'Up one folder', () => browse(row, trail.slice(0, -1)));
    button(nav, 'Refresh', () => browse(row, trail));
    append(page, 'strong', address(folder));
    if (row.paired) {
      append(page, 'small', 'Remote previews are read-only. Edit in Local files.');
    } else if (new URL(folder).pathname === '/dav/') {
      append(page, 'small', 'Open a collection to choose its local folder.');
    } else {
      button(controls(page), 'Choose local folder', () => chooseFolder(view), true);
      append(page, 'small', 'Open files to preview them. Choose a dedicated local folder to edit offline.');
    }
    const list = append(page, 'div', '', 'cloud-files');
    if (!entries.length) append(list, 'small', 'This folder is empty.');
    for (const entry of entries) {
      const open = button(list, entry.name, () => entry.directory
        ? browse(row, [...trail, entry.path]) : preview(view, entry));
      const icon = createElement(entry.directory ? Folder : File);
      icon.setAttribute('aria-hidden', 'true');
      open.prepend(icon);
    }
  }

  function chooseFolder(view) {
    const { row, folder, path } = view;
    return perform('Selecting folder…', async () => {
      const local = await request('pick');
      if (!local || !active()) return;
      clear();
      append(page, 'strong', address(folder));
      append(page, 'code', local);
      append(page, 'p', 'Merge both folders and keep them in sync while El runs. Changes and deletions will travel both ways. Hidden files and symbolic links are skipped.');
      if (row.connected) append(page, 'p', 'Stop YHWH Cloud sync for this folder before continuing.');
      const actions = controls(page);
      button(actions, 'Cancel', () => directory(view));
      button(actions, 'Start sync', () => perform('Connecting…', async () =>
        render(await request('connect', row.url, { path, local }))), true);
    });
  }

  function preview(view, entry) {
    const { row, entries, local } = view;
    const back = () => directory(view);
    return perform('Loading preview…', async () => {
      const path = await request('preview', row.url, { path: entry.path, local });
      if (!active()) return;
      const file = await readPreview(path);
      if (!active()) return;
      clear();
      button(page, '← Back to folder', back);
      append(page, 'strong', entry.name);
      const host = append(page, 'div', '', 'cloud-preview');
      if (file.kind === 'text') append(host, 'pre', file.content);
      else if (file.kind === 'binary') append(host, 'p', 'Preview unavailable. Sync this folder to open the file locally.');
      else {
        const images = entries.filter(item => !item.directory && imageName(item.name));
        const index = images.indexOf(entry);
        viewer = mountViewer(host, file, {
          source: file.url, external: () => perform('', () => openExternal(path)), close: back,
          adjacent: {
            list: async () => [images[index - 1], images[index + 1]],
            open: next => preview(view, next),
          },
        });
        host.onkeydown = event => {
          if (viewer?.handleKey(event)) { event.preventDefault(); event.stopPropagation(); }
        };
      }
    });
  }

  return load().then(() => { if (active()) page.querySelector('input')?.focus(); });
}
