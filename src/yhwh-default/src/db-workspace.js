import { createDbNavigator } from './db-navigator.js';
import { createDbWebsite } from './db-website.js';
import { createEditor, renderMarkdown, setEditorMode } from './editor.js';
import { mountViewer } from './viewers.js';
import './db-workspace.css';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, action) {
  const node = element('button', '', label);
  node.type = 'button';
  node.onclick = action;
  return node;
}

export function createDbWorkspace(root, { db, notice, openExternal, copyText = text => window.navigator.clipboard.writeText(text) }) {
  root.classList.add('db-pane');
  const navigation = element('div', 'db-tree');
  const divider = element('div', 'db-divider');
  divider.tabIndex = 0;
  divider.setAttribute('role', 'separator');
  divider.setAttribute('aria-orientation', 'vertical');
  divider.setAttribute('aria-label', 'Resize repository navigator');
  const output = element('section', 'db-output');
  output.tabIndex = -1;
  root.append(navigation, divider, output);
  const navigator = createDbNavigator(navigation, {
    onOpen: repo => select(repo).catch(report),
    onRefresh: () => refresh().catch(report),
    onFocusOutput: () => output.focus(),
  });
  let checkout, selected, current, opening, closed = false, viewRevision = 0, scanRevision = 0;
  let previewDispose, viewer, editor, timer, pendingSave;
  let notes, expected, draft, noteStatus, notesButton, discardDraft;
  const report = error => notice(error.message);
  const welcome = element('div', 'db-welcome');
  const empty = element('p', '', 'Open an organization, then select a repository.');
  const rootPicker = button('Choose Root checkout', async () => {
    try {
      const path = await db('choose');
      if (path) await refresh(path, true);
    } catch (error) { report(error); }
  });
  welcome.append(empty, rootPicker);
  output.append(welcome);

  function resize(width) {
    const clamped = Math.max(210, Math.min(root.clientWidth * 0.49, width));
    root.style.setProperty('--db-tree-width', `${clamped}px`);
    divider.setAttribute('aria-valuenow', String(Math.round(clamped)));
  }
  divider.onpointerdown = event => divider.setPointerCapture(event.pointerId);
  divider.onpointermove = event => {
    if (divider.hasPointerCapture(event.pointerId)) resize(event.clientX - root.getBoundingClientRect().x);
  };
  divider.onkeydown = event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    resize(navigation.clientWidth + (event.key === 'ArrowLeft' ? -24 : 24));
  };

  async function refresh(start = checkout, explicit = false) {
    await flush();
    if (closed) return;
    const revision = ++scanRevision;
    navigator.setStatus('Scanning for make db…');
    try {
      const result = await db('list', start, explicit);
      if (revision !== scanRevision) return;
      if (checkout && (checkout !== result.root || !result.repos.some(repo => repo.id === selected?.id))) {
        viewRevision++;
        selected = null;
        dispose();
        output.replaceChildren(welcome);
      }
      checkout = result.root;
      navigator.setRepos(result.repos);
      navigator.setSelected(selected);
      navigator.setStatus('');
      empty.textContent = result.repos.length ? 'Open an organization, then select a repository.' : 'This checkout has no repositories with a make db target.';
      return true;
    } catch (error) {
      if (revision !== scanRevision) return;
      navigator.setStatus('Scan failed');
      empty.textContent = error.message;
      if (!selected) output.replaceChildren(welcome);
      else throw error;
      return false;
    }
  }

  function dispose() {
    viewer?.dispose();
    previewDispose?.();
    editor?.destroy();
    clearTimeout(timer);
    viewer = previewDispose = editor = current = notes = expected = draft = noteStatus = notesButton = discardDraft = null;
  }

  function flush() {
    clearTimeout(timer);
    if (pendingSave) return pendingSave;
    if (!current || draft === null || draft === expected) return Promise.resolve();
    const id = selected.id;
    pendingSave = (async () => {
      while (draft !== expected) {
        expected = await db('save', id, draft, expected);
      }
      if (noteStatus) noteStatus.textContent = 'Saved to EDITING-after.md';
      if (discardDraft) discardDraft.hidden = true;
    })().catch(error => {
      if (noteStatus) noteStatus.textContent = error.message;
      if (discardDraft) discardDraft.hidden = false;
      throw error;
    }).finally(() => { pendingSave = null; });
    return pendingSave;
  }

  function edited(content) {
    draft = content;
    noteStatus.textContent = 'Saving…';
    clearTimeout(timer);
    timer = setTimeout(() => flush().catch(report), 500);
  }

  function saveCurrentDraft() {
    if (editor && draft === null) draft = editor.state.doc.toString();
    return flush().catch(report);
  }
  function handleKey(event) {
    if (navigator.handleKey(event)) return true;
    if (!output.contains(event.target) || !current || event.key.toLowerCase() !== 's'
        || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return false;
    event.preventDefault();
    event.stopPropagation();
    void saveCurrentDraft();
    return true;
  }

  async function select(repo, { reload = false, auto = true, discard = false } = {}) {
    if (!reload && repo.id === selected?.id && current) return;
    const request = ++viewRevision;
    if (!discard) await flush();
    if (request !== viewRevision) return;
    dispose();
    selected = repo;
    navigator.setSelected(repo);
    const loading = element('p', 'db-message', `Reading ${repo.name} · make db…`);
    output.replaceChildren(loading);
    let result;
    try { result = await db('open', repo.id); }
    catch (error) {
      if (request === viewRevision) loading.textContent = error.message;
      return;
    }
    if (request !== viewRevision) return;
    current = result;
    mount(repo, result, request);
    if (auto && result.artifact.kind === 'launch' && result.artifact.auto) output.querySelector('.db-run')?.click();
  }

  function mount(repo, result, request) {
    const { artifact, problem, files, siteEdits, previewURL } = result;
    expected = result.after;
    const toolbar = element('header', 'db-output-bar');
    const heading = element('div', 'db-output-heading');
    heading.append(element('small', '', repo.org), element('h1', '', artifact.title || repo.name));
    const actions = element('div', 'db-output-actions');
    const showNotes = () => {
      notes.hidden = false;
      notesButton.setAttribute('aria-expanded', 'true');
      openEditor(true).catch(report);
    };
    notesButton = button('Notes', () => {
      if (notes.hidden) showNotes();
      else {
        notes.hidden = true;
        notesButton.setAttribute('aria-expanded', 'false');
      }
    });
    notesButton.setAttribute('aria-expanded', String(artifact.kind === 'markdown'));
    notesButton.hidden = artifact.kind === 'markdown' || artifact.kind === 'website' && Boolean(previewURL);
    actions.append(notesButton, button('Folder', () => db('external', repo.id, 'folder').catch(report)),
      button('Reload', () => select(repo, { reload: true, auto: false }).catch(report)));
    const copyReview = button('Copy review prompt', async () => {
      try {
        await flush();
        await copyText(
          `Review the repository at ${result.directory}. Run make db and read any EDITING-before.md, EDITING-after.md, and EDITING-site.json drafts. Ask what I want to change and use my answer to guide the implementation.`,
        );
        notice('Review prompt copied.');
      } catch (error) { report(error); }
    });
    if (artifact.kind === 'markdown') actions.append(copyReview);
    toolbar.append(heading, actions);
    const body = element('div', 'db-output-body');
    body.classList.toggle('db-markdown-only', artifact.kind === 'markdown');
    const preview = element('section', 'db-preview');
    preview.hidden = artifact.kind === 'markdown';
    const description = element('div', 'db-description reading-view');
    const stage = element('div', 'db-stage');
    const log = element('pre', 'db-log');
    log.hidden = true;
    if (artifact.notes && artifact.kind !== 'markdown') {
      description.innerHTML = renderMarkdown(artifact.notes, result.directory + '/EDITING-after.md', 'chat');
      const first = description.firstElementChild;
      if (first?.matches('h1, h2') && first.textContent.trim().toLowerCase() === (artifact.title || repo.name).toLowerCase()) first.remove();
    }
    if (problem) description.append(element('p', 'db-problem', problem));
    if (artifact.target) {
      const run = button(artifact.kind === 'launch' ? 'Launch' : 'Build preview', async () => {
        run.disabled = true;
        log.hidden = false;
        log.textContent = `make ${artifact.target}…`;
        try {
          let status = await db('run', repo.id);
          while (request === viewRevision) {
            log.textContent = status.output || `make ${artifact.target}…`;
            if (!status.running) {
              if (status.code !== 0) log.textContent += `\nExited with status ${status.code}.`;
              else if (artifact.kind === 'launch') log.textContent += '\nLaunch command finished.';
              else await select(repo, { reload: true, auto: false });
              break;
            }
            await new Promise(resolve => setTimeout(resolve, 500));
            if (request !== viewRevision) break;
            status = await db('status', repo.id);
          }
        } catch (error) { if (request === viewRevision) log.textContent = error.message; }
        finally { run.disabled = false; }
      });
      run.className = 'db-run';
      if (artifact.kind === 'launch' || problem || !previewURL && artifact.kind === 'website') description.append(run);
      else actions.append(run);
    }
    description.hidden = !description.childNodes.length;
    preview.append(description, stage, log);

    notes = element('aside', 'db-notes');
    notes.hidden = artifact.kind !== 'markdown';
    const notesBar = element('header', 'db-notes-bar');
    const noteEditor = element('div', 'db-note-editor');
    const before = element('article', 'db-before reading-view');
    const beforeSource = element('pre', 'db-before-source', result.before);
    before.append(beforeSource);
    before.hidden = true;
    const file = { language: 'markdown', mode: 'live', path: result.directory + '/EDITING-after.md',
      content: expected ?? (artifact.kind === 'markdown' ? result.before : '# Review\n\n') };
    const toggleSource = button('Source', () => {
      if (!editor) return;
      file.mode = file.mode === 'live' ? 'source' : 'live';
      toggleSource.textContent = file.mode === 'live' ? 'Source' : 'Live Preview';
      setEditorMode(editor, file, file.mode, () => {});
      editor.focus();
    });
    const toggleBefore = button('Before', () => {
      before.hidden = !before.hidden;
      noteEditor.hidden = !before.hidden;
      toggleBefore.textContent = before.hidden ? 'Before' : 'Draft';
    });
    noteStatus = element('output', 'db-note-status', expected === null ? 'Changes save to EDITING-after.md' : 'EDITING-after.md');
    noteStatus.setAttribute('aria-live', 'polite');
    discardDraft = button('Discard unsaved draft', () => {
      if (!pendingSave) select(repo, { reload: true, auto: false, discard: true }).catch(report);
    });
    discardDraft.hidden = true;
    notesBar.append(element('strong', '', 'Review notes'), toggleBefore, toggleSource, button('Save', saveCurrentDraft), discardDraft);
    if (artifact.kind !== 'markdown') notesBar.append(copyReview);
    notes.append(notesBar, noteEditor, before, noteStatus);

    let startingEditor;
    async function openEditor(focus) {
      if (!startingEditor) {
        startingEditor = createEditor(noteEditor, file, edited, () => {}, () => {}).then(view => {
          if (request !== viewRevision) { view.destroy(); return null; }
          editor = view;
          view.contentDOM.setAttribute('aria-label', 'Edit review notes');
          return view;
        });
      }
      const view = await startingEditor;
      if (focus && view) {
        if (!before.hidden) toggleBefore.click();
        view.focus();
      }
      return view;
    }
    async function attachContext(filename, page) {
      const selectedText = window.getSelection()?.toString().trim();
      showNotes();
      const view = await openEditor(true);
      if (!view) return;
      const at = view.state.doc.length;
      const insert = `\n\n## ${filename}${page ? ` · page ${page}` : ''}\n\n`
        + (selectedText ? selectedText.split('\n').map(line => '> ' + line).join('\n') + '\n\n' : '');
      view.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length }, scrollIntoView: true });
    }
    async function showPDF(filename) {
      viewer?.dispose();
      stage.textContent = 'Loading PDF…';
      try {
        const file = await db('pdf', repo.id, filename, false);
        if (request !== viewRevision || stage.dataset.pdf !== filename) return;
        stage.replaceChildren();
        viewer = mountViewer(stage, file, { external: () => db('pdf', repo.id, filename, true).catch(report) });
        stage.onkeydown = event => {
          if (viewer?.handleKey(event)) { event.preventDefault(); event.stopPropagation(); }
        };
        const pin = button('Note on this page', () => attachContext(filename, stage.querySelector('[aria-label="PDF page"]')?.value).catch(report));
        viewer.root.querySelector('.viewer-tools').append(pin);
      } catch (error) {
        if (request === viewRevision && stage.dataset.pdf === filename) {
          stage.textContent = error.message + ' ';
          stage.append(button('Open in system PDF viewer', () => db('pdf', repo.id, filename, true).catch(report)));
        }
      }
    }
    function previewPDF(filename) {
      stage.dataset.pdf = filename;
      showPDF(filename);
    }
    if (artifact.kind === 'pdf' && !problem) previewPDF(artifact.path);
    if (artifact.kind === 'pdf-list') {
      const list = element('ul', 'db-pdf-list');
      for (const item of files) {
        const row = element('li');
        row.append(button(item.name, () => {
          db('pdf', repo.id, item.path, true).catch(report);
          actions.querySelector('.db-pdf-note')?.remove();
          const note = button(`Note on ${item.name}`, () => attachContext(item.path).catch(report));
          note.className = 'db-pdf-note';
          actions.prepend(note);
        }), button('Preview here', () => previewPDF(item.path)));
        list.append(row);
      }
      if (files.length) preview.insertBefore(list, stage);
      else if (!problem) description.textContent = 'No PDFs in the published directory.';
      description.hidden = !description.childNodes.length;
    }
    if (artifact.kind === 'website') {
      if (artifact.url) actions.append(button('Open in browser', () => db('external', repo.id, 'website').catch(report)));
      if (previewURL) {
        previewDispose = createDbWebsite(stage, {
          url: previewURL, previewPath: artifact.path, annotations: siteEdits,
          onNotes: showNotes, onExternal: openExternal,
          onSave: annotation => db('annotate', repo.id, annotation),
        });
      }
    }
    body.append(preview, notes);
    output.replaceChildren(toolbar, body);
    if (!notes.hidden) openEditor(false).catch(report);
  }
  return {
    async open(start) {
      if (!checkout && !closed) {
        opening ||= refresh(start).finally(() => { opening = null; });
        await opening;
      }
    },
    focus: navigator.focus,
    handleKey,
    flush,
    async destroy() {
      await flush();
      closed = true;
      viewRevision++;
      scanRevision++;
      dispose();
      root.remove();
      await db('release');
    },
  };
}
