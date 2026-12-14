import { randomUUID } from '../../lib/random-uuid.mjs';

export function showGrep({ panel, search, cancel, scope, displayPath, resolvePath, open, notice }) {
  panel.innerHTML = `<form class="grep-form">
    <div class="file-tool-fields">
      <label>Search in <select name="mode"><option value="contents">File contents</option><option value="path">Paths</option></select></label>
      <label>Scope <select name="scope"><option value="cwd">Current directory</option><option value="selection">File selection</option></select></label>
    </div>
    <div class="grep-pattern">
      <label>Regular expression <input name="pattern" required spellcheck="false" autocomplete="off" placeholder="e.g. \\bTODO\\b"></label>
      <button class="primary" type="submit">Search</button>
      <button type="button" data-grep-stop hidden>Stop</button>
    </div>
    <div class="file-tool-options">
      <label><input type="checkbox" name="recursive" checked> Recursive <code>-r</code></label>
      <label><input type="checkbox" name="ignoreCase"> Ignore case <code>-i</code></label>
      <label><input type="checkbox" name="showHidden"> Include hidden</label>
    </div>
    <details class="grep-find">
      <summary>find filters</summary>
      <div class="file-tool-fields">
        <label>Type <select name="type"><option value="all">Any</option><option value="file">File</option><option value="directory">Directory</option></select></label>
        <label>Extension <input name="extension" placeholder="e.g. md" spellcheck="false"></label>
        <label>Minimum size (bytes) <input name="minBytes" type="number" min="0" step="1" placeholder="Any"></label>
        <label>Maximum size (bytes) <input name="maxBytes" type="number" min="0" step="1" placeholder="Any"></label>
        <label>Timestamp <select name="timeField"><option value="">Any</option><option value="modified">Modified</option><option value="accessed">Accessed</option><option value="created">Created</option></select></label>
        <label data-time hidden>Compare by <select name="timeBasis"><option value="days">Age in days</option><option value="reference">Another file</option></select></label>
        <label data-time hidden>Comparison <select name="comparison"><option value="newer">Newer than</option><option value="older">Older than</option></select></label>
        <label data-time-days hidden>Days <input type="number" min="0" step="any" name="days"></label>
        <label data-time-reference hidden>Reference path <input name="reference" spellcheck="false" placeholder="~/notes/example.md"></label>
      </div>
    </details>
  </form>
  <p class="file-tool-status" role="status"></p>
  <ul class="grep-results" aria-label="Search results"></ul>`;
  const form = panel.querySelector('form');
  const fields = form.elements;
  const pattern = fields.namedItem('pattern');
  const scopeField = fields.namedItem('scope');
  const submit = form.querySelector('[type="submit"]');
  const stop = form.querySelector('[data-grep-stop]');
  const status = panel.querySelector('[role="status"]');
  const results = panel.querySelector('.grep-results');
  let requestId, scopeChoice, previousScope;

  function setBusy(busy) {
    submit.disabled = busy;
    stop.hidden = !busy;
    form.setAttribute('aria-busy', String(busy));
  }

  function stopSearch(message = '') {
    if (requestId) {
      Promise.resolve(cancel(requestId)).catch(() => {});
      requestId = null;
      setBusy(false);
    }
    status.textContent = message;
  }

  function updateScope() {
    const { cwd, paths } = scope();
    const directory = scopeField.options[0];
    directory.textContent = `Current directory · ${displayPath(cwd)}`;
    const selection = scopeField.options[1];
    selection.textContent = paths.length ? `File selection (${paths.length})` : 'File selection';
    selection.disabled = !paths.length;
    scopeField.value = paths.length && scopeChoice !== 'cwd' ? 'selection' : 'cwd';
    const effective = JSON.stringify([cwd, scopeField.value === 'selection' ? paths : []]);
    if (previousScope !== effective) {
      previousScope = effective;
      if (requestId || results.childElementCount || status.textContent) {
        stopSearch('Scope changed. Run the search again.');
        results.replaceChildren();
      }
    }
  }

  function updateFilters() {
    const paths = fields.mode.value === 'path';
    fields.type.options[2].disabled = !paths;
    if (!paths && fields.type.value === 'directory') fields.type.value = 'all';
    pattern.required = !paths;
    pattern.placeholder = paths ? 'Any path, or a regex like \\.md$' : 'e.g. \\bTODO\\b';
    const hasTime = Boolean(fields.timeField.value);
    const reference = fields.timeBasis.value === 'reference';
    for (const control of form.querySelectorAll('[data-time]')) control.hidden = !hasTime;
    fields.days.required = hasTime && !reference;
    fields.reference.required = hasTime && reference;
    fields.days.parentElement.hidden = !fields.days.required;
    fields.reference.parentElement.hidden = !fields.reference.required;
  }

  function resultRow(match) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const path = document.createElement('strong');
    const location = displayPath(match.path);
    path.textContent = match.line ? `${location}:${match.line}` : location;
    button.title = path.textContent;
    button.append(path);
    if (match.text !== undefined) {
      const line = document.createElement('code');
      line.textContent = match.text;
      button.append(line);
    }
    button.onclick = () => Promise.resolve(open(match)).catch(error => notice(error.message));
    row.append(button);
    return row;
  }

  const number = field => field.value === '' ? undefined : field.valueAsNumber;
  form.onsubmit = async event => {
    event.preventDefault();
    if (requestId) return;
    const { tabId, cwd, paths } = scope();
    const id = randomUUID();
    requestId = id;
    setBusy(true);
    results.replaceChildren();
    status.textContent = 'Searching…';
    try {
      const time = fields.timeField.value ? {
        field: fields.timeField.value, comparison: fields.comparison.value,
        ...(fields.timeBasis.value === 'reference' ? { reference: await resolvePath(fields.reference.value.trim()) } : { days: number(fields.days) }),
      } : undefined;
      if (requestId !== id) return;
      const result = await search({ id, tabId, cwd, paths: scopeField.value === 'selection' ? paths : [],
        mode: fields.mode.value, pattern: pattern.value, recursive: fields.recursive.checked,
        ignoreCase: fields.ignoreCase.checked, hidden: fields.showHidden.checked, type: fields.type.value,
        extension: fields.extension.value.trim(), minBytes: number(fields.minBytes), maxBytes: number(fields.maxBytes), time });
      if (requestId !== id) return;
      if (result.cancelled) { status.textContent = 'Search stopped.'; return; }
      results.append(...result.matches.map(resultRow));
      const count = result.matches.length;
      const summary = result.truncated ? `Showing ${count} matches. Narrow the scope or pattern for more specific results.`
        : count === 1 ? '1 match' : `${count} matches`;
      status.textContent = [summary, result.engine, result.skipped ? `${result.skipped} skipped` : '', result.warning].filter(Boolean).join(' · ');
    } catch (error) {
      if (requestId === id) status.textContent = error.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
    } finally {
      if (requestId === id) { requestId = null; setBusy(false); }
    }
  };

  stop.onclick = () => { stopSearch('Search stopped.'); pattern.focus(); };
  scopeField.onchange = () => { scopeChoice = scopeField.value; updateScope(); };
  for (const field of [fields.mode, fields.timeField, fields.timeBasis]) field.onchange = updateFilters;
  updateScope();
  updateFilters();
  return { updateScope, dispose: stopSearch };
}
