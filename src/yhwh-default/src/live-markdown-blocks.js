import { syntaxTree } from '@codemirror/language';
import { StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';

const mediaOpening = /^ {0,3}<(video|audio)(?=[\s>])/i;
const mediaMarkup = /^ {0,3}<(video|audio)(?=[\s>])[\s\S]*?<\/\1[ \t]*>[ \t]*$/gim;
const measurements = new WeakMap();

class MarkdownBlock extends WidgetType {
  constructor(kind, element, mount) { super(); Object.assign(this, { kind, element, mount }); }
  eq(other) { return this.kind === other.kind && this.element.isEqualNode(other.element); }

  toDOM(view) {
    const block = document.createElement('div');
    block.className = `live-${this.kind}-block`;
    block.append(this.element.cloneNode(true));
    this.mount(block);
    block.addEventListener('click', event => {
      if (event.button !== 0 || !event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      view.dispatch({ selection: { anchor: view.posAtDOM(block) } });
      view.focus();
    });
    // The native player can change size when its metadata arrives or it gets focus.
    const observer = new ResizeObserver(() => view.requestMeasure());
    observer.observe(block);
    measurements.set(block, observer);
    return block;
  }

  destroy(block) {
    measurements.get(block)?.disconnect();
    block.querySelector('video, audio')?.pause();
  }
}

function onlyElement(container) {
  if (container.children.length !== 1 || [...container.childNodes].some(node =>
    node.nodeType === Node.TEXT_NODE && node.textContent.trim())) return null;
  return container.firstElementChild;
}

function renderWidget(source, tag, render, mount) {
  let element = onlyElement(render(source));
  if (tag !== 'table' && element?.localName === 'p') element = onlyElement(element);
  if (element?.localName !== tag) return null;
  return new MarkdownBlock(tag === 'table' ? 'table' : 'media', element, mount);
}

function readBlocks(state, render, documentStart, previous, mount) {
  const blocks = [], widgets = new Map();
  function add(from, to, tag) {
    const source = state.sliceDoc(from, to);
    if (!widgets.has(source)) widgets.set(source,
      previous.has(source) ? previous.get(source) : renderWidget(source, tag, render, mount));
    const widget = widgets.get(source);
    if (widget) blocks.push({ from, to, widget });
  }
  for (let node = syntaxTree(state).topNode.firstChild; node; node = node.nextSibling) {
    if (node.from < documentStart) continue;
    if (node.name === 'Table') {
      add(state.doc.lineAt(node.from).from, node.to, 'table');
      continue;
    }
    if (node.name !== 'Paragraph' && node.name !== 'HTMLBlock') continue;
    const tags = node.name === 'Paragraph' ? node.getChildren('HTMLTag') : null;
    if (tags && !tags.length) continue;
    const start = state.doc.lineAt(node.from).from;
    const source = state.sliceDoc(start, node.to);
    if (!tags && !mediaOpening.test(source)) continue;
    const tagPositions = tags && new Set(tags.map(tag => tag.from));
    for (const match of source.matchAll(mediaMarkup)) {
      const from = start + match.index;
      // A paragraph can have media between prose lines, but not inside prose or code.
      if (tagPositions && !tagPositions.has(from + match[0].search(/\S/))) continue;
      add(from, from + match[0].length, match[1].toLowerCase());
    }
  }
  return { blocks, widgets };
}

function decorateBlocks(blocks, selection) {
  const ranges = [];
  for (const { from, to, widget } of blocks) {
    if (!selection.ranges.some(range => range.from <= to && range.to >= from)) {
      ranges.push(Decoration.replace({ block: true, widget }).range(from, to));
    }
  }
  return Decoration.set(ranges);
}

export function liveMarkdownBlocks(render, documentStart, mount) {
  function build(state, previous = new Map()) {
    const found = readBlocks(state, render, documentStart(state), previous, mount);
    return { ...found, decorations: decorateBlocks(found.blocks, state.selection) };
  }
  return [
    StateField.define({
      create: build,
      update(value, transaction) {
        if (transaction.docChanged || syntaxTree(transaction.startState) !== syntaxTree(transaction.state)) {
          return build(transaction.state, value.widgets);
        }
        if (!transaction.selection) return value;
        return { ...value, decorations: decorateBlocks(value.blocks, transaction.newSelection) };
      },
      provide: field => EditorView.decorations.from(field, value => value.decorations),
    }),
    EditorView.editorAttributes.of({ class: 'markdown-live-preview' }),
  ];
}
