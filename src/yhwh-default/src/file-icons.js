import {
  Cloud, Check, ChevronRight, CornerLeftUp, Ellipsis, ListChecks,
  FilePlus, FileText, Folder, FolderOpen, FolderPlus, House, List, Grid2X2,
  FileImage, FileVideo, FileAudio, FileType2, FileSpreadsheet, FileCode,
  FileTerminal, FileArchive, FileBox, NotebookText, Presentation,
  BookOpen, PencilLine, RefreshCw, createElement,
} from 'lucide';
import { fileIconType } from '../../lib/file-mime.cjs';

const icons = {
  cloud: Cloud, parent: CornerLeftUp, expand: ChevronRight,
  more: Ellipsis, newFile: FilePlus, file: FileText,
  image: FileImage, video: FileVideo, audio: FileAudio, pdf: FileType2, spreadsheet: FileSpreadsheet,
  code: FileCode, shell: FileTerminal, archive: FileArchive, package: FileBox, document: NotebookText,
  presentation: Presentation,
  folder: Folder, openFolder: FolderOpen, newFolder: FolderPlus, home: House,
  refresh: RefreshCw, list: List, grid: Grid2X2, select: ListChecks, done: Check,
  read: BookOpen, edit: PencilLine,
};

export const fileIcons = Object.fromEntries(Object.entries(icons).map(([name, [tag, attrs, children]]) => [
  name,
  createElement([tag, {
    ...attrs, class: 'file-control-icon', width: 18, height: 18, 'stroke-width': 1.75,
    'aria-hidden': 'true', focusable: 'false',
  }, children]).outerHTML,
]));

export function fileIconFor(entry) {
  if (entry.parent) return fileIcons.parent;
  if (entry.directory) return fileIcons.folder;
  return fileIcons[fileIconType(entry.name || '', entry.mime, entry)];
}
