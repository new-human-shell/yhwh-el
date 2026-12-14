import { Decoration, EditorView, ViewPlugin, WidgetType, keymap } from '@codemirror/view';
import { Prec } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import { wikiPattern, wikiReference } from '../../lib/wiki-link.mjs';
import { documentImageURL, loadDocumentImages, prepareDocumentImage, sizeImage, wikiImagePattern, wikiImageReference } from './markdown-images.js';

export const wikiLinks = {
  defineNodes: ['WikiLink', 'WikiImage'],
  parseInline: [{
    name: 'WikiImage', before: 'Image',
    parse(context, next, pos) {
      if (next !== 33 || context.char(pos + 1) !== 91 || context.char(pos + 2) !== 91) return -1;
      const match = wikiImagePattern.exec(context.slice(pos, context.end));
      return match && wikiImageReference(match[1])
        ? context.addElement(context.elt('WikiImage', pos, pos + match[0].length)) : -1;
    },
  }, {
    name: 'WikiLink', before: 'Link',
    parse(context, next, pos) {
      if (next !== 91 || context.char(pos + 1) !== 91) return -1;
      const match = wikiPattern.exec(context.slice(pos, context.end));
      return match ? context.addElement(context.elt('WikiLink', pos, pos + match[0].length)) : -1;
    },
  }],
};

class Marker extends WidgetType {
  constructor(text) { super(); this.text = text; }
  eq(other) { return this.text === other.text; }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'live-marker';
    span.textContent = this.text;
    return span;
  }
  ignoreEvent() { return false; }
}

const taskSyntax = /^\[[ xX]\]$/;

export function taskMarker(item, slice) {
  const bullet = item.firstChild;
  const body = bullet?.nextSibling;
  if (bullet?.name !== 'ListMark' || !body || !/^[ \t]+$/.test(slice(bullet.to, body.from))) return null;
  const marker = body.getChild('TaskMarker');
  if (marker?.from === body.from || (body.name === 'Paragraph' && /^\[[ xX]\][ \t]*(?:\n|$)/.test(slice(body.from, body.to)))) {
    return { bullet: bullet.from, from: body.from, checked: slice(body.from + 1, body.from + 2) !== ' ' };
  }
  return null;
}

export function taskCheckbox(checked, label) {
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'markdown-task';
  checkbox.setAttribute('aria-label', label ? `Toggle task: ${label}` : 'Toggle task');
  checkbox.checked = checked;
  return checkbox;
}

export function toggleTask(view, from, userEvent) {
  const marker = view.state.sliceDoc(from, from + 3);
  if (!taskSyntax.test(marker)) return false;
  view.dispatch({ changes: { from: from + 1, to: from + 2, insert: marker[1] === ' ' ? 'x' : ' ' }, userEvent });
  return true;
}

class TaskCheckbox extends WidgetType {
  constructor(offset, checked) { super(); this.offset = offset; this.checked = checked; }
  eq(other) { return this.offset === other.offset && this.checked === other.checked; }
  toDOM() {
    const checkbox = taskCheckbox(this.checked);
    checkbox.dataset.taskMarker = this.offset;
    return checkbox;
  }
  ignoreEvent() { return false; }
}

class EmbeddedImage extends WidgetType {
  constructor(image) { super(); Object.assign(this, image); }
  eq(other) {
    return this.source === other.source && this.filename === other.filename
      && this.alt === other.alt && this.length === other.length
      && this.selected === other.selected && this.block === other.block;
  }
  toDOM(view) {
    const image = document.createElement('img');
    image.className = 'live-image';
    image.classList.toggle('live-image-block', this.block);
    image.dataset.imageLength = this.length;
    image.toggleAttribute('data-image-selected', this.selected);
    image.alt = this.alt;
    sizeImage(image);
    image.draggable = false;
    image.addEventListener('load', () => view.requestMeasure(), { once: true });
    prepareDocumentImage(image, this.source, this.filename, this.file.resolveImage);
    loadDocumentImages(image, this.file);
    return image;
  }
  ignoreEvent() { return false; }
}

function imageParts(state, node) {
  if (node.name === 'WikiImage') {
    const reference = wikiImageReference(state.sliceDoc(node.from + 3, node.to - 2));
    return reference && { source: reference.href, alt: reference.label };
  }
  if (node.name !== 'Image') return null;
  const url = node.getChild('URL');
  const close = node.getChildren('LinkMark')[1];
  if (!url || !close) return null;
  return {
    source: state.sliceDoc(url.from, url.to).replace(/^<(.*)>$/, '$1'),
    alt: state.sliceDoc(node.from + 2, close.from),
  };
}

function editImage(view, from) {
  view.dispatch({ selection: { anchor: from + 2 } });
  view.focus();
  return true;
}

function previewImage(image) {
  image.dispatchEvent(new CustomEvent('yhwh:preview-image', { bubbles: true }));
  return true;
}

const hidden = Decoration.replace({});
const mark = (className, attributes) => Decoration.mark({ class: className, attributes });
const inline = {
  Emphasis: ['live-emphasis', 'EmphasisMark'],
  StrongEmphasis: ['live-strong', 'EmphasisMark'],
  Strikethrough: ['live-strike', 'StrikethroughMark'],
  InlineCode: ['live-code', 'CodeMark'],
};
const decorateLine = (ranges, className, from) =>
  ranges.push(Decoration.line({ class: className }).range(from));
const containsSelection = (state, from, to) =>
  state.selection.ranges.some(range => range.from <= to && range.to >= from);
const blankLine = /^[ \t]*$/;

function* visibleLines(view, from, to) {
  const { doc } = view.state;
  let previousLine = 0;
  for (const visible of view.visibleRanges) {
    if (visible.to < from || visible.from > to) continue;
    const first = doc.lineAt(Math.max(visible.from, from)).number;
    const last = doc.lineAt(Math.min(visible.to, to)).number;
    for (let number = Math.max(previousLine + 1, first); number <= last; number++) {
      previousLine = number;
      yield doc.line(number);
    }
  }
}

export function linkAt(state, position) {
  for (const side of [-1, 1]) {
    for (let node = syntaxTree(state).resolveInner(position, side); node; node = node.parent) {
      const link = linkParts(state, node);
      if (link) return link;
    }
  }
  return null;
}

function linkParts(state, node) {
  const { name, from, to } = node;
  if (name === 'WikiLink') {
    const reference = wikiReference(state.sliceDoc(from + 2, to - 2));
    return reference && { href: reference.href, wiki: true,
      start: from + 2 + reference.labelStart, end: from + 2 + reference.labelEnd };
  }
  if (!['Link', 'Autolink', 'URL'].includes(name)) return null;
  if (name === 'URL') {
    if (['Link', 'Autolink', 'Image', 'LinkReference'].includes(node.parent?.name)) return null;
    const value = state.sliceDoc(from, to);
    return { href: value.startsWith('www.') ? 'https://' + value : value, start: from, end: to };
  }
  const url = node.getChild('URL');
  if (!url) return null;
  const value = state.sliceDoc(url.from, url.to).replace(/^<(.*)>$/, '$1');
  const href = name === 'Autolink' && value.includes('@') && !value.includes(':') ? 'mailto:' + value : value;
  const end = name === 'Autolink' ? url.to : node.getChildren('LinkMark')[1]?.from;
  return href && end > from + 1 && { href, start: from + 1, end };
}

function decorations(view, preview, file) {
  const { state } = view, ranges = [];
  const slice = (from, to) => state.sliceDoc(from, to);
  const hide = (from, to) => { if (from < to) ranges.push(hidden.range(from, to)); };
  const lineSelected = line => containsSelection(state, line.from, line.to);
  const visited = new Set();
  const quoteLines = new Map();
  const literalLines = new Set();
  const tree = syntaxTree(state);
  for (const visible of view.visibleRanges) tree.iterate({
    from: visible.from, to: visible.to,
    enter({ name, from, to, node }) {
      const key = name + ':' + from + ':' + to;
      if (visited.has(key)) return;
      visited.add(key);
      const active = preview && containsSelection(state, from, to);
      if (!preview) {
        if (/^(ATX|Setext)Heading[1-6]$/.test(name)) {
          decorateLine(ranges, 'source-heading live-h' + name.at(-1), state.doc.lineAt(from).from);
        }
        if (name === 'WikiImage') {
          const reference = wikiImageReference(slice(from + 3, to - 2));
          if (reference) ranges.push(mark('syntax-link').range(from + 3, to - 2));
        }
        const link = linkParts(state, node);
        if (link) ranges.push(mark('source-link', { 'data-live-link': link.href, 'data-wiki': String(!!link.wiki) }).range(from, to));
        return;
      }
      // A top-level table is rendered by the block widget or shown as editable source.
      if (name === 'Table' && node.parent?.name === 'Document') return false;
      if (name === 'Image' || name === 'WikiImage') {
        const editing = state.selection.ranges.some(range => (from < range.from && range.from < to)
          || (from < range.to && range.to < to));
        if (!editing && state.doc.lineAt(from).to >= to) {
          const image = imageParts(state, node);
          const filename = file.linkPath || file.path;
          const src = image && documentImageURL(image.source, filename);
          if (src) {
            const selected = state.selection.ranges.some(range => range.from === from && range.to === to);
            const link = node.parent?.name === 'Link' && linkParts(state, node.parent);
            const element = link?.start === from && link.end === to ? node.parent : node;
            const paragraph = element.parent;
            const block = state.doc.lineAt(element.from).text.trim() === slice(element.from, element.to)
              || paragraph?.name === 'Paragraph' && paragraph.from === element.from && paragraph.to === element.to;
            const widget = new EmbeddedImage({ ...image, filename, file, length: to - from, selected, block });
            ranges.push(Decoration.replace({ widget }).range(from, to));
          }
        }
        return false;
      }
      if (inline[name]) {
        const [style, delimiter] = inline[name];
        if (!active) for (const token of node.getChildren(delimiter)) hide(token.from, token.to);
        ranges.push(mark(style).range(from, to));
      } else if (/^(ATX|Setext)Heading[1-6]$/.test(name)) {
        const line = state.doc.lineAt(from);
        decorateLine(ranges, 'live-heading live-h' + name.at(-1), line.from);
        if (!active) for (const token of node.getChildren('HeaderMark')) {
          const markerLine = state.doc.lineAt(token.from);
          const spaces = state.sliceDoc(token.to, markerLine.to).match(/^[ \t]*/)[0].length;
          hide(token.from, token.to + spaces);
        }
      } else if (name === 'HorizontalRule') {
        const line = state.doc.lineAt(from);
        const editing = lineSelected(line);
        if (!editing) hide(from, to);
        decorateLine(ranges, editing ? 'live-rule live-rule-editing' : 'live-rule', line.from);
      } else if (name === 'Blockquote') {
        for (const line of visibleLines(view, from, to)) {
          quoteLines.set(line.from, (quoteLines.get(line.from) || 0) + 1);
        }
      } else if (name === 'QuoteMark') {
        if (!lineSelected(state.doc.lineAt(from))) {
          const space = slice(to, to + 1);
          hide(from, to + (space === ' ' || space === '\t' ? 1 : 0));
        }
      } else if (name === 'ListMark') {
        if (!lineSelected(state.doc.lineAt(from))) {
          const task = taskMarker(node.parent, slice);
          if (task) {
            const widget = new TaskCheckbox(task.from - from, task.checked);
            const space = slice(task.from + 3, task.from + 4);
            ranges.push(Decoration.replace({ widget }).range(from, task.from + (/[ \t]/.test(space) ? 4 : 3)));
            return;
          }
          const value = slice(from, to);
          const glyph = /\d/.test(value) ? value : '•';
          ranges.push(Decoration.replace({ widget: new Marker(glyph) }).range(from, to));
        }
      } else if (name === 'FencedCode') {
        const [open, close] = node.getChildren('CodeMark');
        const start = state.doc.lineAt(from).number;
        const end = state.doc.lineAt(to).number;
        for (const line of visibleLines(view, from, to)) {
          literalLines.add(line.from);
          const first = line.number === start;
          const last = line.number === end;
          const delimiter = first ? open : last ? close : null;
          let classes = 'live-fence';
          if (first) classes += ' live-fence-start';
          if (last) classes += ' live-fence-end';
          if (delimiter) {
            classes += ' live-fence-boundary';
            if (lineSelected(line)) classes += ' live-fence-editing';
            else hide(delimiter.from, line.to);
          }
          decorateLine(ranges, classes, line.from);
        }
      } else if (name === 'CodeBlock' || name === 'HTMLBlock') {
        for (const line of visibleLines(view, from, to)) literalLines.add(line.from);
      }
      const link = linkParts(state, node);
      if (link) {
        const attributes = { 'data-live-link': link.href, 'data-wiki': String(!!link.wiki) };
        if (active) {
          ranges.push(mark('source-link', attributes).range(from, to));
        } else {
          ranges.push(mark('live-link', attributes).range(link.start, link.end));
          hide(from, link.start);
          hide(link.end, to);
        }
      }
    },
  });
  if (preview) for (const line of visibleLines(view, 0, state.doc.length)) {
    const depth = quoteLines.get(line.from);
    if (depth) {
      const nesting = depth > 1 ? ' live-quote-nested' : '';
      const editing = lineSelected(line) ? ' live-quote-editing' : '';
      decorateLine(ranges, 'live-quote' + nesting + editing, line.from);
    } else if (!literalLines.has(line.from) && blankLine.test(line.text) && !lineSelected(line)) {
      const redundant = line.number === 1 || blankLine.test(state.doc.line(line.number - 1).text);
      decorateLine(ranges, redundant ? 'live-gap live-gap-extra' : 'live-gap', line.from);
    }
  }
  return Decoration.set(ranges, true);
}

export function liveMarkdown(follow, preview, file) {
  let press;
  const modified = event => event.metaKey || event.ctrlKey;
  const actionable = event => event.button === 0 && !event.altKey
    && (modified(event) || preview && !event.shiftKey);
  const linkElement = event => event.target.closest(modified(event) ? '[data-live-link]' : '.live-link');
  function followClick(event, view, start) {
    if (!actionable(event) || event.detail > 1) return false;
    const link = start ? start.link : linkElement(event);
    if (!link || start && (start.doc !== view.state.doc
        || Math.hypot(start.x - event.clientX, start.y - event.clientY) > 4)) return false;
    if (!modified(event) && !view.state.selection.main.empty) return false;
    follow({ href: link.dataset.liveLink, wiki: link.dataset.wiki === 'true', newTab: modified(event) && (preview || event.shiftKey) });
    return true;
  }
  return [
    preview ? Prec.high(keymap.of([
      { key: 'Enter', run(view) {
        const image = view.contentDOM.querySelector('.live-image[data-image-selected]');
        return !!image && editImage(view, view.posAtDOM(image));
      } },
      { key: 'Space', run(view) {
        const image = view.contentDOM.querySelector('.live-image[data-image-selected]');
        return !!image && previewImage(image);
      } },
    ])) : [],
    ViewPlugin.fromClass(class {
      constructor(view) { this.decorations = decorations(view, preview, file); }
      update(update) {
        if (update.docChanged || update.selectionSet || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
          this.decorations = decorations(update.view, preview, file);
        }
      }
    }, { decorations: plugin => plugin.decorations }),
    EditorView.domEventHandlers({
      mousedown(event, view) {
        if (event.button !== 0) return false;
        press = undefined;
        if (event.target.closest('[data-task-marker], .live-image:not(.live-link *)')) {
          event.preventDefault();
          return true;
        }
        const link = actionable(event) && linkElement(event);
        press = { link, x: event.clientX, y: event.clientY, doc: view.state.doc };
        return !!link && modified(event);
      },
      mouseup(event, view) {
        // Revealing the Markdown on mousedown can replace the original click target.
        if (press?.link && followClick(event, view, press)) press = { link: null };
        return false;
      },
      click(event, view) {
        const start = press;
        press = undefined;
        const marker = event.target.closest('[data-task-marker]');
        if (marker) {
          return toggleTask(view, view.posAtDOM(marker) + Number(marker.dataset.taskMarker), 'input.task');
        }
        const image = event.target.closest('.live-image:not(.live-link *)');
        if (image && event.button === 0) {
          const from = view.posAtDOM(image);
          if (event.altKey) return editImage(view, from);
          if (image.hasAttribute('data-image-selected')) return previewImage(image);
          view.dispatch({ selection: { anchor: from, head: from + Number(image.dataset.imageLength) } });
          view.focus();
          return true;
        }
        return followClick(event, view, start);
      },
    }),
  ];
}
