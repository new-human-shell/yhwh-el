import type { Song } from './levels.cjs';
export function mountSongPicker(host: HTMLElement, playlist: Song[], select: (track: Song) => void,
  options: { thumbnail: (track: Song) => string | undefined; current?: string }): void;
