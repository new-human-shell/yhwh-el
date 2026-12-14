import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Search, X } from 'lucide';
import { registerWheelZoom } from './wheel-zoom.js';

const zoomLevels = [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

// Shared, read-only PDF preview. PDF scripts are never run.
export async function mountPDF(root, file, { signal, heading, tools, setKeyHandler, button }) {
  const pdfjs = await import('pdfjs-dist/build/pdf.mjs'); if (signal.aborted) return;
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href;
  const task = pdfjs.getDocument({ data: new Uint8Array(file.bytes), isEvalSupported: false,
    cMapUrl: new URL('./pdf/cmaps/', import.meta.url).href, cMapPacked: true,
    standardFontDataUrl: new URL('./pdf/standard_fonts/', import.meta.url).href,
    wasmUrl: new URL('./pdf/wasm/', import.meta.url).href,
  });
  const passwordForm = document.createElement('form');
  passwordForm.className = 'viewer-tools';
  const password = document.createElement('input');
  password.type = 'password';
  password.setAttribute('aria-label', 'PDF password');
  const unlock = document.createElement('button');
  unlock.textContent = 'Unlock PDF';
  task.onPassword = (accept, reason) => {
    if (signal.aborted) return;
    heading.textContent = reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD ? 'Incorrect password. Try again.' : 'A password is required to open this PDF.';
    passwordForm.append(password, unlock); root.append(passwordForm);
    password.value = '';
    passwordForm.onsubmit = event => { event.preventDefault(); accept(password.value); password.value = ''; };
    if (document.activeElement === root || passwordForm.contains(document.activeElement)) password.focus();
  };
  let renderTask, textLayer, generation = 0, observer;
  const highlight = typeof Highlight === 'function' && CSS.highlights ? new Highlight() : null;
  signal.addEventListener('abort', () => {
    generation++; observer?.disconnect(); renderTask?.cancel(); textLayer?.cancel();
    if (highlight && CSS.highlights.get('yhwh-pdf-match') === highlight) CSS.highlights.delete('yhwh-pdf-match');
    task.destroy().catch(() => {});
  }, { once: true });
  const pdf = await task.promise; if (signal.aborted) return;
  if (passwordForm.contains(document.activeElement)) root.focus({ preventScroll: true });
  passwordForm.remove();
  const previous = button('Previous PDF page', () => goTo(current - 1), ChevronLeft);
  const next = button('Next PDF page', () => goTo(current + 1), ChevronRight);
  const pageInput = document.createElement('input'); pageInput.type = 'number'; pageInput.min = 1; pageInput.max = pdf.numPages; pageInput.value = 1; pageInput.setAttribute('aria-label', 'PDF page');
  pageInput.style.setProperty('--page-digits', String(pdf.numPages).length);
  const count = document.createElement('span'); count.textContent = `/ ${pdf.numPages}`;
  const navigation = document.createElement('div');
  navigation.className = 'pdf-page-nav';
  navigation.append(previous, pageInput, count, next);
  const zoom = document.createElement('select'); zoom.setAttribute('aria-label', 'PDF zoom');
  zoom.add(new Option('Fit page', 'page'));
  zoom.add(new Option('Fit width', 'width'));
  zoom.add(new Option('Actual size', 'actual'));
  for (const value of zoomLevels) {
    zoom.add(new Option(`${Math.round(value * 100)}%`, value));
  }
  const findToggle = button('Find in PDF', () => openFind(), Search);
  findToggle.setAttribute('aria-expanded', 'false');
  tools.prepend(navigation, zoom, findToggle);
  const findBar = document.createElement('form');
  findBar.className = 'viewer-tools pdf-find';
  findBar.hidden = true;
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Find in document';
  search.setAttribute('aria-label', 'Search PDF text');
  const result = document.createElement('output');
  result.setAttribute('aria-live', 'polite');
  const previousMatch = button('Previous match', () => find(-1), ChevronUp);
  const nextMatch = button('Next match', () => find(1), ChevronDown);
  findBar.append(search, previousMatch, nextMatch, result, button('Close PDF search', closeFind, X));
  root.append(findBar);
  const scroller = document.createElement('div'); scroller.className = 'pdf-pages'; scroller.tabIndex = 0;
  scroller.setAttribute('role', 'region'); scroller.setAttribute('aria-label', 'PDF pages'); root.append(scroller);
  const first = await pdf.getPage(1); if (signal.aborted) return;
  const initialSize = first.getViewport({ scale: 1 });
  const pages = Array.from({ length: pdf.numPages }, (_, index) => {
    const element = document.createElement('figure'); element.className = 'pdf-page'; element.dataset.page = index + 1;
    element.setAttribute('aria-label', `Page ${index + 1}`);
    const placeholder = document.createElement('div'); placeholder.className = 'pdf-page-image';
    element.append(placeholder); scroller.append(element);
    return { element, placeholder, size: initialSize, rendered: false, number: index + 1 };
  });
  let current = 1, scale, pixelRatio, pageInset, percentBase, drawing = false, pending = false;
  let searchRevision = 0, queried = '', matches = [], matchIndex = -1, revealMatch = false, searchTimer;
  signal.addEventListener('abort', () => clearTimeout(searchTimer), { once: true });
  const plainText = items => items.map(part => part.str + (part.hasEOL ? '\n' : '')).join('');
  const normalizedText = text => text.replace(/\s/g, ' ').toLowerCase();
  function openFind() {
    findBar.hidden = false;
    findToggle.setAttribute('aria-expanded', 'true');
    search.focus(); search.select();
  }
  function closeFind() {
    findBar.hidden = true;
    findToggle.setAttribute('aria-expanded', 'false');
    resetFind();
    scroller.focus({ preventScroll: true });
  }
  function resetFind() {
    clearTimeout(searchTimer);
    searchRevision++; queried = ''; matches = []; matchIndex = -1; result.textContent = '';
    highlight?.clear();
  }
  function showMatch() {
    const match = matches[matchIndex];
    result.textContent = match ? `${matchIndex + 1} / ${matches.length}` : 'No matches';
    if (match) {
      revealMatch = true;
      goTo(match.page);
      markMatch(pages[match.page - 1]);
    }
  }
  async function find(direction) {
    clearTimeout(searchTimer);
    const query = normalizedText(search.value.trim());
    if (!query) return;
    if (query === queried && matches.length) {
      matchIndex = (matchIndex + direction + matches.length) % matches.length;
      showMatch();
      return;
    }
    const mine = ++searchRevision;
    result.textContent = 'Searching…';
    try {
      const found = [];
      for (const item of pages) {
        if (item.text === undefined) {
          const page = await pdf.getPage(item.number);
          item.text = normalizedText(plainText((await page.getTextContent()).items));
        }
        if (signal.aborted || mine !== searchRevision) return;
        for (let at = item.text.indexOf(query); at >= 0; at = item.text.indexOf(query, at + query.length))
          found.push({ page: item.number, from: at, to: at + query.length });
      }
      queried = query; matches = found;
      matchIndex = direction > 0 ? found.findIndex(match => match.page >= current) : found.findLastIndex(match => match.page <= current);
      if (matchIndex < 0 && found.length) matchIndex = direction > 0 ? 0 : found.length - 1;
      highlight?.clear();
      showMatch();
    } catch (error) { if (!signal.aborted && mine === searchRevision) result.textContent = error.message; }
  }
  search.oninput = () => {
    resetFind();
    searchTimer = setTimeout(() => find(1), 250);
  };
  search.onkeydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); closeFind(); }
    if (event.key === 'Enter') { event.preventDefault(); find(event.shiftKey ? -1 : 1); }
  };
  findBar.onsubmit = event => { event.preventDefault(); find(1); };
  function markMatch(item) {
    const match = matches[matchIndex];
    if (!highlight || match?.page !== item.number || !item.textSpans) return;
    highlight.clear();
    CSS.highlights.set('yhwh-pdf-match', highlight);
    let offset = 0, top;
    for (const node of item.textSpans.childNodes) {
      const text = node.firstChild, length = text?.length || 0;
      const from = Math.max(0, match.from - offset), to = Math.min(length, match.to - offset);
      if (text && from < to) {
        const range = new Range();
        range.setStart(text, from); range.setEnd(text, to); highlight.add(range);
        top ??= range.getBoundingClientRect().top;
      }
      offset += length + (node.nodeName === 'BR' ? 1 : 0);
      if (offset >= match.to) break;
    }
    const box = scroller.getBoundingClientRect();
    if (revealMatch && (top < box.top || top > box.bottom - 40)) {
      scroller.scrollTop += (top - box.top - 24) / scrollUnit();
    }
    revealMatch = false;
  }
  function controls() {
    if (document.activeElement !== pageInput) pageInput.value = current;
    previous.disabled = current === 1; next.disabled = current === pdf.numPages;
  }
  function sizePage(item) {
    item.element.style.width = `${item.size.width * scale}px`;
    item.placeholder.style.height = `${item.size.height * scale}px`;
  }
  function visiblePages() {
    const bounds = scroller.getBoundingClientRect();
    return pages.filter(item => { const box = item.element.getBoundingClientRect(); return box.bottom > bounds.top && box.top < bounds.bottom; });
  }
  // Render only the visible pages and their immediate neighbors, serially.
  // Evict distant canvases so scrolling a large document has bounded memory.
  async function draw() {
    if (!scale || !scroller.clientHeight) return;
    pending = true; if (drawing) return; drawing = true;
    try {
      while (pending && !signal.aborted) {
        pending = false;
        const visible = visiblePages();
        if (!visible.length) continue;
        const start = Math.max(0, pages.indexOf(visible[0]) - 1), end = Math.min(pages.length, pages.indexOf(visible.at(-1)) + 2);
        const wanted = new Set(pages.slice(start, end));
        for (const item of pages) if (item.rendered && !wanted.has(item)) {
          item.placeholder.replaceChildren(); item.rendered = false; item.textSpans = null;
        }
        for (const item of wanted) {
          if (item.rendered) continue;
          const mine = generation, number = item.number;
          const page = await pdf.getPage(number); if (signal.aborted || mine !== generation) { pending = true; break; }
          item.size = page.getViewport({ scale: 1 }); sizePage(item);
          const ratio = Math.min(pixelRatio, Math.sqrt(16000000 / (item.size.width * item.size.height * scale * scale)));
          const viewport = page.getViewport({ scale: scale * ratio }), canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `${file.name}, page ${number}`);
          renderTask = page.render({ canvasContext: canvas.getContext('2d'), viewport });
          try { await renderTask.promise; }
          catch (error) { if (error.name !== 'RenderingCancelledException') throw error; }
          if (signal.aborted || mine !== generation) { pending = true; break; }
          const text = await page.getTextContent();
          if (signal.aborted || mine !== generation) { pending = true; break; }
          const layer = document.createElement('div');
          layer.className = 'pdf-text-layer';
          layer.style.setProperty('--total-scale-factor', scale * page.userUnit);
          item.placeholder.replaceChildren(canvas, layer);
          const textViewport = page.getViewport({ scale });
          textLayer = new pdfjs.TextLayer({ container: layer, textContentSource: text, viewport: textViewport });
          layer.style.width = `${textViewport.rawDims.pageWidth * scale * page.userUnit}px`;
          layer.style.height = `${textViewport.rawDims.pageHeight * scale * page.userUnit}px`;
          await textLayer.render().catch(error => { if (mine === generation && !signal.aborted) throw error; });
          if (signal.aborted || mine !== generation) { pending = true; break; }
          item.rendered = true;
          item.textSpans = layer;
          if (item.number === matches[matchIndex]?.page) markMatch(item);
          page.cleanup(); heading.hidden = true;
        }
      }
    } finally { drawing = false; }
  }
  const redraw = () => draw().catch(error => { if (!signal.aborted) { heading.hidden = false; heading.textContent = error.message; } });
  const scrollUnit = () => scroller.getBoundingClientRect().width / scroller.offsetWidth;
  function goTo(number) {
    current = Math.max(1, Math.min(pdf.numPages, Math.trunc(number) || 1));
    const element = pages[current - 1].element;
    scroller.scrollTop += (element.getBoundingClientRect().top - scroller.getBoundingClientRect().top) / scrollUnit() - pageInset;
    controls(); redraw();
  }
  pdf.getOutline().then(items => {
    if (signal.aborted || !items?.length) return;
    const outline = document.createElement('select');
    outline.className = 'pdf-outline';
    outline.setAttribute('aria-label', 'PDF outline');
    outline.add(new Option('Outline', ''));
    const destinations = [];
    function append(entries, depth = 0) {
      for (const item of entries) {
        if (item.dest) {
          outline.add(new Option(`${'  '.repeat(depth)}${item.title}`, destinations.length));
          destinations.push(item.dest);
        }
        append(item.items, depth + 1);
      }
    }
    append(items);
    if (!destinations.length) return;
    outline.onchange = async () => {
      if (!outline.value) return;
      const destination = destinations[Number(outline.value)];
      outline.value = '';
      try {
        const [page] = typeof destination === 'string' ? await pdf.getDestination(destination) || [] : destination;
        const index = Number.isInteger(page) ? page : page && await pdf.getPageIndex(page);
        if (!signal.aborted && Number.isInteger(index)) goTo(index + 1);
      } catch {}
    };
    findToggle.before(outline);
  }).catch(() => {});
  scroller.onscroll = () => {
    const visible = visiblePages();
    if (scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) current = pdf.numPages;
    else if (visible.length) current = visible[0].number;
    controls(); redraw();
  };
  pageInput.onchange = () => { goTo(Number(pageInput.value)); pageInput.value = current; };
  pageInput.onkeydown = event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    pageInput.onchange();
    scroller.focus({ preventScroll: true });
  };
  function resize(pointer) {
    if (!scroller.clientWidth || !scroller.clientHeight) return;
    const { paddingTop, paddingRight, paddingBottom, paddingLeft } = getComputedStyle(scroller);
    pageInset = parseFloat(paddingTop);
    const fitWidth = Math.max(1, scroller.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)) / initialSize.width;
    const fitHeight = Math.max(1, scroller.clientHeight - pageInset - parseFloat(paddingBottom)) / initialSize.height;
    percentBase = Math.min(1, fitWidth);
    const nextScale = { actual: 1, width: fitWidth, page: Math.min(fitWidth, fitHeight) }[zoom.value]
      ?? Number(zoom.value) * percentBase;
    const unit = scrollUnit();
    const nextPixelRatio = Math.min((devicePixelRatio || 1) * unit, 2);
    if (nextScale === scale && nextPixelRatio === pixelRatio) return;
    const anchor = pointer && scale && visiblePages().find(({ element }) => element.getBoundingClientRect().bottom > pointer.clientY);
    const before = anchor && anchor.element.getBoundingClientRect();
    const previousScale = scale;
    scale = nextScale;
    pixelRatio = nextPixelRatio;
    generation++; renderTask?.cancel(); textLayer?.cancel(); highlight?.clear();
    for (const item of pages) { item.placeholder.replaceChildren(); item.rendered = false; item.textSpans = null; sizePage(item); }
    if (before) {
      const after = anchor.element.getBoundingClientRect(), factor = scale / previousScale;
      scroller.scrollLeft += (after.left - pointer.clientX + (pointer.clientX - before.left) * factor) / unit;
      scroller.scrollTop += (after.top - pointer.clientY + (pointer.clientY - before.top) * factor) / unit;
      redraw();
    } else goTo(current);
  }
  function stepZoom(direction, pointer) {
    const level = scale / percentBase;
    const next = direction > 0 ? zoomLevels.find(value => value > level + 0.001)
      : zoomLevels.findLast(value => value < level - 0.001);
    if (next === undefined) return;
    zoom.value = String(next);
    resize(pointer);
  }
  registerWheelZoom(scroller, stepZoom);
  zoom.onchange = () => resize();
  setKeyHandler(event => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f') {
      if (!event.repeat) openFind();
      return true;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    switch (event.key) {
      case 'Escape': if (findBar.hidden) return false; closeFind(); break;
      case 'Home': goTo(1); break;
      case 'End': goTo(pdf.numPages); break;
      case 'ArrowLeft': goTo(current - 1); break;
      case 'ArrowRight': goTo(current + 1); break;
      case 'ArrowUp': scroller.scrollTop -= 40; break;
      case 'ArrowDown': scroller.scrollTop += 40; break;
      case 'PageUp': scroller.scrollTop -= scroller.clientHeight * .9; break;
      case 'PageDown': scroller.scrollTop += scroller.clientHeight * .9; break;
      case ' ': scroller.scrollTop += scroller.clientHeight * (event.shiftKey ? -.9 : .9); break;
      case '+': case '=': stepZoom(1); break;
      case '-': stepZoom(-1); break;
      case '0': zoom.value = 'page'; resize(); break;
      default: return false;
    }
    return true;
  });
  observer = new ResizeObserver(() => resize()); observer.observe(scroller);
  heading.hidden = true;
  resize();
}
