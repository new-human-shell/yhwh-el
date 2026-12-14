import './db-website.css';

const annotationKey = ({ page, selector, kind, field }) => JSON.stringify([page, selector, kind, field]);

function sourcePath(entry, previewPath, location, source) {
  if (source) return source;
  const address = new URL(location);
  if (address.pathname === entry.pathname) return previewPath;
  const root = previewPath.slice(0, previewPath.lastIndexOf('/') + 1);
  const pathname = decodeURIComponent(address.pathname).replace(/^\//, '');
  return root + pathname + (address.pathname.endsWith('/') ? 'index.html' : '');
}

export function createDbWebsite(container, { url, previewPath = 'index.html', annotations = [], onSave, onNotes, onExternal }) {
  const entry = new URL(url);
  const pending = new Map(annotations.map(change => [annotationKey(change), change]));
  const view = document.createElement('section');
  view.className = 'db-website';
  view.innerHTML = `
    <div class="db-website-toolbar">
      <button type="button" data-website-edit aria-pressed="true">Edit elements</button>
      <button type="button" data-website-back disabled aria-label="Previous page" title="Previous page">←</button>
      <button type="button" data-website-home>Home page</button>
      <button type="button" data-website-notes>Site notes</button>
      <button type="button" data-website-external hidden>Open link in browser</button>
      <span role="status" class="db-website-status"></span>
    </div>
    <form class="db-website-inspector" hidden>
      <div class="db-website-inspector-header">
        <code class="db-website-selector"></code>
        <button type="button" data-website-close aria-label="Close element editor">×</button>
      </div>
      <div class="db-website-fields">
        <label>Change<select name="kind"><option value="text">Replacement</option><option value="prompt">Instructions</option></select></label>
        <label>Field<select name="field"></select></label>
        <label class="db-website-value"><span>Draft</span><textarea name="draft" rows="2"></textarea></label>
      </div>
      <div class="db-website-inspector-footer">
        <button type="button" data-website-layout="move" hidden>Discard move</button>
        <button type="button" data-website-layout="resize" hidden>Discard resize</button>
        <button type="button" data-website-remove hidden>Discard draft</button>
        <button type="submit">Save draft</button>
      </div>
    </form>`;
  const web = document.createElement('webview');
  web.setAttribute('partition', 'yhwh-db-website');
  web.setAttribute('src', url);
  web.setAttribute('aria-label', 'Website preview');
  const form = view.querySelector('form');
  const edit = view.querySelector('[data-website-edit]');
  const back = view.querySelector('[data-website-back]');
  const remove = view.querySelector('[data-website-remove]');
  const layout = [...view.querySelectorAll('[data-website-layout]')];
  const external = view.querySelector('[data-website-external]');
  const status = view.querySelector('[role="status"]');
  const { kind, field, draft } = form.elements;
  let disposed = false;
  let editing = true;
  let modeRevision = 0;
  let appliedModeRevision = 0;
  let current = null;
  let outside = null;
  let selected = null;
  let saves = Promise.resolve();

  function configure() {
    if (disposed || !current) return;
    void web.send('db-website:configure', {
      page: current, editing, modeRevision,
      drafts: Array.from(pending.values()).filter(change => change.page === current),
    }).catch(() => {});
  }

  function updateDraft(change) {
    saves = saves.then(async () => {
      try {
        const saved = await onSave(change);
        if (Array.isArray(saved)) {
          pending.clear();
          for (const item of saved) pending.set(annotationKey(item), item);
        } else if (change.after === change.before) {
          pending.delete(annotationKey(change));
        } else {
          pending.set(annotationKey(change), change);
        }
        status.textContent = 'Draft saved in EDITING-site.json';
      } catch (error) {
        status.textContent = error.message;
      }
      configure();
      if (!form.hidden) updateActions();
    });
  }

  function formChange() {
    const item = selected.fields.find(candidate => candidate.field === field.value);
    return {
      page: selected.page, selector: selected.selector, kind: kind.value, field: field.value,
      before: item?.before ?? selected.context,
      after: draft.value,
    };
  }

  function layoutDraft(action) {
    return pending.get(annotationKey({ ...selected, kind: action, field: 'element' }));
  }

  function updateActions() {
    remove.hidden = !pending.has(annotationKey(formChange()));
    for (const button of layout) button.hidden = !layoutDraft(button.dataset.websiteLayout);
  }

  function showValue() {
    const change = formChange();
    const existing = pending.get(annotationKey(change));
    draft.value = existing?.after ?? (change.kind === 'text' ? change.before : '');
    updateActions();
  }

  function showFields(preferred) {
    const options = selected.fields.map(item => new Option(item.label, item.field));
    if (kind.value === 'prompt') options.unshift(new Option('Whole element', 'element'));
    field.replaceChildren(...options);
    if (options.some(option => option.value === preferred)) field.value = preferred;
    showValue();
  }

  function suggestExternal(url) {
    const address = URL.parse(url);
    if (address?.protocol !== 'https:' || address.origin === entry.origin) return;
    outside = address.href;
    external.hidden = !onExternal;
    external.title = outside;
    status.textContent = 'External link · ' + address.hostname;
  }

  function closeInspector() {
    form.hidden = true;
    selected = null;
    if (current) void web.send('db-website:clear').catch(() => {});
  }

  web.addEventListener('ipc-message', event => {
    const message = event.args[0];
    if (!message) return;
    if (event.channel === 'db-website:ready') {
      if (new URL(message.url).origin !== entry.origin) return;
      current = sourcePath(entry, previewPath, message.url, message.source);
      back.disabled = !web.canGoBack();
      modeRevision++;
      configure();
    } else if (event.channel === 'db-website:configured' && current && message.page === current
        && message.modeRevision === modeRevision && appliedModeRevision !== modeRevision) {
      appliedModeRevision = modeRevision;
      status.textContent = editing ? 'Click an element to edit it' : 'Browse mode';
    } else if (current && message.page === current && !editing && event.channel === 'db-website:external') {
      suggestExternal(message.url);
    } else if (current && message.page === current && editing) {
      if (event.channel === 'db-website:select') {
        selected = message;
        kind.options[0].disabled = !selected.fields.length;
        kind.value = selected.fields.length ? 'text' : 'prompt';
        view.querySelector('.db-website-selector').textContent = selected.page + ' · ' + selected.selector;
        showFields();
        form.hidden = false;
        draft.focus();
      } else if (event.channel === 'db-website:change') {
        updateDraft(message);
      }
    }
  });
  web.addEventListener('did-start-loading', () => {
    current = null;
    external.hidden = true;
    closeInspector();
    status.textContent = 'Loading website…';
  });
  web.addEventListener('did-fail-load', event => {
    if (event.isMainFrame && event.errorCode !== -3) status.textContent = event.errorDescription;
  });
  web.addEventListener('will-navigate', event => {
    if (!editing) suggestExternal(event.url);
  });
  web.addEventListener('did-navigate-in-page', () => { back.disabled = !web.canGoBack(); });

  edit.addEventListener('click', () => {
    editing = !editing;
    modeRevision++;
    edit.setAttribute('aria-pressed', String(editing));
    external.hidden = true;
    if (!editing) closeInspector();
    if (current) status.textContent = 'Switching mode…';
    configure();
  });
  back.addEventListener('click', () => web.goBack());
  view.querySelector('[data-website-home]').addEventListener('click', () => {
    if (current) void web.loadURL(url).catch(() => {});
  });
  view.querySelector('[data-website-notes]').addEventListener('click', onNotes);
  external.addEventListener('click', async () => {
    if (!outside || !onExternal) return;
    try { await onExternal(outside); } catch (error) { status.textContent = error.message; }
  });
  view.querySelector('[data-website-close]').addEventListener('click', closeInspector);
  kind.addEventListener('change', () => showFields(field.value));
  field.addEventListener('change', showValue);
  for (const button of layout) {
    button.addEventListener('click', () => {
      const change = layoutDraft(button.dataset.websiteLayout);
      if (change) updateDraft({ ...change, after: change.before });
    });
  }
  remove.addEventListener('click', () => {
    const change = formChange();
    draft.value = change.kind === 'text' ? change.before : '';
    updateDraft({ ...change, after: change.before });
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const change = formChange();
    if (change.kind === 'prompt' && !change.after.trim()) return;
    updateDraft(change);
  });
  form.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeInspector();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      event.stopPropagation();
      form.requestSubmit();
    }
  });

  view.append(web);
  container.append(view);
  return () => {
    disposed = true;
    view.remove();
  };
}
