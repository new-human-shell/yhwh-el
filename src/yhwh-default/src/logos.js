import { asText, quote } from '../../lib/initial.mjs';
import './logos.css';

const sections = [
  ['aliases', 'Aliases'],
  ['functions', 'Shell functions'],
  ['scripts', '~/bin'],
];

export function installLogos(app, { mobile, call, modal, openBin }) {
  app.addCommand({ id: 'logos', name: 'logos · Shell environment', run: open });

  async function open() {
    const tab = app.active();
    const dialog = modal('logos', `<section class="logos">
      <form class="logos-prompt">
        <label for="logos-source" aria-hidden="true">~ $</label>
        <input id="logos-source" aria-label="Shell command" placeholder="Enter a command" spellcheck="false" autocomplete="off" required>
        <button class="primary">Run</button>
      </form>
      <pre class="logos-output" aria-live="polite" hidden></pre>
      <input type="search" aria-label="Filter commands" placeholder="Filter commands" data-filter>
      <nav class="logos-sections" aria-label="Shell command types">
        ${sections.map(([id, label], index) => `<button type="button" data-section="${id}" aria-pressed="${index === 0}">${label}${id === 'scripts' ? '<small>Sort of</small>' : ''}</button>`).join('')}
      </nav>
      <div class="logos-directory" hidden><code></code><button type="button" data-browse>Open in Files</button></div>
      <div class="logos-commands" aria-label="Commands"></div>
      <footer><span data-location></span><button type="button" data-bin>bin</button></footer>
      <p role="alert" hidden></p>
    </section>`);
    const panel = dialog.querySelector('.logos');
    const source = panel.querySelector('#logos-source');
    const filter = panel.querySelector('[data-filter]');
    const list = panel.querySelector('.logos-commands');
    const directory = panel.querySelector('.logos-directory');
    const output = panel.querySelector('.logos-output');
    const form = panel.querySelector('form');
    const controls = [...panel.querySelectorAll('[data-section]')];
    const isOpen = () => panel.isConnected && dialog.open && app.active() === tab;
    let current = 'aliases', catalog, generation = 0;

    function error(reason) {
      if (!isOpen()) { app.notice(reason.message); return; }
      const alert = panel.querySelector('[role="alert"]');
      alert.textContent = reason.message;
      alert.hidden = false;
    }

    function render() {
      if (!isOpen()) return;
      const term = filter.value.trim().toLocaleLowerCase();
      const names = [...new Set(catalog?.[current] || [])].filter(name => name.toLocaleLowerCase().includes(term))
        .sort((a, b) => a.localeCompare(b));
      directory.hidden = current !== 'scripts' || !catalog?.bin;
      directory.querySelector('code').textContent = catalog?.bin || '';
      for (const button of controls) button.setAttribute('aria-pressed', String(button.dataset.section === current));
      list.replaceChildren();
      for (const name of names) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = name;
        button.onclick = () => {
          if (current === 'scripts') {
            const path = mobile ? '~/bin/' + name : catalog.bin.replace(/[/\\\\]$/, '') + '/' + name;
            source.value = quote(path);
          } else {
            source.value = /^[\p{L}\p{N}_.+,:%-]+$/u.test(name) ? name : quote(name);
          }
          source.focus();
        };
        list.append(button);
      }
      if (!names.length) {
        const message = document.createElement('p');
        message.textContent = catalog?.message || (term ? 'No matching commands.' : catalog ? {
          aliases: 'No aliases in this shell.', functions: 'No shell functions available.', scripts: 'No commands installed here.',
        }[current] : 'Loading shell environment…');
        list.append(message);
      }
    }

    async function refresh() {
      const request = ++generation;
      let next;
      if (mobile) {
        await app.initial.reload();
        const entries = app.initial.catalog();
        next = {
          bin: app.initial.bin,
          aliases: entries.filter(item => item.kind === 'Initials').map(item => item.name),
          functions: [],
          scripts: entries.filter(item => item.kind === 'Words' && !item.sample).map(item => item.name),
        };
      } else {
        next = await call('shell:prefix', tab.id, 'logos');
      }
      if (request !== generation || !isOpen()) return;
      catalog = next;
      form.hidden = Boolean(next.message);
      render();
    }

    for (const button of controls) button.onclick = () => { current = button.dataset.section; render(); };
    filter.oninput = render;
    panel.querySelector('[data-location]').textContent = mobile
      ? 'App workspace · sh' : 'Current tab shell';
    panel.querySelector('[data-bin]').onclick = () => { dialog.close(); app.run('initial-actions'); };
    panel.querySelector('[data-browse]').onclick = async () => {
      try {
        const bin = await call('shell:prefix', tab.id, 'bin');
        if (!isOpen()) return;
        dialog.close();
        await openBin(tab, bin);
      } catch (reason) { error(reason); }
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (!source.value.trim()) return;
      const run = form.querySelector('button');
      run.disabled = true;
      panel.querySelector('[role="alert"]').hidden = true;
      output.hidden = true;
      try {
        if (mobile) {
          output.textContent = asText(await app.initial.run(source.value, { collectOutput: true })) || 'Done.';
          output.hidden = false;
          await app.refresh();
          await refresh();
        } else {
          dialog.close();
          await app.focusTerminal(tab);
          await call('terminal:run', tab.id, source.value);
        }
      } catch (reason) { error(reason); }
      finally { run.disabled = false; }
    };
    if (!mobile) {
      const unsubscribe = app.on('shell-commands', () => { if (isOpen()) refresh().catch(error); });
      dialog.addEventListener('close', unsubscribe, { once: true });
    }
    render();
    await refresh().catch(error);
  }
}
