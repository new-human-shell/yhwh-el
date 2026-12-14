import {
  ArrowLeft, ArrowRight, ArrowUp, ChevronRight, FileText, Folder, FolderRoot,
  LayoutGrid, List, ListMinus, PanelLeft, RefreshCw, Search, createElement,
} from 'lucide';
import './db-navigator.css';

const order = new Intl.Collator(undefined, { numeric: true });
const views = ['icons', 'list', 'compact'];
const scales = [.8, .9, 1, 1.15, 1.3, 1.5];
const locationOf = org => org ? `/${org}` : '/';

function element(tag, className, label) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (label) node.textContent = label;
  return node;
}

function icon(shape) {
  const svg = createElement(shape);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  return svg;
}

function button(label, shape, action, shortcut) {
  const node = element('button');
  node.type = 'button';
  node.title = shortcut ? `${label} (${shortcut})` : label;
  node.setAttribute('aria-label', label);
  if (shortcut) node.setAttribute('aria-keyshortcuts', shortcut);
  node.append(shape ? icon(shape) : label);
  node.onclick = action;
  return node;
}

export function createDbNavigator(container, { onOpen, onRefresh, onFocusOutput }) {
  const root = element('nav', 'db-navigator');
  root.setAttribute('aria-label', 'Enterprise files');
  const toolbar = element('div', 'db-nav-toolbar');
  const breadcrumbs = element('div', 'db-nav-crumbs');
  breadcrumbs.setAttribute('aria-label', 'Current location');
  const location = element('form', 'db-nav-location');
  const address = element('input');
  address.setAttribute('aria-label', 'Virtual path');
  address.spellcheck = false;
  location.append(address);
  location.hidden = true;
  const search = element('input', 'db-nav-search');
  search.type = 'search';
  search.placeholder = 'Search names';
  search.setAttribute('aria-label', search.placeholder);
  search.hidden = true;
  const body = element('div', 'db-nav-body');
  const places = element('div', 'db-nav-places');
  places.setAttribute('aria-label', 'Organizations');
  places.hidden = true;
  const listing = element('section', 'db-nav-listing');
  listing.setAttribute('aria-label', 'Items in current location');
  const heading = element('div', 'db-nav-heading');
  const sort = button('Name', ChevronRight, () => {
    ascending = !ascending;
    renderItems();
    sort.focus();
  });
  sort.prepend('Name');
  heading.append(sort);
  const scroll = element('div', 'db-nav-scroll');
  const items = element('div', 'db-nav-items');
  items.setAttribute('role', 'listbox');
  items.setAttribute('aria-label', 'Items');
  items.setAttribute('aria-multiselectable', 'true');
  items.tabIndex = 0;
  const empty = element('p', 'db-nav-empty');
  scroll.append(items, empty);
  listing.append(heading, scroll);
  body.append(places, listing);
  const footer = element('div', 'db-nav-status');
  footer.setAttribute('role', 'status');
  const menu = element('div', 'db-nav-menu');
  menu.setAttribute('popover', 'auto');
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-label', 'Item actions');
  const properties = element('dialog', 'db-nav-properties');
  const propertyTitle = element('h2', '', 'Properties');
  const propertyDetails = element('dl');
  properties.setAttribute('aria-label', 'Item properties');
  properties.append(propertyTitle, propertyDetails, button('Close', null, () => properties.close()));
  const back = button('Back', ArrowLeft, () => stepHistory(-1), 'Alt+ArrowLeft');
  const forward = button('Forward', ArrowRight, () => stepHistory(1), 'Alt+ArrowRight');
  const up = button('Parent folder', ArrowUp, () => navigate(''), 'Alt+ArrowUp');
  const refresh = button('Reload', RefreshCw, () => onRefresh?.(), 'Control+R');
  const searchButton = button('Search', Search, toggleSearch, 'Control+F');
  const placesButton = button('Organizations sidebar', PanelLeft, togglePlaces, 'F9');
  const viewButtons = [LayoutGrid, List, ListMinus].map((shape, index) =>
    button(`${['Icon', 'List', 'Compact'][index]} view`, shape, () => setView(views[index]), `Control+${index + 1}`));
  toolbar.append(back, forward, up, refresh, searchButton, placesButton, ...viewButtons);
  root.append(toolbar, breadcrumbs, location, search, body, footer, menu, properties);
  container.replaceChildren(root);

  let repos = [];
  let orgs = [];
  let history = [''];
  let historyIndex = 0;
  let rows = [];
  let selected = new Set();
  let current = '';
  let anchor = '';
  let openRepo = '';
  let view = 'list';
  let ascending = true;
  let scale = 2;
  let prefix = '';
  let prefixAt = 0;
  let status = '';

  const org = () => history[historyIndex];
  const rowButton = key => rows.find(row => row.id === key)?.node;

  function renderStatus() {
    const nouns = org() || search.value ? 'item' : 'organization';
    footer.textContent = status || (selected.size
      ? `${selected.size} selected` : `${rows.length} ${nouns}${rows.length === 1 ? '' : 's'}`);
  }

  function setStatus(message = '') {
    status = message;
    renderStatus();
  }

  function renderChrome() {
    back.disabled = historyIndex === 0;
    forward.disabled = historyIndex === history.length - 1;
    up.disabled = !org() && !search.value;
    searchButton.setAttribute('aria-pressed', String(!search.hidden));
    placesButton.setAttribute('aria-pressed', String(!places.hidden));
    viewButtons.forEach((node, index) => node.setAttribute('aria-pressed', String(view === views[index])));
    breadcrumbs.replaceChildren(button('Enterprise', FolderRoot, () => navigate('')));
    if (org()) {
      const name = element('span', '', org());
      name.setAttribute('aria-current', 'location');
      breadcrumbs.append(icon(ChevronRight), name);
    } else {
      breadcrumbs.append(element('span', '', 'Organizations'));
    }
    places.replaceChildren(...orgs.map(name => {
      const place = button(name, Folder, () => navigate(name));
      place.append(element('span', '', name));
      if (name === org()) place.setAttribute('aria-current', 'location');
      return place;
    }));
  }

  function makeRow(row) {
    const label = row.org && row.org !== org() ? `${row.org}/${row.name}` : row.name;
    const node = button(label, row.directory ? Folder : FileText, event => {
      if (event.detail > 1) return;
      const extend = event.shiftKey || event.ctrlKey || event.metaKey;
      select(row, event);
      if (!extend && (!row.directory || event.target.closest('.db-nav-enter-folder') || event.pointerType === 'touch')) open(row);
    });
    node.className = `db-nav-row ${row.directory ? 'db-nav-folder' : 'db-nav-file'}`;
    node.setAttribute('role', 'option');
    node.draggable = true;
    node.append(element('span', '', label));
    if (row.directory) {
      const enter = icon(ChevronRight);
      enter.classList.add('db-nav-enter-folder');
      node.append(enter);
      node.title = `${label} — double-click or press Enter to open`;
    }
    node.ondblclick = () => { if (row.directory) open(row); };
    node.oncontextmenu = event => {
      event.preventDefault();
      showMenu(row, event.clientX, event.clientY);
    };
    node.ondragstart = event => event.dataTransfer?.setData('text/plain', virtualPath(row));
    row.node = node;
    return node;
  }

  function renderItems() {
    const needle = search.value.trim().toLocaleLowerCase();
    const matches = value => value.toLocaleLowerCase().includes(needle);
    const ordered = values => values.sort((a, b) => (ascending ? 1 : -1) * order.compare(a.name, b.name));
    const directories = org() ? [] : orgs.filter(matches).map(name => ({ id: name, name, directory: true }));
    const files = org()
      ? repos.filter(repo => repo.org === org() && matches(repo.name))
      : needle ? repos.filter(repo => matches(repo.id)) : [];
    rows = [...ordered(directories), ...ordered(files.map(repo => ({ id: repo.id, name: repo.name, org: repo.org, repo })))];
    if (!rows.some(row => row.id === current)) current = rows[0]?.id || '';
    selected = new Set(rows.filter(row => selected.has(row.id)).map(row => row.id));
    items.dataset.view = view;
    items.replaceChildren(...rows.map(makeRow));
    items.tabIndex = rows.length ? -1 : 0;
    empty.hidden = Boolean(rows.length);
    empty.textContent = needle ? 'No matching names.' : 'No repositories with a make db target.';
    sort.dataset.ascending = String(ascending);
    sort.setAttribute('aria-label', ascending ? 'Name, ascending' : 'Name, descending');
    updateSelection();
  }

  function updateSelection() {
    for (const row of rows) {
      row.node.tabIndex = row.id === current ? 0 : -1;
      row.node.setAttribute('aria-selected', String(selected.has(row.id)));
      row.node.classList.toggle('is-open', row.id === openRepo);
    }
    renderStatus();
  }

  function focus() {
    (rowButton(current) || items).focus();
  }

  function select(row, { ctrlKey, metaKey, shiftKey } = {}, keyboard = false) {
    current = row.id;
    status = '';
    if (shiftKey && rows.some(item => item.id === anchor)) {
      const indices = [rows.findIndex(item => item.id === anchor), rows.indexOf(row)].sort((a, b) => a - b);
      selected = new Set(rows.slice(indices[0], indices[1] + 1).map(item => item.id));
    } else if ((ctrlKey || metaKey) && !keyboard) {
      if (selected.has(row.id)) selected.delete(row.id);
      else selected.add(row.id);
      anchor = row.id;
    } else if (!(ctrlKey || metaKey)) {
      selected = new Set([row.id]);
      anchor = row.id;
    }
    updateSelection();
    if (keyboard) focus();
  }

  function open(row) {
    if (!row) return;
    if (row.directory) navigate(row.name);
    else {
      setSelected(row.repo);
      onOpen(row.repo);
    }
  }

  function setSelected(repo) {
    openRepo = typeof repo === 'string' ? repo : repo?.id || '';
    if (rows.some(row => row.id === openRepo)) {
      selected = new Set([openRepo]);
      current = anchor = openRepo;
    }
    updateSelection();
  }

  function clearLocation(focusRows = true) {
    search.hidden = true;
    search.value = '';
    toggleLocation(false);
    status = '';
    current = anchor = '';
    selected.clear();
    renderChrome();
    renderItems();
    scroll.scrollTop = 0;
    if (focusRows) focus();
  }

  function navigate(name, focusRows = true) {
    if (name !== org()) {
      history.splice(historyIndex + 1, Infinity, name);
      historyIndex++;
    }
    clearLocation(focusRows);
  }

  function stepHistory(step) {
    const target = historyIndex + step;
    if (target < 0 || target >= history.length) return;
    historyIndex = target;
    clearLocation();
  }

  function toggleLocation(show = location.hidden, initial = locationOf(org())) {
    location.hidden = !show;
    breadcrumbs.hidden = show;
    if (show) {
      address.setCustomValidity('');
      address.value = initial;
      address.focus();
      address.select();
    }
  }

  function toggleSearch() {
    search.hidden = !search.hidden;
    search.value = '';
    renderChrome();
    renderItems();
    if (search.hidden) focus();
    else search.focus();
  }

  function togglePlaces() {
    places.hidden = !places.hidden;
    placesButton.setAttribute('aria-pressed', String(!places.hidden));
  }

  function setView(kind) {
    view = kind;
    items.dataset.view = kind;
    viewButtons.forEach((node, index) => node.setAttribute('aria-pressed', String(view === views[index])));
  }

  function zoom(direction) {
    scale = direction === 0 ? 2 : Math.max(0, Math.min(scales.length - 1, scale + direction));
    root.style.setProperty('--db-nav-scale', scales[scale]);
  }

  function virtualPath(row) {
    return `/${row.id}`;
  }

  function showProperties(row) {
    propertyDetails.replaceChildren(...[
      ['Name', row.name], ['Type', row.directory ? 'Organization' : 'Repository'],
      ['Virtual path', virtualPath(row)],
    ].flatMap(([key, value]) => [element('dt', '', key), element('dd', '', value)]));
    properties.showModal();
  }

  function copyLocation() {
    const paths = rows.filter(row => selected.has(row.id)).map(virtualPath);
    navigator.clipboard.writeText(paths.join('\n')).catch(error => setStatus(error.message));
  }

  function showMenu(row, x, y) {
    if (!selected.has(row.id)) select(row);
    const action = (label, run) => button(label, null, () => {
      menu.hidePopover();
      run();
    });
    menu.replaceChildren(
      action('Open', () => open(row)),
      action('Copy Location', copyLocation),
      action('Properties', () => showProperties(row)),
    );
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    if (!menu.matches(':popover-open')) menu.showPopover();
    const rect = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(0, Math.min(x, window.innerWidth - rect.width))}px`;
    menu.style.top = `${Math.max(0, Math.min(y, window.innerHeight - rect.height))}px`;
    menu.firstElementChild.focus();
  }

  location.onsubmit = event => {
    event.preventDefault();
    const input = address.value.trim();
    const parts = input.replace(/^\.\/|^\//, '').replace(/\/$/, '').split('/').filter(Boolean);
    if (parts[0] === 'src' && !orgs.includes('src')) parts.shift();
    const path = parts.join('/');
    const repo = repos.find(item => item.id === path || (!input.startsWith('/') && item.org === org() && item.name === path));
    if (repo) {
      navigate(repo.org);
      open({ repo });
      focus();
    } else if (!path || path === '~' || path === '..' || orgs.includes(path)) {
      navigate(orgs.includes(path) ? path : '');
    } else {
      address.setCustomValidity('Enter an organization or an organization/repository path.');
      address.reportValidity();
    }
  };
  address.oninput = () => address.setCustomValidity('');
  search.oninput = () => {
    up.disabled = !org() && !search.value;
    renderItems();
  };
  root.onauxclick = event => {
    if (event.button === 3) stepHistory(-1);
    if (event.button === 4) stepHistory(1);
  };

  function move(key, row, event) {
    if (!rows.length) return;
    const start = Math.max(0, rows.indexOf(row));
    const columns = view === 'list' ? 1 : getComputedStyle(items).gridTemplateColumns.split(' ').length;
    const step = Math.max(columns, Math.floor(scroll.clientHeight / rows[start].node.offsetHeight) * columns);
    const indices = { ArrowUp: start - columns, ArrowDown: start + columns,
      ArrowLeft: start - 1, ArrowRight: start + 1, Home: 0, End: rows.length - 1,
      PageUp: start - step, PageDown: start + step };
    select(rows[Math.max(0, Math.min(rows.length - 1, indices[key]))], event, true);
  }

  function handleKey(event) {
    if (!root.contains(event.target) || event.isComposing || event.defaultPrevented || event.target.closest('dialog')) return false;
    const key = event.key;
    const lower = key.toLowerCase();
    const mod = event.ctrlKey || event.metaKey;
    const input = event.target.matches('input');
    const row = rows.find(item => item.id === current);
    let action;
    if (mod && !event.altKey) {
      const actions = {
        l: () => { toggleLocation(); if (location.hidden) focus(); },
        f: toggleSearch,
        r: () => onRefresh?.(),
        '1': () => setView('icons'),
        '2': () => setView('list'),
        '3': () => setView('compact'),
        '+': () => zoom(1), '=': () => zoom(1), '-': () => zoom(-1), '0': () => zoom(0),
        ...(input ? {} : {
          a: () => { selected = new Set(rows.map(item => item.id)); updateSelection(); },
          c: copyLocation,
          i: () => {
            if (event.shiftKey) {
              selected = new Set(rows.filter(item => !selected.has(item.id)).map(item => item.id));
              updateSelection();
            } else if (row) showProperties(row);
          },
          o: () => open(row),
        }),
      };
      action = Object.hasOwn(actions, lower) ? actions[lower] : undefined;
    } else if (event.altKey && !mod && !input) {
      const actions = {
        ArrowLeft: () => stepHistory(-1), ArrowRight: () => stepHistory(1),
        ArrowUp: () => navigate(''), Home: () => navigate(''), ArrowDown: () => open(row),
        Enter: () => { if (row) showProperties(row); },
      };
      action = Object.hasOwn(actions, key) ? actions[key] : undefined;
    } else if (key === 'F5') action = () => onRefresh?.();
    else if (key === 'F9') action = togglePlaces;
    else if (key === 'F6' && onFocusOutput) action = onFocusOutput;
    else if (key === 'Escape' && input) action = () => {
      if (event.target === search) toggleSearch();
      else { toggleLocation(false); focus(); }
    };
    else if (!input && !mod && key === '/') action = () => toggleLocation(true, '/');
    else if (!input && !mod && key === '~') action = () => toggleLocation(true, '~');
    else if (!input && !mod && key === 'Backspace') action = () => navigate('');
    if (!action && !input && !event.altKey && items.contains(event.target)) {
      if (/^(Arrow(Left|Right|Up|Down)|Home|End|PageUp|PageDown)$/.test(key)) action = () => move(key, row, event);
      else if (!mod && (key === 'Enter' || key === ' ')) action = () => open(row);
      else if (mod && key === ' ' && row) action = () => select(row, event);
      else if (row && (key === 'ContextMenu' || (event.shiftKey && key === 'F10'))) action = () => {
        const rect = row.node.getBoundingClientRect();
        showMenu(row, rect.left, rect.bottom);
      };
      else if (!mod && key.length === 1) action = () => {
        const now = performance.now();
        prefix = now - prefixAt > 650 ? lower : prefix + lower;
        prefixAt = now;
        const match = rows.find(item => item.name.toLocaleLowerCase().startsWith(prefix));
        if (match) select(match, {}, true);
      };
    }
    if (!action) return false;
    event.preventDefault();
    event.stopPropagation();
    action();
    return true;
  }
  root.onkeydown = handleKey;

  function setRepos(entries) {
    repos = entries;
    orgs = [...new Set(entries.map(repo => repo.org))].sort(order.compare);
    history = history.map(name => orgs.includes(name) ? name : '');
    const focused = items.contains(document.activeElement);
    renderChrome();
    renderItems();
    if (focused) focus();
  }

  renderChrome();
  renderItems();
  return { setRepos, setSelected, setStatus, focus, handleKey };
}
