import './clouds.css';

export function showClouds({ modal, request, openFolder }) {
  const dialog = modal('Connect to a cloud', '<section class="clouds"></section>');
  const panel = dialog.querySelector('.clouds');
  panel.innerHTML = [
    '<form><label for="cloud-address">WebDAV address</label>',
    '<div><input id="cloud-address" type="text" spellcheck="false" autocomplete="off" placeholder="https://yhwhs.cloud/dav/main/" required>',
    '<button class="primary" type="submit">Add cloud</button></div>',
    '<small>Enter a server to browse it, or a folder URL to keep a local copy.</small></form>',
    '<p role="alert" hidden></p><div data-list></div>',
    '<small>Choose a folder to sync with YHWH Cloud while it runs. Start at /mnt/horeb or choose any dedicated folder. Removing a shortcut leaves files and sync settings intact.</small>'
  ].join('');
  const input = panel.querySelector('input');
  const list = panel.querySelector('[data-list]');
  const message = panel.querySelector('[role=alert]');
  let working = false;
  function button(group, name, action) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = name;
    control.onclick = action;
    group.append(control);
  }
  function render(rows) {
    list.replaceChildren();
    for (const {url, local, saved, connected} of rows) {
      const entry = document.createElement('article');
      const title = document.createElement('strong');
      title.textContent = decodeURIComponent(url.replace(/^https:\/\//,''));
      entry.append(title);
      if (local) {
        const path = document.createElement('code');
        path.textContent = local;
        entry.append(path);
      }
      const controls = document.createElement('div');
      button(controls, 'Browse WebDAV', () => perform('browse', url));
      button(controls, 'Website', () => perform('website', url));
      if (local) {
        button(controls, 'Local files', () => { dialog.close(); openFolder(local); });
        button(controls, connected ? 'YHWH Cloud' : 'Finish setup', () => perform('sync', url, local));
      }
      if (!connected) button(controls, local ? 'Change folder' : 'Choose folder', () => perform('choose',url));
      if (saved) button(controls, 'Forget shortcut', () => perform('forget',url));
      entry.append(controls);
      list.append(entry);
    }
  }

  async function perform(operation, ...args) {
    if (working) return;
    working = true;
    message.hidden = true;
    for (const b of panel.querySelectorAll('button')) b.disabled = true;
    try {
      const rows = await request(operation,...args);
      if (operation === 'save') input.value = '';
      render(rows);
    } catch (error) {
      message.textContent = error.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
      message.hidden = false;
    } finally {
      for (const b of panel.querySelectorAll('button')) b.disabled = false;
      working = false;
    }
  }
  panel.querySelector('form').onsubmit = e => { e.preventDefault(); perform('save',input.value); };
  input.focus();
  return perform('list');
}
