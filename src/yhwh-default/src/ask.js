import './ask.css';

export function showAsk({ modal, cwd, request, resolveOutput }) {
  const dialog = modal('Ask', `<section class="ask-review">
    <div class="ask-destination" hidden>
      <div><span>Output file</span><code data-output></code></div>
      <button type="button" data-change>Change</button>
    </div>
    <form class="ask-destination-form" hidden>
      <label for="ask-output">Output file</label>
      <input id="ask-output" spellcheck="false" autocomplete="off" aria-describedby="ask-output-help">
      <small id="ask-output-help">Relative paths start at the workspace root. Clear the field to use the default.</small>
      <div class="ask-actions"><button type="button" data-cancel-output>Cancel</button><button type="submit" class="primary">Use file</button></div>
    </form>
    <p class="ask-status" role="status"></p>
    <div class="ask-error" role="alert" hidden></div>
    <section class="ask-proposal" aria-label="Proposed addition" hidden>
      <pre class="ask-hunk" tabindex="-1" aria-label="Proposed text"></pre>
      <div class="ask-actions" data-review>
        <button type="button" data-reject aria-keyshortcuts="R">Reject <kbd aria-hidden="true">R</kbd></button>
        <button type="button" data-edit aria-keyshortcuts="E">Edit <kbd aria-hidden="true">E</kbd></button>
        <button type="button" class="primary" data-accept aria-keyshortcuts="A">Accept <kbd aria-hidden="true">A</kbd></button>
      </div>
      <form data-edit-form hidden>
        <label for="ask-text">Edit proposed addition</label>
        <textarea id="ask-text" rows="8" spellcheck="false" aria-describedby="ask-format"></textarea>
        <small id="ask-format">Use a name or path ending in a colon, then indent each statement. Keep each statement within 160 characters.</small>
        <div class="ask-actions"><button type="button" data-cancel-edit>Cancel</button><button type="submit" class="primary">Accept edit</button></div>
      </form>
    </section>
    <div class="ask-actions" data-empty hidden><button type="button" class="primary" data-generate>Generate proposals</button></div>
  </section>`);
  const panel = dialog.querySelector('.ask-review');
  const find = selector => panel.querySelector(selector);
  const status = find('.ask-status');
  const error = find('.ask-error');
  const preview = find('.ask-hunk');
  const proposal = find('.ask-proposal');
  const pathForm = find('.ask-destination-form');
  const pathInput = find('#ask-output');
  const editor = find('#ask-text');
  const editForm = find('[data-edit-form]');
  const generateButton = find('[data-generate]');
  const changeButton = find('[data-change]');
  let state, pending = '', outcome = '', editing = false, configuring = false;
  const current = () => dialog.open && panel.isConnected;
  const key = root => `yhwh:ask-output:${root}`;

  dialog.setAttribute('aria-label', 'Ask');
  dialog.addEventListener('close', () => {
    if (!dialog.open || !dialog.querySelector('.ask-review')) dialog.removeAttribute('aria-label');
  }, { once: true });

  function render() {
    if (!current()) return;
    const item = state?.proposal;
    const remaining = state?.remaining ?? 0;
    find('.ask-destination').hidden = !state || configuring;
    find('[data-output]').textContent = state?.output ?? '';
    pathForm.hidden = !configuring;
    proposal.hidden = !item || configuring;
    preview.hidden = editing;
    editForm.hidden = !editing;
    find('[data-review]').hidden = editing;
    find('[data-empty]').hidden = Boolean(item || configuring || pending);
    generateButton.textContent = state ? 'Generate proposals' : 'Retry';
    const queueStatus = remaining ? `${remaining} ${remaining === 1 ? 'proposal' : 'proposals'} ready to review.` : 'No proposals in the queue.';
    status.textContent = pending || (state ? `${outcome} ${queueStatus}`.trim() : '');
    preview.textContent = item?.text.trimEnd() ?? '';
    for (const button of panel.querySelectorAll('button')) button.disabled = Boolean(pending);
    pathInput.readOnly = editor.readOnly = Boolean(pending);
    proposal.setAttribute('aria-busy', String(Boolean(pending)));
  }

  function focusReview() {
    if (state?.proposal) preview.focus();
    else generateButton.focus();
  }

  async function perform(message, operation, focus = focusReview) {
    if (pending) return;
    pending = message;
    outcome = '';
    error.hidden = true;
    render();
    let succeeded = false;
    try {
      await operation();
      succeeded = true;
    } catch (problem) {
      error.textContent = problem.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
      error.hidden = false;
    } finally {
      pending = '';
      render();
      if (current()) {
        if (succeeded) focus();
        else if (editing) editor.focus();
        else if (configuring) pathInput.focus();
        else focusReview();
      }
    }
  }

  function open() {
    return perform('Checking the proposal queue…', async () => {
      state = await request('peek', cwd);
      const output = localStorage.getItem(key(state.root));
      if (output && output !== state.output) state = await request('peek', cwd, output);
      if (!current() || state.proposal) return;
      pending = 'Preparing proposals…';
      render();
      state = await request('next', cwd, state.output);
    });
  }

  function review(action, text) {
    return perform('Recording your decision…', async () => {
      state = await request('review', cwd, state.output, state.proposal.id, action, text);
      outcome = action === 'reject' ? 'Rejected.' : 'Accepted.';
      editing = false;
    });
  }

  changeButton.onclick = () => {
    configuring = true;
    error.hidden = true;
    pathInput.value = state.output;
    render();
    pathInput.focus();
    pathInput.select();
  };
  find('[data-cancel-output]').onclick = () => {
    configuring = false;
    error.hidden = true;
    render();
    changeButton.focus();
  };
  pathForm.onsubmit = event => {
    event.preventDefault();
    const value = pathInput.value.trim();
    return perform('Opening the proposal queue for this file…', async () => {
      const output = value ? await resolveOutput(value, state.root) : undefined;
      state = await request('peek', cwd, output);
      if (output) localStorage.setItem(key(state.root), state.output);
      else localStorage.removeItem(key(state.root));
      configuring = editing = false;
    });
  };
  generateButton.onclick = () => state ? perform('Preparing proposals…', async () => {
    state = await request('next', cwd, state.output);
  }) : open();
  find('[data-edit]').onclick = () => {
    editing = true;
    error.hidden = true;
    editor.value = state.proposal.text.trimEnd();
    render();
    editor.focus();
  };
  find('[data-cancel-edit]').onclick = () => {
    editing = false;
    error.hidden = true;
    render();
    find('[data-edit]').focus();
  };
  editForm.onsubmit = event => { event.preventDefault(); return review('edit', editor.value); };
  find('[data-accept]').onclick = () => review('accept');
  find('[data-reject]').onclick = () => review('reject');
  proposal.onkeydown = event => {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.ctrlKey || event.metaKey || editing || pending) return;
    const action = { a: '[data-accept]', e: '[data-edit]', r: '[data-reject]' }[event.key.toLowerCase()];
    if (action) { event.preventDefault(); find(action).click(); }
  };

  return open();
}
