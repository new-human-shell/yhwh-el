import { pageDirection, pageHeight, pageItem } from './page-navigation.mjs';

export function mountSongPicker(host, playlist, select, { thumbnail, current }) {
  const document = host.ownerDocument;
  const list = document.createElement('ul');
  list.className = 'song-picker';
  list.setAttribute('aria-label', 'Playlist');
  let currentRow;
  function mark(row) {
    currentRow?.removeAttribute('aria-current');
    row?.setAttribute('aria-current', 'true');
    currentRow = row;
  }
  const rows = playlist.map(track => {
    const item = document.createElement('li');
    const row = document.createElement('button');
    const label = document.createElement('span');
    label.textContent = track.label;
    const artwork = document.createElement('img');
    artwork.alt = '';
    artwork.loading = 'lazy';
    artwork.width = 320;
    artwork.height = 180;
    const source = thumbnail(track);
    if (source) artwork.src = source;
    row.append(artwork, label);
    row.type = 'button';
    row.onclick = () => { mark(row); select(track); };
    item.append(row);
    list.append(item);
    return row;
  });
  list.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const index = rows.indexOf(event.target);
    const page = pageDirection(event);
    if (page) {
      event.preventDefault();
      rows[pageItem(rows, index, page, pageHeight(list))]?.focus();
      return;
    }
    const vertical = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const next = vertical ? pageItem(rows, index, vertical, 1)
      : { ArrowLeft: index - 1, k: index - 1, ArrowRight: index + 1, j: index + 1, Home: 0, End: rows.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    rows[Math.max(0, Math.min(next, rows.length - 1))]?.focus();
  });
  mark(rows[Math.max(0, playlist.findIndex(track => track.id === current))]);
  host.append(list);
}
