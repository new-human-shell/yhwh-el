import './man-mode.css';

const sections = [
  ['Commands', 'Programs you run from the shell'],
  ['System calls', 'The kernel interface for programs'],
  ['Library calls', 'Functions provided by libraries'],
  ['Devices', 'Device files and special files'],
  ['File formats', 'Configuration and data formats'],
  ['Games', 'Games and programs for recreation'],
  ['Overviews', 'Conventions, standards, and reference guides'],
  ['Administration', 'Commands for maintaining the system'],
  ['Kernel interfaces', 'Kernel routines and developer interfaces'],
];

const pageTitle = page => `${page.name}(${page.section})`;
const pageSize = 100;

function findPages(pages, value, section) {
  const query = value.trim().toLowerCase().replace(/^man\s+/, '');
  const numbered = /^(?:([0-9nlo][a-z\d]*)\s+(.+)|(.+?)\(([0-9nlo][a-z\d]*)\)?)$/.exec(query);
  const wanted = numbered?.[1] || numbered?.[4] || section;
  const prefix = numbered?.[2] || numbered?.[3] || query;
  const matches = pages.filter(page => (!wanted || page.section.startsWith(wanted)) && page.name.toLowerCase().startsWith(prefix));
  if (wanted) return matches.map(page => ({ ...page, title: pageTitle(page), detail: page.file }));
  const names = new Map();
  for (const page of matches) {
    const name = names.get(page.name);
    if (name) name.sections.push(page.section);
    else names.set(page.name, { ...page, title: page.name, sections: [page.section], nameOnly: true });
  }
  return [...names.values()].map(page => ({ ...page, detail: page.sections.map(section => `(${section})`).join(' ') }));
}

export default function createManualMode({ container, call }) {
  container.classList.add('man-mode');
  container.setAttribute('aria-label', 'Manuals');
  container.innerHTML = `
    <header class="man-toolbar">
      <button type="button" data-man-sections>‹ Sections</button>
      <label class="man-search"><span>Manuals</span>
        <input type="search" aria-label="Search manuals" autocomplete="off" placeholder="Find a manual by name">
      </label>
      <label class="man-scope" title="Include manuals from outside your home directory">
        <input type="checkbox" checked> Global
      </label>
    </header>
    <p class="man-status" role="status"></p>
    <div class="man-results" aria-label="Manual sections"></div>
    <section class="man-reader" aria-label="Manual page" hidden>
      <header>
        <button type="button" data-man-results>‹ Results</button>
        <h2></h2>
      </header>
      <pre tabindex="0"></pre>
    </section>`;
  const sectionsButton = container.querySelector('[data-man-sections]');
  const search = container.querySelector('input[type=search]');
  const global = container.querySelector('input[type=checkbox]');
  const results = container.querySelector('.man-results');
  const reader = container.querySelector('.man-reader');
  const title = reader.querySelector('h2');
  const output = reader.querySelector('pre');
  const status = container.querySelector('.man-status');
  const states = new WeakMap();
  let current, state, visible = false;

  const button = (name, detail, action) => {
    const row = document.createElement('button');
    const label = document.createElement('strong');
    row.type = 'button';
    label.textContent = name;
    row.append(label);
    if (detail) {
      const description = document.createElement('small');
      description.textContent = detail;
      row.append(description);
    }
    row.onclick = action;
    return row;
  };

  function browse(section = '') {
    state.section = section;
    state.page = null;
    state.query = search.value = '';
    state.limit = pageSize;
    render();
    search.focus();
  }

  function render() {
    const { page, section, query, pages, loading, error } = state;
    const inSections = !section && !query.trim();
    sectionsButton.hidden = inSections && !page;
    reader.hidden = !page;
    results.hidden = Boolean(page);
    if (page) {
      title.textContent = page.title;
      output.textContent = state.body || '';
      status.textContent = state.pageError || (state.reading ? 'Opening manual…' : '');
      return;
    }
    status.textContent = error || (loading ? 'Reading manual paths…' : '');
    results.classList.toggle('man-sections', inSections);
    results.setAttribute('aria-label', inSections ? 'Manual sections' : 'Matching manuals');
    if (inSections) {
      results.replaceChildren(...sections.map(([name, detail], i) => {
        const section = String(i + 1);
        const row = button(name, detail, () => browse(section));
        const number = document.createElement('span');
        number.className = 'man-section-number';
        number.textContent = section;
        row.prepend(number);
        return row;
      }));
      if (!loading && !error && !pages.length) status.textContent = global.checked ? 'No manual pages found.' : 'No manual pages found in your home directory.';
      return;
    }
    const matches = findPages(pages, query, section);
    const shortened = section ? `${section} · ${sections[Number(section) - 1][0]}` : '';
    if (!loading && !error) {
      const count = matches.length ? `${matches.length.toLocaleString()} ${matches.length === 1 ? 'manual' : 'manuals'}` : 'No matching manuals';
      status.textContent = [shortened, count].filter(Boolean).join(' · ');
    }
    const rows = matches.slice(0, state.limit).map(page => button(page.title, page.detail, () => void read(page)));
    if (matches.length > state.limit) {
      rows.push(button('Show more', '', () => {
        const first = state.limit;
        state.limit += pageSize;
        render();
        results.children[first]?.focus();
      }));
    }
    results.replaceChildren(...rows);
  }

  async function read(page) {
    const selection = state;
    const request = Symbol();
    Object.assign(state, { page, body: '', reading: request, pageError: '' });
    render();
    output.scrollTop = 0;
    output.focus();
    try {
      const body = await call('shell:prefix', current.id, 'read-manual', {
        file: page.file, global: state.global, nameOnly: page.nameOnly,
      });
      if (selection.reading === request) selection.body = body;
    } catch (error) {
      if (selection.reading === request) selection.pageError = error.message;
    } finally {
      if (selection.reading === request) {
        selection.reading = null;
        if (state === selection) render();
      }
    }
  }

  async function load({ retain = false } = {}) {
    const selection = state, tab = current;
    const request = Symbol();
    Object.assign(selection, { loading: request, error: '' });
    if (!retain) Object.assign(selection, { page: null, pages: [] });
    render();
    try {
      const pages = await call('shell:prefix', tab.id, 'manuals', { global: selection.global });
      if (selection.loading === request) selection.pages = pages;
    } catch (error) {
      if (selection.loading === request) selection.error = error.message;
    } finally {
      if (selection.loading === request) {
        selection.loading = null;
        if (state === selection) render();
      }
    }
  }

  function back() {
    state.page = null;
    state.reading = null;
    render();
    search.focus();
  }

  search.oninput = () => {
    state.query = search.value;
    state.limit = pageSize;
    back();
  };
  search.onkeydown = event => {
    if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'ArrowDown' || (event.key === 'Enter' && search.value.trim())) {
      const row = results.querySelector('button');
      if (!row) return;
      event.preventDefault();
      if (event.key === 'Enter') row.click();
      else row.focus();
    }
  };
  container.onkeydown = event => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'Escape' && state.page) {
      event.preventDefault();
      back();
    }
  };
  global.onchange = () => {
    state.global = global.checked;
    state.reading = null;
    void load();
  };
  sectionsButton.onclick = () => browse();
  reader.querySelector('[data-man-results]').onclick = back;

  return {
    show(tab, query) {
      if (!tab) return;
      if (visible && current === tab && query === undefined) return;
      current = tab;
      if (!states.has(tab)) states.set(tab, { global: true, section: '', pages: [], query: '', limit: pageSize });
      state = states.get(tab);
      if (typeof query === 'string') Object.assign(state, { query, section: '', page: null, reading: null, limit: pageSize });
      search.value = state.query;
      global.checked = state.global;
      container.hidden = false;
      visible = true;
      void load({ retain: true });
      search.focus();
    },
    hide() { container.hidden = true; visible = false; },
    focus() { search.focus(); },
  };
}
