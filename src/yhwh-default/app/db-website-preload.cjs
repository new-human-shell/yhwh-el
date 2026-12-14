const { ipcRenderer } = require('electron');

// The page sees the overlay in its DOM. Actions and draft data stay in this
// isolated world, with no callable bridge exposed to the website.
const excluded = 'script, style, template, noscript, iframe, link, meta, head';
let overlay, shadow, frame, tools, active, pinned, gesture, page, editing;
let drafts = [];
const originals = new WeakMap();

function selector(element) {
  const parts = [];
  for (let node = element; node; node = node.parentElement) {
    if (node.id && document.querySelectorAll('#' + CSS.escape(node.id)).length === 1) {
      parts.unshift('#' + CSS.escape(node.id));
      break;
    }
    const tag = CSS.escape(node.localName);
    const peers = node.parentElement
      ? Array.from(node.parentElement.children).filter(child => child.localName === node.localName)
      : [node];
    parts.unshift(peers.length > 1 ? tag + ':nth-of-type(' + (peers.indexOf(node) + 1) + ')' : tag);
    if (node === document.body) break;
  }
  return parts.join(' > ');
}

function fields(element) {
  const valueControl = element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement
    && ['text', 'search', 'email', 'url', 'tel', 'number'].includes(element.type);
  const directText = valueControl ? [] : Array.from(element.childNodes).filter(node => node.nodeType === Node.TEXT_NODE);
  const result = directText.map((node, index) => ({
    field: 'text:' + index,
    label: directText.length > 1 ? 'Text ' + (index + 1) : 'Text',
    value: node.nodeValue,
    node,
  })).filter(item => item.value.trim() || drafts.some(change =>
    change.selector === selector(element) && change.kind === 'text' && change.field === item.field));
  if (valueControl) result.push({ field: 'value', label: 'Value', value: element.value, control: element });
  const attributes = { alt: 'Image description', title: 'Tooltip', 'aria-label': 'Accessibility label', placeholder: 'Placeholder' };
  if (element.matches('img')) attributes.src = 'Image source';
  if (element.matches('a')) attributes.href = 'Link destination';
  for (const [attribute, label] of Object.entries(attributes)) {
    if (element.hasAttribute(attribute) || (attribute === 'alt' && element.matches('img'))) {
      result.push({ field: '@' + attribute, label, value: element.getAttribute(attribute) ?? '', attribute });
    }
  }
  return result;
}

function targetFrom(element) {
  if (!(element instanceof Element) || element === overlay || element.closest(excluded)) return null;
  return element.getBoundingClientRect().width && element.getBoundingClientRect().height ? element : null;
}

function draftFor(target, kind, field = 'element') {
  return drafts.find(item => item.selector === target && item.kind === kind && item.field === field);
}

function send(channel, args) {
  ipcRenderer.sendToHost(channel, { page, ...args });
}

function showFields() {
  if (!active) return;
  const target = selector(active);
  send('db-website:select', {
    selector: target,
    fields: fields(active).map(({ field, label, value }) => ({
      field, label, before: draftFor(target, 'text', field)?.before ?? value, value,
    })),
    context: (active.getAttribute('alt') || active.textContent || '').trim().slice(0, 1000),
  });
}

function position() {
  if (!editing || !active?.isConnected) {
    frame.hidden = true;
    return;
  }
  const rect = active.getBoundingClientRect();
  frame.hidden = rect.right < 0 || rect.bottom < 0 || rect.left > innerWidth || rect.top > innerHeight;
  Object.assign(frame.style, {
    left: Math.max(0, rect.left) + 'px', top: Math.max(0, rect.top) + 'px',
    width: Math.max(1, Math.min(rect.right, innerWidth) - Math.max(0, rect.left)) + 'px',
    height: Math.max(1, Math.min(rect.bottom, innerHeight) - Math.max(0, rect.top)) + 'px',
  });
  tools.style.transform = 'translateX(' + Math.min(0, innerWidth - Math.max(0, rect.left) - tools.offsetWidth) + 'px)';
}

function activate(element, pin = false) {
  active = element;
  pinned = pin;
  position();
}

function remember(element, field, value) {
  if (!originals.has(element)) originals.set(element, new Map());
  const values = originals.get(element);
  if (!values.has(field)) values.set(field, value);
  return values.get(field);
}

function setStyle(element, name, value) {
  const original = remember(element, 'style:' + name, [
    element.style.getPropertyValue(name), element.style.getPropertyPriority(name),
  ]);
  if (value === null) element.style.setProperty(name, ...original);
  else element.style.setProperty(name, value, 'important');
}

function applyGeometry(element, kind, data) {
  if (!(element instanceof HTMLElement || element instanceof SVGElement)) return;
  if (kind === 'move') {
    setStyle(element, 'translate', data ? data.dx + 'px ' + data.dy + 'px' : null);
    return;
  }
  const width = Number.isFinite(data?.width) ? data.width + 'px' : null;
  const height = Number.isFinite(data?.height) ? data.height + 'px' : null;
  const display = remember(element, 'display', getComputedStyle(element).display);
  setStyle(element, 'display', data && display === 'inline' ? 'inline-block' : null);
  setStyle(element, 'box-sizing', data ? 'border-box' : null);
  for (const [dimension, value] of [['width', width], ['height', height]]) {
    setStyle(element, dimension, value);
    setStyle(element, 'min-' + dimension, value);
    setStyle(element, 'max-' + dimension, value);
  }
}

function applyDraft(change, undo) {
  let element;
  try { element = document.querySelector(change.selector); } catch { return; }
  if (!element || element === overlay || element.closest(excluded)) return;
  if (change.kind === 'resize' || change.kind === 'move') {
    let value;
    try { value = JSON.parse(change.after); } catch { return; }
    if (!undo && change.kind === 'move' && ![value.dx, value.dy].every(Number.isFinite)) return;
    applyGeometry(element, change.kind, undo ? null : value);
  } else if (change.kind === 'text') {
    const field = fields(element).find(item => item.field === change.field);
    if (!field) return;
    const original = remember(element, field.field, field.value);
    if (original !== change.before) return;
    const value = undo ? original : change.after;
    if (field.node) field.node.nodeValue = value;
    else if (field.control) field.control.value = value;
    else element.setAttribute(field.attribute, value);
  }
}

function bounds(element) {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x: Math.round(x + scrollX), y: Math.round(y + scrollY), width: Math.round(width), height: Math.round(height) };
}

function dragStart(event, action) {
  if (!event.isTrusted || event.button !== 0 || !active) return;
  event.preventDefault();
  event.stopPropagation();
  event.currentTarget.setPointerCapture(event.pointerId);
  const kind = action === 'move' ? 'move' : 'resize';
  const target = selector(active);
  const previous = draftFor(target, kind);
  const rect = bounds(active);
  gesture = {
    action, kind, target, element: active, rect, x: event.clientX, y: event.clientY,
    before: previous?.before || JSON.stringify(rect),
    previous: previous && JSON.parse(previous.after),
  };
}

function dragMove(event) {
  if (!gesture) return;
  const { action, element, kind, previous, rect, x, y } = gesture;
  const dx = Math.round(event.clientX - x);
  const dy = Math.round(event.clientY - y);
  if (!gesture.next && Math.abs(dx) + Math.abs(dy) < 3) return;
  gesture.next = action === 'move'
    ? { dx: dx + (previous?.dx || 0), dy: dy + (previous?.dy || 0) }
    : {
      width: action.includes('x') ? Math.max(8, rect.width + dx) : previous?.width,
      height: action.includes('y') ? Math.max(8, rect.height + dy) : previous?.height,
    };
  applyGeometry(element, kind, gesture.next);
  position();
}

function dragEnd(event, cancelled = false) {
  if (!gesture) return;
  const { before, element, kind, next, previous, target } = gesture;
  gesture = null;
  if (!next) return;
  if (cancelled) {
    applyGeometry(element, kind, previous ?? null);
    position();
    return;
  }
  const after = { ...next, bounds: bounds(element) };
  if (kind === 'move') {
    const drop = document.elementsFromPoint(event.clientX, event.clientY).find(node =>
      node !== overlay && node !== element && !element.contains(node) && !node.closest(excluded));
    if (drop) after.dropTarget = selector(drop);
  }
  applyGeometry(element, kind, previous ?? null);
  position();
  send('db-website:change', { selector: target, kind, field: 'element', before, after: JSON.stringify(after) });
}

function setup() {
  overlay = document.createElement('div');
  overlay.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important';
  shadow = overlay.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `<style>
    [hidden] { display:none!important }
    .frame { position:absolute; outline:2px solid #947afc; }
    .tools { position:absolute; display:flex; align-items:center; inset:0 auto auto 0; }
    button { pointer-events:auto; border:1px solid #b7a6fa; border-radius:3px; padding:2px 6px;
      background:#2b2247; color:#fff; font:600 12px/1.25 system-ui; cursor:pointer; }
    button:focus-visible { outline:2px solid white; }
    .handle { position:absolute; touch-action:none; width:15px; height:15px; padding:0; }
    [data-action=move] { cursor:grab; touch-action:none }
    [data-action=x] { cursor:ew-resize; right:-4px; top:50% }
    [data-action=y] { cursor:ns-resize; bottom:-4px; left:50% }
    [data-action=xy] { cursor:nwse-resize; right:-4px; bottom:-4px }
  </style>
  <div class="frame" hidden>
    <div class="tools">
      <button type="button" data-action="edit">Edit</button>
      <button type="button" data-action="parent" title="Select parent element" aria-label="Select parent element">↑</button>
      <button type="button" data-action="move" title="Drag element">Move</button>
    </div>
    <button type="button" class="handle" data-action="x" aria-label="Resize horizontally"></button>
    <button type="button" class="handle" data-action="y" aria-label="Resize vertically"></button>
    <button type="button" class="handle" data-action="xy" aria-label="Resize diagonally"></button>
  </div>`;
  frame = shadow.querySelector('.frame');
  tools = shadow.querySelector('.tools');
  document.documentElement.append(overlay);

  for (const control of shadow.querySelectorAll('button')) {
    const action = control.dataset.action;
    if (action === 'edit' || action === 'parent') {
      control.addEventListener('click', event => {
        if (!event.isTrusted || !active) return;
        const next = action === 'parent' ? targetFrom(active.parentElement) : active;
        if (!next) return;
        activate(next, true);
        showFields();
      });
      continue;
    }
    control.addEventListener('pointerdown', event => dragStart(event, action));
    control.addEventListener('pointermove', dragMove);
    control.addEventListener('pointerup', dragEnd);
    control.addEventListener('pointercancel', event => dragEnd(event, true));
  }
  document.addEventListener('pointerover', event => {
    if (editing && !pinned && !gesture && event.target !== overlay) activate(targetFrom(event.target));
  }, true);
  let pointerSelecting = false;
  document.addEventListener('pointerdown', event => { if (event.isTrusted) pointerSelecting = true; }, true);
  const releasePointer = () => { pointerSelecting = false; };
  document.addEventListener('pointerup', releasePointer, true);
  document.addEventListener('pointercancel', releasePointer, true);
  window.addEventListener('blur', releasePointer);
  document.addEventListener('focusin', event => {
    if (editing && !pointerSelecting && event.target !== overlay) activate(targetFrom(event.target));
  }, true);
  document.addEventListener('click', event => {
    if (!event.isTrusted || event.target === overlay) return;
    if (!editing) {
      const anchor = event.target.closest?.('a[href]');
      const address = anchor && URL.parse(anchor.getAttribute('href'), location.href);
      if (address?.protocol === 'https:' && address.origin !== location.origin) {
        event.preventDefault();
        event.stopImmediatePropagation();
        send('db-website:external', { url: address.href });
      }
      return;
    }
    const target = targetFrom(event.target);
    if (!target) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    activate(target, true);
    showFields();
  }, true);
  document.addEventListener('keydown', event => {
    if (!editing || !event.isTrusted) return;
    if (event.key === 'Escape') activate(null);
    if (event.key === 'Enter' && event.target !== overlay && active) {
      event.preventDefault();
      event.stopImmediatePropagation();
      showFields();
    }
  }, true);
  window.addEventListener('scroll', position, true);
  window.addEventListener('resize', position);
  // Reapply after delayed site scripts or load handlers render the page.
  window.addEventListener('load', () => drafts.forEach(change => applyDraft(change)), { once: true });
}

ipcRenderer.on('db-website:configure', (_event, configuration) => {
  for (const old of drafts) {
    if (!configuration.drafts.some(change => change.selector === old.selector
      && change.kind === old.kind && change.field === old.field)) applyDraft(old, true);
  }
  page = configuration.page;
  editing = configuration.editing;
  drafts = configuration.drafts;
  if (!overlay) setup();
  for (const change of drafts) applyDraft(change);
  position();
  send('db-website:configured', { modeRevision: configuration.modeRevision });
});

ipcRenderer.on('db-website:clear', () => { if (frame) activate(null); });

window.addEventListener('DOMContentLoaded', async () => {
  let source;
  try {
    const response = await fetch(location.href, { method: 'HEAD' });
    const header = response.headers.get('X-YHWH-Site-Path');
    if (header) source = decodeURIComponent(header);
  } catch { /* Older preview hosts can supply the entry path directly. */ }
  send('db-website:ready', { url: location.href, source });
});
