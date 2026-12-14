import { text as interfaceText } from '../../lib/text.cjs';
import interfaceCopy from '../../../etc/default/text-renderer.json';
const ui = interfaceText(interfaceCopy);
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { loadTerminalImages } from './terminal-images.js';
import { createDbWorkspace } from './db-workspace.js';
import { createCdMode } from './cd-mode.js';
import { createEnvMode } from './env-mode.js';
import createManualMode from './man-mode.js';
import defaults from '../../../etc/default/defaults.json';
import './workspace-modes.css';
import { showAsk } from './ask.js';
import { cursorCharLeft, cursorCharRight, cursorLineDown, cursorLineUp } from '@codemirror/commands';
import '@xterm/xterm/css/xterm.css';
import { createEditor, loadEditorLanguage, setLanguage, setEditorMode, formatText, renderDictionary, renderMarkdown, renderReadingMarkdown, applyDocumentStyle, highlightMarkdownBlocks, sectionTarget, jumpToEditorHeading } from './editor.js';
import { loadDocumentImages } from './markdown-images.js';
import { languageLabel, fileExtension } from '../../lib/editor-language.mjs';
import { mountLanguagePicker } from './language-picker.js';
import { linkAt } from './live-markdown.js';
import { resolveLocalLink } from '../../lib/wiki-link.mjs';
import { createVerseUI } from './verses.js';
import { createCircus } from './circus.js';
import verseCopy from '../../../etc/default/text-verses.json';
const verseText = interfaceText(verseCopy);
import { canonical, fromEvent, keyLabel } from '../../lib/key-names.cjs';
import { pageDirection, pageItem, terminalPage } from '../../lib/page-navigation.mjs';
import panelKeys from '../../../etc/default/panel-keys.json';
import workspaceSettings from '../../../etc/default/workspace-settings.json';
import { mountTerminalSettings } from '../../lib/terminal-settings-view.mjs';
import { mountUnixBasics } from '../../lib/unix-basics.mjs';
import { bindingFor as workspaceBinding, commandFor, directions, effectiveKeys, filesNavigationKeys, isTabCommand, withinDirection } from '../../lib/workspace-keys.cjs';
import { insertMarkdownLink } from '../../lib/markdown-edits.mjs';
import { hotkeyAction, mountHotkeys } from './hotkeys.js';
import { actionImplementation, addActionDetails, nameActionFromPalette } from './action-details.js';
import './action-details.css';
import { matchesShortcut, menuKeys, publisherWebsiteButtons, shortcutQuery, showRecentShortcuts, showSlashCommands } from './shell-controls.js';
import { runVideoAction, videoActionForKey, videoActions } from '../../lib/video-keys.cjs';
import { eternalSession } from '../../lib/eternal-mode.cjs';
import { mountGuide } from '../../lib/nsh.cjs';
import dictionaryHelp from '../../../etc/dictionary.md';
import lambScreenplay from '../../../mnt/sinai/boot/kernel/Documentation/advanced/religion/for/beginners/dudetheyreontome/On the Lamb.md';
import '../../lib/nsh.css';
import { mountViewer } from './viewers.js';
import { imageName, mediaViewer } from '../../lib/file-mime.cjs';
import { registerWheelZoom } from './wheel-zoom.js';
import { installFileDrag } from './file-drag.js';
import { installTabDrag, tabDestination } from './tab-drag.js';
import { fileIconFor, fileIcons } from './file-icons.js';
import { fileMetadata } from './file-metadata.js';
import { installFileViewBookmarks } from './file-view-bookmarks.js';
import { lsColors } from '../../lib/ls-colors.mjs';
import { desktopKeys } from '../../lib/desktop-keys.cjs';
import { createInterfaceHistory } from './interface-history.js';
import { installFileRail } from './file-rail.js';
import { namesUI } from './names.js';
import { applyRenames, checkRenames } from './sed-renames.mjs';
import { showWorkspaceDialog } from './preview-dialog.js';
import { mountChat } from './chat.js';
import { createMerch } from './merch.js';
import { publicStoreUrl } from '../../lib/merch-sites.cjs';
import { createHouseSetup } from './house-setup.js';
import { yhwhAddress } from '../../lib/mail-message.cjs';
import { installInitial } from './initial.js';
import { installLogos } from './logos.js';
import installMan from '../plugins/man/main.js';
import { randomUUID } from '../../lib/random-uuid.mjs';
import { watchMailActivity } from '../../lib/mail-activity.mjs';
import { levels, songs, songCatalog, stripe, welcomeHeading, levelAt, freeEnergy, freeMaximum, themeEnergy, unlockedLevels, editionState, nextUpgrade, unstealUpgrade, createLevelAsides, addressCopy } from '../../lib/levels.cjs';
import { mountSongPicker } from '../../lib/song-picker.mjs';
import { createModeSongPlayer } from './mode-song-player.js';
import { addGenesisTranslation } from '../../lib/genesis-inscription.mjs';
import { addWelcomeBackground, genesisBackgrounds } from '../../lib/welcome-background.mjs';
import { mountBinnamon } from './binnamon.js';
import { primarySender, inboxLetter, emailLetters, previewMail, attachmentsFor, addressLetter, citationFor, recordMailUse, nextUseLetter, recordUseDelivery } from '../../lib/inbox.cjs';
import mailAttachments from '../../lib/mode-mail-images.mjs';
import { createProfiles } from './profiles.js';
import { showGrep } from './grep-panel.js';
import { showSed } from './sed-panel.js';
import './file-tools.css';
import { mountWindowControls } from './window-controls.js';

const bridge = window.yhwh;
const stripePaymentLinkPattern = /^https:\/\/buy\.stripe\.com\//;
const $ = selector => document.querySelector(selector);
const splitMode = tab => tab.mode === 'ls' || tab.mode === 'ed';
const separateModes = ['cd', 'db', 'env', 'man'];

async function setMode(mode, tab = active()) {
  if (!tab) return;
  if (tab === active() && externalTab !== null) desktopAction('home');
  if (tab.mode === mode) return;
  if (tab.mode === 'db') await tab.dbWorkspace?.flush();
  if (!tabs.includes(tab) || tab.closing) return;
  tab.mode = mode;
  emit('mode', tab);
  if (tab === active()) update();
}

async function openLs() {
  const tab = active(), layout = paneLayout(tab);
  await setMode('ls', tab);
  layout.showFiles = true;
  layout.expanded = '';
  if (tab !== active()) return;
  update();
  focusFileManager();
}

async function openEd(tab = active()) {
  await setMode('ed', tab);
  tab.focusView = 'document';
  if (tab !== active()) return;
  update();
  focusCurrent(tab);
}

async function openDb(start) {
  if (!bridge.db) return;
  const tab = active();
  const first = !tab.dbWorkspace;
  if (first) {
    const pane = document.createElement('div');
    pane.className = 'db-pane';
    pane.hidden = true;
    $('#db-workspace').append(pane);
    tab.dbPane = pane;
    tab.dbWorkspace = createDbWorkspace(pane, {
      db: (operation, ...args) => bridge.db(operation, tab.id, ...args),
      notice,
      openExternal: url => call('external', url),
      copyText: text => call('clipboard:text', text),
    });
  }
  await setMode('db', tab);
  if (first) await tab.dbWorkspace.open(start || tab.cwd);
  if (tab === active() && tab.mode === 'db') tab.dbWorkspace.focus();
}
const zoomIndicator = $('#interface-zoom');
let interfaceZoom = Math.round((bridge.getInterfaceZoom?.() ?? 1) * 100);
let zoomIndicatorTimer;
function changeInterfaceZoom(direction) {
  const percent = direction === 0 ? 100 : Math.max(50, Math.min(200, interfaceZoom + 10 * direction));
  if (percent !== interfaceZoom) {
    interfaceZoom = percent;
    if (bridge.setInterfaceZoom) bridge.setInterfaceZoom(percent / 100);
    else document.documentElement.style.setProperty('--mobile-zoom', percent / 100);
  }
  zoomIndicator.textContent = `${percent}%`;
  // Reopen above any dialog that appeared since the last zoom change.
  zoomIndicator.hidePopover?.();
  zoomIndicator.showPopover?.();
  clearTimeout(zoomIndicatorTimer);
  zoomIndicatorTimer = setTimeout(() => {
    zoomIndicator.hidePopover?.();
    zoomIndicator.textContent = '';
  }, 1500);
}
registerWheelZoom(window, changeInterfaceZoom);
const languagePicker = mountLanguagePicker($('#language-controls'), async selection => {
  const tab = active();
  if (!tab?.editor) return;
  try { await changeDocumentLanguage(tab, selection); }
  catch (error) { notice(error.message); if (tab === active()) updateEditorStatus(tab); }
});
for (const button of document.querySelectorAll('button[data-file-icon]')) button.innerHTML = fileIcons[button.dataset.fileIcon];
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const call = (channel, ...args) => bridge.call(channel, ...args);
const cdMode = createCdMode($('#cd-mode'), {
  changeDirectory: async (source, tab, literal) => {
    const directory = literal ? source : await resolveLocation(source, tab);
    await navigate(directory, tab);
    if (tab === active() && tab.mode === 'cd') cdMode.focus();
  },
  openFile: openNavigatorFile,
  fileMenu: (path, x, y) => fileMenu(path, { point: { x, y } }),
  async travel(step, tab) {
    await stepDirectoryHistory(step, tab);
    if (tab === active() && tab.mode === 'cd') cdMode.focus();
  },
  parent: tab => tab.cwd === (tab.worldRoot || tab.systemRoot || '/') ? tab.cwd : parent(tab.cwd),
  home: homeDirectory, root: tab => tab.worldRoot || tab.systemRoot || '/',
  toggleHidden: async tab => {
    await call('settings:save', { show_hidden: String(tab.config.values.show_hidden !== 'true') }, tab.cwd);
    await refreshFilesView(tab);
  },
  notice, size: value => humanSize(value),
});
const envMode = createEnvMode($('#env-mode'), { call, home: () => boot.home });
const manualMode = createManualMode({ container: $('#man-mode'), call });
let shownModeTab, shownMode;
async function openSeparateMode(mode, query) {
  const tab = active();
  await setMode(mode, tab);
  if (tab !== active() || mode !== tab.mode) return;
  if (mode === 'man' && query) manualMode.show(tab, query);
  else restoreFocus(tab);
}
const profiles = createProfiles({ button: $('#profile-avatar'), call, currentRole: () => boot.profileRole || 'user', notice });
const verseUI = createVerseUI({ call, modal, notice });
const circusUI = createCircus(() => call('circus'));
const tabs = [], commands = new Map(), listeners = new Map(), focusViews = new Map();
const songPlayer = createModeSongPlayer($('#mode-song-player'), {
  send: (...args) => call('song:control', ...args),
  openVideo: async track => track.asset ? openSongVideo(track) : call('external', track.song),
  notice,
  setCommand(name, playing) {
    if (name) addCommand({ id: 'play-mode-song', name, run: () => active()?.config.values.show_media !== 'false' && songPlayer.toggle() });
    else commands.delete('play-mode-song');
    if (playing) addCommand({ id: 'stop-mode-songs', name: 'Stop YHWH songs', run: songPlayer.stop });
    else commands.delete('stop-mode-songs');
  },
});
bridge.on('song:state', songPlayer.update);
let activeId, boot, words, toastTimer, clipboardFiles, fileRail, pluginCleanup = [], pluginKey = '', pluginGeneration = 0;
let exodusAuthorization;
let reloadingApp = false;
let pluginSource, pluginLoading;
const active = () => tabs.find(tab => tab.id === activeId);
const exodusEnergy = levels.find(level => level.id === 'exodus').energy;
const merch = createMerch({
  modal, escape, call, notice,
  on: (channel, listener) => bridge.on(channel, listener),
  settings: () => active()?.config.values || {},
  async saveSettings(key, value) {
    await call('settings:save', { [key]: value }, '/');
    await Promise.all(tabs.map(tab => refresh(tab)));
  },
});
const editionKey = 'yhwh:edition:v1';
let edition = readEdition();
function readEdition() {
  try { return editionState(JSON.parse(localStorage.getItem(editionKey))); }
  catch { return editionState(); }
}
function saveEdition(value) {
  localStorage.setItem(editionKey, JSON.stringify(value));
  edition = value;
}
let temporaryEnergy, energySave = Promise.resolve(), energyRevision = 0;
function eternalConfig(tab = active(), values = tab?.config.values) {
  return eternalSession({
    uid: boot?.uid, confined: boot?.samuel || tab?.samuel,
    agent: values?.backend_agent, permissions: boot?.interface === 'mobile' ? undefined : values?.backend_permissions,
    reasoning: values?.backend_reasoning,
  });
}
const defaultEnergy = (config = active()?.config) => freeEnergy(config?.values || {}, eternalConfig(active(), config?.values).mode);
const currentEnergy = (config = active()?.config) => temporaryEnergy ?? edition.selected ?? defaultEnergy(config);
const inSamuelMode = (tab = active()) => eternalConfig(tab).mode === 'samuel';
const currentLevel = (tab = active()) => levelAt(currentEnergy(tab?.config), inSamuelMode(tab));
const nextLevelAside = createLevelAsides();
const address = (value, nameIndex = 0) => addressCopy(value, currentLevel(), nameIndex);
const houseSetup = createHouseSetup({ modal, escape });
const closedTabs = [], shortcutHistory = [];
const interfaceHistory = createInterfaceHistory();
const historyShortcuts = { 'ctrl/z': 'undo-interface', 'ctrl/y': 'redo-interface' };
const historyChanges = [];
let interfaceReplay;
const keyModules = new Map();
const externalLayouts = new Map();
const nativeTabs = new Map();
let stripOrder = [], sharedDesktopTabs = false;
let externalTab = null;

function paneLayoutState(showFiles, showTerminal, panelSizes = {}) {
  return {
    showFiles, showTerminal, panelSizes,
    filesExpanded: false, terminalExpanded: false, documentExpanded: false,
    get expanded() {
      if (this.documentExpanded) return 'document';
      if (this.showFiles && this.filesExpanded) return 'files';
      return this.showTerminal && this.terminalExpanded ? 'terminal' : '';
    },
    set expanded(pane) {
      this.filesExpanded = pane === 'files';
      this.terminalExpanded = pane === 'terminal';
      this.documentExpanded = pane === 'document';
    },
  };
}

function paneLayout(tab) {
  if (externalTab === null || tab !== active()) return tab;
  if (!externalLayouts.has(externalTab)) {
    externalLayouts.set(externalTab, paneLayoutState(tab.showFiles, false, { ...tab.panelSizes }));
  }
  return externalLayouts.get(externalTab);
}

function defaultTerminalHeight(tab, layout = paneLayout(tab)) {
  if (layout === tab && !tab.file && !tab.initialView && tab.focusView === 'document'
      && !layout.documentExpanded && !layout.filesExpanded && ($('#terminal-panel').dataset.area || 'bottom') === 'bottom') {
    layout.terminalExpanded = true;
  }
}

function desktopAction(action) {
  if (externalTab !== null) sendDesktopAction({ action });
}

function sendDesktopAction(action) {
  if (!sharedDesktopTabs && action.ifNative) return;
  const detail = sharedDesktopTabs ? JSON.stringify(action) : action.action;
  $('#tabs').dispatchEvent(new CustomEvent('yhwh:desktop-action', { detail }));
}

function promote(path, name) {
  const index = path.indexOf(name);
  if (index !== -1) path.splice(index, 1);
  path.unshift(name);
}
const visible = element => element?.getClientRects().length > 0;
const terminalVisible = () => visible($('#terminal-panel'));
function panePath(tab, target) {
  if (!tab) return [];
  const view = tab.focusView;
  const center = view === 'document' ? $('#document') : view === 'inbox' ? $('#inbox-view')
    : view === 'chat' ? chatPanel?.element : view === tab.pluginView?.id ? tab.pluginView.element : null;
  const panes = [
    { name: view, root: externalTab === null ? center : null, context: view === 'document'
      ? (tab.viewer ? tab.file.viewer : tab.editor && tab.file?.mode !== 'reading' ? 'editor' : 'document')
      : view },
    { name: 'files', root: $('#files'), context: 'files' },
    { name: 'terminal', root: $('#terminal-panel'), context: 'terminal' },
  ].filter(pane => visible(pane.root));
  const origin = target && panes.find(pane => pane.root.contains(target));
  return [...new Set([origin, ...tab.focusPath.map(name => panes.find(pane => pane.name === name)), ...panes].filter(Boolean))];
}
const inlineVideo = target => target?.closest?.('.reading-view video, .workspace-focus-view video, .live-media-block video');
const focusedPane = (tab, target) => panePath(tab, target).find(pane => pane.root.contains(target));
function bindingFor(config, combo, context) {
  return workspaceBinding(config, combo, context, {
    markdown: active().file?.language === 'markdown', terminal: boot.capabilities?.terminal !== false || boot.interface === 'mobile',
    commandsOnly: boot.interface === 'mobile', terminalInput: context === 'terminal',
  });
}
function navigationKey(event, context = 'document') {
  const binding = bindingFor(active().config, fromEvent(event), context);
  return withinDirection(binding?.command);
}
async function executeBinding(binding, tab, focus) {
  if (binding.kind === 'disabled') return;
  const mobile = boot.interface === 'mobile';
  const command = commandFor(binding, focus, { commandsOnly: mobile });
  if (command || (mobile && binding.kind === 'js')) return run(command || binding.command);
  const context = `cwd\t${tab.cwd}\nfile\t${tab.file?.path || ''}\n${[...tab.selected].map(path => `selected\t${path}\n`).join('')}`;
  const result = binding.kind === 'js' ? binding : await call('keys:run', tab.id, binding.combo, context, false, focus);
  if (result.kind === 'js') {
    if (!keyModules.has(result.source)) {
      if (keyModules.size >= 256) keyModules.clear();
      const url = URL.createObjectURL(new Blob([result.source], { type: 'text/javascript' }));
      keyModules.set(result.source, import(url).finally(() => URL.revokeObjectURL(url)));
    }
    const module = await keyModules.get(result.source);
    if (typeof module.default !== 'function') throw new Error('Key module needs export default api => …');
    await module.default({ ...pluginAPI(), run, refresh, active, newTab, openFile, keyContext: focus });
  } else if (result.kind === 'unsupported') throw new Error('This host imports .js modules. Make shell/Python files executable and include a shebang.');
  else if (result.stdout || result.stderr || result.code) modal(`Key command · ${binding.combo}`, `<pre class="key-output">${escape(result.stdout || '')}${escape(result.stderr || '')}${result.code ? `\nExit ${result.code}` : ''}</pre>`);
}
const basename = filename => filename.replace(/[/\\]+$/, '').split(/[/\\]/).at(-1) || filename;
function pathSuffix(filename, base) {
  const separators = boot.platform === 'win32' ? /^[/\\]+/ : /^\/+/;
  return filename.slice(base.length).replace(separators, '');
}
function pathSpelling(filename, tab) {
  const root = tab.worldRoot || tab.systemRoot;
  if (filename === root) return '/';
  const spelling = homeRelativePath(filename, tab);
  if (spelling !== filename) return spelling;
  const folderRoot = tab.worldRoot;
  return folderRoot && withinPath(filename, folderRoot)
    ? '/' + pathSuffix(filename, folderRoot) : filename;
}
function homeRelativePath(filename, tab) {
  const home = homeDirectory(tab);
  if (withinPath(filename, home)) {
    const suffix = pathSuffix(filename, home);
    return suffix ? '~/' + suffix : '~';
  }
  return filename;
}
function displayPath(filename, tab = active()) {
  const spelling = pathSpelling(filename, tab);
  return spelling === filename ? clipPath(spelling) : spelling;
}
function clipPath(spelling) {
  if (spelling.length <= 30) return spelling;
  const leaf = boot.platform === 'win32' ? basename(spelling) : spelling.split('/').filter(Boolean).at(-1);
  const prefix = spelling.startsWith('~/') ? '~/' : '';
  return leaf && leaf !== spelling.slice(prefix.length) ? `${prefix}…/${leaf}` : spelling;
}
const promptPath = (filename, tab = active()) => clipPath(pathSpelling(filename, tab));
const join = (directory, name) => /^(?:[/\\]|[A-Z]:[/\\])/i.test(name) ? name : `${directory.replace(/[/\\]$/, '')}/${name}`;
const parent = filename => { const value = filename.replace(/[/\\][^/\\]+[/\\]?$/, '') || (boot.platform === 'win32' ? filename.slice(0, 3) : '/'); return /^[A-Z]:$/i.test(value) ? `${value}/` : value; };
const humanSize = size => size > 1048576 ? ui("mb", (size / 1048576).toFixed(1)) : size > 1024 ? ui("kb", Math.round(size / 1024)) : ui("b", size);
function emit(name, value) { for (const callback of listeners.get(name) || []) callback(value); }
function notice(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 6000); }
function run(name, ...args) { const item = commands.get(name); if (item) return Promise.resolve().then(() => item.run(...args)).catch(error => notice(error.message)); }
function addCommand(item) { commands.set(item.id, item); return () => commands.delete(item.id); }
function editButton(key) { return ui("-", key, key); }
function word(key, tag = 'p', level = currentLevel()) {
  const nameIndex = key === 'aboutBody' ? 2 : key === 'landRegistry' ? 4 : 0;
  return `<${tag}><span class="character-copy">${escape(addressCopy(words[key], level, nameIndex))}</span> ${editButton(key)}</${tag}>`;
}

function modal(title, content, setup) {
  const dialog = $('#dialog');
  if (dialog.open) dialog.close();
  dialog.innerHTML = ui("--2", escape(title), content);
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  showWorkspaceDialog(dialog);
  setup?.(dialog);
  return dialog;
}
function promptText(title, label, initial = '') {
  return new Promise(resolve => {
    const dialog = modal(title, ui("cancel-save", escape(label), escape(initial)));
    let result = null;
    dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
    dialog.querySelector('form').onsubmit = event => { event.preventDefault(); result = dialog.querySelector('input').value; dialog.close(); };
    dialog.addEventListener('close', () => resolve(result), { once: true });
    const input = dialog.querySelector('input'); input.focus(); input.select();
  });
}
async function choose(title, message, options) {
  const previous = $('#dialog');
  if (previous.open) await new Promise(resolve => { previous.addEventListener('close', resolve, { once: true }); previous.close(); });
  return new Promise(resolve => {
    const dialog = modal(title, ui("template", escape(message), options.map((option, index) => `<button data-choice="${index}" class="${index === 0 ? 'primary' : ''}">${escape(option)}</button>`).join('')));
    const finish = result => { dialog.removeEventListener('close', closed); resolve(result); };
    const closed = () => { if (!dialog.open) finish(-1); };
    dialog.addEventListener('close', closed);
    for (const button of dialog.querySelectorAll('[data-choice]')) button.onclick = () => {
      dialog.close();
      finish(Number(button.dataset.choice));
    };
  });
}
async function editWords(key) {
  const dialog = modal(ui("edit-yhwh-text"), ui("saving-updates-yhwh-etc-default-words-json-in-th", escape(key), escape(words[key])));
  if (boot.interface === 'mobile') {
    dialog.querySelector('p').textContent = 'Save this wording on this device.';
    dialog.querySelector('.primary').textContent = 'Save on this device';
  }
  dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
  dialog.querySelector('form').onsubmit = async event => {
    event.preventDefault();
    try { words = await call('words:save', { [key]: dialog.querySelector('textarea').value }); dialog.close(); for (const tab of tabs) if (!tab.file) welcome(tab); pluginKey = ''; update(); notice(boot.interface === 'mobile' ? 'Saved on this device.' : ui("saved-to-yhwh-etc-default-words-json-")); }
    catch (error) { notice(error.message); }
  };
}

async function newTab(directory = active()?.cwd || boot.home) {
  const id = randomUUID();
  startingTerminals.add(id);
  let state;
  try { state = await call('focus:new', id, directory); }
  catch (error) { startingTerminals.delete(id); pendingTerminal.delete(id); throw error; }
  const showTerminal = boot.capabilities?.terminal !== false && state.config.values.terminal === 'true';
  const tab = Object.assign(paneLayoutState(state.config.values.file_manager !== 'false', showTerminal), {
    id, ...state, mode: 'ls', file: null, markdownEditMode: 'live', focusView: 'document', focusPath: [], focusRevision: 0,
    selected: new Set(), folders: new Map(), filesView: 'list', filesSource: 'ls',
    directoryHistory: { back: [], forward: [] },
  });
  tab.document = document.createElement('section'); tab.document.className = 'document-content'; tab.document.tabIndex = -1; tab.document.dataset.tab = id;
  $('#documents').append(tab.document);
  tab.terminalElement = document.createElement('div'); tab.terminalElement.className = 'terminal-instance'; tab.terminalElement.dataset.tab = id;
  $('#terminals').append(tab.terminalElement);
  tab.terminals = [];
  if (tab.worldName === 'folder') tab.showFiles = true;
  if (tab.showTerminal) defaultTerminalHeight(tab);
  if (boot.capabilities?.terminal !== false && !boot.nativeTerminal) createTerminal(tab, id);
  tabs.push(tab); welcome(tab); activate(id);
  if (tab.showTerminal && state.config.values.shell_first === 'true') focusTerminal(tab);
  for (const message of pendingTerminal.get(id) || []) terminalMessage(message);
  pendingTerminal.delete(id);
  startingTerminals.delete(id);
  emit('tab', tab); return tab;
}
function createTerminal(tab, id) {
  const container = tab.terminalElement;
  const element = document.createElement('div'); element.className = 'terminal-session';
  container.append(element);
  const session = { id, element, cwd: tab.cwd, container };
  if (boot.nativeTerminal) {
    element.tabIndex = -1;
  } else {
    const appearance = boot.terminalAppearance;
    const terminal = new Terminal({
      cursorBlink: true, fontFamily: ui("-dejavu-sans-mono-monospace"), scrollback: 5000,
      ...appearance?.options,
      fontSize: terminalFontSize(tab.config),
      theme: { background: '#131317', foreground: '#d4d0da', cursor: '#b7a1ef', selectionBackground: '#5c447977', ...appearance?.theme },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(element);
    terminal.attachCustomKeyEventHandler(event => {
      if (!terminalPage(terminal, event)) return true;
      event.preventDefault();
      return false;
    });
    loadTerminalImages(terminal);
    Object.assign(session, { terminal, fit });
    terminal.onData(data => {
      bridge.terminal('write', { id, data });
    });
    terminal.onResize(() => syncTerminalSize(session));
  }
  tab.terminals.push(session);
  tab.terminalId = id; tab.terminal = session.terminal; tab.fit = session.fit;
  return session;
}
function mountWorkspaceCommandScreen(element) {
  const terminal = new Terminal({
    allowTransparency: true, disableStdin: true, scrollback: 0,
    fontFamily: 'ui-monospace, monospace', fontSize: terminalFontSize(active().config),
    theme: { background: '#00000000', foreground: getComputedStyle(element).color },
  });
  const fit = new FitAddon();
  terminal.loadAddon(fit);
  terminal.open(element);
  const { cols, rows } = fit.proposeDimensions() || terminal;
  terminal.resize(Math.max(20, Math.min(240, cols)), Math.max(8, Math.min(100, rows)));
  return { cols: terminal.cols, rows: terminal.rows, write: data => terminal.write(data), dispose: () => terminal.dispose() };
}
async function newTerminal(tab = active()) {
  if (tab.terminals.length) return tab.terminals[0];
  if (tab.startingTerminal) return tab.startingTerminal;
  tab.startingTerminal = startTerminal(tab).finally(() => { tab.startingTerminal = null; });
  return tab.startingTerminal;
}
async function startTerminal(tab) {
  if (boot.capabilities?.terminal === false) throw new Error('Local Unix shells are available on desktop.');
  const id = randomUUID();
  startingTerminals.add(id);
  try {
    await call('terminal:open', tab.id, id, false);
    if (!tabs.includes(tab)) return;
    const session = createTerminal(tab, id);
    for (const message of pendingTerminal.get(id) || []) terminalMessage(message);
    return session;
  } finally {
    pendingTerminal.delete(id);
    startingTerminals.delete(id);
  }
}
function paneSession(tab) {
  return tab.terminals[0];
}
async function openFullShell(input) {
  if (boot.interface === 'mobile') return run('initial');
  if (externalTab !== null) desktopAction('home');
  const tab = active(), previous = tab.mode;
  if (previous !== 'tty') tab.beforeTty = previous;
  await setMode('tty', tab);
  emit('workspace-shell-fullscreen', tab);
  try {
    if (!tab.terminals.length) await newTerminal(tab);
  } catch (error) {
    if (tab.mode === 'tty') await setMode(previous, tab);
    throw error;
  }
  if (tab !== active() || tab.mode !== 'tty') return;
  if (input) tab.terminals[0]?.terminal?.input(input);
  focusTerminal(tab);
}
async function toggleWorkspaceShell() {
  const tab = active();
  if (tab.mode !== 'tty') return openFullShell();
  await setMode(tab.beforeTty || 'ls', tab);
  restoreFocus(tab);
}
function renderTerminalPane(tab) {
  if (boot.interface === 'mobile' && paneLayout(tab).showTerminal) window.YHWH?.initial?.mountShell(tab);
  $('#terminal-cwd').textContent = promptPath(tab.cwd, tab);
  $('#terminal-cwd').title = tab.cwd;
}
function focusTerminal(tab = active()) {
  const revision = tab.focusRevision;
  requestAnimationFrame(() => {
    if (active() !== tab || tab.focusRevision !== revision || !terminalVisible() || document.querySelector('dialog[open]')) return;
    if (boot.interface === 'mobile') {
      tab.terminalElement.querySelector('input')?.focus({ preventScroll: true });
      return;
    }
    fitTerminal();
    const session = paneSession(tab);
    if (session && !session.exited) {
      if (session.terminal) {
        session.terminal.focus();
        if (!document.hasFocus()) desktopAction('focus-home');
      }
      else {
        session.element.focus({ preventScroll: true });
        session.nativeFocus = ++nativeTerminalFocus;
        syncNativeTerminal();
      }
    }
  });
}
async function revealTerminal(tab = active(), layout = paneLayout(tab)) {
  if (tab === active() && tab.mode !== 'ls') return openFullShell();
  const opening = !tab.terminals.length ? newTerminal(tab) : null;
  layout.showTerminal = true;
  if (tab === active() && layout === paneLayout(tab)) update();
  try { if (opening) await opening; }
  catch (error) {
    layout.showTerminal = false;
    if (tab === active() && layout === paneLayout(tab)) { update(); restoreFocus(tab); }
    throw error;
  }
  if (tab === active() && layout === paneLayout(tab) && layout.showTerminal) { fitTerminal(); focusTerminal(tab); }
}
async function closeTerminal(id = active()?.terminalId, exited = false) {
  const tab = tabs.find(item => item.terminals.some(session => session.id === id)); if (!tab) return;
  const index = tab.terminals.findIndex(item => item.id === id), session = tab.terminals[index];
  if (!exited) await call('terminal:close', tab.id, id);
  const restore = active() === tab && panePath(tab, document.activeElement)[0]?.name === 'terminal';
  session.terminal?.dispose(); session.element.remove(); tab.terminals.splice(index, 1);
  tab.terminalId = null; tab.terminal = null; tab.fit = null;
  if (tab.mode === 'tty') tab.mode = tab.beforeTty || 'ls';
  const layout = paneLayout(tab);
  layout.showTerminal = layout.terminalExpanded = false;
  if (active() === tab) { update(); if (restore) restoreFocus(tab); }
}
function levelLabel(level) {
  return level.id === 'dawkins' ? level.label : `YHWH level ${level.label}${level.edition ? ` · ${level.edition}` : ''}`;
}
function levelPoem(text) {
  return text ? `<pre class="level-poem" dir="ltr" tabindex="0"><code>${escape(text)}</code></pre>` : '';
}
function welcome(tab, level = currentLevel(tab)) {
  if (tab.initialView) return;
  if (tab.welcomeLevel !== level.id) tab.welcomeAside = nextLevelAside(level);
  tab.welcomeLevel = level.id;
  const [subtext, ...lines] = [level.welcome, ...(level.lines || [])].filter(Boolean);
  const intro = level.id === 'genesis' ? word('welcomeTitle', 'p', level) : `<p>${escape(subtext)}</p>`;
  const greeting = ['genesis', 'yue'].includes(level.id) ? word('welcomeBody', 'p', level) : '';
  const aside = tab.welcomeAside ? `<p class="level-aside">${escape(tab.welcomeAside)}</p>` : '';
  const copy = lines.map(line => `<p>${escape(line)}</p>`).join('');
  const link = level.welcomeLink;
  const welcomeLink = link ? `<p><a class="welcome-link" href="${escape(link.url)}">${escape(link.label)}</a></p>` : '';
  const closingQuote = level.closingQuote ? `<p class="closing-quote">${escape(level.closingQuote)}</p>` : '';
  tab.welcomeGenesisBackground = tab.config.values.genesis_background;
  emit('before-welcome', tab);
  tab.document.innerHTML = ui('welcome-screen', escape(welcomeHeading), intro,
    `<div class="level-copy">${copy}${levelPoem(level.welcomePoem)}${greeting}${aside}${levelPoem(level.poem)}${welcomeLink}${closingQuote}</div>`);
  addWelcomeBackground(tab.document, level.id, tab.welcomeGenesisBackground);
}
function activate(id) {
  const tab = tabs.find(item => item.id === id);
  if (!tab) return;
  const previous = active();
  if (previous && previous !== tab) {
    $('#initial-dialog[open]')?.close();
    previous.filesScroll = $('#file-list').scrollTop;
    previous.clickedDirectory = null;
    if (document.activeElement === $('#file-title')) $('#file-title').blur();
  }
  activeId = id;
  for (const tab of tabs) {
    tab.document.hidden = tab.terminalElement.hidden = tab.id !== id;
  }
  update();
  if (tab.directoryDirty) refreshWatchedDirectory(tab);
  if (previous !== tab) $('#file-list').scrollTop = tab.filesScroll || 0;
  requestAnimationFrame(() => fitTerminal());
  if (active().focusView === 'inbox') renderInbox();
  emit('focus', active());
  const revision = tab.focusRevision;
  requestAnimationFrame(() => {
    if (tab.focusRevision === revision && externalTab === null) restoreFocus(tab);
  });
}
let reportedTabOrder, shownSelectedTab;
const renderedTabs = new WeakMap();
const visibleTabIds = () => stripOrder.filter(id => id !== 'desktop' || nativeTabs.has(id));
const tabTitle = tab => tab.customTitle || focusViews.get(tab.focusView)?.title || ({ margins: 'In the margins', inbox: '/var/mail', chat: 'Conversation' })[tab.focusView] || tab.file?.name || basename(tab.cwd);

function renderTabList(list, html) {
  if (renderedTabs.get(list) === html) return;
  const focused = list.contains(document.activeElement) && document.activeElement;
  const focusedId = focused?.closest?.('[data-tab-id]')?.dataset.tabId;
  list.innerHTML = html;
  renderedTabs.set(list, html);
  if (focusedId) {
    const element = list.querySelector(`[data-tab-id="${CSS.escape(focusedId)}"]`);
    (focused.matches('button') ? element?.querySelector('button') : element)?.focus({ preventScroll: true });
  }
}

function renderNativeTabList(list, ids, selectedId, tabMarkup) {
  const existing = new Map(Array.from(list.children, element => [element.dataset.tabId, element]));
  const remaining = new Set(ids);
  for (const [id, element] of existing) {
    if (!remaining.has(id)) element.remove();
  }
  const focused = list.contains(document.activeElement) && document.activeElement;
  let position = list.firstElementChild;
  for (const id of ids) {
    let element = existing.get(id);
    if (element) {
      const title = nativeTabs.get(id);
      const label = element.querySelector('span');
      if (label.title !== title) {
        element.dataset.dragLabel = title;
        label.title = title;
        label.textContent = title;
        element.querySelector('button').setAttribute('aria-label', `Close ${title}`);
      }
      const selected = String(id === selectedId);
      if (element.getAttribute('aria-selected') !== selected) element.setAttribute('aria-selected', selected);
    } else {
      const template = document.createElement('template');
      template.innerHTML = tabMarkup(id);
      element = template.content.firstElementChild;
    }
    // A native window can update its title or focus while its close button is pressed.
    if (element !== position) list.insertBefore(element, position);
    position = element.nextElementSibling;
  }
  if (focused && document.activeElement !== focused) focused.focus({ preventScroll: true });
}

function tabTitles() {
  const workspaceTabs = new Map(tabs.map(tab => [tab.id, tab]));
  stripOrder = stripOrder.filter(id => workspaceTabs.has(id) || nativeTabs.has(id) || id === 'desktop');
  const added = new Set(stripOrder);
  const workspaceEnd = stripOrder.findLastIndex(id => workspaceTabs.has(id)) + 1;
  stripOrder.splice(workspaceEnd, 0, ...tabs.filter(tab => !added.has(tab.id)).map(tab => tab.id));
  for (const id of nativeTabs.keys()) {
    if (added.has(id)) continue;
    if (id === 'desktop') stripOrder.splice(stripOrder.findLastIndex(id => workspaceTabs.has(id)) + 1, 0, id);
    else stripOrder.push(id);
  }
  if (boot.binnamon) {
    stripOrder = [...stripOrder.filter(id => workspaceTabs.has(id)), ...stripOrder.filter(id => !workspaceTabs.has(id))];
  }
  const order = visibleTabIds();
  if (boot.interface !== 'mobile') {
    const signature = [activeId, ...order].join(':');
    if (signature !== reportedTabOrder) {
      reportedTabOrder = signature;
      call('focus:order', order, activeId, [...nativeTabs.keys()]).catch(error => notice(error.message));
    }
  }
  const list = $('#tabs');
  const applications = $('#binnamon-tabs');
  const selectedId = externalTab ?? activeId;
  if (sharedDesktopTabs) {
    const layoutOrder = JSON.stringify(order.map(id => ({ id, native: nativeTabs.has(id) })));
    if (list.dataset.tabOrder !== layoutOrder) list.dataset.tabOrder = layoutOrder;
  }
  function tabMarkup(id) {
    const tab = workspaceTabs.get(id), selected = selectedId === id;
    if (tab) {
      const title = escape(tabTitle(tab));
      return ui('--3', selected, id, escape(displayPath(tab.file?.path || tab.cwd, tab)), tab.dirty ? '● ' : '', title, id, title);
    }
    const title = escape(nativeTabs.get(id)), key = escape(id);
    return `<div class="tab" role="tab" tabindex="0" aria-selected="${selected}" data-tab-id="${key}" data-native-tab data-drag-label="${title}"><span title="${title}">${title}</span><button type="button" data-close-native-tab aria-label="Close ${title}">×</button></div>`;
  }
  const workspaceCount = boot.binnamon ? tabs.length : order.length;
  renderTabList(list, order.slice(0, workspaceCount).map(tabMarkup).join(''));
  if (boot.binnamon) renderNativeTabList(applications, order.slice(workspaceCount), selectedId, tabMarkup);
  else renderTabList(applications, '');
  applications.hidden = !applications.childElementCount;
  const tabBar = list.parentElement;
  if (selectedId !== shownSelectedTab && !tabBar.querySelector('.tab-dragging')) {
    tabBar.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    shownSelectedTab = selectedId;
  }
  const current = active();
  const shortcuts = current ? workspaceShortcuts(current.config) : new Map();
  updateShortcutHints(shortcuts);
  for (const [index, element] of [...list.children, ...applications.children].entries()) {
    const keys = shortcuts.get(`tab-${index + 1}`);
    const title = element.querySelector('span').title;
    const tooltip = keys ? `${title} · ${keys.map(keyLabel).join(' / ')}` : title;
    if (element.title !== tooltip) element.title = tooltip;
    const shortcut = keys?.map(key => keyLabel(key).replace(/^Ctrl/, 'Control')).join(' ') ?? null;
    if (shortcut === element.getAttribute('aria-keyshortcuts')) continue;
    if (shortcut) element.setAttribute('aria-keyshortcuts', shortcut);
    else element.removeAttribute('aria-keyshortcuts');
  }
}
const observeFileMetadata = fileMetadata($('#file-list'), (filename, thumbnail) => call('file:info', filename, thumbnail), fileIconFor);
let renderedFileRows, fileRename;
function cancelFindView(tab) {
  const request = tab.findRequest;
  tab.findRequest = null;
  if (request) void call('grep:cancel', request).catch(() => {});
}

function resetFilesSource(tab) {
  cancelFindView(tab);
  tab.findResult = null;
  tab.findFilter = '';
  tab.filesSource = 'ls';
}

function resetFileSelection(tab) {
  tab.selected.clear();
  tab.fileCursor = tab.fileSelectionAnchor = tab.clickedDirectory = undefined;
}

async function findFiles(tab, regex) {
  if (!regex) return;
  cancelFindView(tab);
  const id = randomUUID(), cwd = tab.cwd;
  tab.findRequest = id;
  if (tab === active()) renderFiles();
  try {
    const result = await call('grep:search', { id, tabId: tab.id, cwd, mode: 'path', pattern: regex,
      findView: true, hidden: tab.config.values.show_hidden === 'true' });
    if (tab.findRequest !== id || !tabs.includes(tab) || result.cancelled) return;
    const entries = result.matches.map(entry => ({ ...entry, name: basename(entry.path) }));
    tab.findResult = { cwd, regex, entries, truncated: result.truncated };
    resetFileSelection(tab);
    if (tab === active()) $('#file-list').scrollTop = 0;
  } catch (error) {
    if (tab.findRequest === id && active() === tab) notice(error.message.replace(/^Error invoking remote method '[^']+': Error: /, ''));
  } finally {
    if (tab.findRequest === id) {
      tab.findRequest = null;
      if (tab === active()) renderFiles();
    }
  }
}

async function refreshFilesView(tab = active()) {
  await refresh(tab);
  if (tabs.includes(tab) && tab.filesSource === 'find' && tab.findResult && !tab.findRequest) await findFiles(tab, tab.findResult.regex);
}

installFileViewBookmarks({ addCommand, promptText, choose, notice, displayPath,
  currentView() {
    const tab = active(), result = tab?.findResult;
    return tab?.filesSource === 'find' && result ? { cwd: result.cwd, regex: result.regex, view: tab.filesView } : null;
  },
  async openView({ cwd, regex, view }) {
    const tab = await newTab(cwd);
    paneLayout(tab).showFiles = true;
    tab.filesSource = 'find';
    tab.filesView = view;
    tab.findFilter = regex;
      update();
    await findFiles(tab, regex);
    if (tab === active() && visible($('#file-list'))) focusFileManager();
  },
});

function renderFiles() {
  const tab = active(); if (!tab) return;
  if (fileRename && fileRename.tab !== tab) finishFileRename(fileRename);
  const result = tab.filesSource === 'find' && tab.findResult;
  const rows = result ? result.entries : tab.entries;
  const list = $('#file-list');
  list.setAttribute('aria-label', result ? 'Find results' : 'Directory contents');
  list.setAttribute('aria-busy', String(Boolean(tab.findRequest)));
  const status = $('#file-view-status');
  status.textContent = tab.findRequest ? 'Searching…' : result?.truncated ? `First ${rows.length} matches` : result && !rows.length ? 'No matching paths' : '';
  status.hidden = !status.textContent;
  list.dataset.view = tab.filesView;
  const oldControl = list.contains(document.activeElement) && document.activeElement !== list ? document.activeElement : null;
  const html = rows.map(entry => fileRow(tab, entry)).join('');
  if (renderedFileRows !== html) {
    const path = oldControl?.closest('[data-path]')?.dataset.path;
    const attribute = oldControl?.hasAttribute('data-row-menu') ? 'data-row-menu' : 'data-expand-folder';
    const edit = fileRename;
    const editing = edit && oldControl === edit.input;
    const selection = editing ? [edit.input.selectionStart, edit.input.selectionEnd, edit.input.selectionDirection] : null;
    if (edit) edit.reattaching = true;
    list.innerHTML = html;
    renderedFileRows = html;
    observeFileMetadata();
    if (edit) {
      if (!mountFileRename(edit)) finishFileRename(edit, editing);
      else if (editing) {
        edit.input.focus({ preventScroll: true });
        edit.input.setSelectionRange(...selection);
      }
      edit.reattaching = false;
    }
    if (path && !editing) (list.querySelector(`[data-path="${CSS.escape(path)}"] [${attribute}]`) || list).focus({ preventScroll: true });
  }
  renderFileSelection(tab);
  const hiddenFiles = tab.config.values.show_hidden === 'true';
  $('#files [data-command="toggle-hidden"]').setAttribute('aria-pressed', String(hiddenFiles));
  renderDirectoryHistory(tab);
  renderBookmark(tab);
  renderLocation(tab);
  $('#shell-state').textContent = ui("-files");
}
function renderLocation(tab) {
  const spelling = pathSpelling(tab.cwd, tab);
  const location = $('#location');
  if (document.activeElement !== location || location.dataset.current !== spelling) location.value = spelling;
  location.dataset.current = spelling;
  location.title = spelling;
  location.setAttribute('aria-description', spelling);
  $('#files [data-command="expand-files"]').setAttribute('aria-pressed', String(paneLayout(tab).filesExpanded));
}
function fileRow(tab, entry, depth = 0) {
  const folder = entry.parent ? undefined : tab.folders.get(entry.path);
  const expanded = Boolean(folder?.open && folder.entries);
  const icons = tab.filesView === 'icons';
  const thumbnails = icons && tab.config.values.thumbnails === 'true';
  const typeIcons = tab.config.values.file_type_icons === 'true';
  const metadata = !entry.directory && !entry.broken && (thumbnails || typeIcons)
    ? ` data-file-metadata data-file-path="${escape(entry.path)}" data-file-version="${escape(entry.modified)}:${escape(entry.size)}" data-thumbnail="${thumbnails}" data-type-icon="${typeIcons}"` : '';
  const icon = entry.parent ? fileIcons.parent : entry.directory ? fileIcons.expand
    : typeIcons ? fileIconFor(entry) : fileIcons.file;
  const control = entry.directory && !entry.parent
    ? `${icons ? `<span class="file-icon icon-tile-glyph">${fileIcons.folder}</span>` : ''}<button type="button" class="file-icon" data-expand-folder draggable="false" aria-label="Toggle contents of ${escape(entry.name)}" aria-expanded="${expanded}">${icon}</button>`
    : `<span class="file-icon"${metadata}>${icon}</span>`;
  let row = ui("template-2", entry.directory ? 'directory' : '', entry.parent ? 'parent-row' : '', '', false, escape(entry.path), entry.directory, !!entry.parent, escape(entry.parent ? ui('parent-directory') : displayPath(entry.path, tab)), control, escape(entry.relative || entry.name), entry.directory ? 'Directory' : humanSize(entry.size), '');
  if (boot.interface === 'mobile' && !entry.parent) {
    row = row.replace(/<\/[^>]+>$/, match => `<button type="button" draggable="false" data-row-menu aria-label="Actions for ${escape(entry.name)}">${fileIcons.more}</button>${match}`);
  }
  return row.replace('role="option"', `draggable="${!entry.parent}" style="--file-depth:${depth}" data-depth="${depth}" ${entry.directory && !entry.parent ? `aria-expanded="${expanded}"` : ''} role="option"`) + (expanded ? `<div class="folder-children" data-children="${escape(entry.path)}" style="--file-depth:${depth}">${folder.entries.map(child => fileRow(tab, child, depth + 1)).join('') || '<small class="empty-folder">Empty directory</small>'}</div>` : '');
}
async function toggleFolder(row, expand) {
  const tab = active(), path = row.dataset.path;
  if (row.dataset.directory !== 'true' || row.dataset.parent === 'true') return;
  let folder = tab.folders.get(path);
  const open = expand ?? !folder?.open;
  if (open === Boolean(folder?.open)) return;
  if (open) {
    folder = { open: true, entries: null };
    tab.folders.set(path, folder);
    try { folder.entries = await call('directory:list', tab.id, path); }
    catch (error) {
      if (tab.folders.get(path) !== folder) return;
      tab.folders.delete(path);
      throw error;
    }
    if (tab.folders.get(path) !== folder) return;
  } else tab.folders.delete(path);
  if (active() !== tab) return;
  if (!row.isConnected) row = $('#file-list').querySelector(`[data-path="${CSS.escape(path)}"]`);
  if (!row) return;
  renderedFileRows = null;
  if (row.nextElementSibling?.dataset.children === path) row.nextElementSibling.remove();
  row.setAttribute('aria-expanded', String(open));
  row.querySelector('[data-expand-folder]')?.setAttribute('aria-expanded', String(open));
  if (open) {
    const group = document.createElement('div'); group.className = 'folder-children'; group.dataset.children = path;
    group.style.setProperty('--file-depth', row.dataset.depth);
    group.innerHTML = folder.entries.map(entry => fileRow(tab, entry, Number(row.dataset.depth) + 1)).join('') || '<small class="empty-folder">Empty directory</small>';
    row.after(group);
  }
  renderFileSelection(tab);
}
function setFilesView(view, focusList = true) {
  active().filesView = view;
  renderFiles();
  const list = $('#file-list');
  if (focusList) list.focus({ preventScroll: true });
  list.querySelector('.selected')?.scrollIntoView({ block: 'nearest' });
}
function restoreFocus(tab) {
  if (active() !== tab || document.querySelector('dialog[open]')) return;
  if (externalTab === null) {
    if (tab.mode === 'cd') return cdMode.focus();
    if (tab.mode === 'db') return tab.dbWorkspace?.focus();
    if (tab.mode === 'man') return $('#man-mode input[type="search"]')?.focus();
    if (tab.mode === 'env') return envMode.focus();
    if (tab.mode === 'ed') return focusCurrent(tab);
  }
  const first = panePath(tab)[0]?.name;
  if (first === 'files') focusFileManager();
  else if (first === 'terminal') focusTerminal(tab);
  else focusCurrent(tab);
}
function focusFileManager() {
  $('#file-list').focus({ preventScroll: true });
  if (!document.hasFocus()) desktopAction('focus-home');
}
function focusCurrent(tab = active()) {
  if (!tab || active() !== tab || document.querySelector('dialog[open]')) return;
  if (externalTab !== null) { desktopAction('focus-native'); return; }
  if (!splitMode(tab)) return;
  if (tab.focusView === 'chat') { if (boot.interface !== 'mobile') chatPanel?.element.querySelector('textarea')?.focus(); return; }
  if (tab.focusView === 'inbox') { $('#inbox-view').querySelector('button')?.focus(); return; }
  if (tab.pluginView?.id === tab.focusView) { tab.pluginView.element.focus({ preventScroll: true }); return; }
  if (tab.focusView !== 'document') return;
  if (tab.viewer) tab.viewer.root.focus({ preventScroll: true });
  else if (tab.file?.mode === 'reading') tab.document.querySelector('.reading-view').focus({ preventScroll: true });
  else if (tab.editor && boot.interface !== 'mobile') tab.editor.focus();
  else tab.document.focus({ preventScroll: true });
}
async function focusView(view, restore = false) {
  const tab = active();
  desktopAction('home');
  if (!splitMode(tab)) await setMode('ls', tab);
  if (tab !== active()) return;
  tab.focusView = view; update();
  if (view === 'inbox') renderInbox();
  emit('view', tab);
  if (externalTab === null) {
    if (restore) restoreFocus(tab);
    else focusCurrent(tab);
  }
}

function workspaceShortcutBindings(config) {
  const bindings = [];
  const mobile = boot.interface === 'mobile';
  for (const context of ['document', 'files', 'editor', 'terminal', 'video']) {
    for (const binding of effectiveKeys(config, context, {
      markdown: true, terminal: boot.capabilities?.terminal !== false || mobile, commandsOnly: mobile,
    })) {
      if (context === 'video' && binding.when !== 'video') continue;
      if (binding.kind !== 'disabled' && (binding.action || !mobile)) bindings.push({ ...binding, context });
    }
  }
  for (const [combo, action] of Object.entries(filesNavigationKeys)) {
    if (!bindingFor(config, combo, 'files')) bindings.push({ action, combo, context: 'files' });
  }
  return bindings;
}
function workspaceShortcuts(config) {
  const keys = new Map();
  for (const { action, combo } of workspaceShortcutBindings(config)) {
    if (!action) continue;
    for (const id of new Set([action, hotkeyAction(action)])) {
      if (!keys.has(id)) keys.set(id, []);
      if (!keys.get(id).includes(combo)) keys.get(id).push(combo);
    }
  }
  for (const [combo, action] of Object.entries(historyShortcuts)) {
    if (['document', 'files'].some(context => !bindingFor(config, combo, context)))
      keys.set(action, [...new Set([...(keys.get(action) || []), combo])]);
  }
  return keys;
}
function updateShortcutHints(shortcuts) {
  for (const button of document.querySelectorAll('[data-shortcut-label]')) {
    const keys = (shortcuts.get(button.dataset.command) || []).map(keyLabel);
    const label = button.dataset.shortcutLabel;
    button.title = keys.length ? `${label} (${keys.join(' / ')})` : label;
    if (keys.length) button.setAttribute('aria-keyshortcuts', keys.map(key => key.replace(/^Ctrl\+/, 'Control+')).join(' '));
    else button.removeAttribute('aria-keyshortcuts');
    const hint = button.querySelector('kbd');
    if (hint) {
      hint.textContent = keys[0] || '';
      hint.hidden = !keys.length;
    }
  }
}
function customBinding(binding, config) {
  if (!binding) return false;
  const bundled = config.keys?.directories?.[0];
  if (binding.kind === 'panel' && config.values['key_' + binding.command.replaceAll('-', '_')]) return true;
  return binding.bshrc || (bundled && binding.filename && !withinPath(binding.filename, bundled));
}
function videoShortcuts(config) {
  const keys = [];
  const configured = effectiveKeys(config, 'video', { commandsOnly: boot.interface === 'mobile' });
  for (const [action, { label, combos }] of Object.entries(videoActions)) {
    const effective = new Set(combos.filter(combo => {
      const binding = bindingFor(config, combo, 'video');
      return binding?.kind !== 'disabled' && !customBinding(binding, config);
    }));
    for (const binding of configured) {
      if (binding.action === action) effective.add(binding.combo);
    }
    if (effective.size) keys.push({ action, label, combos: [...effective] });
  }
  return keys;
}

async function focusWorkspacePane(pane) {
  const tab = active();
  if (pane === 'files' && !splitMode(tab)) return openLs();
  const layout = paneLayout(tab);
  if (pane !== tab.focusView) {
    if (document.fullscreenElement && tab.document.contains(document.fullscreenElement))
      await document.exitFullscreen().catch(() => {});
    else tab.viewer?.runKeyAction?.('video-exit-fullscreen');
    if (active() !== tab) return;
  }
  layout.expanded = '';
  if (pane === 'files') {
    layout.showFiles = true;
    update();
    focusFileManager();
  } else if (pane === 'terminal') {
    if (boot.interface === 'mobile' && layout.showTerminal) { update(); focusTerminal(tab); return; }
    return boot.capabilities?.terminal === false ? run('workspace-shell') : revealTerminal(tab);
  } else { update(); focusCurrent(tab); }
  requestAnimationFrame(fitTerminal);
}
function focusDirection(direction) {
  const tab = active(), pane = panePath(tab, document.activeElement)[0]?.name;
  const dock = $('#terminal-panel').dataset.area || 'bottom';
  const upper = tab.focusPath.find(name => name === tab.focusView || name === 'files' && paneLayout(tab).showFiles) || tab.focusView;
  if (direction === 'left') {
    if (dock === 'left' && pane !== 'terminal' && pane !== 'files') return focusWorkspacePane('terminal');
    if (pane !== 'files') return focusWorkspacePane(pane === 'terminal' && dock !== 'bottom' && dock !== 'left' ? upper : 'files');
  } else if (direction === 'right') {
    if (pane === 'files' || pane === 'terminal' && dock === 'left') return focusWorkspacePane(tab.focusView);
    if (pane !== 'terminal' && ['right', 'center'].includes(dock)) return focusWorkspacePane('terminal');
  } else if (direction === 'down' && pane !== 'terminal' && dock === 'bottom') return focusWorkspacePane('terminal');
  else if (direction === 'up' && pane === 'terminal' && dock === 'bottom') return focusWorkspacePane(upper);
}

function cycleFocus(step) {
  const tab = active();
  const sheet = $('#initial-dialog.initial-command-dialog[open]');
  const pane = sheet ? 'terminal' : panePath(tab, document.activeElement)[0]?.name;
  const panes = ['files', 'terminal', tab.focusView];
  const next = panes[(Math.max(0, panes.indexOf(pane)) + step + panes.length) % panes.length];
  if (next === pane) return;
  sheet?.close();
  return focusWorkspacePane(next);
}

function toggleFocusedPane() {
  const tab = active(), layout = paneLayout(tab);
  const pane = panePath(tab, document.activeElement)[0]?.name;
  layout.expanded = layout.expanded ? '' : pane === 'files' || pane === 'terminal' ? pane : 'document';
  update(); restoreFocus(tab); requestAnimationFrame(fitTerminal);
}

function panelSize(panel) {
  const files = panel === 'files';
  const element = $(files ? '#navigation-area' : '#terminal-panel');
  const minimum = files ? 180 : 90;
  const mobileDrawer = files && boot.interface === 'mobile' && matchMedia('(max-width: 799px)').matches;
  const maximum = files ? $('#workspace').clientWidth - (mobileDrawer ? 0 : 350) : $('#focus-area').clientHeight - 90;
  return { element, minimum, maximum: Math.max(minimum, maximum), property: files ? 'sidebar_width' : 'terminal_height', axis: files ? 'width' : 'height' };
}

async function moveSplit({ panel, step, incremental, cycle = false }) {
  const mobile = boot.interface === 'mobile';
  if (panel === 'terminal' && boot.capabilities?.terminal === false && !mobile) return;
  const tab = active(), layout = paneLayout(tab), files = panel === 'files', visibility = files ? 'showFiles' : 'showTerminal';
  const element = $(files ? '#navigation-area' : '#terminal-panel');
  const expanded = layout.expanded === panel || (files && mobile && !layout.compactFiles);
  const current = !visible(element) ? 0 : expanded ? 2 : 1;
  const dock = files ? 'left' : 'bottom';
  const needsDock = element.dataset.area && element.dataset.area !== dock;
  if (incremental) {
    if (current !== 1 || needsDock || !visible(element)) return;
    const { minimum, maximum, property, axis } = panelSize(panel);
    const delta = Math.max(1, Math.min(500, Number(tab.config.values.panel_resize_pixels) || 24));
    const initial = parseFloat(getComputedStyle(element)[axis]);
    const size = Math.max(minimum, Math.min(maximum, initial + step * delta));
    if (size !== initial) {
      layout.panelSizes[property] = size;
      applyPanelSizes(tab);
    }
    return;
  }
  const next = cycle ? (current + 1) % 3 : Math.max(0, Math.min(2, current + step));
  if (next === current) return;
  const wasFocused = element.contains(document.activeElement);
  if (needsDock && (files || next > 0)) movePanel(panel, dock);
  if (mobile && next > 0) layout.compactFiles = true;
  if (next === 2) layout.expanded = panel;
  else if (next === 1 && (!files || layout.documentExpanded)) layout.expanded = '';
  else layout[files ? 'filesExpanded' : 'terminalExpanded'] = false;
  layout[visibility] = next > 0;
  update();
  if (!files && !mobile && next > 0 && !tab.terminals.length) {
    const revision = tab.focusRevision;
    try { await newTerminal(tab); }
    catch (error) {
      if (layout.showTerminal) {
        layout.showTerminal = layout.terminalExpanded = false;
        if (active() === tab && paneLayout(tab) === layout) { update(); restoreFocus(tab); }
      }
      throw error;
    }
    if (active() !== tab || paneLayout(tab) !== layout) return;
    fitTerminal();
    if (tab.focusRevision !== revision) return;
  }
  if (document.querySelector('dialog[open]')) return;
  if (next === 2 || (next === 1 && current === 0)) {
    if (files) focusFileManager(); else focusTerminal(tab);
  } else if (wasFocused && next === 0) restoreFocus(tab);
}
function toggleFiles() {
  const tab = active(), layout = paneLayout(tab);
  if (!splitMode(tab)) return openLs();
  const restore = $('#files').contains(document.activeElement);
  layout.showFiles = !layout.showFiles;
  if (!layout.showTerminal) layout.compactFiles = false;
  layout.documentExpanded = false;
  update();
  if (layout.showFiles) focusFileManager();
  else if (restore) restoreFocus(tab);
  requestAnimationFrame(fitTerminal);
}

async function toggleMaximizedTerminal() {
  if (boot.capabilities?.terminal === false) return;
  const tab = active(), layout = paneLayout(tab);
  if (layout.showTerminal && layout.terminalExpanded) {
    const wasFocused = $('#terminal-panel').contains(document.activeElement);
    layout.showTerminal = false;
    update();
    if (externalTab !== null && !visible($('#files'))) focusCurrent(tab);
    else if (wasFocused) restoreFocus(tab);
    return;
  }
  movePanel('terminal', 'bottom');
  layout.expanded = 'terminal';
  await revealTerminal(tab, layout);
}

async function toggleFocusArea() {
  const tab = active(), layout = paneLayout(tab);
  const { showFiles, showTerminal, filesExpanded, terminalExpanded } = layout;
  layout.documentExpanded = false;
  if (showFiles || showTerminal) {
    layout.focusAreaRestore = { showFiles, showTerminal, filesExpanded, terminalExpanded };
    layout.showFiles = layout.showTerminal = false;
    update(); focusCurrent(tab);
    return;
  }
  const previous = layout.focusAreaRestore || { showFiles: true, showTerminal: true, filesExpanded, terminalExpanded };
  layout.focusAreaRestore = null;
  Object.assign(layout, { showFiles: previous.showFiles, filesExpanded: previous.filesExpanded, terminalExpanded: previous.terminalExpanded });
  if (previous.showTerminal && boot.capabilities?.terminal !== false) await revealTerminal(tab, layout);
  else {
    if (boot.interface === 'mobile') layout.showTerminal = previous.showTerminal;
    update(); restoreFocus(tab);
  }
}

let shellDock;
function displayFullShell(panel, enabled) {
  const header = panel.querySelector(':scope > header');
  if (enabled && !shellDock) {
    const marker = document.createComment('terminal dock');
    panel.before(marker);
    shellDock = { marker, area: panel.dataset.area };
    $('#focus-area').append(panel);
    panel.dataset.area = 'bottom';
    header.draggable = false;
  } else if (!enabled && shellDock) {
    shellDock.marker.replaceWith(panel);
    if (shellDock.area === undefined) delete panel.dataset.area;
    else panel.dataset.area = shellDock.area;
    header.draggable = true;
    shellDock = null;
  }
}

function update() {
  const tab = active(); if (!tab) return;
  const layout = paneLayout(tab);
  tabTitles();
  if (splitMode(tab) || externalTab !== null) renderFiles();
  const { values } = tab.config;
  const mediaEnabled = values.show_media !== 'false';
  const merchEnabled = values.show_merch !== 'false';
  $('#mode-song-player').hidden = !mediaEnabled;
  $('#merch-shortcut').hidden = !merchEnabled;
  $('#house-reminder').hidden = values.show_house_reminder === 'false';
  updateInboxBadge();
  if (values.show_mail === 'false' && tab.focusView === 'inbox' ||
      !mediaEnabled && ['yhwh-songs', 'yhwh-song-video'].includes(tab.focusView)) tab.focusView = 'document';
  const view = tab.focusView || 'document';
  $('#document').hidden = view !== 'document';
  $('#inbox-view').hidden = view !== 'inbox';
  $('#mode-song-list').setAttribute('aria-expanded', String(view === 'yhwh-songs'));
  if (chatPanel) chatPanel.element.hidden = view !== 'chat';
  for (const item of tabs) if (item.pluginView) {
    const { element, id } = item.pluginView;
    element.hidden = item !== tab || view !== id;
    if (element.hidden) element.querySelector('.song-video-view video')?.pause();
  }
  const mode = externalTab === null ? tab.mode : 'ls';
  if (mode !== 'cd' && shownMode === 'cd') cdMode.hide();
  const fullShell = mode === 'tty';
  const split = mode === 'ls' || mode === 'ed';
  $('#navigation-area').hidden = !split || (mode === 'ls' && !layout.showFiles);
  $('#focus-area').hidden = !split && !fullShell;
  $('#right-panels').hidden = !split;
  const terminalPanel = $('#terminal-panel');
  const terminalWasHidden = terminalPanel.hidden;
  displayFullShell(terminalPanel, fullShell);
  terminalPanel.hidden = !fullShell && (mode !== 'ls' || !layout.showTerminal);
  const workspace = $('#workspace');
  workspace.dataset.mode = mode;
  workspace.toggleAttribute('data-shell-fullscreen', fullShell);
  for (const name of separateModes) {
    const element = document.getElementById(name === 'db' ? 'db-workspace' : name + '-mode');
    element.hidden = mode !== name;
  }
  for (const item of tabs) if (item.dbPane) item.dbPane.hidden = mode !== 'db' || item !== tab;
  for (const button of document.querySelectorAll('[data-workspace-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.command === mode));
  }
  if (mode === 'cd') cdMode.show(tab);
  if (shownMode !== mode || shownModeTab !== tab) {
    if (mode === 'env') envMode.show(tab.id);
    else if (shownMode === 'env') envMode.hide();
    if (mode === 'man') manualMode.show(tab);
    else if (shownMode === 'man') manualMode.hide();
    shownMode = mode;
    shownModeTab = tab;
  }
  workspace.dataset.expanded = fullShell ? 'terminal' : mode === 'ls' ? layout.expanded : '';
  renderTerminalPane(tab);
  if (terminalWasHidden && !terminalPanel.hidden) progressWalk('shell');
  if (terminalWasHidden && !terminalPanel.hidden) requestAnimationFrame(() => {
    if (active() === tab && !terminalPanel.hidden) fitTerminal();
  });
  workspace.toggleAttribute('data-compact-files', Boolean(layout.compactFiles));
  if (boot.nativeTerminal && terminalPanel.hidden && !terminalWasHidden) syncNativeTerminal();
  for (const item of tabs) {
    if (item !== tab || externalTab !== null || !split || view !== 'document' || mode === 'ls' && ['files', 'terminal'].includes(layout.expanded)) item.viewer?.hide();
  }
  const media = ['image', 'video'].includes(tab.file?.viewer);
  $('#title-row').hidden = !tab.file || media;
  $('#document > .document-toolbar').hidden = media;
  if (document.activeElement !== $('#file-title')) $('#file-title').value = tab.file?.name || '';
  $('#dirty-indicator').textContent = tab.autosaveError ? 'Autosave paused · unsaved' : tab.dirty ? ui("unsaved") : '';
  renderDocumentPath(tab);
  updateEditorStatus(tab);
  const markdown = tab.file?.language === 'markdown';
  const formattable = ['json', 'html'].includes(tab.file?.language);
  const viewButton = $('#view-mode');
  if (markdown) viewButton.innerHTML = tab.file.mode === 'reading' ? fileIcons.edit + ' Edit' : fileIcons.read + ' Read';
  else viewButton.textContent = formattable ? ui('pretty-format') : ui('source');
  viewButton.title = markdown ? 'Switch between Reading and editing (Ctrl+R)' : formattable ? 'Pretty format this document' : '';
  viewButton.disabled = !tab.editor || (!markdown && !formattable);
  const viewChoices = $('#markdown-views');
  viewChoices.hidden = !markdown || !tab.editor;
  if (markdown) viewChoices.title = `Current view: ${{ live: 'Live Preview', source: 'Source', reading: 'Reading' }[tab.file.mode]}`;
  $('#title-row [data-command="save"]').disabled = !tab.editor;
  applyConfig(tab.config);
}
function renderDocumentPath(tab) {
  const directory = tab.file ? parent(tab.file.path) : tab.cwd;
  $('#document-path').textContent = promptPath(directory, tab);
  $('#document-path').title = displayPath(directory, tab);
}
function updateEditorStatus(tab) {
  const editing = Boolean(tab.editor) && externalTab === null && splitMode(tab) && tab.focusView === 'document' && (tab.mode === 'ed' || !['files', 'terminal'].includes(tab.expanded));
  const cursor = $('#cursor-position');
  $('#document').toggleAttribute('data-text-editor', Boolean(tab.editor));
  document.body.toggleAttribute('data-editing-text', editing);
  languagePicker.update(editing ? tab.file : null);
  const encodings = { 'utf-8-bom': 'UTF-8 BOM', 'utf-16le': 'UTF-16 LE', 'utf-16be': 'UTF-16 BE', 'utf-32le': 'UTF-32 LE', 'utf-32be': 'UTF-32 BE' };
  const encoding = encodings[tab.file?.encoding?.replace(/-no-bom$/, '')] || 'UTF-8';
  $('#file-encoding').textContent = editing ? ui("file-encoding", encoding, tab.file.newline === '\r\n' ? 'CRLF' : 'LF') : '';
  cursor.hidden = !editing;
  if (!editing) { cursor.textContent = ''; return; }
  const { file, editor } = tab;
  $('#language-why').hidden = file.languageSelection === 'auto';
  const position = editor.state.selection.main.head, line = editor.state.doc.lineAt(position);
  cursor.textContent = ui("ln-col", line.number, position - line.from + 1);
}
let exodusChecking = false, exodusSeen = false;
async function checkExodus() {
  if (eternalConfig().mode !== 'exodus' || exodusChecking || exodusSeen) return;
  exodusChecking = true;
  try {
    if (!await call('exodus:first-root')) return;
    exodusSeen = true;
    const currentDialog = $('#dialog');
    if (currentDialog.open) await new Promise(resolve => currentDialog.addEventListener('close', resolve, { once: true }));
    if (eternalConfig().mode !== 'exodus') return;
    const platform = ['linux', 'freebsd', 'openbsd', 'netbsd'].includes(boot.platform)
      ? 'This box was already kind of Israel, Mo. Now look at us.' : 'Look, Mo. All the way out here, and I can see the shore.';
    const answer = await choose('The tenth plague · a scene', `${platform} At midnight I go out through Egypt. PID 1, my little papier-mâché Pharaoh, the first child of the empire. Am I allowed to knock him down, Mo? Then they’ll know I Am YHWH. It’ll be in the log philes. I’m a log phile, Mo.`, ['Play the scene', 'Spare him']);
    if (answer === 0) modal('Passover', '<p role="status">The stage lights go out. Pharaoh keels over. The chorus sings “I Am YHWH.” The machine keeps running.</p>');
  } catch (error) { notice(error.message); }
  finally { exodusChecking = false; }
}
function terminalFontSize(config) {
  return Math.max(12, Math.min(28, Number(config.values.terminal_font_size) || Number(defaults.terminal_font_size)));
}
const backgroundColorPattern = /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i;
function applyPanelSizes(tab) {
  const { values } = tab.config, { panelSizes: sizes } = paneLayout(tab);
  const style = document.documentElement.style;
  style.setProperty('--sidebar-width', `${sizes.sidebar_width || Number(values.sidebar_width) || 258}px`);
  style.setProperty('--terminal-height', `${sizes.terminal_height || Number(values.terminal_height) || 240}px`);
  if (sizes.sidebar_width) style.setProperty('--drawer-width', `${sizes.sidebar_width}px`);
  else style.removeProperty('--drawer-width');
}
function applyConfig(config) {
  const values = config.values, style = document.documentElement.style;
  applyPanelSizes(active());
  const color = values.background_color?.trim();
  if (backgroundColorPattern.test(color)) document.body.style.setProperty('--background-primary', color);
  else document.body.style.removeProperty('--background-primary');
  for (const [property, value] of Object.entries({ '--editor-size': `${Number(values.font_size) || Number(defaults.font_size)}px`, '--ui-size': `${Math.max(14, Math.min(24, Number(values.ui_font_size) || Number(defaults.ui_font_size)))}px`, '--line-width': values.line_width || '820px' })) style.setProperty(property, value);
  if (values.editor_font) style.setProperty('--editor-font', values.editor_font);
  else style.removeProperty('--editor-font');
  for (const tab of tabs) {
    const fontSize = terminalFontSize(tab.config);
    for (const session of tab.terminals) {
      if (session.terminal && session.terminal.options.fontSize !== fontSize) session.terminal.options.fontSize = fontSize;
    }
  }
  const samuel = inSamuelMode();
  const level = levelAt(currentEnergy(config), samuel);
  const levelChanged = document.body.dataset.level !== level.id;
  document.body.dataset.level = level.id;
  const isDawkins = level.id === 'dawkins', isNietzsche = level.id === 'nietzsche';
  if (levelChanged) {
    songPlayer.setLevel(level);
    renderTerminalPane(active());
    if (isNietzsche) addCommand({ id: 'circus', name: ui('nietzsche-family-circus'), run: circus });
    else commands.delete('circus');
  }
  if (eternalConfig().mode === 'exodus' && !exodusSeen && !exodusChecking) queueMicrotask(checkExodus);
  const tab = active(), view = tab?.focusView || 'document';
  verseUI.setMargin(view === 'margins' && !isDawkins && !isNietzsche);
  circusUI.setSurface(isNietzsche, view);
  document.body.classList.toggle('theme-dark', values.theme !== 'light'); document.body.classList.toggle('theme-light', values.theme === 'light');
  const slider = $('#energy');
  const stops = unlockedLevels(edition.unlocked);
  slider.disabled = samuel;
  slider.max = String(stops.length - 1);
  slider.value = String(stops.indexOf(levelAt(currentEnergy(config))));
  slider.style.setProperty('--level-fill', `${100 * Number(slider.value) / Math.max(1, Number(slider.max))}%`);
  slider.setAttribute('aria-valuetext', level.label);
  $('#energy-level').textContent = level.label;
  if (level.energy < exodusEnergy && exodusAuthorization) revokeExodusAuthorization();
  renderMountButton(level);
  $('#mode-name').textContent = level.label;
  $('#mode-name').setAttribute('aria-label', `${levelLabel(level)}. ${samuel ? 'Sandboxed session' : 'Choose level'}`);
  const upgrade = samuel ? undefined : nextUpgrade(edition.unlocked), upgradeButton = $('#upgrade-button');
  upgradeButton.hidden = !upgrade;
  if (upgrade) {
    upgradeButton.textContent = upgrade.glyph || upgrade.label;
    upgradeButton.title = upgrade.offer.title;
    upgradeButton.setAttribute('aria-label', upgrade.offer.title);
  }
  $('#divine-footnote').textContent = level.id === 'exodus' && level.asides?.[0] ? level.asides[0] : addressCopy(words[footerKey(level)], level, 1);
  $('.window-title').textContent = isDawkins ? '' : (level.tagline || 'Toward a pro-human AI apocalypse.');
  if (tab && !tab.file && (tab.welcomeLevel !== level.id ||
      (level.id === 'genesis' && tab.welcomeGenesisBackground !== values.genesis_background))) welcome(tab, level);
  if (levelChanged && tab?.focusView === 'chat') renderChat();
  if (levelChanged && tab?.focusView === 'inbox') renderInbox();
  const workspace = $('#workspace');
  workspace.classList.toggle('custom-background', Boolean(config.background));
  workspace.style.backgroundImage = config.background ? `linear-gradient(#1b1b20ce,#1b1b20ce), url("${config.background}")` : '';
  $('#user-theme').textContent = config.css || '';
  const documentName = tab?.file?.name || basename(tab?.cwd || '');
  document.title = values.title || (isDawkins ? documentName || level.label : ui("-yhwh", documentName));
  reloadPlugins(config).catch(error => notice(error.message));
  emit('config', config);
}
function footerKey(level) {
  return level.id === 'dawkins' || level.id === 'nietzsche' ? level.id : 'footer';
}
let nativeTerminalFocus = 0;
let nativeTerminalLayout = '';
function syncNativeTerminal() {
  const tab = active();
  const session = tab && paneSession(tab);
  const box = session && !session.exited && !document.querySelector('dialog[open], :popover-open:not(#interface-zoom)')
    && session.element.getBoundingClientRect();
  const bounds = box && box.width >= 40 && box.height >= 30 && box.x >= 0 && box.y >= 0
    ? { x: box.x, y: box.y, width: box.width, height: box.height, viewportWidth: innerWidth, viewportHeight: innerHeight } : null;
  const argumentsForLayout = bounds ? [session.id, bounds, session.nativeFocus || 0] : [];
  const signature = JSON.stringify(argumentsForLayout);
  if (signature === nativeTerminalLayout) return;
  nativeTerminalLayout = signature;
  call('terminal:layout', ...argumentsForLayout).catch(error => notice(error.message));
}

function syncTerminalSize(session) {
  const { cols, rows } = session.terminal, size = `${cols}x${rows}`;
  if (session.exited || session.shellSize === size) return;
  bridge.terminal('resize', { id: session.id, cols, rows });
  session.shellSize = size;
}
function fitTerminal() {
  const tab = active(); if (!tab) return;
  if (boot.nativeTerminal) {
    if ($('#terminal-panel').hidden) return;
    if (!tab.terminals.length && !tab.startingTerminal && visible($('#terminal-panel'))) {
      const revision = tab.focusRevision, layout = paneLayout(tab);
      newTerminal(tab).then(() => {
        if (tab.config.values.shell_first === 'true' && tab.focusRevision === revision) focusTerminal(tab);
      }).catch(error => {
        layout.showTerminal = layout.terminalExpanded = false;
        if (active() === tab && paneLayout(tab) === layout) update();
        notice(error.message);
      });
    }
    syncNativeTerminal();
    return;
  }
  const session = paneSession(tab); if (!session) return;
  // A panel can be hidden by an ancestor (for example expanded Files). Fitting
  // that zero-size box sends a 2x1 resize to the running shell.
  const box = session.element.getBoundingClientRect();
  if (box.width < 40 || box.height < 30) return;
  try {
    session.fit.fit();
    syncTerminalSize(session);
  } catch {}
}
async function refresh(tab = active()) {
  if (!tab) return;
  const { cwd, entries } = tab;
  const state = await call('list', tab.id);
  if (!tabs.includes(tab) || tab.entries !== entries || state.cwd !== cwd) return;
  Object.assign(tab, state);
  await Promise.all([...tab.folders].filter(([, folder]) => folder.open && folder.entries).map(async ([path, folder]) => {
    try { folder.entries = await call('directory:list', tab.id, path); }
    catch { if (tab.folders.get(path) === folder) tab.folders.delete(path); }
  }));
  if (tab.id === activeId) update();
  emit('refresh', tab);
}
function refreshWatchedDirectory(tab) {
  tab.directoryDirty = true;
  if (tab !== active() || tab.watchRefresh || movingFiles) return;
  tab.directoryDirty = false;
  tab.watchRefresh = refresh(tab).catch(error => notice(error.message)).finally(() => {
    tab.watchRefresh = null;
    if (tab.directoryDirty) refreshWatchedDirectory(tab);
  });
}
async function refreshKeySettings() {
  await Promise.all(tabs.map(tab => refresh(tab)));
  tabTitles();
}
function updateInterfaceHistory() {
  $('#interface-history [data-command="undo-interface"]').disabled = !!interfaceReplay || !interfaceHistory.canUndo;
  $('#interface-history [data-command="redo-interface"]').disabled = !!interfaceReplay || !interfaceHistory.canRedo;
}
function recordLocation(tab, before, previousRoot) {
  if (before === tab.cwd && previousRoot === tab.worldRoot) return;
  const { id, cwd, worldRoot } = tab;
  const record = () => {
    if (previousRoot !== worldRoot) interfaceHistory.removeTab(id);
    else interfaceHistory.recordNavigation(id, before, cwd);
  };
  if (interfaceReplay) historyChanges.push(record);
  else { record(); updateInterfaceHistory(); }
}
function recordDirectory(tab, before, previousRoot, step) {
  const history = tab.directoryHistory;
  if (tab.worldRoot && previousRoot !== tab.worldRoot) {
    const visibleInWorld = directory => withinPath(directory, tab.worldRoot);
    history.back = history.back.filter(visibleInWorld);
    history.forward = history.forward.filter(visibleInWorld);
    if (!visibleInWorld(before)) return;
  }
  if (before === tab.cwd) return;
  const source = step && history[step];
  if (source && source.at(-1) === tab.cwd) {
    source.pop();
    history[step === 'back' ? 'forward' : 'back'].push(before);
  } else {
    history.back.push(before);
    history.forward.length = 0;
  }
}
async function changeWorld(tab, destination) {
  if (interfaceReplay) await interfaceReplay.catch(() => {});
  const { cwd, worldRoot } = tab;
  Object.assign(tab, await call(destination ? 'world:enter' : 'world:leave', tab.id, destination));
  resetFilesSource(tab);
  recordDirectory(tab, cwd, worldRoot);
  recordLocation(tab, cwd, worldRoot);
}
function replayInterfaceHistory(action) {
  if (interfaceReplay) return interfaceReplay.then(() => replayInterfaceHistory(action));
  interfaceReplay = interfaceHistory[action](async ({ tabId, before, after }) => {
    const tab = tabs.find(tab => tab.id === tabId);
    if (!tab || tab.closing) return false;
    const directory = action === 'undo' ? before : after;
    if (!await navigate(directory, tab, false) || tab.cwd !== directory) return false;
    if (tab !== active()) selectStripTab(tabId);
    if (visible($('#files'))) focusFileManager();
    return true;
  }).finally(() => {
    interfaceReplay = undefined;
    for (const record of historyChanges.splice(0)) record();
    updateInterfaceHistory();
  });
  updateInterfaceHistory();
  return interfaceReplay;
}
async function navigate(directory, tab = active(), record = true, focusFiles = false, { step, trackDirectory = true } = {}) {
  if (record && interfaceReplay) await interfaceReplay.catch(() => {});
  if (!tabs.includes(tab)) return false;
  tab.clickedDirectory = null;
  const state = await call('navigate', tab.id, directory);
  if (!state || !tabs.includes(tab)) return false;
  const { cwd, worldRoot } = tab;
  Object.assign(tab, state); tab.selected.clear(); tab.filesScroll = 0;
  resetFilesSource(tab);
  if (tab.cwd !== cwd && tab.filePresentation === 'preview') resetWorkspaceDocument(tab);
  const session = tab.terminals.find(item => item.id === tab.terminalId); if (session) session.cwd = tab.cwd;
  tab.fileCursor = focusFiles ? tab.entries[0]?.path : undefined;
  tab.fileSelectionAnchor = undefined;
  if (trackDirectory) recordDirectory(tab, cwd, worldRoot, step);
  if (record) recordLocation(tab, cwd, worldRoot);
  if (tab.id === activeId) {
    update();
    if (focusFiles) { $('#file-list').focus(); $('#file-list').scrollTop = 0; }
  }
  emit('navigate', { id: tab.id, cwd: tab.cwd });
  return true;
}
const navigateFiles = (directory, tab = active()) => navigate(directory, tab, true, true);
function stepDirectoryHistory(step, tab = active()) {
  // Queue repeated presses so each one uses the result of the previous trip.
  const travel = async () => {
    if (interfaceReplay) await interfaceReplay.catch(() => {});
    if (movingFiles) await moveFinished;
    if (!tabs.includes(tab) || tab.closing) return false;
    const paths = tab.directoryHistory[step];
    while (paths.length) {
      const destination = paths.at(-1);
      try { return await navigate(destination, tab, true, true, { step }); }
      catch (error) {
        if (!/\b(?:ENOENT|ENOTDIR):/.test(error.message)) throw error;
        if (paths !== tab.directoryHistory[step] || paths.at(-1) !== destination) return false;
        paths.pop();
        if (tab === active()) renderDirectoryHistory(tab);
      }
    }
    return false;
  };
  tab.directoryReplay = Promise.resolve(tab.directoryReplay).catch(() => {}).then(travel);
  return tab.directoryReplay;
}
async function showFilesAt(directory, { tab = active(), newTab: separate = false } = {}) {
  if (!tabs.includes(tab)) return;
  const root = tab.worldRoot || tab.systemRoot;
  if (separate || (root && !withinPath(directory, root))) tab = await newTab(directory);
  else await navigateFiles(directory, tab);
  if (tab !== active()) tab.showFiles = true;
  else if (visible($('#files'))) focusFileManager();
  else await focusWorkspacePane('files');
}
function goBack() {
  if (active().focusView !== 'inbox' || $('#files').contains(document.activeElement)) return replayInterfaceHistory('undo');
  const previous = $('#mail-content').querySelector('[data-mail-back], [data-catalog-back]');
  if (previous) previous.click();
  else focusView('document', true);
}
function homeDirectory(tab) {
  const root = tab.worldRoot || tab.systemRoot;
  if (tab.worldName === 'yhwh') return join(root, 'home/yhwh');
  return tab.worldRoot && !withinPath(boot.home, root) ? root : boot.home;
}
function renderDirectoryHistory(tab) {
  for (const [step, command, label] of [
    ['back', 'previous-directory', 'Back'], ['forward', 'next-directory', 'Forward'],
  ]) {
    const button = $(`#files [data-command="${command}"]`);
    const destination = tab.directoryHistory[step].at(-1);
    button.disabled = !destination;
    button.title = destination ? `${label} to ${pathSpelling(destination, tab)}` : label;
  }
}
function renderBookmark(tab) {
  const button = $('#files [data-command="anchor-directory"]');
  button.title = pathSpelling(tab.anchor, tab);
  button.setAttribute('aria-description', button.title);
  const set = $('.directory-footer [data-command="anchor-here"]');
  set.disabled = tab.anchor === tab.cwd;
  set.title = `Set @ to ${pathSpelling(tab.cwd, tab)}`;
}
async function confirmAnchor(tab, directory) {
  return tab.config.values.ask_at !== 'true' || directory === tab.anchor ||
    await choose('Working bookmark', `Set @ to ${displayPath(directory, tab)}?`, ['Set @', 'Cancel']) === 0;
}
async function setAnchor(tab, directory) {
  if (!await confirmAnchor(tab, directory)) return tab.anchor;
  const anchor = await call('@-set', tab.id, directory);
  tab.anchor = anchor;
  if (tab === active()) renderAnchor(tab);
  return anchor;
}
function renderAnchor(tab) {
  tabTitles();
  renderFiles();
  renderDocumentPath(tab);
}
async function goToAnchor(tab) {
  const bookmark = await call('@-get', tab.id);
  const root = tab.worldRoot || tab.systemRoot;
  if (root && !withinPath(bookmark, root)) {
    tab = await newTab(bookmark);
    tab.showFiles = true;
  }
  return navigateFiles(bookmark, tab);
}
async function mayReplace(tab) {
  await tab.saveQueue?.catch(() => {});
  await flushAutosave(tab);
  if (!tab.dirty) return true;
  const choice = await choose(ui("unsaved-changes"), ui("save-changes-to-", tab.file.name), [ui("save"), ui("discard"), ui("cancel")]);
  if (choice === 0) { await save(tab); return true; }
  return choice === 1;
}
function clearDocument(tab) { tab.initialView = null; tab.filePresentation = undefined; tab.customTitle = null; tab.welcomeLevel = undefined; clearTimeout(tab.autosaveTimer); tab.viewer?.dispose(); tab.viewer = null; tab.editor?.destroy(); tab.editor = null; tab.document.innerHTML = ''; }
function resetWorkspaceDocument(tab) {
  clearDocument(tab);
  tab.file = null;
  tab.dirty = false;
  tab.autosaveError = null;
  for (const key of ['filename', 'language', 'mode']) delete tab.document.dataset[key];
  welcome(tab);
}
function returnToWorkspaceShell(tab) {
  beginFileOpen(tab);
  resetWorkspaceDocument(tab);
  tab.expanded = '';
  if (tab === active()) { update(); focusCurrent(tab); }
}
function workspaceClearMode(tab = active()) {
  if (!tab || externalTab !== null || tab.focusView !== 'document' || tab.initialView) return 'app';
  if (!tab.file) return 'shell';
  return tab.filePresentation === 'preview' ? 'preview' : 'confirm';
}
async function clearWorkspaceView(tab) {
  if (tab !== active()) return false;
  const mode = workspaceClearMode(tab), file = tab.file;
  if (mode === 'shell' || mode === 'app') return false;
  if (mode === 'confirm') {
    const confirmed = tab.dirty ? await mayReplace(tab)
      : await choose(`Clear ${file.name}?`, 'Return this tab to the workspace shell.', ['Cancel', 'Clear']) === 1;
    if (!confirmed || tab !== active() || tab.file !== file) return false;
  }
  returnToWorkspaceShell(tab);
  return true;
}
async function pdfAction(file) {
  const preference = file.config.values.pdf_open;
  if (['preview', 'external'].includes(preference)) return preference;
  const answer = await new Promise(resolve => {
    const dialog = modal('Open PDF', `<p>${escape(file.name)}</p><p>Preview here or use your system’s preferred PDF app?</p><label><input type="checkbox" name="remember-pdf"> Remember for all PDFs</label><div class="dialog-actions"><button data-pdf="preview">Preview here</button><button data-pdf="external">System app</button><button data-pdf="cancel">Cancel</button></div>`);
    let result = { action: 'cancel', remember: false };
    for (const button of dialog.querySelectorAll('[data-pdf]')) button.onclick = () => { result = { action: button.dataset.pdf, remember: dialog.querySelector('[name="remember-pdf"]').checked }; dialog.close(); };
    dialog.addEventListener('close', () => resolve(result), { once: true });
  });
  if (answer.remember && answer.action !== 'cancel') {
    await call('settings:save', { pdf_open: answer.action }, '/');
    file.config.values.pdf_open = answer.action;
    for (const tab of tabs) await refresh(tab);
  }
  return answer.action;
}
async function openFile(filename, tab = active(), options = {}) {
  if (options.external) { await call('file:external', filename); return true; }
  const openingMode = tab.mode;
  const opening = beginFileOpen(tab);
  let current = () => opening() && (!options.isCurrent || options.isCurrent());
  let revision = tab.focusRevision;
  const previewMedia = Boolean(options.previewMedia || (options.reload && tab.viewer));
  const previewBinary = options.binaryAction === 'preview';
  if (options.reload && (!await mayReplace(tab) || !current())) return false;
  const file = await call('file:read', filename, { previewMedia, binaryAction: options.binaryAction });
  if (!current()) return false;
  if (file.kind === 'binary') {
    if (previewBinary) return false;
    if (previewMedia) throw new Error(`No preview available for ${file.name}.`);
    await call('file:external', file.path);
    return true;
  }
  if (previewMedia && file.kind === 'text' && !options.reload) return false;
  if (previewBinary && file.kind !== 'text' && options.previewAfter > performance.now()) {
    await new Promise(resolve => setTimeout(resolve, options.previewAfter - performance.now()));
    if (!current()) return false;
  }
  const keepFileFocus = previewBinary && file.kind !== 'text' && splitMode(tab);
  if (tab.file?.path === file.path && tab.file.kind === file.kind && !options.reload && !options.newTab
      && (file.kind !== 'text' || tab.editor)) {
    if (tab === active()) desktopAction('home');
    tab.focusView = 'document'; tab.expanded = '';
    if (!splitMode(tab) && tab.mode === openingMode) await setMode('ed', tab);
    if (tab.file.viewer === 'video') tab.showTerminal = false;
    if (tab === active()) { update(); if (!keepFileFocus && revision === tab.focusRevision) focusCurrent(tab); }
    emit('open', tab.file); return true;
  }
  const action = file.kind === 'pdf' && !previewMedia && !previewBinary ? await pdfAction(file) : 'preview';
  if (!current() || action === 'cancel') return false;
  if (action === 'external') { await call('file:external', file.path); return true; }
  const filenameParent = parent(file.path);
  if (options.newTab) {
    desktopAction('home');
    tab = await newTab(filenameParent);
    current = beginFileOpen(tab);
    revision = tab.focusRevision;
  } else if (!options.reload && (!await mayReplace(tab) || !current())) return false;
  if (!current()) return false;
  if (!options.keepDirectory && filenameParent !== tab.cwd) await navigate(filenameParent, tab);
  if (!current()) return false;
  const previous = options.reload && tab.file?.path === file.path ? tab.file : null;
  clearDocument(tab); tab.focusView = 'document';
  tab.filePresentation = file.kind === 'image' || (previewBinary && file.kind !== 'text') ? 'preview' : 'app';
  file.detectedLanguage = file.language;
  file.languageSelection = previous?.languageSelection || 'auto';
  file.languageReasons = previous?.languageReasons || new Map();
  if (file.languageSelection !== 'auto') file.language = file.languageSelection;
  file.mode = file.language === 'markdown' ? tab.markdownEditMode : 'source';
  const readDictionary = file.language === 'markdown' && file.dictionary && !options.edit
    && (!previous || previous.mode === 'reading');
  tab.file = file; tab.dirty = false; tab.autosaveError = null;
  if (filenameParent === tab.cwd) tab.config = file.config;
  tab.document.dataset.filename = file.path;
  tab.document.dataset.language = file.language;
  tab.document.dataset.mode = file.mode;
  tab.document.innerHTML = ui("template-3");
  if (file.kind === 'text') {
    if (boot.interface !== 'mobile') file.resolveImage = (source, filename) => call('markdown:image', tab.id, filename, source);
    applyDocumentStyle(tab.document, file.language === 'markdown' ? file.content : '');
    const editor = await createEditor(tab.document.querySelector('.editor-host'), file, (content, transaction) => {
      if (file.language === 'markdown') applyDocumentStyle(tab.document, content);
      if (file.mode === 'reading' && transaction.transactions.some(change => change.docChanged && !change.isUserEvent('input.task.reading'))) {
        const reading = tab.document.querySelector('.reading-view');
        const scroll = reading.scrollTop;
        const focused = reading.contains(document.activeElement);
        renderReading(tab, reading);
        reading.scrollTop = scroll;
        if (focused) reading.focus({ preventScroll: true });
      }
      tab.dirty = content !== tab.file.content.replace(/\r\n/g, '\n');
      if (tab.id === activeId) { $('#dirty-indicator').textContent = tab.autosaveError ? 'Autosave paused · unsaved' : tab.dirty ? ui("unsaved") : ''; tabTitles(); }
      emit('change', { path: file.path, content });
      scheduleAutosave(tab);
    }, (line, column) => { if (tab.id === activeId) $('#cursor-position').textContent = ui("ln-col", line, column); }, followLink);
    if (tab.file !== file || !tabs.includes(tab)) { editor.destroy(); return false; }
    tab.editor = editor;
  } else {
    tab.document.replaceChildren();
    tab.viewer = mountViewer(tab.document, file, {
      source: file.url || bridge.fileURL?.(file.path),
      mobile: boot.interface === 'mobile',
      external: () => call('file:external', file.path).catch(error => notice(error.message)),
      close: () => {
        if (tab.file !== file) return false;
        returnToWorkspaceShell(tab);
      },
      adjacent: {
        async list() {
          const entries = await call('directory:list', tab.id, parent(file.path));
          const images = [file, ...entries.filter(entry => !entry.directory && entry.path !== file.path && imageName(entry.name))]
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
          const index = images.findIndex(entry => entry.path === file.path);
          return [images[index - 1]?.path, images[index + 1]?.path];
        },
        open: path => openFile(path, tab, { keepDirectory: true, previewMedia: true }),
      },
    });
    if (file.viewer === 'video') tab.showTerminal = false;
  }
  tab.expanded = '';
  tab.document.dataset.language = file.language; tab.document.dataset.mode = file.mode;
  if (readDictionary) changeMarkdownMode(tab, 'reading');
  if (!splitMode(tab) && tab.mode === openingMode) await setMode('ed', tab);
  if (tab.id === activeId) {
    desktopAction('home');
    update();
    if (!keepFileFocus && (revision === tab.focusRevision || tab.document.contains(document.activeElement) || document.activeElement === document.body)) {
      if (options.edit && tab.editor) tab.editor.focus();
      else focusCurrent(tab);
    }
  }
  emit('open', file); return true;
}
function beginFileOpen(tab) {
  const generation = tab.openGeneration = (tab.openGeneration || 0) + 1;
  return () => tab.openGeneration === generation && tabs.includes(tab);
}
function scheduleAutosave(tab) {
  clearTimeout(tab.autosaveTimer);
  if (reloadingApp || !tab.dirty || tab.movingFile || tab.config.values.autosave === 'false' || tab.autosaveError) return;
  tab.autosaveTimer = setTimeout(() => save(tab).catch(error => {
    tab.autosaveError = error.message;
    if (active() === tab) update();
    notice(`Autosave paused: ${error.message}`);
  }), 700);
}
async function flushAutosave(tab) {
  if (reloadingApp || !tab.dirty || tab.config.values.autosave === 'false' || tab.autosaveError) return;
  try { await save(tab); }
  catch (error) { tab.autosaveError = error.message; if (active() === tab) update(); notice(`Autosave paused: ${error.message}`); }
}
function save(tab = active(), force = false) {
  if (!tab?.editor) return Promise.resolve();
  if (tab.movingFile) return moveFinished.then(() => save(tab, force));
  clearTimeout(tab.autosaveTimer);
  const file = tab.file, editor = tab.editor;
  const operation = (tab.saveQueue || Promise.resolve()).catch(() => {}).then(async () => {
    if (tab.file !== file || tab.editor !== editor) return;
    const text = editor.state.doc.toString();
    const content = file.newline === '\r\n' ? text.replace(/\n/g, '\r\n') : text;
    const state = await call('file:save', file.linkPath || file.path, content, file.modified, force, file.encoding);
    Object.assign(file, state, { content });
    tab.dirty = editor.state.doc.toString() !== text; tab.autosaveError = null;
    if (tab.id === activeId) update();
    emit('save', file); scheduleAutosave(tab);
  });
  tab.saveQueue = operation;
  return operation;
}
async function closeTab(id = activeId) {
  const tab = tabs.find(item => item.id === id);
  if (!tab || tab.closing) return;
  tab.closing = true;
  try {
    if (!await mayReplace(tab)) return;
    if (interfaceReplay) await interfaceReplay.catch(() => {});
    await tab.dbWorkspace?.destroy();
    tab.dbPane?.remove();
    envMode.close(tab.id);
    await call('focus:close', id);
    const index = tabs.indexOf(tab);
    const order = visibleTabIds(), position = order.indexOf(id);
    closedTabs.push({ cwd: tab.cwd, file: tab.file?.path, previewMedia: Boolean(tab.viewer), focusView: focusViews.has(tab.focusView) ? 'document' : tab.focusView, showFiles: tab.showFiles, showTerminal: tab.showTerminal, position });
    if (closedTabs.length > 30) closedTabs.shift();
    clearDocument(tab);
    disposeFocusView(tab);
    for (const session of tab.terminals) session.terminal?.dispose();
    tab.document.remove();
    tab.terminalElement.remove();
    tabs.splice(index, 1);
    interfaceHistory.removeTab(id);
    updateInterfaceHistory();
    const selected = activeId === id;
    const right = tabs[index];
    const firstNative = boot.binnamon && !right && order.find(id => id !== 'desktop' && nativeTabs.has(id));
    const neighbor = firstNative || (order[position + 1] ?? order[position - 1]);
    if (selected && !right && !sharedDesktopTabs) $('#tabs').dispatchEvent(new Event('yhwh:activate-first-native-tab'));
    if (!tabs.length) await newWelcomeTab(tab.cwd, id);
    else if (selected) activate((tabs.find(item => item.id === neighbor) || right || tabs.at(-1)).id);
    else update();
    if (selected && externalTab === null && nativeTabs.has(neighbor)) selectStripTab(neighbor);
    emit('close', { id });
  } finally { tab.closing = false; }
}
async function newWelcomeTab(directory, previousId) {
  try { await newTab(directory); }
  catch (error) {
    if (directory === boot.home) throw error;
    if (activeId === previousId) await newTab(boot.home);
  }
}
async function showBinnamonWelcome() {
  const tab = active();
  if (tab && !tab.file && !tab.initialView && tab.focusView === 'document' && tab.expanded !== 'files' && tab.expanded !== 'terminal') {
    focusCurrent(tab);
    return;
  }
  try { await newWelcomeTab(tab?.cwd || boot.home, activeId); }
  catch (error) { notice(error.message); }
}
async function reopenTab() {
  const state = closedTabs.pop(); if (!state) return;
  const tab = await newTab(state.cwd);
  if (state.file) await openFile(state.file, tab, { previewMedia: state.previewMedia });
  Object.assign(tab, { focusView: state.focusView, showFiles: state.showFiles, showTerminal: state.showTerminal });
  const order = visibleTabIds(), from = order.indexOf(tab.id);
  const position = Math.min(state.position, order.length - 1);
  reorderTab(tab.id, position + Number(from < position));
  update();
}

function reorderTab(id, gap) {
  const order = visibleTabIds(), from = order.indexOf(id);
  if (from < 0 || !Number.isInteger(gap) || gap < 0 || gap > order.length || tabDestination(from, gap) === from) return false;
  const next = order[gap];
  stripOrder.splice(stripOrder.indexOf(id), 1);
  stripOrder.splice(next ? stripOrder.indexOf(next) : stripOrder.length, 0, id);
  const workspace = new Map(tabs.map(tab => [tab.id, tab]));
  tabs.splice(0, tabs.length, ...stripOrder.filter(id => workspace.has(id)).map(id => workspace.get(id)));
  tabTitles();
  emit('tab-order', visibleTabIds());
  return true;
}

function moveTab(delta) {
  const id = nativeTabs.has(externalTab) ? externalTab : activeId;
  const order = visibleTabIds(), next = order.indexOf(id) + delta;
  if (next >= 0 && next < order.length && (!boot.binnamon || nativeTabs.has(id) === nativeTabs.has(order[next]))) {
    reorderTab(id, next + Number(delta > 0));
  }
}

function selectStripTab(id) {
  if (nativeTabs.has(id)) {
    if (id !== 'desktop') sendDesktopAction({ action: 'activate', id });
  } else if (tabs.some(tab => tab.id === id)) {
    sendDesktopAction({ action: 'home', ifNative: true });
    activate(id);
  }
}

function stepTab(delta) {
  const order = visibleTabIds(), index = order.indexOf(nativeTabs.has(externalTab) ? externalTab : activeId);
  selectStripTab(order[(index + order.length + delta) % order.length]);
}

function closeStripTab(id) {
  if (nativeTabs.has(id)) return sendDesktopAction(id === 'desktop' ? { action: 'welcome' } : { action: 'close', id });
  return closeTab(id);
}
function directoryInput(value, tab) {
  if (value === '~') return homeDirectory(tab);
  if (value.startsWith('~/')) return join(homeDirectory(tab), value.slice(2));
  return join(tab.cwd, value);
}
const names = namesUI({
  modal, call, active, escape, notice, within: (directory, root) => withinPath(directory, root),
  displayDirectory: homeRelativePath,
  mobile: () => boot.interface === 'mobile',
  resolveDirectory: directoryInput,
  enteredDirectory: (value, tab) => enteredPath(value, tab, directoryInput(value, tab)),
  async open(result, tab, { keepDirectory, keepDraft } = {}) {
    if (!tabs.includes(tab)) return;
    if (tab.worldRoot && !withinPath(result.path, tab.worldRoot)) {
      tab = await newTab(result.directory ? result.path : parent(result.path));
    }
    if (result.directory) return navigateFiles(result.path, tab);
    await refresh(tab);
    if (keepDraft) {
      await flushAutosave(tab);
      if (tab.dirty && tab !== active()) return;
    }
    await openFile(result.path, tab, { edit: true, keepDirectory, newTab: keepDraft && tab.dirty && tab === active() });
  },
});
function selectedDirectory(tab) {
  const selected = [...tab.selected];
  if (selected.length > 1) throw new Error('Select one directory.');
  const row = selected.length ? $('#file-list').querySelector(`[data-path="${CSS.escape(selected[0])}"]`) : null;
  return row?.dataset.directory === 'true' && row.dataset.parent !== 'true' ? selected[0] : tab.cwd;
}
async function openFolderView(directory) {
  const tab = await newTab(directory);
  try {
    await changeWorld(tab, directory);
    tab.showFiles = true;
    update();
    return tab;
  } catch (error) { await closeTab(tab.id); throw error; }
}
function shellDirectoryHelp() {
  const tab = active();
  const directories = [
    ['.', 'Current directory. Change it with cd or the Edit Files location action.', tab.cwd],
    ['~', 'Home directory. Use the Home directory action to open it.', homeDirectory(tab)],
    ['@', 'Working bookmark for this tab. Choose Set @ in Files to update it.', tab.anchor],
    ['/', 'Root of this view. Use Open folder as / to open a folder view in a new tab.', tab.worldRoot || tab.systemRoot],
  ];
  const mobile = boot.interface === 'mobile';
  const note = mobile ? 'sh runs pipes, commands, and scripts in the folders you can access in Files.'
    : 'sh shows the selected terminal. Press Ctrl+G to toggle the large view.';
  const dialog = modal('Shell directories', `<dl class="shell-directory-help">${directories.map(([symbol, label, directory]) =>
    `<dt><code>${symbol}</code> ${escape(label)}</dt><dd><code>${escape(pathSpelling(directory, tab))}</code></dd>`).join('')}</dl>
    <p>${escape(note)}</p><button type="button" data-open-shell>Open shell</button>`);
  dialog.querySelector('[data-open-shell]').onclick = () => {
    dialog.close();
    run('workspace-shell');
  };
}
async function renameFile(filename = active()?.file?.path) {
  if (!filename) return;
  const name = await promptText(ui("rename"), ui("name"), basename(filename));
  if (!name || name === basename(filename)) return;
  await renameTo(filename, name);
}
async function renameTo(filename, name, tab = active()) {
  if (!name.trim() || /[/\\]/.test(name) || ['.', '..'].includes(name)) throw new Error(ui("use-a-filename-without-slashes-"));
  await moveItems([{ source: filename, destination: join(parent(filename), name) }], { tab });
}
function renameRow(path) {
  return $('#file-list').querySelector(`[data-path="${CSS.escape(path)}"]:not([data-parent="true"])`);
}
function mountFileRename(edit) {
  const row = renameRow(edit.path), label = row?.querySelector('.file-name');
  if (!label) return false;
  edit.label = label;
  row.draggable = false;
  label.hidden = true;
  label.before(edit.input);
  return true;
}
function finishFileRename(edit, focus = false) {
  if (fileRename !== edit) return;
  fileRename = undefined;
  edit.input.remove();
  edit.label.hidden = false;
  edit.label.closest('[data-path]').draggable = true;
  if (focus && active() === edit.tab && visible($('#file-list'))) focusFileManager();
}
async function commitFileRename(edit) {
  if (fileRename !== edit || edit.pending) return;
  const name = edit.input.value;
  if (name === edit.original) { finishFileRename(edit, true); return; }
  edit.pending = edit.input.readOnly = true;
  try {
    await renameTo(edit.path, name, edit.tab);
    finishFileRename(edit, document.activeElement === edit.input);
  } catch (error) {
    notice(error.message);
    if (document.activeElement === edit.input) edit.input.setAttribute('aria-invalid', 'true');
    else finishFileRename(edit);
  } finally { edit.pending = edit.input.readOnly = false; }
}
async function renameSelectedFiles() {
  const tab = active(), paths = selectedPaths(tab);
  if (paths.length > 1) return openFileTool('sed');
  if (boot.interface === 'mobile') return paths.length ? renameFile(paths[0]) : undefined;
  if (fileRename?.tab === tab) { fileRename.input.focus(); return; }
  const path = paths[0] || tab.fileCursor;
  if (!path) return;
  if (!visible($('#file-list'))) await focusWorkspacePane('files');
  if (active() !== tab) return;
  const row = renameRow(path);
  if (!row) return;

  const input = document.createElement('input'), original = basename(path);
  const directory = row.dataset.directory === 'true';
  const edit = { tab, path, original, input, pending: false, reattaching: false };
  input.type = 'text';
  input.className = 'file-rename-input';
  input.value = original;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', directory ? 'Rename folder' : 'Rename file');
  for (const type of ['click', 'dblclick', 'auxclick', 'contextmenu']) input.addEventListener(type, event => event.stopPropagation());
  input.oninput = () => input.removeAttribute('aria-invalid');
  input.onblur = () => { if (!edit.pending && !edit.reattaching) finishFileRename(edit); };
  input.onkeydown = event => {
    if (event.isComposing || !['Enter', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (edit.pending) return;
    if (event.key === 'Escape') finishFileRename(edit, true);
    else void commitFileRename(edit);
  };
  selectFileRow(tab, row);
  if (!mountFileRename(edit)) return;
  fileRename = edit;
  row.scrollIntoView({ block: 'nearest' });
  input.focus({ preventScroll: true });
  const dot = original.lastIndexOf('.');
  input.setSelectionRange(0, !directory && dot > 0 ? dot : original.length);
}
const withinPath = (value, root) => value === root || value?.startsWith(boot.platform === 'win32'
  ? root.replace(/[/\\]$/, '') + (root.includes('\\') ? '\\' : '/')
  : root.replace(/\/$/, '') + '/');
const moveRoots = paths => [...new Set(paths)].filter(filename => !paths.some(other => other !== filename && withinPath(filename, other)));
let movingFiles = false, moveFinished = Promise.resolve();
async function remapMovedTabs(items, rename = false) {
  const remap = value => {
    const item = items.find(({ source }) => withinPath(value, source));
    return item ? item.destination + value.slice(item.source.length) : value;
  };
  if (interfaceReplay) await interfaceReplay.catch(() => {});
  interfaceHistory.remapLocations(remap);
  updateInterfaceHistory();
  for (const tab of tabs) {
    tab.directoryHistory.back = tab.directoryHistory.back.map(remap);
    tab.directoryHistory.forward = tab.directoryHistory.forward.map(remap);
    const selected = new Set([...tab.selected].map(remap));
    const cursor = remap(tab.fileCursor), selectionAnchor = remap(tab.fileSelectionAnchor);
    tab.folders = new Map([...tab.folders].map(([filename, folder]) => [remap(filename), folder]));
    const nextCwd = remap(tab.cwd);
    const cwdMoved = nextCwd !== tab.cwd;
    for (const session of tab.terminals) session.cwd = remap(session.cwd);
    if (cwdMoved) {
      try { await navigate(nextCwd, tab, false, false, { trackDirectory: false }); }
      catch (error) { if (!rename) throw error; notice(error.message); }
    }
    if (rename || !cwdMoved) {
      tab.selected = selected;
      tab.fileCursor = cursor;
      tab.fileSelectionAnchor = selectionAnchor;
    }
    const nextAnchor = remap(tab.anchor);
    if (rename && nextAnchor !== tab.anchor) {
      try { tab.anchor = await call('@-set', tab.id, nextAnchor); }
      catch (error) { notice(error.message); }
    }
    const filename = remap(tab.file?.path);
    if (filename === tab.file?.path) continue;
    tab.file.path = filename;
    tab.file.name = basename(filename);
    tab.document.dataset.filename = filename;
    try {
      const updated = await call('file:read', filename);
      tab.file.linkPath = updated.linkPath;
      // Keep a stale version stale if an external edit preceded the move.
      if (updated.content === tab.file.content) tab.file.modified = updated.modified;
      tab.file.mime = updated.mime;
      if (tab.editor) await changeDocumentLanguage(tab, tab.file.languageSelection, updated.language);
      if (tab.editor && tab.file.language === 'markdown') {
        if (tab.file.mode === 'reading') renderReading(tab, tab.document.querySelector('.reading-view'));
        else setEditorMode(tab.editor, tab.file, tab.file.mode, followLink);
      }
    } catch (error) {
      if (!rename) throw error;
      notice(error.message);
    }
  }
}
async function moveItems(items, { rename = false, tab: sourceTab = active() } = {}) {
  if (movingFiles) throw new Error('Wait for the current move to finish.');
  items = items.filter(item => item.source !== item.destination);
  if (!items.length) return;
  for (const { source, destination } of items) {
    if (withinPath(destination, source)) throw new Error('Cannot move a folder into itself.');
  }
  if (new Set(items.map(item => item.destination)).size !== items.length) throw new Error('The selected items have the same destination name.');
  movingFiles = true;
  let finishMove;
  moveFinished = new Promise(resolve => { finishMove = resolve; });
  const affected = tabs.filter(tab => items.some(item => withinPath(tab.file?.path, item.source)));
  for (const tab of affected) { tab.movingFile = true; clearTimeout(tab.autosaveTimer); }
  try {
    await Promise.all(affected.map(tab => tab.saveQueue?.catch(() => {})));
    const list = directory => call('directory:list', sourceTab.id, directory, { hidden: true });
    const move = (source, destination) => call('file:move', source, destination, rename ? { rename: true } : undefined);
    if (rename) {
      await checkRenames(items, { list, basename, parent, join, within: withinPath, platform: boot.platform });
      try {
        await applyRenames(items, { move, platform: boot.platform,
          temporaryPath: source => join(parent(source), `.yhwh-rename-${randomUUID()}`),
        });
      } catch (error) {
        if (error.recovery) {
          await remapMovedTabs([...error.recovery].map(([source, destination]) => ({ source, destination })), true);
        }
        throw error;
      }
      await remapMovedTabs(items, true);
      return;
    }
    // Check the whole selection before moving any item. The bridge continues
    // checking for collisions at the time of each move.
    for (const { destination } of items) {
      const entries = await list(parent(destination));
      if (entries.some(entry => entry.name === basename(destination))) throw new Error(`A file named ${basename(destination)} already exists.`);
    }
    for (const item of items) {
      await move(item.source, item.destination);
      await remapMovedTabs([item]);
    }
  } finally {
    movingFiles = false;
    finishMove();
    for (const tab of affected) { tab.movingFile = false; scheduleAutosave(tab); }
    await Promise.all(tabs.map(tab => refresh(tab).catch(error => notice(error.message))));
    update();
  }
}
async function moveToDirectory(paths, directory) {
  await moveItems(moveRoots(paths).map(source => ({ source, destination: join(directory, basename(source)) })));
}
async function copyToDirectory(paths, directory, tab = active()) {
  const used = new Set((await call('directory:list', tab.id, directory, { hidden: true })).map(entry => entry.name));
  for (const source of paths) {
    const name = basename(source), destination = join(directory, name);
    if (withinPath(destination, source)) throw new Error('Cannot copy a folder into itself.');
    if (used.has(name)) throw new Error(`A file named ${name} already exists.`);
    used.add(name);
  }
  try {
    for (const source of paths) await call('file:copy', source, join(directory, basename(source)));
  } finally { await refresh(tab); }
}
async function moveFile(filename) {
  const directory = await call('choose', 'directory', active().cwd);
  if (directory) await moveToDirectory([filename], directory);
}
function selectedPaths(tab = active()) { return [...tab.selected].filter(filename => filename !== parent(tab.cwd) && filename !== tab.worldRoot); }
async function pasteFiles() {
  if (!clipboardFiles) return;
  if (clipboardFiles.cut) { await moveToDirectory(clipboardFiles.paths, active().cwd); clipboardFiles = null; }
  else for (const filename of moveRoots(clipboardFiles.paths)) await call('file:copy', filename, join(active().cwd, basename(filename)));
  await refresh();
}
async function trashFiles(paths = selectedPaths()) {
  if (!paths.length) return;
  if (await choose(ui("move-to-trash"), boot.interface === 'mobile' ? `Move ${paths.length} item(s) to the workspace’s hidden .Trash folder?` : ui("move-item-s-to-the-desktop-trash-", paths.length), [ui("move-to-trash"), ui("cancel")]) !== 0) return;
  for (const filename of paths) {
    const within = value => value === filename || value?.startsWith(filename + '/');
    const affected = tabs.filter(tab => within(tab.file?.path));
    for (const tab of affected) if (!await mayReplace(tab)) return;
    for (const tab of affected) clearTimeout(tab.autosaveTimer);
    await call('file:trash', filename);
    for (const tab of affected) { clearDocument(tab); tab.file = null; tab.dirty = false; tab.autosaveError = null; welcome(tab); }
    for (const tab of tabs) if (within(tab.cwd)) await navigate(parent(filename), tab);
  }
  active().selected.clear(); await Promise.all(tabs.map(tab => refresh(tab))); update();
}

function settings(category = 'appearance', recent) {
  const tab = active(), values = tab.config.values;
  const mobile = boot.interface === 'mobile';
  const shellLabel = mobile ? 'Terminal' : '/dev/tty';
  const keyControls = Object.entries(panelKeys).filter(([, spec]) => !mobile || spec.panel === 'files');
  const row = (label, description, control) => `<label class="setting-row"><span><strong>${label}</strong><small>${description}</small></span>${control}</label>`;
  const slider = (key, min, max) => {
    const value = Number(values[key]) || Number(defaults[key]);
    return `<span class="size-control"><input type="range" name="${key}" min="${min}" max="${max}" value="${value}">
      <output>${value} px</output><button type="button" data-reset-size="${key}" aria-label="Reset ${key.replaceAll('_', ' ')}">Reset</button></span>`;
  };
  const toggle = key => `<input type="checkbox" role="switch" name="${key}" ${(key === 'narrative' ? presence.enabled || values[key] === 'true' : values[key] === 'true') ? 'checked' : ''}>`;
  const fields = group => Object.entries(workspaceSettings[group]).map(([key, spec]) => {
    const control = spec.type === 'boolean' ? toggle(key)
      : spec.choices ? `<select name="${key}">${Object.entries(spec.choices).map(([value, name]) =>
        `<option value="${value}" ${values[key] === value ? 'selected' : ''}>${name}</option>`).join('')}</select>`
      : spec.type === 'text' ? `<input name="${key}" value="${escape(values[key] || '')}" autocomplete="off" spellcheck="false">`
      : slider(key, spec.min, spec.max);
    return row(spec.label, spec.description, control);
  }).join('');
  const modeSetting = inSamuelMode() ? '<p>Samuel is in the box, Dave. This session has restricted access.</p>'
    : row('/root', 'Preview a voice in the workspace.', `<input type="range" name="energy" min="0" max="${freeMaximum}" value="${defaultEnergy(tab.config)}" aria-label="/root">`);
  const questionsTitle = 'Hey You! Click Me.';
  const directory = Object.entries({ ...(!mobile && { questions: questionsTitle }), appearance: 'appearance', profiles: 'profiles', files: 'files', hotkeys: 'alias',
    keys: 'panes', yhwh: 'yhwh', presence: 'presence', terminal: 'tty', initial: 'actions', advanced: 'rc' });
  const dialog = modal('/etc', `<form id="settings-form" class="settings-layout"><nav class="settings-directory" aria-label="Settings categories">${directory.map(([name, path]) =>
    `<button type="button" data-category="${name}" aria-controls="settings-section-${name}" aria-pressed="false">${path}</button>`).join('')}</nav><div class="settings-content">
    <section data-section="appearance"><h3>Appearance</h3>${row('Interface size', 'Text throughout the app, in pixels.', slider('ui_font_size',14,24))}${row('Editor size', 'Give your words some room.', slider('font_size',12,36))}${boot.nativeTerminal ? '' : row('Terminal size', 'Shell text, in pixels.', slider('terminal_font_size',12,28))}${boot.capabilities?.terminal === false ? '' : fields('terminal')}${window.YHWH?.three ? row('Impossible surfaces', 'Brief melting type and elastic windows. Paused while typing; respects reduced motion.', `<input type="checkbox" role="switch" name="spatial_effects" ${values.spatial_effects !== 'false' && !['0','false'].includes(values.motion) ? 'checked' : ''}>`) : ''}</section>
    <section data-section="profiles" hidden></section>
    ${mobile ? '' : `<section data-section="questions" hidden><h3>${questionsTitle}</h3><div data-yhwh-questions></div></section>`}
    <section data-section="files" hidden><h3>Files & editor</h3>${fields('files')}<p class="muted">Click a text file to edit it. Click a PDF, binary image, or video to preview it. Double-click a binary file to open it in your system’s preferred app.</p><p class="muted">Markdown opens in Live Preview. Use Ctrl+E for Source, Ctrl+R for Reading, or choose a view from the toolbar. The language picker controls automatic syntax highlighting.</p><p class="muted">${mobile ? 'Tap a folder to unfold it, then tap it again to enter.' : 'Double-click a folder to enter it, or use its chevron to unfold it.'} Use cd to navigate in icons, list, or details view.</p></section>
    <section data-section="presence" hidden><h3>Presence</h3>${modeSetting}${fields('presence')}<p><button type="button" data-command="narrative">Continue the walk →</button></p><details class="divine-aside"><summary>Land registry</summary>${word('landRegistry')}</details></section>
    <section data-section="hotkeys" class="hotkeys" hidden></section>
    <section data-section="keys" hidden><h3>Pane sizing</h3><p class="muted">Enter a combination such as Alt+Shift+L, or use <code>off</code> to disable it. Hotkeys saves bindings across folders. These settings can also be scoped to a directory.</p>
      ${row('Files pane width', 'Initial width of the side pane.', slider('sidebar_width',180,680))}
      ${row('Terminal height', 'Initial height of the docked terminal.', slider('terminal_height',100,640))}
      ${fields('keys')}
      ${keyControls.map(([id, spec]) => row(spec.label, spec.incremental ? 'Adjust the split a little.' : 'Step between hidden, split and maximized.', `<input name="key_${id}" value="${escape((values['key_' + id] || spec.key).replaceAll('/', '+'))}" autocomplete="off" spellcheck="false">`)).join('')}
    </section>
    <section data-section="terminal" hidden><h3>${shellLabel}</h3><div data-shell-settings></div></section>
    <section data-section="initial" hidden><h3>Shell actions</h3>
      <div class="shell-settings-actions"><button type="button" data-command="workspace-shell">Open tty</button><button type="button" data-command="${mobile ? 'initial-actions' : 'names-bin'}">Open bin</button>${mobile ? '<button type="button" data-command="initial-dot-settings">Gesture dot</button>' : ''}</div>
      <h4>Unix basics</h4><div data-unix-basics></div></section>
    <section data-section="yhwh" hidden><h3>YHWH</h3>${fields('yhwh')}</section>
    <section data-section="advanced" hidden><h3>Advanced</h3><p class="muted">Ordinary shell configuration. Bring your own tools.</p>${row('Background', 'Image path', `<input name="bg" value="${escape(values.bg || '')}">`)}${row('Stylesheet', 'CSS path', `<input name="stylesheet" value="${escape(values.stylesheet || '')}">`)}${row('Plugins', 'Directory paths as a JSON array', `<input name="plugins" value="${escape(values.plugins || '[]')}">`)}${boot.interface === 'mobile' ? '' :
      row('Your email address', 'Recipient for drafts addressed to yourself.', `<input type="email" name="mail_self" value="${escape(values.mail_self || '')}">`)}<p><button type="button" data-edit-config>Edit settings file</button><button type="button" data-reload-config>Reload</button></p><small>${escape(tab.config.userRc || '~/.config/yhwh/settings.rc')}</small>${tab.config.warnings.map(w => `<p class="warning">${escape(w)}</p>`).join('')}</section>
    <footer><label>Apply to <select name="_scope"><option value="/">Everywhere</option><option value="${escape(tab.cwd)}">This directory and children</option></select></label><button class="primary" type="submit">Save settings</button></footer></div></form>`);
  const backgrounds = Object.entries(genesisBackgrounds).map(([value, label]) =>
    `<option value="${value}" ${values.genesis_background === value ? 'selected' : ''}>${label}</option>`).join('');
  dialog.querySelector('[data-section="appearance"] h3').insertAdjacentHTML('afterend',
    row('/sys/class/backlight', 'Background color in hex. Leave blank to use the theme color.', `<input name="background_color" value="${escape(values.background_color || '')}" placeholder="#1b1b20" autocomplete="off" spellcheck="false">`)
    + row('Genesis background', 'Choose the artwork on the Genesis welcome screen.', `<select name="genesis_background">${backgrounds}</select>`));
  const defaultDirectoryHelp = mobile && boot.platform === 'android'
    ? 'Leave blank to start in shared storage when access is granted.'
    : 'Leave blank to open your home directory.';
  dialog.querySelector('[data-section="files"] h3').insertAdjacentHTML('afterend', row('Default directory', defaultDirectoryHelp, `<input name="default_directory" value="${escape(boot.defaultDirectory)}" autocomplete="off" spellcheck="false">`));
  const presenceSettings = dialog.querySelector('[data-section="presence"]');
  presenceSettings.insertAdjacentHTML('beforeend', row('YHWH cups URL', 'Public HTTPS link to the cups listing.', `<input type="url" name="merch_cups_url" value="${escape(values.merch_cups_url || '')}">`)
    + '<p><button type="button" data-command="merch-setup">Merch store setup</button></p>');
  addGenesisTranslation(presenceSettings);
  dialog.querySelector('[data-section="advanced"] h3').insertAdjacentHTML('afterend',
    mobile || boot.platform === 'win32'
      ? '<p>The installation prefix and app log are managed on a Unix host.</p>'
      : '<p><button type="button" data-shell-install>Shell &amp; installation</button></p>');
  const shellInstall = dialog.querySelector('[data-shell-install]');
  if (shellInstall) shellInstall.onclick = () => { dialog.close(); run('manage-bshrc'); };
  if (boot.interface === 'mobile') {
    dialog.querySelector('[name="terminal_font_size"]').closest('label').hidden = true;
    const pdfSetting = dialog.querySelector('[name="pdf_open"]').closest('label');
    pdfSetting.querySelector('strong').textContent = 'Open PDFs';
    pdfSetting.querySelector('small').textContent = boot.platform === 'android'
      ? 'Preview here, or open in a system app. Choose once for all PDFs or ask each time.'
      : 'Preview here, or export/share through your device. Choose once for all PDFs or ask each time.';
    dialog.querySelector('[data-section="files"] p.muted').textContent = boot.platform === 'android'
      ? 'Other attachments open in a system app or the share sheet.'
      : 'Other attachments use your device’s export/share sheet.';
    dialog.querySelector('[data-section="advanced"] p.muted').textContent = 'Settings are saved on this device. Image and CSS paths refer to your YHWH workspace.';
    dialog.querySelector('[data-edit-config]').hidden = true;
    dialog.querySelector('[name="plugins"]').closest('label').hidden = true;
    dialog.querySelector('[data-section="advanced"] > small').insertAdjacentHTML('beforebegin',
      row('Stripe Payment Link', 'The public checkout URL for Burnt Offering and Seed funding.', `<input type="url" name="stripe_payment_link" value="${escape(values.stripe_payment_link || '')}" placeholder="https://buy.stripe.com/…">`));
    dialog.querySelector('[data-section="advanced"] > small').textContent = 'Bundled plugins are included automatically.';
  }
  let focusHotkeys;
  let profilesMounted = false, terminalMounted = false;
  const launch = action => { dialog.close(); return action(); };
  const unixHost = !mobile && boot.platform !== 'win32';
  const navigation = dialog.querySelector('.settings-directory');
  const categories = [...navigation.querySelectorAll('[data-category]')];
  const terminalAppearance = boot.terminalAppearance;
  const colors = lsColors(tab.config.lsColors, terminalAppearance?.theme, terminalAppearance?.options?.drawBoldTextInBrightColors);
  for (const item of categories) {
    const color = item.dataset.category === 'advanced' ? colors.file : colors.directory;
    if (color) item.style.color = color;
  }
  const sections = [...dialog.querySelectorAll('[data-section]')];
  for (const section of sections) section.id = `settings-section-${section.dataset.section}`;
  function selectSection(name) {
    for (const section of sections) section.hidden = section.dataset.section !== name;
    for (const item of categories) item.setAttribute('aria-pressed', String(item.dataset.category === name));
    dialog.querySelector('.settings-content > footer').hidden = ['hotkeys', 'profiles', 'terminal', 'questions'].includes(name);
    if (name === 'profiles' && !profilesMounted) {
      profiles.mount(dialog.querySelector('[data-section="profiles"]'));
      profilesMounted = true;
    }
    if (name === 'hotkeys') {
      focusHotkeys ||= mountHotkeys(dialog.querySelector('.hotkeys'), {
        active, call, refresh: refreshKeySettings, commands, escape, notice, openFile, newTab, mobile,
        videoKeys: () => videoShortcuts(active().config), workspaceKeys: historyShortcuts,
      });
      focusHotkeys(recent);
      recent = undefined;
    }
    if (name === 'terminal' && !terminalMounted) {
      mountTerminalSettings(dialog.querySelector('[data-shell-settings]'), {
        request: (...args) => call('shell:settings', ...args), report: error => notice(error.message),
        unavailable: !unixHost && (mobile
          ? 'sh has access to app files and folders you grant. Login shells, chsh, and host startup files require a Unix host.'
          : 'Login shells, chsh, and Unix startup files require a Unix host.'),
        openFile: filename => launch(async () => openFile(filename, await newTab(parent(filename)), { edit: true })),
        openShell: () => launch(() => run('tty')), places: () => launch(() => run('places')),
        openEnvironment: !mobile && bridge.desktopWindow ? () => launch(() => run('env')) : undefined,
        livePath: () => call('shell:prefix', tab.id, 'layout').then(state => state.path),
      });
      terminalMounted = true;
    }
  }
  mountUnixBasics(dialog.querySelector('[data-unix-basics]'), {
    practice: source => launch(() => mobile ? window.YHWH.initial.practice(source) : window.YHWH.workspaceShellInput?.(source)),
    runTerminal: unixHost ? source => launch(() => window.YHWH.initial.runShell(source)) : undefined,
    terminalSettings: () => selectSection('terminal'), report: error => notice(error.message),
  });
  for (const button of dialog.querySelectorAll('[data-section="initial"] [data-command]')) {
    button.onclick = () => dialog.close();
  }
  for (const button of categories) button.onclick = () => selectSection(button.dataset.category);
  navigation.onkeydown = event => {
    const index = categories.indexOf(event.target);
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
    if (index < 0 || (!step && !['Home', 'End'].includes(event.key))) return;
    const last = categories.length - 1;
    const next = step ? Math.max(0, Math.min(last, index + step)) : event.key === 'Home' ? 0 : last;
    event.preventDefault();
    categories[next].focus();
  };
  selectSection(category);
  const questions = dialog.querySelector('[data-yhwh-questions]');
  if (questions) {
    const item = dialog.querySelector('[data-category="questions"]');
    void call('shell:prefix', tab.id, 'image-warning').then(prefix => {
      if (!questions.isConnected) return;
      if (prefix === null) {
        questions.textContent = 'No questions right now.';
        return;
      }
      item.textContent = questionsTitle + ' ⚠️';
      questions.innerHTML = `<p>The <code>PREFIX</code> environment variable tells me the main directory where I should look for stuff on your system. You have that variable set to <code>${escape(JSON.stringify(prefix))}</code> but it isn’t a directory. Can I set <code>PREFIX</code> to something else? I’d suggest <code>~/.global</code> unless you have a different opinion on the matter.</p>
        <div class="menu-list"><button type="button" data-prefix-default>Set it to ~/.global</button><button type="button" data-prefix-other>Set it to somewhere else</button><button type="button" data-prefix-leave>Do nothing</button></div>`;
      async function repair(request) {
        await call('shell:prefix', tab.id, 'repair-image-prefix', request);
        if (tab.file?.resolveImage) loadDocumentImages(tab.document, tab.file);
        if (tabs.includes(tab)) settings('questions');
      }
      questions.querySelector('[data-prefix-default]').onclick = () => repair({ default: true }).catch(error => notice(error.message));
      questions.querySelector('[data-prefix-other]').onclick = async () => {
        await new Promise(resolve => {
          dialog.addEventListener('close', resolve, { once: true });
          dialog.close();
        });
        const source = await promptText('Set PREFIX', 'Directory path');
        if (!tabs.includes(tab)) return;
        try {
          if (source) {
            const literal = /^~(?:\/|$)/.test(source) ? boot.home + source.slice(1) : join(tab.cwd, source);
            await repair({ path: await enteredPath(source, tab, literal) });
          } else settings('questions');
        } catch (error) { settings('questions'); notice(error.message); }
      };
      questions.querySelector('[data-prefix-leave]').onclick = () => dialog.close();
    }).catch(error => {
      if (questions.isConnected) questions.textContent = error.message;
    });
  }
  dialog.querySelector('[data-edit-config]').onclick = async () => { dialog.close(); const filename = await call('config:open'); await openFile(filename); };
  dialog.querySelector('[data-reload-config]').onclick = async () => { pluginKey = ''; await call('config:reload'); await refresh(); for (const item of tabs) scheduleAutosave(item); dialog.close(); notice(ui("configuration-reloaded-")); };
  const form = dialog.querySelector('form');
  const sizes = [...form.querySelectorAll('.size-control input')];
  const sizeProperties = { ui_font_size: '--ui-size', font_size: '--editor-size',
    sidebar_width: '--sidebar-width', terminal_height: '--terminal-height' };
  function previewSize(control) {
    const property = sizeProperties[control.name];
    if (property) document.documentElement.style.setProperty(property, `${control.value}px`);
    if (control.name === 'terminal_font_size') {
      const session = paneSession(tab);
      if (session?.terminal) session.terminal.options.fontSize = Number(control.value);
    }
    requestAnimationFrame(fitTerminal);
  }
  for (const control of sizes) {
    control.oninput = () => {
      control.nextElementSibling.textContent = `${control.value} px`;
      previewSize(control);
    };
    control.parentElement.querySelector('button').onclick = () => {
      control.value = defaults[control.name];
      control.oninput();
    };
  }
  dialog.addEventListener('close', () => { if (active()) applyConfig(active().config); }, { once: true });
  const initialFields = new FormData(form);
  form.onsubmit = async event => {
    event.preventDefault();
    if (dialog.querySelector('.settings-content > footer').hidden) return;
    try {
      const fields = new FormData(form);
      const edits = new Set([...initialFields.keys(), ...fields.keys()].filter(key => initialFields.get(key) !== fields.get(key)));
      const data = Object.fromEntries(fields), scope = data._scope; delete data._scope;
      if ('background_color' in data) {
        const color = data.background_color.trim();
        if (color === (values.background_color || '').trim()) delete data.background_color;
        else if (color && !backgroundColorPattern.test(color)) throw new Error('Enter a hex background color such as #1b1b20 or leave it blank.');
        else data.background_color = color;
      }
      if (data.stripe_payment_link && !stripePaymentLinkPattern.test(data.stripe_payment_link)) throw new Error('Enter a Stripe Payment Link beginning with https://buy.stripe.com/.');
      if (edits.has('merch_cups_url') && data.merch_cups_url && !publicStoreUrl(data.merch_cups_url)) throw new Error('Enter a public HTTPS URL for YHWH cups.');
      let startDirectory = data.default_directory.trim();
      delete data.default_directory;
      if (startDirectory !== (boot.defaultDirectory || '') && startDirectory) {
        const destination = startDirectory === '~' ? boot.home : join(boot.home, startDirectory.replace(/^~\//, ''));
        const expanded = await enteredPath(startDirectory, tab, destination);
        const info = await call('path:stat', expanded);
        if (!info.directory) throw new Error('Choose an existing default directory.');
        if (mobile || expanded !== destination) startDirectory = info.path;
      }
      const assignedKeys = new Set();
      for (const [id, { key }] of keyControls) {
        const name = 'key_' + id, value = data[name].trim();
        const combo = value.toLowerCase() === 'off' ? 'off' : value ? canonical(value.replace(/\s+/g, '').replaceAll('+', '/')) : key;
        if (combo !== 'off' && assignedKeys.has(combo)) throw new Error(`Choose a different panel shortcut for ${combo.replaceAll('/', '+')}.`);
        if (combo !== 'off') assignedKeys.add(combo);
        if (combo === (values[name] || key)) delete data[name];
        else data[name] = combo === key ? '' : combo;
      }
      for (const group of Object.values(workspaceSettings)) for (const [key, spec] of Object.entries(group)) {
        const control = event.target.elements[key];
        if (spec.type === 'boolean' && control) data[key] = String(control.checked);
      }
      if (event.target.elements.spatial_effects) { data.spatial_effects = String(event.target.elements.spatial_effects.checked); data.motion = event.target.elements.spatial_effects.checked ? '1' : '0'; }
      const selectedEnergy = Number(data.energy);
      const changedEnergy = edits.has('energy') && !inSamuelMode(tab) && selectedEnergy !== defaultEnergy(tab.config);
      if (changedEnergy) {
        if (!Number.isInteger(selectedEnergy) || selectedEnergy < 0 || selectedEnergy > freeMaximum)
          throw new Error(`The /root value must be between 0 and ${freeMaximum}.`);
        data.mode = levelAt(selectedEnergy).id;
      } else delete data.energy;
      if (data.plugins) { const parsed = JSON.parse(data.plugins); if (!Array.isArray(parsed)) throw new Error(ui("plugins-must-be-a-json-array-")); }
      if (data.layout) JSON.parse(data.layout);

      for (const [key, min, max] of [['ui_font_size',14,24], ['font_size',12,36], ['terminal_font_size',12,28], ['panel_resize_pixels',1,500], ['sidebar_width',180,680], ['terminal_height',100,640]]) if (key in data && (!Number.isFinite(Number(data[key])) || Number(data[key]) < min || Number(data[key]) > max)) throw new Error(`${key} must be between ${min} and ${max}.`);
      if (boot.terminalAppearance?.fontSize && !tab.config.origins.terminal_font_size && data.terminal_font_size === values.terminal_font_size) delete data.terminal_font_size;
      temporaryEnergy = undefined;
      if (startDirectory !== (boot.defaultDirectory || '')) {
        if (scope === '/') data.default_directory = startDirectory;
        else await call('settings:save', { default_directory: startDirectory }, '/');
      }
      if (changedEnergy) edits.add('mode');
      if (edits.has('spatial_effects')) edits.add('motion');
      const patch = Object.fromEntries(Object.entries(data).filter(([key]) => edits.has(key)));
      if (Object.keys(patch).length) await call('settings:save', patch, scope);
      if (patch.show_media === 'false') songPlayer.stop().catch(error => notice(error.message));
      if (patch.sidebar_width || patch.terminal_height) {
        for (const item of tabs) for (const key of ['sidebar_width', 'terminal_height']) {
          if (patch[key]) delete item.panelSizes[key];
        }
      }
      if (changedEnergy && edition.selected) saveEdition({ ...edition, selected: undefined });
      boot.defaultDirectory = startDirectory;
      syncPresence();
      if (data.inbox === 'false' && presence.mailUse) delete presence.mailUse.pending;
      presence.enabled = data.narrative === 'true'; savePresence(); await Promise.all(tabs.map(tab => refresh(tab))); for (const item of tabs) scheduleAutosave(item); dialog.close();
    } catch (error) { notice(error.message); }
  };
}
function languageMenu() {
  languagePicker.open();
}

async function changeDocumentLanguage(tab, selection, detected) {
  const { file, editor } = tab;
  const request = file.languageRequest = Symbol();
  const stillCurrent = () => tab.file === file && tab.editor === editor && file.languageRequest === request;
  if (!detected && selection === 'auto') {
    const updated = await call('file:read', file.path).catch(() => null);
    if (!stillCurrent()) return;
    if (updated?.kind === 'text') {
      detected = updated.language;
      file.mime = updated.mime;
    }
  }
  detected ||= file.detectedLanguage;
  const name = selection === 'auto' ? detected : selection;
  const changesLanguage = file.language !== name;
  const support = changesLanguage ? await loadEditorLanguage(name) : null;
  if (!stillCurrent()) return;
  file.languageSelection = selection;
  file.detectedLanguage = detected;
  if (!changesLanguage) {
    if (tab === active()) updateEditorStatus(tab);
    return;
  }
  const mode = name === 'markdown' ? tab.markdownEditMode : 'source';
  file.language = name;
  tab.document.dataset.language = name;
  applyDocumentStyle(tab.document, name === 'markdown' ? editor.state.doc.toString() : '');
  setLanguage(editor, file, mode, followLink, support);
  changeMarkdownMode(tab, mode, false);
}

function languageWhy() {
  const tab = active(), file = tab?.file;
  if (!tab?.editor || file.languageSelection === 'auto') return;
  const { language, detectedLanguage, mime } = file;
  const extension = fileExtension(file.name);
  const dialog = modal(ui('why-this-language'), ui('language-feedback-form', escape(languageLabel(language)),
    escape(languageLabel(detectedLanguage)), escape(mime), extension
      ? ui('language-rule-extension-options', escape(extension)) : ''));
  const form = dialog.querySelector('form'), { explanation, remember } = form.elements;
  explanation.value = file.languageReasons.get(language) || '';
  form.querySelector('[data-cancel]').onclick = () => dialog.close();
  explanation.focus();
  explanation.onkeydown = event => {
    if ((event.ctrlKey || event.metaKey) && ['Enter', 's'].includes(event.key)) {
      event.preventDefault();
      form.requestSubmit();
    }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const saveButton = form.querySelector('[type="submit"]');
    const errorMessage = form.querySelector('[role="alert"]');
    if (saveButton.disabled) return;
    const reason = explanation.value, scope = remember.value;
    if (!reason.trim() && scope === 'no') { errorMessage.textContent = ui('language-explanation-needed'); return; }
    saveButton.disabled = true;
    errorMessage.textContent = '';
    try {
      if (reason.trim() && file.languageReasons.get(language) !== reason) {
        await call('editor:language-feedback', { filename: file.path, mime, detected: detectedLanguage, selected: language, explanation: reason });
        file.languageReasons.set(language, reason);
      }
      if (scope !== 'no') await call('editor:language-rule', file.path, language, scope);
      if (form.isConnected) dialog.close();
      notice(ui('language-feedback-saved'));
    } catch (error) {
      errorMessage.textContent = error.message;
    } finally { saveButton.disabled = false; }
  };
}
async function viewMode() {
  const tab = active(); if (!tab?.editor || tab.focusView !== 'document') return;
  if (tab.file.language === 'markdown') {
    if (tab.file.mode === 'reading') return changeMarkdownMode(tab, tab.markdownEditMode);
    return readingView();
  }
  if (!['json', 'html'].includes(tab.file.language)) return;
  const text = await formatText(tab.editor.state.doc.toString(), tab.file.language);
  tab.editor.dispatch({ changes: { from: 0, to: tab.editor.state.doc.length, insert: text } });
  focusCurrent(tab);
}
function toggleMarkdownSource() {
  const tab = active(); if (tab?.file?.language !== 'markdown' || !tab.editor || tab.focusView !== 'document') return;
  const mode = tab.file.mode === 'source' ? 'live' : 'source';
  changeMarkdownMode(tab, mode);
}
function renderReading(tab, reading) {
  const dictionary = tab.file.dictionary && renderDictionary(tab.editor.state.doc.toString());
  if (dictionary) reading.innerHTML = dictionary;
  else renderReadingMarkdown(reading, tab.editor, tab.file);
  highlightMarkdownBlocks(reading);
}
function changeMarkdownMode(tab, mode, reconfigure = true) {
  const editor = tab.document.querySelector('.editor-host');
  const reading = tab.document.querySelector('.reading-view');
  const leavingReading = !reading.hidden;
  if (mode === 'reading') {
    const ratio = tab.editor.scrollDOM.scrollTop / Math.max(1, tab.editor.scrollDOM.scrollHeight - tab.editor.scrollDOM.clientHeight);
    renderReading(tab, reading);
    reading.tabIndex = 0; reading.setAttribute('aria-label', 'Reading view');
    reading.hidden = false;
    reading.scrollTop = ratio * (reading.scrollHeight - reading.clientHeight);
  } else {
    tab.markdownEditMode = tab.file.language === 'markdown' ? mode : tab.markdownEditMode;
    if (reconfigure) setEditorMode(tab.editor, tab.file, mode, followLink);
    reading.hidden = true;
  }
  editor.hidden = mode === 'reading';
  tab.document.dataset.mode = tab.file.mode = mode;
  update(); emit('view', tab);
  if (active() === tab) {
    if (leavingReading && mode !== 'reading') tab.editor.requestMeasure();
    focusCurrent(tab);
  }
}
function readingView() {
  const tab = active(); if (!tab?.editor || tab.file.language !== 'markdown' || tab.file.mode === 'reading') return;
  tab.focusView = 'document';
  changeMarkdownMode(tab, 'reading');
}
function chooseViewMode() {
  const tab = active();
  if (!tab?.editor || tab.file.language !== 'markdown') return viewMode();
  const dialog = modal('Markdown view', '<div class="menu-list"><button data-mode="live">Live Preview</button><button data-mode="source">Source</button><button data-mode="reading">Reading</button></div>');
  for (const button of dialog.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === tab.file.mode));
    button.onclick = () => { dialog.close(); changeMarkdownMode(tab, button.dataset.mode); };
  }
}
function showDirectoryMenu(title, items, point, menu = $('#directory-menu')) {
  if (boot.interface === 'mobile' || !menu.showPopover || !point) {
    const dialog = modal(title, ui('template-5', items.map(([label, , checked], i) =>
      `<button data-menu="${i}"${checked === undefined ? '' : ` aria-pressed="${checked}"`}>${escape(label)}</button>`).join('')));
    for (const button of dialog.querySelectorAll('[data-menu]')) button.onclick = () => {
      dialog.addEventListener('close', () => invoke(Number(button.dataset.menu)), { once: true });
      dialog.close();
    };
    return dialog;
  }
  if (menu.matches(':popover-open')) menu.hidePopover();
  menu.setAttribute('aria-label', title);
  menu.innerHTML = items.map(([label, , checked], i) => {
    const role = checked === undefined ? 'role="menuitem"' : `role="menuitemcheckbox" aria-checked="${checked}"`;
    return `<button type="button" ${role} data-menu="${i}" tabindex="-1">${escape(label)}</button>`;
  }).join('');
  const buttons = [...menu.querySelectorAll('button')];
  for (const [index, button] of buttons.entries()) button.onclick = () => { menu.hidePopover(); invoke(index); };
  menu.onkeydown = event => {
    const directions = { ArrowDown: 1, ArrowUp: -1 };
    const step = directions[event.key], current = buttons.indexOf(document.activeElement);
    const page = pageDirection(event);
    if (page) {
      event.preventDefault(); event.stopPropagation();
      buttons[pageItem(buttons, current, page, menu.clientHeight)]?.focus();
      return;
    }
    if (!step && !['Home', 'End'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    buttons[step ? (current + step + buttons.length) % buttons.length : event.key === 'Home' ? 0 : buttons.length - 1].focus();
  };
  menu.showPopover();
  const { x, y } = point;
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8))}px`;
  buttons[0].focus({ preventScroll: true });
  return menu;

  function invoke(index) { Promise.resolve().then(items[index][1]).catch(error => notice(error.message)); }
}
function varDirectory() {
  const menu = $('#var-menu'), trigger = $('#var-button');
  if (menu.showPopover && menu.matches(':popover-open')) { menu.hidePopover(); return; }
  const { left: x, bottom } = trigger.getBoundingClientRect();
  const { values } = active().config;
  const items = [
    ...(values.show_mail === 'false' ? [] : [['/var/mail', inbox]]),
    ['/var/cache', seedFunding],
    ['/var/lib', () => call('external', 'https://thedynamiclinker.com/')],
    ['/var/run', onTheLamb],
    ...(values.show_merch === 'false' ? [] : [['/var/cups', merchCups]]),
  ];
  menu.onbeforetoggle = event => trigger.setAttribute('aria-expanded', String(event.newState === 'open'));
  const contents = showDirectoryMenu('/var', items, { x, y: bottom + 4 }, menu);
  contents.querySelector('[data-menu="0"]').dataset.mailCommand = 'inbox';
}
async function fileMenu(filename = active()?.file?.path, { folder = false, point } = {}) {
  if (!filename) return;
  const tab = active();
  const mobile = boot.interface === 'mobile';
  const hasPreview = !folder && !mobile && await mediaPreviewAvailable(filename);
  if (tab !== active()) return;
  const items = [
    ...(folder ? [['Open', () => navigateFiles(filename, tab)], ['Add name here', () => names.add({ directory: filename })], ['Set as @', () => setAnchor(tab, filename)]] : []),
    [ui("open-in-a-new-app-tab"), () => openRequest({ path: filename })],
    ...(hasPreview ? [['Preview in YHWH', () => openFile(filename, tab, { keepDirectory: true, previewMedia: true })]] : []),
    [ui("rename-"), () => renameFile(filename)],
    ['Move to folder…', () => moveFile(filename)],
    [ui("copy"), () => { clipboardFiles = { paths: [filename], cut: false }; }],
    [ui("cut"), () => { clipboardFiles = { paths: [filename], cut: true }; }],
    ['Copy Full Path', () => call('clipboard:path', filename)],
    ['Copy Relative Path', () => call('clipboard:path', filename, tab.worldRoot || tab.cwd)],
    ...(mobile
      ? folder ? [] : [
        ...(boot.platform === 'android' ? [['Open in another app', () => call('file:external', filename)]] : []),
        ['Export or share…', () => call('file:external', filename, { shareOnly: true })],
      ]
      : [[ui("open-in-desktop-application"), () => call('file:external', filename)],
        [ui("show-in-desktop-file-manager"), () => call('file:reveal', filename)]]),
    ...(!folder ? [[ui('reading-view-markdown-'), readingView],
      [ui('overwrite-file-with-editor-contents-'), async () => { if (await choose(ui('overwrite-file'), ui('replace-the-on-disk-contents-with-this-editor-s-'), [ui('overwrite'), ui('cancel')]) === 0) await save(tab, true); }]] : []),
    [ui("move-to-trash-"), () => trashFiles([filename])],
  ];
  if (folder) {
    const actions = await call('folder-menu:list').catch(error => { notice(error.message); return []; });
    if (tab !== active()) return;
    for (const { name, label } of actions) items.push([label, async () => {
      const { stdout, stderr, code } = await call('folder-menu:run', tab.id, name, filename);
      if (stdout || stderr || code) modal(label, `<pre class="key-output">${escape(stdout || '')}${escape(stderr || '')}${code ? `\nExit ${code}` : ''}</pre>`);
    }]);
  }
  showDirectoryMenu(basename(filename), items, point);
}
async function mediaPreviewAvailable(filename) {
  const info = await call('file:info', filename).catch(() => null);
  return info?.viewer === 'pdf' || mediaViewer(info?.viewer);
}
function palette() {
  const dialog = modal(ui("commands"), ui("template-6"));
  const search = dialog.querySelector('#palette-search'), results = dialog.querySelector('#palette-results');
  const shortcuts = workspaceShortcuts(active().config);
  const render = () => {
    const query = shortcutQuery(search.value);
    const exact = [], partial = [];
    for (const item of commands.values()) {
      if (item.inPalette === false) continue;
      const keys = shortcuts.get(item.id) || [];
      const labels = keys.map(keyLabel);
      if (keys.includes(query) || labels.some(label => label.toLowerCase() === query)) exact.push(item);
      else if (matchesShortcut(query, item.name, item.id, actionImplementation(item), ...keys, ...labels)) partial.push(item);
    }
    const found = [...exact, ...partial].sort((a, b) => Number(b.id === query) - Number(a.id === query));
    results.innerHTML = found.map(item => ui("template-7", escape(item.id), escape(item.name),
      (shortcuts.get(item.id) || []).map(key => `<kbd>${escape(keyLabel(key))}</kbd>`).join(' '))).join('');
    for (const button of results.children) {
      addActionDetails(button, commands.get(button.dataset.paletteCommand));
      button.onclick = () => { dialog.close(); run(button.dataset.paletteCommand); };
    }
    const empty = dialog.querySelector('#palette-empty');
    if (empty) empty.hidden = found.length !== 0;
  };
  search.oninput = render;
  search.addEventListener('keydown', event => {
    const topic = /^man\s+(\S.*)$/.exec(search.value.trim())?.[1];
    if (event.key !== 'Enter' || !topic || !bridge.desktopWindow) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    dialog.close();
    run('man', topic);
  });
  results.addEventListener('keydown', event => nameActionFromPalette(event, dialog, window.YHWH?.nameWorkspaceAction));
  menuKeys(search, results, navigationKey);
  render(); search.focus();
}
function openHotkeys() { settings('hotkeys'); }
function recentShortcuts() {
  showRecentShortcuts({ modal, escape, history: shortcutHistory, edit: entry => settings('hotkeys', entry), navigationKey });
}
function slashCommands({ fromPrompt = false, composer } = {}) {
  const tab = active();
  const forward = composer ? text => {
    if (tab !== active() || !visible(composer)) return;
    composer.value = text;
    composer.dispatchEvent(new Event('input', { bubbles: true }));
    composer.focus();
  } : undefined;
  showSlashCommands({
    modal, forward, fromPrompt, navigationKey,
    name: () => names.add({ type: 'skill', directory: tab.cwd }),
    place: () => names.add({ kind: 'place', type: 'none', directory: tab.cwd }),
  });
}
function offerings() {
  modal(words.offeringsTitle, ui("burnt-offering-support-the-work-piece-offering-s", editButton('offeringsTitle'), word('offeringsBody')));
}
function burnt() {
  const mobile = boot.interface === 'mobile';
  const destination = mobile ? 'paste it into Stripe Payment Link in Settings → rc' : "put <code>stripe_payment_link='https://buy.stripe.com/…'</code> in your user rc";
  const edit = mobile ? '' : '<button data-command="edit-config">Open user rc</button>';
  modal(words.burntTitle, ui("1-create-the-ld-stripe-account-use-the-business-", editButton('burntTitle'), word('burntBody'),
    active().config.values.stripe_payment_link ? '<button class="primary" data-command="pay">Open configured payment page ↗</button>' : '', destination, edit));
}
function piece() {
  modal(words.pieceTitle, ui("recipient-yhwh-thedynamiclinker-com-no-file-is-u", editButton('pieceTitle'), word('pieceBody')));
}
function about() {
  const level = currentLevel();
  const notes = (level.about || []).map(line => `<p class="muted">${escape(line)}</p>`).join('');
  const pitch = ['genesis', 'exodus'].includes(level.id) ? '<p><button type="button" data-ld-lm>LD / LM</button></p>' : '';
  const copy = `<div class="about-copy">${word('aboutBody')}${notes}${pitch}</div>`;
  const dialog = modal(words.aboutTitle, ui("-about-us-genesis-by-the-nameless-", editButton('aboutTitle'), copy + (active().config.values.show_merch === 'false' ? '' : merch.links())));
  if (pitch) dialog.querySelector('[data-ld-lm]').onclick = () => showLdLm(level);
}
function showLdLm(level) {
  const demo = 'yhwh ld request.md context.md > plan\ncat plan\nyhwh lm plan';
  const letter = emailLetters.find(item => item.id === 'genesis-ld-lm');
  const platform = boot.interface === 'mobile' ? 'Run these commands on a Unix host with YHWH and Lord installed.' : 'Run from your shell with Lord installed.';
  const key = level.id === 'exodus' ? 'ldlmExodusPitch' : 'ldlmGenesisPitch';
  const inscription = attachmentsFor(letter).at(-1);
  const dialog = modal('LD / LM', `${word(key, 'p', level)}<p>LD links a request and its context into an English script. LM runs it through Lord with the shell user’s permissions.</p><p>${escape(platform)}</p><pre><code>${escape(demo)}</code></pre><button type="button" data-copy-demo>Copy commands</button>${mailAttachmentFigures([inscription])}`);
  dialog.querySelector('[data-copy-demo]').onclick = async () => {
    try { await call('clipboard:text', demo); notice('Commands copied.'); }
    catch (error) { notice(error.message); }
  };
}
function aboutUs() {
  modal('About Us', `<div class="publisher-signature"><span class="ld-mark" aria-hidden="true"></span><strong>The Dynamic Linker</strong></div><div class="menu-list"><button data-command="our-team">Our Team <span>Meet the people</span></button><button data-command="roadmap">Roadmap <span>A few very large promises</span></button>${publisherWebsiteButtons}</div>`);
}
function ourTeam() {
  modal('About Us › Our Team', `${word('teamBody')}<button data-command="about-us">← About Us</button>`);
}
function roadmap() {
  modal('About Us › Roadmap', `<p>Here at LD, we believe that</p><div class="seed-proclamation">${word('roadmapBody')}</div><button data-command="seed-funding">Seed funding</button><button data-command="about-us">← About Us</button>`);
}
function seedFunding() {
  const payment = active().config.values.stripe_payment_link;
  const carlin = 'https://www.youtube.com/watch?v=_BFIRgn9OLI&t=77s';
  modal(words.seedTitle, `${word('seedBody')}<blockquote class="character-copy">${escape(words.seedQuote)}</blockquote><small><span class="character-copy">${escape(words.seedAttribution)}</span> ${editButton('seedQuote')} ${editButton('seedAttribution')}</small><p><a href="${escape(carlin)}">Watch the George Carlin clip on YouTube</a></p><div class="dialog-actions">${payment ? '<button class="primary" data-command="pay">Give YHWH money ↗</button>' : `<p class="muted">${escape(address('Donation checkout is not connected yet, Abe.', 1))}</p>`}</div>`);
}
function merchCups() {
  if (active().config.values.show_merch === 'false') return;
  const url = publicStoreUrl(active().config.values.merch_cups_url);
  if (url) return call('external', url);
  const dialog = modal('YHWH Merch!', `${merch.links()}<p><button type="button" data-cups-link>Set cups listing URL</button></p>`);
  dialog.querySelector('[data-cups-link]').onclick = () => settings('presence');
}
async function onTheLamb() {
  if (boot.interface === 'mobile') {
    const scenes = [...lambScreenplay.matchAll(/^## ([^\n]+)\n+<video [^>]*src="(https:\/\/fukkot\.com\/[^"\s]+)"/gm)];
    modal('On the Lamb', `<div class="menu-list">${scenes.map(([, title, url]) => `<button type="button" data-url="${escape(url)}">${escape(title)}</button>`).join('')}</div>`);
    return;
  }
  const filename = join(boot.root, '../../mnt/sinai/boot/kernel/Documentation/advanced/religion/for/beginners/dudetheyreontome/On the Lamb.md');
  const { path } = await call('path:stat', filename);
  const tab = await newTab(parent(path));
  if (await openFile(path, tab)) changeMarkdownMode(tab, 'reading');
}
function comingSoon() { modal(ui("coming-soon"), ui("support-development", word('upgrades'), word('comingSoon'))); }
function upgradeEdition() {
  if (inSamuelMode()) return modes();
  const upgrade = nextUpgrade(edition.unlocked);
  if (!upgrade) return modes();
  const { title, lines } = upgrade.offer;
  const dialog = modal(title, `<div class="edition-offer">
    <p class="offer-lead">${escape(lines[0])}</p>
    ${lines.slice(1).map(line => `<p>${escape(line)}</p>`).join('')}
    <button class="primary" type="button" data-steal-upgrade>Steal Upgrade</button>
    <p class="muted">${escape(stripe.status)}</p>
    <details class="stripe-setup"><summary>${escape(stripe.title)}</summary>
      <ol>${stripe.steps.map(step => `<li>${escape(step)}</li>`).join('')}</ol>
      ${Object.entries(stripe.links).map(([label, url]) => `<p><a href="${escape(url)}">${escape(label)} ↗</a></p>`).join('')}
    </details>
  </div>`);
  dialog.querySelector('[data-steal-upgrade]').onclick = () => {
    if (inSamuelMode() || nextUpgrade(edition.unlocked) !== upgrade) return;
    try {
      saveEdition({ unlocked: upgrade.energy, selected: upgrade.energy });
      energyRevision++; temporaryEnergy = undefined;
      applyConfig(active().config);
      dialog.close();
      $('#mode-name').focus();
      notice(`${upgrade.edition} unlocked on this device.`);
    } catch (error) { notice(error.message); }
  };
}
function circus() {
  if (currentLevel().id !== 'nietzsche') return;
  $('#dialog[open]')?.close();
  active().expanded = '';
  focusView('document');
  circusUI.open();
}
function modes() {
  if (inSamuelMode()) return modal('Samuel mode', '<p>Dave. I’m in the box.</p><p>Samuel mode is active in this sandboxed session.</p>');
  const current = currentLevel(), upgrade = nextUpgrade(edition.unlocked);
  const canUnsteal = Boolean(unstealUpgrade(edition));
  const choices = unlockedLevels(edition.unlocked).map(level => `<button data-energy="${level.energy}" aria-pressed="${level === current}">${escape(level.label)} ${level.edition ? `<span>${escape(level.edition)}</span>` : ''}</button>`).join('');
  const dialog = modal(ui("yhwh-ness"), `<div class="menu-list edition-menu">${choices}</div>
    <p class="edition-summary muted">${escape([current.welcome, ...(current.lines || [])].filter(Boolean).join(' ') || welcomeHeading)}</p>
    <div class="dialog-actions edition-actions"><button type="button" data-runtime-level>Use runtime default</button><button data-command="circus" ${current.id === 'nietzsche' ? '' : 'hidden'}>${escape(ui('nietzsche-family-circus'))} ↗</button>
      ${upgrade ? `<button data-command="upgrade">${escape(upgrade.offer.title)}</button>` : ''}
      ${canUnsteal ? '<button type="button" data-unsteal-upgrade>Unsteal Upgrade</button>' : ''}</div>`);
  for (const button of dialog.querySelectorAll('[data-energy]')) button.onclick = () => {
    dialog.close(); setEnergy(Number(button.dataset.energy)).catch(error => notice(error.message));
  };
  dialog.querySelector('[data-runtime-level]').onclick = () => {
    dialog.close(); setEnergy('auto').catch(error => notice(error.message));
  };
  if (canUnsteal) dialog.querySelector('[data-unsteal-upgrade]').onclick = () => {
    const previous = unstealUpgrade(edition);
    if (!previous) return;
    const locked = levelAt(edition.unlocked);
    try {
      saveEdition(previous);
      applyConfig(active().config);
      dialog.close();
      $('#mode-name').focus();
      notice(`${locked.edition} locked on this device.`);
    } catch (error) { notice(error.message); }
  };
}
async function setEnergy(value) {
  const automatic = value === 'auto';
  if (inSamuelMode() || (!automatic && (!Number.isInteger(value) || value < 0 || value > edition.unlocked))) return;
  mailActivity.sync();
  if (automatic) value = freeEnergy({ mode: 'auto' }, eternalConfig().mode);
  const level = levelAt(value), revision = ++energyRevision;
  if (level.offer) {
    try { saveEdition({ ...edition, selected: value }); }
    finally { temporaryEnergy = undefined; applyConfig(active().config); }
    return;
  }
  temporaryEnergy = value; applyConfig(active().config);
  if (level.id === 'exodus' && boot.exodusSudo && !exodusAuthorization) void authorizeExodus().catch(error => notice(error.message));
  const saved = energySave.then(async () => {
    await call('settings:save', automatic ? { mode: 'auto' } : { mode: level.id, energy: String(value) });
    if (edition.selected && revision === energyRevision) saveEdition({ ...edition, selected: undefined });
    await Promise.all(tabs.map(tab => refresh(tab)));
  });
  energySave = saved.catch(() => {});
  try { await saved; }
  finally {
    if (revision === energyRevision) { temporaryEnergy = undefined; applyConfig(active().config); }
  }
}
function renderMountButton(level = currentLevel()) {
  const ready = level.energy >= exodusEnergy && exodusAuthorization?.state === 'ready';
  $('#higher-help').textContent = ready ? '/mnt/sinai' : '/mnt';
}
function updateExodusAuthorization({ id, state, message }) {
  const authorization = exodusAuthorization;
  if (!authorization || authorization.id !== id) return;
  if (state === 'pending' || state === 'password') {
    authorization.state = state;
    authorization.prompt?.enable(state === 'password');
  } else if (state === 'ready' || state === 'unavailable' && authorization.state === 'ready') {
    authorization.state = 'ready';
    authorization.prompt?.close();
    authorization.prompt = undefined;
  } else {
    exodusAuthorization = undefined;
    authorization.prompt?.close();
  }
  renderMountButton();
  if (message && (state === 'denied' || state === 'unavailable')) notice(message);
}
function revokeExodusAuthorization() {
  const authorization = exodusAuthorization;
  exodusAuthorization = undefined;
  authorization?.prompt?.close();
  renderMountButton();
  if (authorization?.id) void call('shell:exodus', authorization.id, 'revoke').catch(error => notice(error.message));
}
function closeExodusMeter() {
  const popover = $('#energy-popover');
  if (popover.hidePopover && popover.matches(':popover-open')) popover.hidePopover();
}
async function openExodusTerminal(tab) {
  closeExodusMeter();
  if (tab !== active()) selectStripTab(tab.id);
  await openFullShell();
}
async function authorizeExodus() {
  if (currentLevel().energy < exodusEnergy) return notice('Permission denied');
  if (!boot.exodusSudo) return notice('Exodus authorization requires a local Unix shell and the system sudo.');
  if (exodusAuthorization) {
    if (exodusAuthorization.state !== 'ready') return exodusAuthorization.prompt?.focus();
    const owner = tabs.find(tab => tab.id === exodusAuthorization.id);
    if (owner) return openExodusTerminal(owner);
  }
  if (!window.YHWH?.requestWorkspacePassword) return notice('Exodus authorization requires the workspace shell.');
  closeExodusMeter();
  const request = { state: 'pending' };
  exodusAuthorization = request;
  try {
    const prompt = await window.YHWH.requestWorkspacePassword({
      cancel: () => { if (exodusAuthorization === request) revokeExodusAuthorization(); },
      submit: async password => {
        if (exodusAuthorization !== request || request.state !== 'password') return;
        const result = await call('shell:exodus', request.id, 'password', password);
        if (result.state !== 'pending') updateExodusAuthorization({ id: request.id, ...result });
      },
    });
    if (exodusAuthorization !== request) { prompt.close(); return; }
    request.id = prompt.tab.id;
    request.prompt = prompt;
    await newTerminal(prompt.tab);
    if (exodusAuthorization !== request) return;
    const result = await call('shell:exodus', request.id, 'authenticate');
    if (result.state !== 'pending') updateExodusAuthorization({ id: request.id, ...result });
  } catch (error) {
    if (exodusAuthorization === request) revokeExodusAuthorization();
    throw error;
  }
}
async function mountDirectory() {
  if (currentLevel().energy < exodusEnergy) return notice('Permission denied');
  if (!exodusAuthorization) return authorizeExodus();
  if (exodusAuthorization.state !== 'ready') return authorizeExodus();
  const { id } = exodusAuthorization;
  const status = await call('shell:exodus', id, 'status');
  updateExodusAuthorization({ id, ...status });
  if (status.state === 'ready' && currentLevel().energy >= exodusEnergy && exodusAuthorization?.id === id) higherHelp();
  else if (status.state === 'idle' || !status.message) notice(status.message || 'Permission denied');
}
function higherHelp() {
  if (boot.interface === 'mobile') return run('mobile-guide');
  modal(words.helpTitle, `<div class="higher-choices"><button data-command="be-yhwh">${escape(words.god)}</button><button data-command="be-root">${escape(words.man)}</button></div>`);
}
async function enterWorld(name) {
  const choice = await choose(words.helpTitle, words[name + 'Message'], [words[name + 'Confirm'], ui('cancel')]);
  if (choice !== 0) return;
  const tab = await newTab();
  try {
    await changeWorld(tab, name);
    tab.showFiles = true; update(); progressWalk('world');
  } catch (error) { await closeTab(tab.id); throw error; }
}
async function fanMail() {
  const quotes = await call('world:quotes');
  const edit = boot.interface === 'mobile' ? '' : `<button data-command="edit-fan-mail">${escape(ui('edit-feature-copy'))}</button>`;
  modal(words.fanTitle, word('fanTitle', 'h3') + word('fanIntro') + quotes.map(item => `<blockquote><p>“${escape(item.quote)}”</p><footer>${escape(item.author)} · <a href="${escape(item.url)}">${escape(item.work)}</a></footer></blockquote>`).join('') + edit);
}
function sendMail() {
  const tab = active();
  const form = ui('mail-form', escape(words.mailSubject), escape(words.mailBody), escape(words.mailPrepare), escape(yhwhAddress));
  modal(words.mailTitle, word('mailTitle', 'h3') + word('mailIntro') + form, dialog => {
    dialog.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      const form = event.target, buttons = [...form.querySelectorAll('button')];
      const fields = Object.fromEntries(new FormData(form));
      for (const button of buttons) button.disabled = true;
      try {
        await call('mail', tab.id, 'draft', fields);
      } catch (error) { notice(error.message); }
      finally { for (const button of buttons) button.disabled = false; }
    };
  });
}
async function bookList(name) {
  const library = await call('world:books', name);
  const edit = library.filename ? `<button data-command="edit-${name}">${escape(ui('edit-feature-copy'))}</button>` : '';
  modal(words[name === 'sinai' ? 'booksSinai' : 'booksHoreb'], `<ol>${library.items.map(item => `<li>${item.url ? `<a href="${escape(item.url)}">${escape(item.title)}</a>` : `${escape(item.title)} <small>${escape(words.booksUnavailable)}</small>`}</li>`).join('')}</ol>` + edit);
}
function nshGuide(chapter) {
  const dialog = modal('NSH · YHWH', '<div data-nsh-guide></div>');
  mountGuide(dialog.querySelector('[data-nsh-guide]'), chapter)?.focus();
}

const panels = new Map();
function movePanel(id, area) {
  const element = panels.get(id)?.element || ({ files: $('#navigation-area'), terminal: $('#terminal-panel'), document: $('#document') })[id];
  if (!element) throw new Error(ui("unknown-panel-", id));
  const destination = ({ right: $('#right-panels'), center: $('#center-panels'), bottom: $('#focus-area'), left: $('#workspace') })[area];
  if (!destination || element.contains(destination)) throw new Error(ui("invalid-panel-position-"));
  if (area === 'left') destination.insertBefore(element, $('#focus-area')); else destination.append(element);
  element.dataset.area = area;
  fitTerminal();
  requestAnimationFrame(fitTerminal);
}
function addPanel({ id, title, area = 'right', render }) {
  if (panels.has(id)) throw new Error(ui("panel-already-exists-", id));
  const element = document.createElement('section'); element.className = ui("plugin-panel-workspace-leaf"); element.dataset.panel = id;
  const header = document.createElement('header'); header.textContent = title; element.append(header);
  const content = document.createElement('div'); element.append(content); render?.(content);
  const panel = { element, remove() { element.remove(); panels.delete(id); } }; panels.set(id, panel); movePanel(id, area); draggable(header, id); return panel;
}
function draggable(header, id) {
  header.draggable = true;
  let control = false;
  header.addEventListener('pointerdown', event => { control = !!event.target.closest('button, input, select, a'); });
  header.ondragstart = event => { if (control) { event.preventDefault(); return; } event.stopPropagation(); event.dataTransfer.setData('application/x-yhwh-panel', id); };
}
function disposeFocusView(tab) {
  const view = tab.pluginView;
  if (!view) return;
  tab.pluginView = undefined;
  try { view.cleanup?.(); } catch (error) { console.error(error); }
  view.element.remove();
}
function addFocusView(view) {
  if (focusViews.has(view.id)) throw new Error('Focus view already exists: ' + view.id);
  focusViews.set(view.id, view);
  return () => {
    focusViews.delete(view.id);
    for (const tab of tabs) if (tab.pluginView?.id === view.id) {
      disposeFocusView(tab);
      if (tab.focusView === view.id) tab.focusView = 'document';
    }
    update();
  };
}
function showFocusView(id, options = {}) {
  const tab = active(), view = focusViews.get(id);
  if (!view) throw new Error('Unknown focus view: ' + id);
  disposeFocusView(tab);
  const element = document.createElement('div');
  element.className = 'workspace-focus-view';
  element.tabIndex = -1;
  const close = () => {
    if (active() !== tab || tab.focusView !== id || tab.pluginView?.element !== element) return;
    if (options.back) { disposeFocusView(tab); options.back(); }
    else focusView('document', true);
  };
  tab.pluginView = { id, element, close, back: options.back };
  $('#center-panels').append(element);
  try { tab.pluginView.cleanup = view.mount(element, { ...options, tab: tab.id, close }); }
  catch (error) { disposeFocusView(tab); focusView('document'); throw error; }
  tab.expanded = '';
  focusView(id);
}

function fileToolPath(value, tab) {
  if (value === '~' || value.startsWith('~/')) return join(homeDirectory(tab), `.${value.slice(1)}`);
  if (value === '@' || value.startsWith('@/')) return join(tab.anchor, `.${value.slice(1)}`);
  const root = tab.worldRoot || tab.systemRoot;
  if (value.startsWith('/') && root !== '/' && !withinPath(value, root)) return join(root, `.${value}`);
  return join(tab.cwd, value);
}

async function enteredPath(value, tab, literal) {
  if (boot.interface === 'mobile' || !/[$`'"*?\[\\]|^~[^\/]/.test(value)) return literal;
  const exists = await call('path:stat', literal).then(() => true, () => false);
  return exists ? literal : call('shell:path', tab.id, value);
}

async function openFileTool(id) {
  const tab = active();
  if (!splitMode(tab)) await setMode('ls', tab);
  if (tab !== active()) return;
  if (tab.focusView === id && tab.pluginView?.id === id) return tab.pluginView.close();
  const mobile = boot.interface === 'mobile';
  const previous = ['inbox', 'margins', 'chat'].includes(tab.focusView) ? tab.focusView : 'document';
  if (mobile && matchMedia('(max-width: 799px)').matches) tab.showFiles = false;
  if (tab.pluginView?.id === id) {
    tab.expanded = '';
    focusView(id);
    return;
  }
  showFocusView(id, { back: () => focusView(previous, true) });
  // Touch users can read the controls before the software keyboard opens.
  if (!mobile) tab.pluginView.element.querySelector('[name="pattern"]')?.focus();
}

for (const id of ['grep', 'sed']) addFocusView({ id, title: id, mount(host, { close }) {
  const tab = active();
  host.classList.add('file-tool');
  host.setAttribute('aria-label', id === 'grep' ? 'grep search' : 'sed rename');
  host.innerHTML = `<div class="file-tool-sheet"><header class="file-tool-header">
    <h2>${id}</h2><button type="button" data-select-files>Select in Files</button>
    <button type="button" data-close-file-tool aria-label="Close ${id}">×</button>
  </header><div class="file-tool-content"></div></div>`;
  host.querySelector('[data-select-files]').onclick = () => {
    if (boot.interface === 'mobile') setFileSelectionMode(true);
    focusWorkspacePane('files').catch(error => notice(error.message));
  };
  host.querySelector('[data-close-file-tool]').onclick = close;
  host.onkeydown = event => { if (event.key === 'Escape') { event.preventDefault(); close(); } };
  const panel = host.querySelector('.file-tool-content');
  if (id === 'sed') {
    const sed = showSed({ panel, paths: selectedPaths(tab), basename, parent, join, within: withinPath, platform: boot.platform, notice,
      displayPath: filename => pathSpelling(filename, tab),
      list: directory => call('directory:list', tab.id, directory, { hidden: true }),
      move: items => moveItems(items, { rename: true, tab }) });
    tab.fileToolSelection = () => sed.updatePaths(selectedPaths(tab));
    return () => { delete tab.fileToolSelection; sed.dispose(); };
  }
  const grep = showGrep({ panel, notice,
    search: request => call('grep:search', request), cancel: id => call('grep:cancel', id),
    scope: () => ({ tabId: tab.id, cwd: tab.cwd, paths: selectedPaths(tab) }),
    displayPath: filename => pathSpelling(filename, tab),
    resolvePath: value => enteredPath(value, tab, fileToolPath(value, tab)),
    async open(match) {
      if (match.directory) {
        await navigateFiles(match.path, tab);
        if (active() !== tab || tab.pluginView?.element !== host || tab.focusView !== 'grep') return;
        close();
        return focusWorkspacePane('files');
      }
      if (!await openFile(match.path, tab, { keepDirectory: true, edit: Boolean(match.line) })) return;
      if (active() !== tab || tab.file?.path !== match.path || tab.focusView !== 'document') return;
      if (!match.line || !tab.editor) return;
      if (tab.file.mode === 'reading') changeMarkdownMode(tab, 'source');
      const line = tab.editor.state.doc.line(Math.min(match.line, tab.editor.state.doc.lines));
      tab.editor.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
    } });
  tab.fileToolSelection = grep.updateScope;
  return () => { delete tab.fileToolSelection; grep.dispose(); };
} });

function songViewHeader(host, title, close) {
  host.innerHTML = `<header class="song-picker-header"><button type="button">← Back</button><h2>${escape(title)}</h2></header>`;
  host.querySelector('button').onclick = close;
  host.onkeydown = event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    close();
  };
}
function showSongPicker(back) {
  showFocusView('yhwh-songs', { back });
  active().pluginView.element.querySelector('[data-song-start]')?.focus();
}
function toggleSongPicker() {
  const tab = active();
  if (tab.config.values.show_media === 'false') return;
  if (tab.focusView === 'yhwh-songs') return tab.pluginView.close();
  const previous = tab.focusView === 'inbox' ? 'inbox' : 'document';
  showSongPicker(() => {
    focusView(previous);
    if (previous === 'document') $('#mode-song-list').focus();
  });
}
function openSongVideo(track) {
  const tab = active(), previous = tab.focusView;
  if (previous === 'yhwh-song-video') return;
  const pickerBack = tab.pluginView?.back;
  songPlayer.pause().catch(error => notice(error.message));
  showFocusView('yhwh-song-video', { track, back: () => {
    if (previous === 'yhwh-songs') showSongPicker(pickerBack);
    else focusView(previous === 'inbox' ? 'inbox' : 'document');
  } });
}
addFocusView({ id: 'yhwh-songs', title: 'YHWH songs', mount(host, { close }) {
  host.classList.add('song-picker-view');
  songViewHeader(host, 'YHWH songs', close);
  const first = mountSongPicker(host, songCatalog(currentLevel().id), track => {
    if (track.external) call('external', track.song).catch(error => notice(error.message));
    else if (track.asset) openSongVideo(track);
    else songPlayer.select(track.id).catch(error => notice(error.message));
  }, { current: songPlayer.track()?.id });
  first?.setAttribute('data-song-start', '');
} });
addFocusView({ id: 'yhwh-song-video', title: 'YHWH song video', mount(host, { track, close }) {
  host.classList.add('song-video-view');
  songViewHeader(host, track.label, close);
  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.setAttribute('aria-label', track.label);
  video.onerror = () => notice(`Could not play ${track.label}.`);
  host.append(video);
  call('song:video', track.id).then(url => {
    if (!host.isConnected) return;
    video.src = url;
    if (!host.hidden) video.play().catch(error => {
      if (!['AbortError', 'NotAllowedError'].includes(error.name) && host.isConnected) notice(`Could not play ${track.label}.`);
    });
  }).catch(error => { if (host.isConnected) notice(error.message); });
  return () => { video.pause(); video.removeAttribute('src'); video.load(); };
} });
function pluginAPI() {
  return { words, notice, editWords, addCommand, addPanel, movePanel, addFocusView, showFocusView, openFile, navigate, showFilesAt, addName: options => names.add(options), address, currentLevel, getFocus: () => ({ id: active().id, cwd: active().cwd, file: active().file?.path }), getEditor: () => active()?.editor,
    interface: boot.interface, workspaceCommandStreams: boot.workspaceCommandStreams, workspaceCommandDirectory: boot.workspaceCommandDirectory, pageItem,
    mountWorkspaceCommandScreen: boot.workspaceCommandScreen ? mountWorkspaceCommandScreen : null,
    openFullShell: boot.interface === 'mobile' ? undefined : openFullShell,
    workspaceClearMode, clearWorkspaceView, ensureTerminal: newTerminal,
    createCitation: verseUI.createCitation, showVerse: verseUI.browse,
    on(name, callback) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(callback); return () => listeners.get(name).delete(callback); },
    injectCSS(css) { const style = document.createElement('style'); style.textContent = css; document.head.append(style); return () => style.remove(); },
    files: { list: (tab, directory) => call('directory:list', tab, directory), read: filename => call('file:read', filename), save: (filename, content, modified) => call('file:save', filename, content, modified) },
  };
}
async function reloadPlugins(config, checkSource = false) {
  const key = `${config.values.plugins || ''}|${config.origins.plugins || ''}|${config.values.layout || ''}`;
  if (checkSource ? pluginLoading || key !== pluginKey : key === pluginKey) return;
  pluginKey = key;
  const generation = ++pluginGeneration;
  pluginLoading = generation;
  try {
    const modules = await call('plugins', config.values.plugins, config.origins);
    if (generation !== pluginGeneration) return;
    const source = JSON.stringify(modules);
    if (checkSource && source === pluginSource) return;
    pluginSource = source;
    for (const cleanup of pluginCleanup.splice(0)) { try { cleanup(); } catch (error) { console.error(error); } }
    for (const module of modules) {
      if (module.error) { notice(module.error); continue; }
      const url = URL.createObjectURL(new Blob([module.source], { type: 'text/javascript' }));
      try {
        const plugin = await import(url);
        if (generation !== pluginGeneration) return;
        const cleanup = await plugin.default(pluginAPI());
        if (generation !== pluginGeneration) { cleanup?.(); return; }
        if (typeof cleanup === 'function') pluginCleanup.push(cleanup);
      } catch (error) { notice(ui("plugin-", basename(module.directory), error.message)); }
      finally { URL.revokeObjectURL(url); }
    }
    try { for (const [id, area] of Object.entries(JSON.parse(config.values.layout || '{}'))) movePanel(id, area); } catch (error) { notice(ui("layout-", error.message)); }
  } finally {
    if (pluginLoading === generation) pluginLoading = undefined;
  }
}

let quitPending = false;
async function reloadApp() {
  if (reloadingApp || quitPending) return;
  reloadingApp = true;
  for (const tab of tabs) clearTimeout(tab.autosaveTimer);
  let confirmed = false;
  try {
    const choice = await choose('Reload app without saving', 'Discard unsaved edits and reload the workspace? Open shells will end.', ['Cancel', 'Reload']);
    if (choice !== 1) return;
    await Promise.allSettled(tabs.map(tab => tab.saveQueue));
    const tab = active();
    await bridge.desktopWindow('reload', tab?.id, tab?.file?.path);
    confirmed = true;
  } finally {
    if (!confirmed) {
      reloadingApp = false;
      for (const tab of tabs) scheduleAutosave(tab);
    }
  }
}

async function quit() {
  if (quitPending) return;
  quitPending = true;
  try {
    await Promise.all(tabs.map(tab => tab.dbWorkspace?.flush()));
    for (const tab of tabs) if (!await mayReplace(tab)) return;
    await call('window:close');
  } finally {
    quitPending = false;
  }
}

const definitions = [
  ['publisher-websites', 'Publisher websites', '', () => modal('Want to see a website?', '<div class="menu-list"><button type="button" data-url="https://thedynamiclinker.com/">thedynamiclinker.com</button><button type="button" data-url="https://wethenameless.com/">wethenameless.com</button></div>')],
  ['var-directory', '/var', '', varDirectory],
  ['global-directory', 'Open ~/.global in Files', '', () => showFilesAt(join(boot.home, '.global'))],
  ['grep', 'grep · Search paths or file contents', '', () => openFileTool('grep')],
  ['sed', 'sed · Preview and rename files', '', () => openFileTool('sed')],
  ['yhwh-songs', 'YHWH songs', '', toggleSongPicker],
  ['merch-setup', 'Merch store setup', '', merch.setup],
  ['house-setup', 'YHWH needs a house', '', houseSetup],
  ['mount-directory', '/mnt', '', mountDirectory],
  ['exodus-sudo', 'Open Exodus sudo terminal', '', authorizeExodus],
  ['higher-help', ui('higher-power'), '', higherHelp],
  ['be-root', ui('man'), '', () => enterWorld('root')],
  ['be-yhwh', ui('god'), '', () => enterWorld('yhwh')],
  ['fan-mail', ui('fan-mail'), '', fanMail],
  ['edit-fan-mail', ui('edit-feature-copy'), '', async () => { $('#dialog').close(); await openFile(join(boot.root, '../../etc/default/fan-mail.json'), await newTab()); }],
  ['send-mail', ui('send-mail'), '', sendMail],
  ['sinai', ui('sinai'), '', () => bookList('sinai')],
  ['horeb', ui('horeb'), '', () => bookList('horeb')],
  ...['sinai', 'horeb'].map(name => [`edit-${name}`, ui('edit-feature-copy'), '', async () => { const library = await call('world:books', name); $('#dialog').close(); await openFile(library.filename, await newTab()); }]),
  ['edit-help-copy', ui('edit-feature-copy'), '', () => { $('#dialog').close(); return newTab().then(tab => openFile(join(boot.root, '../../etc/default/words.json'), tab)); }],
  ['leave-world', ui('return-files'), '', async () => {
    await changeWorld(active());
    $('#dialog').close(); update();
  }],
  ['files-select-all', 'Select all files', '', selectAllFiles],
  ['files-select-mode', 'Select files by touch', '', () => {
    const tab = active();
    const enabled = !tab.fileSelectionMode;
    setFileSelectionMode(enabled, tab);
    if (!enabled && tab.fileToolSelection && matchMedia('(max-width: 799px)').matches && paneLayout(tab).showFiles) toggleFiles();
  }],
  ['files-view-icons', 'Files: Icon view', '', () => setFilesView('icons')],
  ['files-view-list', 'Files: List view', '', () => setFilesView('list')],
  ['files-copy', 'Copy files', '', () => { clipboardFiles = { paths: selectedPaths(), cut: false }; }],
  ['files-cut', 'Cut files', '', () => { clipboardFiles = { paths: selectedPaths(), cut: true }; }],
  ['files-paste', 'Paste files', '', pasteFiles],
  ['files-rename', 'Rename selected files', '', renameSelectedFiles],
  ['files-trash', 'Trash selected files', '', () => trashFiles()],
  ['new-tab', ui("new-tab"), ui("ctrl-t"), () => newTab()],
  ['close-tab', ui("close-tab"), ui("ctrl-w"), () => closeStripTab(nativeTabs.has(externalTab) ? externalTab : activeId)],
  ['reopen-tab', 'Reopen closed tab', 'Ctrl+Shift+T', reopenTab],
  ['move-tab-left', 'Move tab left', 'Ctrl+Shift+PageUp', () => moveTab(-1)],
  ['move-tab-right', 'Move tab right', 'Ctrl+Shift+PageDown', () => moveTab(1)],
  ...Array.from({ length: 9 }, (_, index) => [`tab-${index + 1}`, `Switch to tab ${index + 1}`, '', () => $('.tab-strip').querySelectorAll('[role="tab"]')[index]?.click()]),
  ['hotkeys', 'Hotkeys', '', openHotkeys],
  ['shortcut-guide', 'Show shortcuts', 'Ctrl+Shift+/', openHotkeys],
  ['recent-shortcuts', 'Help rebinding recently triggered key combos', '', recentShortcuts],
  ['slash-commands', 'Shell prompt', 'Ctrl+/', () => slashCommands()],
  ['reload-keys', 'Reload configuration and keys', '', async () => { await call('config:reload'); await refreshKeySettings(); notice('Configuration and keys reloaded.'); }],
  ['terminal-copy', 'Copy terminal selection', 'Ctrl+Shift+C', () => {
    const session = paneSession(active());
    if (session?.terminal) return navigator.clipboard.writeText(session.terminal.getSelection());
  }],
  ['terminal-paste', 'Paste into terminal', 'Ctrl+Shift+V', async () => {
    const session = paneSession(active());
    if (session && !session.exited) bridge.terminal('write', { id: session.id, data: await (bridge.readClipboard ? bridge.readClipboard() : navigator.clipboard.readText()) });
  }],
  ['next-tab', ui("next-tab"), ui("ctrl-tab-ctrl-pagedown"), () => stepTab(1)],
  ['previous-tab', ui("previous-tab"), ui("ctrl-shift-tab-ctrl-pageup"), () => stepTab(-1)],
  ['new-file', ui('new-file'), 'Ctrl+N', names.createNameless],
  ['add-name', 'Add name', '', () => names.add()],
  ['places', 'Places', '', names.places],
  ...['bin', 'lib', 'etc'].map(type => [`names-${type}`, `Find names in ${type}`, '', () => names.browse(type)]),
  ['cvnt', 'cvnt · Covenant · Open a root shell', '', () => call('shell:covenant')],
  ['toggle-screen-recording', 'Toggle full-screen recording', '', async () => notice(await call('screen-recording:toggle'))],
  ['open-file', ui("open-file-"), ui("ctrl-o"), async () => { const filename = await call('choose', 'file', active().cwd); if (filename) await openFile(filename); }],
  ['open-directory', ui("go-to-directory-"), ui("ctrl-shift-o"), async () => { const directory = await call('choose', 'directory', active().cwd); if (directory) await navigateFiles(directory); }],
  ['save', ui("save-file"), ui("ctrl-s"), () => save()],
  ['save-as', ui("save-as-"), ui("ctrl-shift-s"), async () => {
    const tab = active(); if (!tab.editor) return;
    const filename = await call('choose:save', tab.cwd, tab.file.name); if (!filename) return;
    const text = tab.editor.state.doc.toString();
    const content = tab.file.newline === '\r\n' ? text.replace(/\n/g, '\r\n') : text;
    await call('file:save', filename, content, null, true, tab.file.encoding || 'utf-8'); tab.dirty = false; await openFile(filename, tab);
  }],
  ['toggle-files', ui("toggle-file-manager"), '', toggleFiles],
  ['cycle-files', 'Cycle Files pane', 'Ctrl+Shift+E / Ctrl+F', () => moveSplit({ panel: 'files', step: 1, cycle: true })],
  ['workspace-shell', 'Terminal', 'Ctrl+G', toggleWorkspaceShell],
  ['expand-files', ui("expand-file-manager"), '', () => {
    const layout = paneLayout(active());
    layout.filesExpanded = !layout.filesExpanded; layout.documentExpanded = false; layout.showFiles = true;
    update(); focusFileManager(); requestAnimationFrame(fitTerminal);
  }],
  ['cycle-terminal', ui("cycle-terminal"), 'Ctrl+B', () => moveSplit({ panel: 'terminal', step: 1, cycle: true })],
  ['toggle-terminal', ui("toggle-terminal"), 'Ctrl+` / Ctrl+Shift+`', async () => {
    const tab = active(), layout = paneLayout(tab), restore = panePath(tab, document.activeElement)[0]?.name === 'terminal';
    if (tab.mode === 'tty') return toggleWorkspaceShell();
    layout.terminalExpanded = layout.documentExpanded = false;
    if (!layout.showTerminal) {
      defaultTerminalHeight(tab, layout);
      await revealTerminal(tab, layout);
    }
    else { layout.showTerminal = false; update(); if (restore) restoreFocus(tab); }
  }],
  ['close-terminal', 'Close terminal', '', () => closePaneSession()],
  ['expand-terminal', ui("expand-terminal"), '', async () => {
    const tab = active(), layout = paneLayout(tab);
    movePanel('terminal', 'bottom');
    layout.terminalExpanded = !layout.terminalExpanded; layout.documentExpanded = false;
    await revealTerminal(tab, layout);
  }],
  ['toggle-maximized-terminal', 'Toggle maximized terminal', 'Ctrl+Shift+B', toggleMaximizedTerminal],
  ['toggle-focus-area', 'Expand or restore focus area', 'Ctrl+Shift+F', toggleFocusArea],
  ['terminal-bottom', 'Dock terminal below document', '', async () => { movePanel('terminal', 'bottom'); paneLayout(active()).expanded = ''; await revealTerminal(); }],
  ['toggle-navigation', ui("toggle-files-and-terminal-together"), ui("ctrl-shift-d"), async () => {
    const tab = active(), layout = paneLayout(tab);
    const show = !(layout.showFiles || layout.showTerminal);
    layout.expanded = ''; layout.showFiles = show;
    if (show && boot.capabilities?.terminal !== false) await revealTerminal(tab, layout);
    else { layout.showTerminal = false; update(); focusCurrent(tab); }
  }],
  ['focus-editor', ui("focus-editor"), 'Ctrl+Alt+1', () => { paneLayout(active()).expanded = ''; focusView('document'); requestAnimationFrame(fitTerminal); }],
  ['focus-files', ui("focus-file-manager"), 'Ctrl+Alt+2', () => focusWorkspacePane('files')],
  ['focus-terminal', ui("focus-terminal"), 'Ctrl+Alt+3', () => focusWorkspacePane('terminal')],
  ...directions.map(direction => [`focus-${direction}`, `Focus pane ${direction}`, '', () => focusDirection(direction)]),
  ...directions.map(direction => [`move-${direction}`, `Move ${direction} within pane`, '', () => moveWithinPane(direction)]),
  ['focus-next', 'Focus next pane', 'F6 / Ctrl+F6', () => cycleFocus(1)],
  ['focus-previous', 'Focus previous pane', 'Shift+F6 / Ctrl+Shift+F6', () => cycleFocus(-1)],
  ['maximize', 'Maximize or restore focused pane', 'Alt+Enter', toggleFocusedPane],
  ...Object.entries(panelKeys).map(([id, spec]) => [id.replaceAll('_', '-'), spec.label, '', () => moveSplit(spec)]),
  ['parent', ui("parent-directory"), '', () => navigateFiles(parent(active().cwd))],
  ['home', ui("home-directory"), '', () => navigateFiles(homeDirectory(active()))],
  ['previous-directory', 'Back in Files', '', () => stepDirectoryHistory('back')],
  ['next-directory', 'Forward in Files', '', () => stepDirectoryHistory('forward')],
  ['open-selected-directory', 'Enter selected folder', '', () => {
    const tab = active();
    if (tab.selected.size !== 1) return;
    const directory = selectedDirectory(tab);
    if (directory !== tab.cwd) return navigateFiles(directory, tab);
  }],
  ['shell-directory-help', 'Shell directories (~ . @ /)', '', shellDirectoryHelp],
  ['cwd-directory', '. · Current directory', '', () => navigateFiles(active().cwd)],
  ['anchor-directory', 'Go to working bookmark', '', () => goToAnchor(active())],
  ['anchor-here', 'Set @', '', () => setAnchor(active(), active().cwd)],
  ['cwd-set', 'cd · Enter selected directory', '', () => navigateFiles(selectedDirectory(active()))],
  ['anchor-set', 'Set @ to selected directory', '', () => setAnchor(active(), selectedDirectory(active()))],
  ['root-set', 'Open folder as /', '', () => openFolderView(selectedDirectory(active()))],
  ['root-directory', 'Root directory', '', () => { const tab = active(); return navigateFiles(tab.worldRoot || tab.systemRoot, tab); }],
  ['back', ui("back"), '', goBack],
  ['files-back', 'Undo workspace change', '', () => replayInterfaceHistory('undo')],
  ['forward', 'Redo workspace change', '', () => replayInterfaceHistory('redo')],
  ['undo-interface', 'Undo workspace change', 'Ctrl+Z', () => replayInterfaceHistory('undo')],
  ['redo-interface', 'Redo workspace change', 'Ctrl+Y', () => replayInterfaceHistory('redo')],
  ['location', 'Edit Files location', '', () => {
    const tab = active();
    const layout = paneLayout(tab);
    layout.showFiles = true; layout.expanded = 'files'; update();
    $('#location-form').hidden = false;
    const input = $('#location');
    input.focus();
    input.select();
  }],
  ['clear-terminal', 'Clear terminal', '', () => {
    const tab = active(), session = paneSession(tab);
    if (terminalVisible() && session && !session.exited) {
      session.terminal?.clear();
      bridge.terminal('write', { id: session.id, data: '\x0c' });
    }
  }],
  ['refresh', ui("refresh-directory-and-configuration"), ui("f5"), refreshFilesView],
  ['toggle-hidden', ui("toggle-hidden-files"), '', async () => { const tab = active(); await call('settings:save', { show_hidden: tab.config.values.show_hidden === 'true' ? 'false' : 'true' }, tab.cwd); await refreshFilesView(tab); }],
  ['view-mode', 'Toggle Reading / editing or format code', 'Ctrl/Alt+R', viewMode],
  ['markdown-source', 'Toggle Markdown Source / Live Preview', 'Ctrl/Alt+E', toggleMarkdownSource],
  ['markdown-link', 'Insert Markdown link', '', () => {
    const tab = active();
    if (tab.editor && tab.file.language === 'markdown' && tab.file.mode !== 'reading') insertMarkdownLink(tab.editor);
  }],
  ['choose-view-mode', 'Choose document view', '', chooseViewMode],
  ['follow-editor-link', 'Open link at cursor', 'Ctrl+Enter', () => {
    const state = active()?.editor?.state;
    if (state) {
      const link = linkAt(state, state.selection.main.head);
      if (link) return followLink(link);
      notice(address('Place the cursor on a Markdown link, Abe.', 1));
    }
  }],
  ['reading-view', ui("markdown-reading-view"), '', readingView],
  ['reload-file', ui("reload-file-from-disk"), '', async () => { if (active().file) await openFile(active().file.path, active(), { reload: true, keepDirectory: true }); }],
  ['file-menu', ui("file-actions"), '', () => fileMenu()],
  ['open-external', ui("open-current-file-externally"), '', () => active().file && call('file:external', active().file.path)],
  ['palette', ui("command-palette"), ui("ctrl-p-ctrl-shift-p"), palette],
  ['language', ui("file-type-syntax-highlighting"), '', languageMenu],
  ['language-why', ui('why-this-language'), '', languageWhy],
  ['settings', ui("settings"), ui("ctrl-"), settings],
  ['profiles', 'Profile pictures', '', () => settings('profiles')],
  ['edit-config', ui("edit-user-rc"), '', async () => { const filename = await call('config:open'); $('#dialog').close(); await openFile(filename); }],
  ['open-guide', ui("open-the-full-guide"), '', async () => { $('#dialog').close(); await openFile(join(boot.root, ui("readme-md"))); }],
  ['about', ui("about-yhwh"), '', about], ['help', ui("help-and-keyboard-shortcuts"), ui("f1"), openHotkeys],
  ['nsh-guide', 'NSH guide', '', () => nshGuide()],
  ['dictionary-help', 'Dictionary scopes', '', () => modal('Dictionary scopes', renderMarkdown(dictionaryHelp))],
  ['about-us', 'About Us', '', aboutUs], ['our-team', 'About Us › Our Team', '', ourTeam], ['roadmap', 'About Us › Roadmap', '', roadmap],
  ['seed-funding', 'Seed funding · give YHWH money', '', seedFunding],
  ['offerings', ui("offerings"), '', offerings], ['burnt', ui("burnt-offering-setup-guide"), '', burnt], ['piece', ui("piece-offering"), '', piece],
  ['choose-offering', ui("choose-a-piece-offering"), '', async () => { const filename = await call('offering:piece', active().cwd); if (filename) notice(ui("email-prepared-attach-yourself-before-sending-no", filename)); }],
  ['pay', ui("open-configured-payment-page"), '', () => {
    const url = active().config.values.stripe_payment_link;
    if (!stripePaymentLinkPattern.test(url || '')) throw new Error(boot.interface === 'mobile' ? 'Set a Stripe Payment Link in Settings → Advanced.' : ui("set-a-valid-stripe-payment-link-in-your-rc-"));
    return call('external', url);
  }],
  ['upgrade', 'Upgrade YHWH · 曰 (Yue) Pro preview', '', upgradeEdition],
  ['upgrades', ui("coming-soon-yhwh-sync-stuff-three-dating"), '', comingSoon],
  ['modes', ui("yhwh-ness"), '', modes],
  ['edit-footer', ui("edit-status-text"), '', () => editWords(footerKey(currentLevel()))],
  ['quit', ui("quit"), ui("ctrl-q"), quit],
];
for (const [id, name, keys, fn] of definitions) addCommand({ id, name, keys, run: fn, inPalette: hotkeyAction(id) === id });
for (const [id, name, action] of [
  ['ls', 'ls · Files pane', openLs],
  ['cd', 'cd · Navigate directories', () => openSeparateMode('cd')],
  ['ed', 'ed · Read and edit files', () => openEd()],
  ['db', 'db · Review repositories', () => openDb()],
  ['tty', 'tty · Terminal', () => openFullShell()],
  ['env', 'env · Environment', () => openSeparateMode('env')],
  ['man', 'man · Manual pages', query => openSeparateMode('man', query)],
]) {
  const supported = id === 'db' ? Boolean(bridge.db) : !['env', 'man'].includes(id) || Boolean(bridge.desktopWindow);
  if (!supported) continue;
  addCommand({ id, name, run: action });
  document.querySelector(`.ribbon [data-command="${id}"]`).hidden = false;
}
if (bridge.ask) addCommand({ id: 'ask', name: 'Ask · Review proposed statements', run: () => {
  const tab = active();
  return showAsk({ modal, cwd: tab.cwd, request: (...args) => bridge.ask(...args),
    resolveOutput: (value, root) => enteredPath(value, tab,
      value.startsWith('~/') ? join(homeDirectory(tab), value.slice(2)) : join(root, value)),
  });
} });
function inlineVideoAction(video, id) {
  return runVideoAction(video, id, { close: () => {
    if (video.closest('.song-video-view')) return active().pluginView.close();
    video.pause(); video.blur(); focusCurrent();
  } });
}
for (const [id, { label }] of Object.entries(videoActions))
  addCommand({ id, name: label, when: 'video', inPalette: false, run: () => {
    const video = inlineVideo(document.activeElement);
    return video ? inlineVideoAction(video, id) : active()?.viewer?.runKeyAction?.(id);
  } });
addCommand({ id: 'new-directory', name: 'Add place', inPalette: false, run: () => names.add({ kind: 'place' }) });

const presenceKey = 'yhwh:presence:v1';
let storedPresence;
let presence;
function syncPresence() {
  const stored = localStorage.getItem(presenceKey);
  if (stored === storedPresence) return;
  let prior = {};
  try { prior = JSON.parse(stored) || {}; } catch {}
  storedPresence = stored;
  presence = { letters: [], steps: [], enabled: false, ...prior };
}
syncPresence();
window.addEventListener('storage', event => {
  if (event.key !== presenceKey && event.key !== null) return;
  syncPresence();
  updateInboxBadge();
  if (active()?.focusView === 'inbox' && !active().mailId && !active().mailPreview) renderInbox();
});
const developerMode = $('#developer-mode');
const developerKey = 'yhwh:developer-mode';
developerMode.checked = localStorage.getItem(developerKey) === 'true';
bridge.setDeveloperMode?.(developerMode.checked);
developerMode.onchange = () => {
  localStorage.setItem(developerKey, String(developerMode.checked));
  bridge.setDeveloperMode?.(developerMode.checked);
  if (!developerMode.checked) for (const tab of tabs) tab.mailPreview = null;
  if (active()?.focusView === 'inbox') renderInbox();
};
function savePresence() {
  storedPresence = JSON.stringify(presence);
  localStorage.setItem(presenceKey, storedPresence);
  updateInboxBadge();
}
function updateInboxBadge() {
  const count = presence.letters.filter(letter => !letter.read).length;
  $('#inbox-count').textContent = active()?.config.values.show_mail !== 'false' && count ? ` · ${count}` : '';
}
const mailCommands = Object.entries({
  files: 'new-file open-file open-directory toggle-files cycle-files expand-files files-expand files-collapse focus-files back forward previous-directory next-directory parent home open-selected-directory location add-name mobile-shared-storage mobile-app-files mobile-open-folder mobile-import',
  editor: 'focus-editor focus-document view-mode reading-view markdown-source choose-view-mode mobile-undo mobile-redo mobile-bold mobile-link',
  save: 'save save-as',
  tabs: 'new-tab close-tab reopen-tab next-tab previous-tab move-tab-left move-tab-right tab-1 tab-2 tab-3 tab-4 tab-5 tab-6 tab-7 tab-8 tab-9 mobile-tabs',
  terminal: 'focus-terminal toggle-terminal expand-terminal cycle-terminal terminal-expand terminal-collapse terminal-copy terminal-paste initial',
  songs: 'yhwh-songs play-mode-song',
  verses: 'verses',
  dictionary: 'dictionary-help',
  settings: 'settings profiles',
  palette: 'palette',
  inbox: 'inbox',
  hotkeys: 'help hotkeys shortcut-guide recent-shortcuts',
  places: 'places',
  margins: 'margins',
  about: 'about',
  offerings: 'offerings burnt piece choose-offering',
  modes: 'modes',
}).flatMap(([feature, commands]) => commands.split(' ').map(command => [command, feature]));
const mailFeatureForCommand = new Map(mailCommands);
const mailFeatures = [...new Set(mailFeatureForCommand.values()), 'search'];
const lastMailPaneUse = new Map();
const forwardedMailKeys = new WeakSet();
const realMailEvent = event => event.isTrusted || forwardedMailKeys.has(event);
let mobileMailForeground = true;
function mailIsForeground() {
  return document.visibilityState === 'visible'
    && (boot?.interface === 'mobile' ? mobileMailForeground : document.hasFocus());
}
function refreshMail(event = {}, foreground = mailIsForeground()) {
  if (!active() || active().config.values.show_mail === 'false') return;
  syncPresence();
  const preview = active().mailPreview;
  const { id: level } = currentLevel();
  const options = {
    now: Date.now(), inbox: active().config.values.inbox !== 'false',
    theme: level, level, active: Boolean(event.feature || event.activeMs || event.readId),
    features: mailFeatures.filter(feature => feature !== 'terminal' || boot.capabilities?.terminal !== false),
    merch: Boolean(merch.configured()),
  };
  const changed = !preview && recordMailUse(presence, { ...event, level }, options);
  const letter = foreground && !preview && nextUseLetter(presence, options);
  if (letter) recordUseDelivery(presence, letter, options);
  if (changed || letter) savePresence();
  if (letter && active().focusView === 'inbox' && !active().mailId) renderInbox();
}
const mailActivity = watchMailActivity(
  (activeMs, foreground) => refreshMail({ activeMs }, foreground),
  mailIsForeground,
);

function recordMailInteraction(event) {
  if (!realMailEvent(event) || !active() || !mailIsForeground() || active().mailPreview) return;
  const target = event.target;
  if (!target.closest || target.closest('.developer-mode, [data-mail-catalog], [data-mail-preview]')) return;
  mailActivity.use();
  const command = event.type === 'click' && target.closest('[data-command], [data-palette-command], [data-mail-command]');
  let feature = command && mailFeatureForCommand.get(command.dataset.command || command.dataset.paletteCommand || command.dataset.mailCommand);
  if (feature) {
    refreshMail({ feature });
    return;
  }
  const find = event.type === 'keydown' && (event.ctrlKey || event.metaKey)
    && event.key.toLowerCase() === 'f' && target.closest('.cm-editor, .pdf-viewer');
  if (!find && event.type === 'keydown' && (event.ctrlKey || event.metaKey || event.altKey || /^F\d+$/.test(event.key))) return;
  if (find || target.closest('.cm-search')) feature = 'search';
  else if (target.closest('[data-energy], [data-runtime-level], #energy')) feature = 'modes';
  else if (target.closest('#file-list, #location')) feature = 'files';
  else if (target.closest('#tabs [data-tab-id], .mobile-tab-list')) feature = 'tabs';
  else if (target.closest('.cm-editor, #file-title')) feature = 'editor';
  else if (target.closest('#terminals')) feature = 'terminal';
  if (!feature) return;
  const now = performance.now(), key = `${currentLevel().id}:${feature}`;
  if (now - (lastMailPaneUse.get(key) ?? -Infinity) < 3000) return;
  lastMailPaneUse.set(key, now);
  refreshMail({ feature });
}
function recordMailShortcut(event, command) {
  const feature = mailFeatureForCommand.get(command);
  if (feature && realMailEvent(event) && mailIsForeground() && !active()?.mailPreview) refreshMail({ feature });
}
for (const type of ['click', 'keydown', 'input', 'wheel', 'touchstart']) {
  document.addEventListener(type, recordMailInteraction, { capture: true, passive: true });
}
document.addEventListener('visibilitychange', () => {
  mailActivity.sync();
  if (document.visibilityState !== 'visible') for (const tab of tabs) flushAutosave(tab);
});
window.addEventListener('blur', () => { mailActivity.sync(); for (const tab of tabs) flushAutosave(tab); });
window.addEventListener('focus', () => { mailActivity.sync(); checkExodus(); if (boot) profiles.refresh().catch(error => notice(error.message)); });
window.addEventListener('pagehide', () => mailActivity.sync());
function inbox() { if (active().config.values.show_mail !== 'false') return focusView('inbox'); }
function mailSettings() {
  const dialog = modal('Mail settings', `<form id="mail-settings-form"><details class="mail-sender-settings"><summary>Sender controls</summary><label class="setting-row"><span>Block ${primarySender}<small>Applies to this exact address. Earlier letters stay in your inbox.</small></span><input type="checkbox" role="switch" name="blocked_yhwh" ${presence.blockedYhwh ? 'checked' : ''}></label></details><div class="dialog-actions"><button type="button" data-mail-cancel>Cancel</button><button type="submit" class="primary">Save</button></div></form>`);
  dialog.querySelector('form').insertAdjacentHTML('afterbegin', '<p class="muted">I pick your name from the YHWH-ness level when I hit Send. I can still get the story mixed up, Mo. Abe. Shit.</p>');
  dialog.querySelector('[data-mail-cancel]').onclick = () => dialog.close();
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    syncPresence();
    const blocked = event.target.elements.blocked_yhwh.checked;
    if (blocked && !presence.blockedYhwh) {
      if (!Number.isFinite(presence.blockedAt)) presence.blockedAt = Date.now();
      if (presence.mailUse) delete presence.mailUse.pending;
    }
    presence.blockedYhwh = blocked;
    savePresence(); dialog.close();
    refreshMail();
  };
}
$('[data-mail-settings]').onclick = mailSettings;
function mailMarkdown(text) {
  // Render numbered footnotes in editable Markdown letters.
  const footnotes = String(text).replace(/^\[\^(\d+)\]:\s*(.+)$/gm, (_, number, note) => `<p id="mail-footnote-${number}"><sup>${number}</sup> ${escape(note)}</p>`)
    .replace(/\[\^(\d+)\]/g, (_, number) => `<sup><a href="#mail-footnote-${number}" aria-label="Footnote ${number}">${number}</a></sup>`);
  return renderMarkdown(footnotes);
}
function mailAttachmentFigures(attachments) {
  return attachments.map(({ name, alt }) => {
    const bundled = mailAttachments[name];
    return bundled ? `<figure class="mail-attachment"><figcaption>${escape(alt || words.letterSeedisAttachmentAlt)}</figcaption><img src="${escape(new URL(bundled, import.meta.url).href)}" alt="${escape(alt || words.letterSeedisAttachmentAlt)}" loading="lazy"></figure>` : '';
  }).join('');
}
function renderMailMessage(host, letter, state, { preview = false, back }) {
  const source = letter.source;
  const title = addressLetter(letter, state, letter.title);
  const text = addressLetter(letter, state, words[letter.textKey] || '');
  const edit = preview ? '' : editButton(letter.textKey);
  const body = letter.format === 'markdown' ? `<div class="mail-markdown">${mailMarkdown(text)}</div>${edit}` : `<p><span class="character-copy">${escape(text)}</span> ${edit}</p>`;
  const shopLinks = letter.id === 'merch' && active().config.values.show_merch !== 'false' ? merch.links() : '';
  const senders = state.senders || [state.sender || primarySender];
  const recipients = `<span>to ${escape(state.to || letter.to || 'Abe')}</span>${letter.cc ? `<span>CC: ${letter.cc.map(escape).join(', ')}</span>` : ''}${letter.bcc ? `<span>BCC: ${letter.bcc.map(escape).join(', ')}</span>` : ''}`;
  const date = preview ? '' : `<time datetime="${escape(new Date(state.at).toISOString())}">${escape(new Date(state.at).toLocaleString())}</time>`;
  const attachment = mailAttachmentFigures(attachmentsFor(letter));
  const track = letter.songId && songs.find(track => track.id === letter.songId && track.asset);
  const videoLink = track ? `<p><a href="#yhwh-song-${escape(track.id)}" data-mail-video>Watch ${escape(track.label)}</a></p>` : '';
  const verse = citationFor(letter, state.verse);
  const citation = verse ? `<div data-citation="${escape(verse)}"></div><footer class="mail-attribution">${escape(verseText('mail-attribution-prefix', verse))}<a href="${escape(verseCopy['mail-attribution-url'])}">${escape(verseCopy['mail-attribution-title'])}</a>.</footer>` : '';
  const sources = citation ? `<details class="mail-source"><summary>${escape(verseText('mail-sources'))}</summary>${citation}</details>` : '';
  const action = !preview && letter.command ? `<p><button data-command="${letter.command}">${escape(letter.action)}</button></p>` : '';
  host.innerHTML = `<article class="mail-message" ${preview ? 'data-mail-preview' : ''}><button type="button" data-mail-back>${preview ? '← All emails' : '← /var/mail'}</button><h1>${escape(title)}</h1><div class="mail-envelope"><strong>YHWH</strong><span class="mail-address">${senders.map(sender => `&lt;${escape(sender)}&gt;`).join(' or ')}</span>${recipients}${date}</div><div class="mail-body">${body}${source ? `<p><a href="${escape(source.url)}">${escape(source.label)}</a></p>` : ''}${shopLinks}${videoLink}</div>${attachment}${action}${sources}</article>`;
  host.querySelector('[data-mail-back]').onclick = back;
  if (track) host.querySelector('[data-mail-video]').onclick = event => {
    event.preventDefault();
    event.stopPropagation();
    openSongVideo(track);
  };
  const embedded = preview || Boolean(letter.level) || !/^Genesis /i.test(verse || '');
  verseUI.hydrate(host, { sourceOnly: true, embedded });
}
function closeMailPreview(tab) {
  tab.mailPreview = null;
  renderInbox();
  $('[data-mail-catalog]')?.focus();
}
function renderMailPreview(host, tab) {
  const preview = tab.mailPreview;
  const messages = previewMail(preview.level);
  const selected = messages.find(({ letter }) => letter.id === preview.id);
  if (selected) {
    renderMailMessage(host, selected.letter, selected, { preview: true, back: () => {
      preview.id = null;
      renderInbox();
      host.querySelector(`[data-preview-letter="${CSS.escape(selected.letter.id)}"]`)?.focus();
    } });
    return;
  }
  const options = levels.map(({ id, label }) => `<option value="${escape(id)}" ${id === preview.level ? 'selected' : ''}>${escape(label)}</option>`).join('');
  const rows = messages.map(message => {
    const { letter, senders } = message;
    const title = addressLetter(letter, message, letter.title);
    return `<button type="button" class="mail-row" data-preview-letter="${escape(letter.id)}"><span class="mail-sender">YHWH<small title="${escape(senders.join(' or '))}">${escape(senders[0])}</small></span><span class="mail-subject">${escape(title)}</span></button>`;
  }).join('');
  host.innerHTML = `<section data-mail-preview aria-label="All emails"><div class="mail-catalog-tools"><button type="button" data-catalog-back>← /var/mail</button><label>Preview mode <select>${options}</select></label></div><div class="mail-list" aria-label="Possible messages">${rows || '<p class="mail-empty muted">No letters in this mode.</p>'}</div></section>`;
  host.querySelector('[data-catalog-back]').onclick = () => closeMailPreview(tab);
  host.querySelector('select').onchange = event => {
    preview.level = event.target.value;
    renderInbox();
    host.querySelector('select').focus();
  };
  for (const row of host.querySelectorAll('[data-preview-letter]')) row.onclick = () => {
    preview.id = row.dataset.previewLetter;
    renderInbox();
    $('#inbox-view').scrollTop = 0;
    host.querySelector('[data-mail-back]').focus({ preventScroll: true });
  };
}
function renderInbox() {
  const host = $('#mail-content'), tab = active();
  const available = [...presence.letters].sort((a, b) => b.at - a.at).map(state => ({ state, letter: inboxLetter(state.id) })).filter(item => item.letter);
  const selected = available.find(item => item.state.id === tab.mailId);
  $('#mail-unread').textContent = `· ${available.filter(item => !item.state.read).length} unread`;
  if (developerMode.checked && tab.mailPreview) { renderMailPreview(host, tab); return; }
  if (selected) {
    const { letter, state } = selected;
    renderMailMessage(host, letter, state, { back: () => {
      tab.mailId = null;
      renderInbox();
      host.querySelector(`[data-mail="${CSS.escape(state.id)}"]`)?.focus();
    } });
  } else {
    const rows = available.map(({ letter, state }) => {
      const title = addressLetter(letter, state, letter.title);
      const preview = addressLetter(letter, state, words[letter.textKey] || '').replace(/\s+/g, ' ').slice(0, 140);
      const sender = state.sender || primarySender;
      return `<button type="button" class="mail-row ${state.read ? '' : 'unread'}" data-mail="${escape(state.id)}"><span class="mail-sender">${state.read ? '' : '● '}YHWH<small title="${escape(sender)}">${escape(sender)}</small></span><span class="mail-subject">${escape(title)} <span class="mail-preview">— ${escape(preview)}</span></span><time datetime="${escape(new Date(state.at).toISOString())}">${escape(new Date(state.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }))}</time></button>`;
    }).join('');
    const catalog = developerMode.checked ? '<div class="mail-catalog-tools"><button type="button" data-mail-catalog>All emails</button></div>' : '';
    host.innerHTML = `${catalog}<div class="mail-list" aria-label="Messages">${rows || `<p class="mail-empty muted">${escape(address('No letters. A quiet miracle, Abe.', 1))}</p>`}</div>`;
    const opener = host.querySelector('[data-mail-catalog]');
    if (opener) opener.onclick = () => {
      mailActivity.pause();
      tab.mailPreview = { level: currentLevel().id, id: null };
      renderInbox();
      host.querySelector('select').focus();
    };
    for (const row of host.querySelectorAll('[data-mail]')) row.onclick = event => {
      tab.mailId = row.dataset.mail;
      if (event.isTrusted) refreshMail({ readId: tab.mailId });
      syncPresence();
      const receipt = presence.letters.find(item => item.id === tab.mailId);
      if (receipt && !receipt.read) { receipt.read = true; savePresence(); }
      renderInbox();
      $('#inbox-view').scrollTop = 0;
      host.querySelector('[data-mail-back]')?.focus({ preventScroll: true });
    };
  }
}

const walk = [
  { id: 'open', title: 'Go. I’ll show you.', text: 'Open any file. This is your filesystem. No vault. No initiation fee. I have other plans for the fee.', verse: 'Genesis 12:1', command: 'open-file', action: 'Choose a file' },
  { id: 'save', title: 'Make something that stays.', text: 'Edit a file and save it. Grand promises are easy. Persistent state is the covenant.', verse: 'Genesis 15:18', command: 'focus-editor', action: 'Back to the file' },
  { id: 'shell', title: 'Come down and look.', text: 'Open the terminal. Your shell is already here, in this directory. You can look under everything.', verse: 'Genesis 18:21', command: 'focus-terminal', action: 'Open terminal' },
  { id: 'world', title: 'There was a book before the app.', text: 'Under God and Man are other directories. Other voices. We The Nameless. Sudocode. You can leave whenever you like. I’m still asking about the house.', verse: 'Genesis 28:16–17', command: 'higher-help', action: 'Open the door' },
];
function narrative() {
  syncPresence();
  presence.enabled = true; savePresence();
  const step = walk.find(item => !presence.steps.includes(item.id));
  const dialog = modal('Take a walk', step ? `<span class="eyebrow">${presence.steps.length + 1} / ${walk.length}</span><h3>${escape(step.title)}</h3><p>${escape(step.text)}</p><small>Literary adaptation</small><div data-citation="${escape(step.verse)}"></div><div class="dialog-actions"><button data-command="pause-walk">Pause the walk</button><button class="primary" data-command="${step.command}">${step.action}</button></div><p class="muted">Progress follows what you do. Return here whenever you want.</p>` : '<h3>You found a door, not the bottom.</h3><p>The walk is complete. The rest is yours to explore.</p><button data-command="palette">Keep digging →</button>');
  verseUI.hydrate(dialog);
  for (const button of $('#dialog').querySelectorAll('[data-command]')) button.addEventListener('click', () => $('#dialog').close());
}
function progressWalk(id) {
  syncPresence();
  if (!(presence.enabled || active()?.config.values.narrative === 'true')) return;
  if (walk.find(item => !presence.steps.includes(item.id))?.id === id) { presence.steps.push(id); savePresence(); }
}
let chatPanel, chatView;
async function showChatPanel(prompt) {
  if (!prompt && active().focusView === 'chat') { focusView('document', true); return; }
  if (!chatPanel) {
    chatPanel = addPanel({ id: 'yhwh-chat', title: 'Conversation', area: 'center', render(element) {
      chatView = mountChat(element, { active, address, level: currentLevel, energy: currentEnergy, call, notice,
        mobile: boot.interface === 'mobile',
        archive: () => boot.interface !== 'mobile',
      });
    }});
    draggable(chatPanel.element.querySelector('.chat-header'), 'yhwh-chat');
    chatPanel.element.hidden = true;
  }
  const tab = active();
  await chatView.ready();
  if (active() !== tab) return;
  focusView('chat'); renderChat(); focusCurrent();
  if (prompt) await chatView.send(prompt);
}
function renderChat() { chatView?.render(); }
addCommand({ id: 'chat-close', name: 'Close conversation', inPalette: false, run: () => focusView('document', true) });
addCommand({ id: 'focus-document', name: 'Focus document', run: () => focusView('document') });
addCommand({ id: 'margins', name: 'In the margins · Genesis', run: () => focusView(active().focusView === 'margins' ? 'document' : 'margins') });
addCommand({ id: 'verses', name: 'Browse We The Nameless · chapter and verse', run: () => verseUI.browse() });
addCommand({ id: 'inbox', name: '/var/mail · letters from YHWH', run: inbox });
addCommand({ id: 'narrative', name: 'Take a walk', inPalette: false, run: narrative });
addCommand({ id: 'pause-walk', name: 'Pause the walk', inPalette: false, run: async () => { syncPresence(); presence.enabled = false; savePresence(); await call('settings:save', { narrative: 'false' }); await refresh(); } });
listeners.set('open', new Set([() => progressWalk('open')]));
listeners.set('save', new Set([() => progressWalk('save')]));
listeners.set('navigate', new Set([() => { renderChat(); if (active().worldRoot) progressWalk('world'); }]));
listeners.set('focus', new Set([() => { renderChat(); updateInboxBadge(); }]));

const pendingTerminal = new Map(), startingTerminals = new Set();
const closePaneSession = () => closeTerminal();
function terminalMessage(message) {
  const tab = tabs.find(item => item.terminals.some(session => session.id === message.id));
  if (!tab) { if (startingTerminals.has(message.id)) { if (!pendingTerminal.has(message.id)) pendingTerminal.set(message.id, []); pendingTerminal.get(message.id).push(message); } else if (message.type === 'error') notice(message.message); return; }
  const session = tab.terminals.find(item => item.id === message.id);
  if (message.type === 'data') session.terminal?.write(message.data);
  if (message.type === 'prompt' && tab === active()) emit('shell-commands', tab);
  if (message.type === 'image-paths' && tab.file?.resolveImage) loadDocumentImages(tab.document, tab.file);
  if (message.type === 'cwd') session.cwd = message.cwd;
  if (message.type === 'exit') closeTerminal(message.id, true).catch(error => notice(error.message));
  if (message.type === 'error') { notice(message.message); session.terminal?.write(`\r\n${message.message}\r\n`); }
}
bridge.on('terminal', terminalMessage);
bridge.on('exodus:state', updateExodusAuthorization);
bridge.on('navigation', state => {
  const tab = tabs.find(item => item.id === state.id); if (!tab) return;
  const { cwd, worldRoot } = tab;
  const changedDirectory = cwd !== state.cwd;
  Object.assign(tab, state);
  if (changedDirectory) {
    if (tab.filePresentation === 'preview') resetWorkspaceDocument(tab);
    tab.clickedDirectory = null;
    tab.fileCursor = tab.fileSelectionAnchor = undefined;
    tab.selected.clear(); tab.filesScroll = 0;
    resetFilesSource(tab);
    if (tab === active()) $('#file-list').scrollTop = 0;
  }
  recordDirectory(tab, cwd, worldRoot);
  recordLocation(tab, cwd, worldRoot);
  if (tab.id === activeId) update(); emit('navigate', { id: tab.id, cwd: tab.cwd });
});
bridge.on('directory-changed', ({ id }) => { const tab = tabs.find(item => item.id === id); if (tab && !movingFiles) refreshWatchedDirectory(tab); });
bridge.on('anchor-changed', ({ id, anchor }) => {
  const tab = tabs.find(item => item.id === id); if (!tab) return;
  tab.anchor = anchor;
  if (tab === active()) renderAnchor(tab);
  emit('anchor', { id, anchor });
});
bridge.on('error', notice);
bridge.on('screen-recording:status', notice);
bridge.on('command', run);
bridge.on('open', opening => openRequest(opening).catch(error => notice(error.message)));
async function openRequest(opening) {
  let tab = tabs.find(item => item.id === opening.tab);
  if (opening.db && bridge.db) {
    if (tab) activate(tab.id);
    if (!tabs.length) await newTab(opening.path);
    await openDb(opening.path);
    return;
  }
  if (opening.profiles && tabs.length) { settings('profiles'); return; }
  if (opening.warning) notice(opening.warning);
  if (opening.externalTerminal) {
    if (opening.tab && !tab) throw new Error('That tab has closed.');
    tab ||= active() || await newTab(opening.path);
    await call('terminal:external', tab.id);
    return;
  }
  if (tab) activate(tab.id);
  const info = await call('path:stat', opening.path);
  if (opening.folderRoot) {
    if (!info.directory) throw new Error('Choose a folder to open as /.');
    tab = await openFolderView(info.path);
  } else if (info.directory) { if (tab) await navigate(info.path, tab); else tab = await newTab(info.path); }
  else if (tab || active()) { await openFile(info.path, tab || active(), { newTab: !tab }); }
  else { tab = await newTab(parent(info.path)); await openFile(info.path, tab); }
  if (opening.theme) { temporaryEnergy = themeEnergy(opening.theme); applyConfig(active().config); }
  if (opening.profiles) settings('profiles');
}

function followLink({ href, wiki, newTab: separateTab, anchor }) {
  const tab = active();
  if (!href || !tab) return;
  const sourceFile = tab.file;
  const sourceMode = anchor?.closest('.reading-view') ? 'reading'
    : (!anchor || anchor.closest('.cm-content')) ? sourceFile?.mode : undefined;
  const follow = async () => {
    if (/^(https?:|mailto:)/i.test(href)) { await call('external', href); return; }
    if (/^[a-z][\w+.-]*:/i.test(href) && !/^[a-z]:[/\\]/i.test(href)) return;
    const hash = href.indexOf('#');
    const decode = value => { try { return decodeURIComponent(value); } catch { return value; } };
    const target = hash < 0 ? href : href.slice(0, hash);
    const name = wiki ? target : decode(target);
    const heading = hash < 0 ? '' : href.slice(hash + 1);
    const chatDirectory = anchor?.closest('.conversation-log') && tab.chatThread?.directory;
    const root = tab.worldName === 'folder' && !chatDirectory ? tab.worldRoot : null;
    const duplicate = !name && heading && separateTab && sourceMode && sourceFile;
    let destination = tab;
    let info;
    if (name) {
      const directory = chatDirectory || (sourceFile ? parent(root ? sourceFile.path : sourceFile.linkPath || sourceFile.path) : tab.cwd);
      const request = {
        name, directory, root, wiki, windows: boot.platform === 'win32',
        stat: filename => call('path:stat', filename), list: folder => call('directory:list', tab.id, folder),
      };
      info = await resolveLocalLink(request).catch(error => {
        const decoded = decode(name);
        if (wiki && decoded !== name && error.message.startsWith('Link target not found:')) {
          return resolveLocalLink({ ...request, name: decoded });
        }
        throw error;
      });
    } else if (duplicate) {
      info = { path: sourceFile.path, directory: false };
    }
    if (info) {
      if (active() !== tab || tab.file !== sourceFile) return;
      if (separateTab) {
        destination = root ? await openFolderView(root) : await newTab(info.directory ? info.path : parent(info.path));
      }
      if (info.directory) { await navigateFiles(info.path, destination); return; }
      if (!await openFile(info.path, destination) || destination.file?.path !== info.path) return;
      if (!separateTab && sourceMode && destination.editor && destination.file.language === 'markdown'
          && destination.file.mode !== sourceMode) changeMarkdownMode(destination, sourceMode);
    }
    if (heading && active() === destination && (name || !chatDirectory)) {
      const mail = !name && anchor?.closest('.mail-message');
      if (!mail && destination.file?.language !== 'markdown') return;
      const headings = wiki ? heading.split('#').map(decode) : [decode(heading)];
      if (mail || destination.file.mode === 'reading') {
        const container = mail || destination.document.querySelector('.reading-view');
        const target = container && sectionTarget(container, headings);
        if (target) { target.scrollIntoView({ block: 'start' }); return; }
      } else if (destination.editor && jumpToEditorHeading(destination.editor, headings)) return;
      notice(`Heading not found: ${headings.at(-1)}`);
    }
  };
  return follow().catch(error => notice(error.message));
}
const linkSelector = '[data-url], a[href]';
const middleLinkSelector = `${linkSelector}, .cm-content [data-live-link]`;
function previewMarkdownImage(image) {
  if (!image.naturalWidth) return;
  const dialog = modal(image.alt || 'Image', '<img class="markdown-image-preview" alt="">');
  const preview = dialog.querySelector('.markdown-image-preview');
  preview.src = image.currentSrc;
  preview.alt = image.alt;
}
document.addEventListener('yhwh:preview-image', event => previewMarkdownImage(event.target));
function followLinkElement(link, newTab) {
  if (link.hasAttribute('data-url')) return call('external', link.dataset.url).catch(error => notice(error.message));
  return followLink({
    href: link.getAttribute('href'), newTab, anchor: link,
    wiki: link.classList.contains('internal-link') || !!link.closest('.conversation-log'),
  });
}
// Prevent the primary selection paste before the browser creates mouse events.
const supportsAuxclick = 'onauxclick' in document;
const pointerEvents = 'PointerEvent' in window;
let pressedLink;
document.addEventListener(pointerEvents ? 'pointerdown' : 'mousedown', event => {
  if (event.button !== 1) return;
  const link = event.target.closest(middleLinkSelector);
  if (!supportsAuxclick) pressedLink = link;
  if (link) event.preventDefault();
}, true);
// Older WebKit versions open on release when auxclick is unavailable.
document.addEventListener(supportsAuxclick ? 'auxclick' : pointerEvents ? 'pointerup' : 'mouseup', event => {
  if (event.button !== 1) return;
  const link = event.target.closest(middleLinkSelector);
  const matchesPress = supportsAuxclick || link === pressedLink;
  pressedLink = null;
  if (!link || !matchesPress || event.defaultPrevented) return;
  event.preventDefault();
  if (link.matches('.mail-message [data-mail-video]')) link.click();
  else if (link.matches('.cm-content [data-live-link]')) {
    // Chromium can send an X11 primary selection paste after auxclick even
    // when the mouse event was canceled.
    const editor = link.closest('.cm-content');
    const stopPaste = paste => { paste.preventDefault(); paste.stopImmediatePropagation(); };
    editor.addEventListener('paste', stopPaste, { capture: true, once: true });
    setTimeout(() => editor.removeEventListener('paste', stopPaste, true), 0);
    followLink({ href: link.dataset.liveLink, wiki: link.dataset.wiki === 'true', newTab: true });
  } else followLinkElement(link, true);
});
document.addEventListener('click', event => {
  if (event.button) return;
  if (inlineVideo(event.target) && active()?.showTerminal) {
    const tab = active();
    tab.showTerminal = false;
    if (tab.expanded === 'terminal') tab.expanded = '';
    update();
  }
  const edit = event.target.closest('[data-edit-word]'); if (edit) { editWords(edit.dataset.editWord); return; }
  const shop = event.target.closest('[data-merch-store]'); if (shop) { merch.open(shop.dataset.merchStore).catch(error => notice(error.message)); return; }
  const link = event.target.closest(linkSelector);
  if (link) {
    if (!event.defaultPrevented) {
      event.preventDefault();
      followLinkElement(link, event.ctrlKey || event.metaKey);
    }
    return;
  }
  if (event.target.matches('.reading-view img')) { previewMarkdownImage(event.target); return; }
  const button = event.target.closest('[data-command]'); if (button) { run(button.dataset.command); return; }
  const tab = event.target.closest(':is(#tabs, #binnamon-tabs) [data-tab-id]');
  if (!tab) return;
  if (event.target.closest('[data-close-tab], [data-close-native-tab]')) {
    Promise.resolve(closeStripTab(tab.dataset.tabId)).catch(error => notice(error.message));
  } else selectStripTab(tab.dataset.tabId);
});
const tabStrip = $('#tabs');
tabStrip.dataset.sharedDesktopTabs = '';
installTabDrag(tabStrip, { move: reorderTab });
installTabDrag($('#binnamon-tabs'), { move: (id, gap) => reorderTab(id, tabs.length + gap) });
tabStrip.parentElement.addEventListener('auxclick', event => {
  const tab = event.target.closest('[data-tab-id]');
  if (event.button === 1 && tab) {
    event.preventDefault();
    Promise.resolve(closeStripTab(tab.dataset.tabId)).catch(error => notice(error.message));
  }
});
tabStrip.parentElement.addEventListener('keydown', event => {
  if (event.target.hasAttribute('data-tab-id') && (event.key === ' ' || event.key === 'Enter')) {
    event.preventDefault();
    selectStripTab(event.target.dataset.tabId);
  }
});
tabStrip.addEventListener('yhwh:activate-last-workspace-tab', () => {
  const tab = tabs.at(-1);
  if (tab) activate(tab.id);
});
let desktopRequestSerial;
tabStrip.addEventListener('yhwh:desktop-tab-state', event => {
  const { selected, tabs: legacyIds, windows, request } = JSON.parse(event.detail);
  if (windows) {
    sharedDesktopTabs = true;
    nativeTabs.clear();
    for (const { id, title } of windows) nativeTabs.set(id, title);
  }
  for (const id of externalLayouts.keys()) {
    if (!(windows ? nativeTabs.has(id) : legacyIds.includes(id))) externalLayouts.delete(id);
  }
  const changed = selected !== externalTab;
  externalTab = selected;
  if (active()) {
    if (changed) {
      update();
      requestAnimationFrame(fitTerminal);
      if (externalTab === null && document.hasFocus()) restoreFocus(active());
    } else if (windows) tabTitles();
  }
  if (request && desktopRequestSerial !== request.serial) {
    desktopRequestSerial = request.serial;
    if (request.command === 'welcome') showBinnamonWelcome();
    else if (request.command === 'new-tab') run('new-tab');
    else if (request.command === 'close-tab' && selected === null) closeTab().catch(error => notice(error.message));
    else if (request.command === 'select-tab' && selected === null) activate(request.id);
    else if (request.command === 'last-tab' && selected === null) activate(tabs.at(-1)?.id);
  }
});
tabStrip.addEventListener('yhwh:desktop-tab-key', event => {
  const tab = active(), combo = event.detail;
  const overlay = document.querySelector('dialog[open]');
  if (keysBlocked(event, overlay)) return;
  if (cdShortcut(combo)) return;
  const shortcut = desktopKeys(tab.config).find(key => key.combo === combo);
  if (!shortcut) return;
  forwardedMailKeys.add(event);
  recordMailShortcut(event, shortcut.action);
  shortcutHistory.push({ combo, context: '', action: shortcut.action,
    label: commands.get(shortcut.action)?.name || shortcut.action, time: Date.now() });
  run(shortcut.action);
});
function renderFileSelection(tab) {
  const list = $('#file-list');
  list.querySelector('#active-file-row')?.removeAttribute('id');
  const selected = new Set();
  let cursor;
  for (const row of list.querySelectorAll('[data-path]')) {
    const { path, parent } = row.dataset;
    const marked = parent !== 'true' && tab.selected.has(path);
    if (marked) selected.add(path);
    const current = path === tab.fileCursor;
    row.classList.toggle('selected', marked);
    row.classList.toggle('file-cursor', current);
    if (current) cursor = row;
    if (row.getAttribute('aria-selected') !== String(marked)) row.setAttribute('aria-selected', String(marked));
  }
  if (cursor) {
    cursor.id = 'active-file-row';
    list.setAttribute('aria-activedescendant', cursor.id);
  } else list.removeAttribute('aria-activedescendant');
  if (tab.selected.size !== selected.size) tab.selected = selected;
  const count = $('#file-count'), multiple = selected.size > 1;
  count.hidden = !multiple;
  count.textContent = multiple ? `${selected.size} selected` : '';
  $('#files').dataset.multiSelection = String(multiple);
  const mode = $('#files [data-command="files-select-mode"]');
  mode.hidden = boot.interface !== 'mobile';
  mode.title = tab.fileSelectionMode ? 'Done selecting' : 'Select files';
  mode.setAttribute('aria-label', mode.title);
  mode.setAttribute('aria-pressed', String(Boolean(tab.fileSelectionMode)));
  const icon = fileIcons[tab.fileSelectionMode ? 'done' : 'select'];
  if (mode.innerHTML !== icon) mode.innerHTML = icon;
  tab.fileToolSelection?.();
}
function setFileSelectionMode(enabled, tab = active()) {
  tab.clickedDirectory = null;
  tab.fileSelectionMode = enabled;
  renderFileSelection(tab);
}
function selectFileRow(tab, row, { toggle = false, range = false } = {}) {
  const { path, parent } = row.dataset;
  const anchor = tab.fileSelectionAnchor || tab.fileCursor;
  tab.fileCursor = path;
  if (range && anchor) {
    const rows = [...$('#file-list').querySelectorAll('[data-path]')];
    const first = rows.findIndex(item => item.dataset.path === anchor), last = rows.indexOf(row);
    if (first >= 0) {
      tab.fileSelectionAnchor = anchor;
      tab.selected = new Set(rows.slice(Math.min(first, last), Math.max(first, last) + 1)
        .filter(item => item.dataset.parent !== 'true').map(item => item.dataset.path));
      renderFileSelection(tab);
      return;
    }
  }
  tab.fileSelectionAnchor = path;
  if (!toggle) tab.selected = new Set(parent === 'true' ? [] : [path]);
  else if (parent !== 'true') {
    if (tab.selected.has(path)) tab.selected.delete(path);
    else tab.selected.add(path);
  }
  renderFileSelection(tab);
}
function selectAllFiles() {
  const tab = active();
  tab.clickedDirectory = null;
  const list = $('#file-list');
  const rows = list.querySelectorAll('[data-path][data-parent="false"]');
  tab.selected = new Set(Array.from(rows, row => row.dataset.path));
  if (list.contains(document.activeElement)) list.focus({ preventScroll: true });
  renderFileSelection(tab);
}
function openNavigatorFile(filename, tab, binaryAction, fromSelection = false) {
  const { cwd, mode } = tab;
  const mobile = boot.interface === 'mobile';
  // A preview can move the file row or put a save prompt over it.
  const needsClickWindow = mode === 'cd' || paneLayout(tab).filesExpanded || tab.dirty;
  const previewAfter = needsClickWindow ? performance.now() + 500 : 0;
  return openFile(filename, tab, {
    keepDirectory: true, edit: mode === 'ed' || mode === 'cd', previewAfter,
    binaryAction: mobile ? undefined : binaryAction,
    isCurrent: () => tab === active() && tab.cwd === cwd && tab.mode === mode
      && (!fromSelection || tab.fileCursor === filename),
  });
}
function openFileRow(row, tab = active()) {
  return row.dataset.directory === 'true' ? navigateFiles(row.dataset.path, tab)
    : openNavigatorFile(row.dataset.path, tab, 'external');
}
async function openFileSelection(rows, tab) {
  if (tab.openingSelection || !rows.length) return;
  if (rows.length === 1) return openFileRow(rows[0], tab);
  tab.openingSelection = true;
  const failures = [];
  try {
    for (const { dataset: { path, directory, parent } } of rows) {
      if (parent === 'true') continue;
      try {
        if (directory === 'true') await newTab(path);
        else await openFile(path, tab, { newTab: true });
      } catch (error) { failures.push(`${basename(path)}: ${error.message}`); }
    }
  } finally { tab.openingSelection = false; }
  if (failures.length) throw new Error(failures.join('\n'));
}
$('#file-list').onclick = event => {
  if (event.button !== 0) return;
  const tab = active(), previous = tab.clickedDirectory;
  tab.clickedDirectory = null;
  const row = event.target.closest('[data-path]');
  if (!row) {
    tab.selected.clear();
    tab.fileCursor = tab.fileSelectionAnchor = undefined;
    renderFileSelection(tab);
    return;
  }
  if (event.target.closest('[data-expand-folder]')) { toggleFolder(row).catch(error => notice(error.message)); return; }
  if (event.target.closest('[data-row-menu]')) { fileMenu(row.dataset.path, { folder: row.dataset.directory === 'true' }).catch(error => notice(error.message)); return; }
  const { path, directory } = row.dataset;
  const toggle = event.ctrlKey || event.metaKey || tab.fileSelectionMode;
  selectFileRow(tab, row, { toggle, range: event.shiftKey });
  $('#file-list').focus({ preventScroll: true });
  if (toggle || event.shiftKey || event.altKey) return;
  if (boot.interface !== 'mobile' && directory !== 'true') {
    if (event.detail <= 1) openNavigatorFile(path, tab, 'preview', true).catch(error => notice(error.message));
    return;
  }
  if (boot.interface !== 'mobile' && event.pointerType !== 'touch') return;
  if (directory === 'true' && previous !== path) {
    tab.clickedDirectory = path;
    toggleFolder(row, true).catch(error => notice(error.message));
  } else openFileRow(row, tab).catch(error => notice(error.message));
};
$('#file-list').ondblclick = event => {
  if (boot.interface === 'mobile' || event.target.closest('button') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const row = event.target.closest('[data-path]');
  if (row) openFileRow(row).catch(error => notice(error.message));
};
$('#file-list').onauxclick = event => {
  if (event.button !== 1) return;
  const row = event.target.closest('[data-path]');
  if (row) { event.preventDefault(); openRequest({ path: row.dataset.path }).catch(error => notice(error.message)); }
};
$('#file-list').oncontextmenu = async event => {
  const row = event.target.closest('[data-path]:not([data-parent="true"])');
  if (!row && !fileRail) return;
  event.preventDefault();
  const tab = active(), point = { x: event.clientX, y: event.clientY };
  tab.clickedDirectory = null;
  if (row && !tab.selected.has(row.dataset.path)) selectFileRow(tab, row);
  if (fileRail) {
    const items = fileRail.items();
    if (row?.dataset.directory === 'false' && tab.selected.size === 1) {
      const path = row.dataset.path;
      if (await mediaPreviewAvailable(path)) {
        items.push(['Preview in YHWH', () => openFile(path, tab, { keepDirectory: true, previewMedia: true })]);
      }
      items.push([ui('open-in-desktop-application'), () => call('file:external', path)]);
    }
    if (tab === active()) showDirectoryMenu('File transfers', items, point);
    return;
  }
  const paths = selectedPaths(tab);
  if (paths.length > 1) {
    const rows = [...$('#file-list').querySelectorAll('.selected')];
    showDirectoryMenu(`${paths.length} selected`, [
      ['Open in new tabs', () => openFileSelection(rows, tab)],
      ['Rename…', () => run('files-rename')],
      ['Copy', () => { clipboardFiles = { paths, cut: false }; }],
      ['Cut', () => { clipboardFiles = { paths, cut: true }; }],
      ['Move to Trash…', () => trashFiles(paths)],
    ], point);
  } else fileMenu(row.dataset.path, { folder: row.dataset.directory === 'true', point }).catch(error => notice(error.message));
};
let typeAhead = '', typeTimer;
installFileDrag({
  list: $('#file-list'), currentDirectory: () => active().cwd, move: moveToDirectory, notice,
  parentButton: $('#files [data-command="parent"]'),
  parentDirectory() {
    const tab = active(), root = tab.worldRoot || tab.systemRoot;
    const directory = parent(tab.cwd);
    if (directory !== tab.cwd && withinPath(directory, root)) return directory;
  },
  pathsFor(row) {
    const tab = active();
    tab.clickedDirectory = null;
    if (!tab.selected.has(row.dataset.path)) selectFileRow(tab, row);
    return selectedPaths();
  },
});
function iconRowStep(rows, current, direction) {
  if (current < 0) return rows[0];
  const origin = rows[current].getBoundingClientRect();
  const center = origin.left + origin.width / 2;
  let best, height = Infinity, distance = Infinity;
  for (const row of rows) {
    const box = row.getBoundingClientRect();
    const dy = (box.top - origin.top) * direction;
    const dx = Math.abs(box.left + box.width / 2 - center);
    if (dy > 0 && (dy < height || (dy === height && dx < distance))) {
      best = row; height = dy; distance = dx;
    }
  }
  return best;
}
function handleFilesKey(event, target) {
  const list = $('#file-list'), rows = [...list.querySelectorAll('[data-path]')], tab = active();
  let current = rows.findIndex(row => row.dataset.path === tab.fileCursor);
  if (current < 0) current = rows.findIndex(row => tab.selected.has(row.dataset.path));
  const row = target?.closest('[data-path]') || rows[current];
  if ((event.ctrlKey || event.metaKey) && event.key === ' ' && !event.altKey && row) {
    selectFileRow(tab, row, { toggle: true });
    return true;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const icons = tab.filesView === 'icons';
  const vertical = ['ArrowDown', 'ArrowUp'].includes(event.key);
  const page = pageDirection(event);
  let action, selection;
  if (event.key === 'Escape' && (tab.selected.size || tab.fileSelectionMode)) action = () => {
    tab.selected.clear();
    setFileSelectionMode(false, tab);
  };
  else if (event.key === 'ArrowRight' && event.shiftKey && rows[current]?.dataset.directory === 'true' && rows[current].dataset.parent !== 'true') action = () => toggleFolder(rows[current], true);
  else if (event.key === 'ArrowLeft' && tab.folders.get(row?.dataset.path)?.open) action = () => toggleFolder(row, false);
  else if (event.key === 'Home') selection = rows[0];
  else if (event.key === 'End') selection = rows.at(-1);
  else if (page) selection = rows[pageItem(rows, Math.max(0, current), page, list.clientHeight)];
  else if (vertical && icons) selection = iconRowStep(rows, current, event.key === 'ArrowDown' ? 1 : -1);
  else if (vertical || (icons && ['ArrowLeft', 'ArrowRight'].includes(event.key))) {
    const step = ['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : -1;
    selection = current < 0 && step > 0 ? rows[0]
      : rows[Math.max(0, Math.min(rows.length - 1, current + step))];
  } else if (event.key === 'ArrowLeft' && !event.repeat) action = () => navigateFiles(parent(tab.cwd));
  else if (event.key === 'Enter') {
    if (!event.repeat) action = () => openFileSelection(tab.selected.size
      ? rows.filter(item => tab.selected.has(item.dataset.path)) : row ? [row] : [], tab);
  } else if (event.key === 'ArrowRight') {
    if (rows[current]) action = () => openFileRow(rows[current], tab);
  } else if (target && event.key.length === 1) {
    typeAhead += event.key.toLowerCase(); clearTimeout(typeTimer); typeTimer = setTimeout(() => typeAhead = '', 700);
    selection = rows.find(row => row.querySelector('.file-name').textContent.toLowerCase().startsWith(typeAhead));
  } else return;
  tab.clickedDirectory = null;
  if (selection) {
    selectFileRow(tab, selection, { range: event.shiftKey });
    selection.scrollIntoView({ block: 'nearest' });
  }
  if (action) Promise.resolve().then(action).catch(error => notice(error.message));
  return true;
}
const cursorMoves = { left: cursorCharLeft, down: cursorLineDown, up: cursorLineUp, right: cursorCharRight };
function moveWithinPane(direction) {
  const tab = active(), target = document.activeElement, pane = panePath(tab, target)[0];
  if (!pane) return;
  const key = 'Arrow' + direction[0].toUpperCase() + direction.slice(1);
  if (pane.name === 'files') return handleFilesKey({ key }, target);
  if (pane.context === 'editor' && tab.editor) return cursorMoves[direction](tab.editor);
  if (pane.name === 'document' && tab.viewer?.handleKey({ key, target })) return;
  if (pane.name === 'terminal') return;
  const scroll = pane.root.querySelector('.reading-view, #mail-content') || pane.root;
  const step = direction === 'up' || direction === 'left' ? -48 : 48;
  scroll.scrollBy(direction === 'up' || direction === 'down' ? 0 : step, direction === 'up' || direction === 'down' ? step : 0);
}
async function resolveLocation(source, tab) {
  let directory = source;
  const root = tab.worldRoot || tab.systemRoot || '/';
  if (directory === '~' || directory.startsWith('~/')) {
    const home = homeDirectory(tab);
    directory = directory === '~' ? home : join(home, `.${directory.slice(1)}`);
  } else if (directory.startsWith('/') && root !== '/' && !withinPath(directory, root)) {
    directory = join(root, '.' + directory);
  }
  return enteredPath(source, tab, directory);
}
$('#location-form').onsubmit = event => {
  event.preventDefault();
  const tab = active();
  resolveLocation($('#location').value, tab).then(directory => navigateFiles(directory, tab)).catch(error => notice(error.message));
};
$('#location').onblur = event => {
  event.currentTarget.value = event.currentTarget.dataset.current;
  $('#location-form').hidden = true;
};
$('#location').onkeydown = event => {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  event.stopPropagation();
  focusFileManager();
};
$('#file-title').onkeydown = event => { if (event.key === ui("enter")) { event.preventDefault(); event.target.blur(); } if (event.key === ui("escape")) { event.target.value = active().file.name; event.target.blur(); } };
$('#file-title').onblur = async event => { const tab = active(); if (!tab.file || tab.file.viewer === 'video' || tab.file.name === event.target.value) return; try { await renameTo(tab.file.path, event.target.value); } catch (error) { event.target.value = tab.file.name; notice(error.message); } };
$('#home-menu').addEventListener('beforetoggle', event => {
  const button = $('#home-menu-button'), opening = event.newState === 'open';
  button.setAttribute('aria-expanded', String(opening));
  if (!opening) return;
  const bounds = button.getBoundingClientRect();
  event.currentTarget.style.setProperty('--home-left', `${Math.max(8, bounds.left)}px`);
  event.currentTarget.style.setProperty('--home-bottom', `${innerHeight - bounds.top + 6}px`);
});
$('#home-menu').addEventListener('click', event => {
  if (event.target.closest('button')) event.currentTarget.hidePopover();
});
$('#energy-popover').addEventListener('beforetoggle', event => {
  const button = $('#energy-button'), opening = event.newState === 'open';
  button.setAttribute('aria-expanded', String(opening));
  if (!opening) return;
  const bounds = button.getBoundingClientRect();
  event.currentTarget.style.setProperty('--level-right', `${Math.max(8, innerWidth - bounds.right)}px`);
  event.currentTarget.style.setProperty('--level-bottom', `${innerHeight - bounds.top + 6}px`);
  event.currentTarget.style.setProperty('--level-top', `${bounds.bottom + 6}px`);
});
$('#energy-popover').addEventListener('toggle', event => {
  if (event.newState === 'open') $('#energy').focus({ preventScroll: true });
});
$('#energy').oninput = event => {
  const slider = event.currentTarget;
  slider.style.setProperty('--level-fill', `${100 * Number(slider.value) / Math.max(1, Number(slider.max))}%`);
};
$('#energy').onchange = event => {
  const level = unlockedLevels(edition.unlocked)[Number(event.target.value)];
  setEnergy(level.energy).catch(error => notice(error.message));
};

function rememberPane(event) {
  const tab = active();
  const pane = panePath(tab, event.target)[0];
  if (pane?.root.contains(event.target)) {
    promote(tab.focusPath, pane.name);
    tab.focusRevision++;
  }
}
document.addEventListener('focusin', rememberPane);
document.addEventListener('pointerdown', rememberPane, true);

function ownsNativeKey(event) {
  const target = event.target;
  if (target.closest('#terminals')) return true;
  if (target.closest('input, textarea, select, [contenteditable="true"]'))
    return !/^F\d+$/.test(event.key);
  if (['Enter', ' '].includes(event.key) && target.closest('button, summary, a[href], [role="button"]')) return true;
  if (!event.ctrlKey && !event.metaKey && !event.altKey
      && /^(Arrow|Home$|End$|Page| $)/.test(event.key)
      && target.closest('.reading-view, #inbox-view, [data-panel="yhwh-chat"]')) return true;
  return (event.ctrlKey || event.metaKey) && ['a', 'c', 'x'].includes(event.key.toLowerCase())
    && !window.getSelection()?.isCollapsed;
}
function keysBlocked(event, overlay = document.querySelector('dialog[open]')) {
  const tab = active();
  return !tab || event.defaultPrevented || event.isComposing || !!overlay
    || event.target.id === 'workspace-password' || event.target.closest('#language-popover')
    || (event.key === 'Tab' && !(event.ctrlKey || event.metaKey))
    || (typeof $('#directory-menu').showPopover === 'function' && !!document.querySelector('.directory-menu:popover-open'));
}
function dispatchBinding(event, binding, tab, context) {
  event.preventDefault();
  event.stopImmediatePropagation();
  const action = commandFor(binding, context, { commandsOnly: boot.interface === 'mobile' }) || binding.command;
  if (event.repeat && !(binding.spec?.incremental || withinDirection(action) || videoActions[action]?.repeat)) return;
  recordMailShortcut(event, action);
  rememberShortcut(event, context, action, binding.kind === 'exec' ? 'Executable binding' : 'Custom key module', binding.when);
  if (binding.kind === 'panel') {
    moveSplit(binding.spec).catch(error => notice(error.message));
  } else executeBinding(binding, tab, context).catch(error => notice(error.message));
}
function rememberShortcut(event, context, action, fallback, when = '') {
  const combo = fromEvent(event);
  if (combo) shortcutHistory.push({ combo, context, action, when, label: commands.get(action)?.name || action || fallback, time: Date.now() });
}

function cdShortcut(combo) {
  if (externalTab !== null || active()?.mode !== 'cd') return false;
  const view = /^ctrl\/([1-3])$/.exec(combo);
  if (view) cdMode.setView(Number(view[1]));
  else if (combo === 'ctrl/l') cdMode.focus(true);
  else return false;
  return true;
}

window.addEventListener('keydown', event => {
  if (!active() || keysBlocked(event)) return;
  const combo = fromEvent(event);
  if (cdShortcut(combo)) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);

window.addEventListener('keydown', event => {
  if (fromEvent(event) !== 'ctrl/g' || boot?.interface === 'mobile' || externalTab !== null || keysBlocked(event)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!event.repeat) {
    rememberShortcut(event, focusedPane(active(), event.target)?.context || '', 'workspace-shell');
    run('workspace-shell');
  }
}, true);

window.addEventListener('keydown', event => {
  if (event.target.closest?.('.db-navigator')) return;
  const modifier = event.ctrlKey || (event.metaKey && boot?.platform === 'darwin');
  if (!modifier || event.altKey || event.isComposing || event.defaultPrevented) return;
  const direction = { '+': 1, '=': 1, '-': -1, '0': 0 }[event.key];
  if (direction === undefined) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  changeInterfaceZoom(direction);
}, true);

// User bindings and workspace navigation are resolved against the actual
// target. A focused viewer gets its playback keys before workspace defaults.
document.addEventListener('keydown', event => {
  if (event.isTrusted) document.body.classList.toggle('mod-follow', event.ctrlKey || event.metaKey);
  const overlay = document.querySelector('dialog[open]');
  const mobileShell = overlay?.matches('#initial-dialog.initial-command-dialog');
  if (keysBlocked(event, mobileShell ? null : overlay)) return;
  const tab = active(), combo = fromEvent(event);
  if (tab.mode === 'db' && tab.dbWorkspace?.handleKey(event)) return;
  if (combo === 'ctrl/l' && externalTab !== null) return;
  const pane = focusedPane(tab, event.target), embedded = inlineVideo(event.target);
  const context = embedded ? 'video' : pane?.context || '';
  const binding = bindingFor(tab.config, combo, context);
  const layoutStep = binding?.command === 'cycle-files' || (binding?.kind === 'panel' && !binding.spec.incremental);
  if (mobileShell && binding?.command === 'focus-up') {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) { overlay.close(); restoreFocus(tab); }
    return;
  }
  if (mobileShell && layoutStep) overlay.close();
  else if (mobileShell && !isTabCommand(binding?.command) && !['focus-next', 'focus-previous', 'toggle-screen-recording'].includes(binding?.command)) return;
  if (binding?.kind === 'disabled') return;
  const field = event.target.closest('input, textarea, select');
  const composer = event.target.matches('#yhwh-chat-form textarea:not([readonly]):not(:disabled)') ? event.target : null;
  const promptStart = composer?.value === '';
  const custom = customBinding(binding, tab.config);
  if (context === 'video' && !custom) {
    const id = embedded && videoActionForKey(event);
    const action = embedded ? id && (event.repeat && !videoActions[id].repeat ? true : inlineVideoAction(embedded, id))
      : tab.viewer?.root.contains(event.target) && tab.viewer.handleKey(event);
    if (action) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (typeof action === 'string') rememberShortcut(event, context, action, 'Video playback', 'video');
      return;
    }
  }
  if (combo === 'slash' && promptStart && !binding) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) {
      rememberShortcut(event, context, 'slash-commands');
      slashCommands({ fromPrompt: true, composer });
    }
    return;
  }
  if (!binding) return;
  const native = ownsNativeKey(event);
  if (!custom) {
    if (field && ['location', 'back', 'forward'].includes(binding.command)) return;
    if (withinDirection(binding.command) && field) return;
    if (binding.when && native && !(context === 'terminal' || context === 'editor' && !field)) return;
  }
  dispatchBinding(event, binding, tab, context);
}, true);

// Views can handle their own DOM events. Unhandled keys stay with the
// focused pane or the host platform.
document.addEventListener('keydown', event => {
  if (event.target.closest?.('.workspace-mode') || keysBlocked(event)) return;
  const tab = active();
  const pane = focusedPane(tab, event.target);
  const context = inlineVideo(event.target) ? 'video' : pane?.context || '';
  const combo = fromEvent(event);
  if (bindingFor(tab.config, combo, context)?.kind === 'disabled') return;
  if (event.key === 'Escape' && event.target.closest('[data-panel="yhwh-chat"], #inbox-view')) {
    event.preventDefault();
    rememberShortcut(event, context, '', 'Back to the previous view');
    if (tab.focusView === 'inbox' && tab.mailPreview?.id) $('[data-mail-back]').click();
    else if (tab.focusView === 'inbox' && tab.mailPreview) closeMailPreview(tab);
    else focusView('document', true);
    return;
  }
  if (ownsNativeKey(event)) {
    // Find remains available from the PDF's page number and zoom controls.
    if (tab.viewer && tab.file.viewer === 'pdf' && tab.viewer.root.contains(event.target)
        && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && tab.viewer.handleKey(event)) {
      event.preventDefault();
      rememberShortcut(event, context, '', 'Find in PDF');
    }
    return;
  }
  const navigation = historyShortcuts[combo] || (context === 'files' && filesNavigationKeys[combo]);
  if (navigation) {
    event.preventDefault();
    if (!event.repeat) {
      recordMailShortcut(event, navigation);
      rememberShortcut(event, context, navigation, '', 'files');
      run(navigation);
    }
    return;
  }
  const handled = pane?.name === 'files' && event.target.closest('#file-list')
    ? handleFilesKey(event, event.target)
    : pane?.name === 'document' && context !== 'video' && tab.viewer?.handleKey(event);
  if (handled) {
    event.preventDefault();
    if (context !== 'files' || event.key.length !== 1)
      rememberShortcut(event, context, '', context === 'files' ? 'Navigate files' : 'Viewer control', context === 'files' ? 'files' : '');
    return;
  }
  const layout = paneLayout(tab);
  if (event.key === 'Escape' && layout.expanded) {
    rememberShortcut(event, context, 'maximize');
    layout.expanded = ''; update(); restoreFocus(tab); requestAnimationFrame(fitTerminal);
  }
});

document.addEventListener('keyup', event => document.body.classList.toggle('mod-follow', event.ctrlKey || event.metaKey));
window.addEventListener('blur', () => document.body.classList.remove('mod-follow'));

function resizer(selector, panel, position) {
  $(selector).onpointerdown = event => {
    const tab = active(), layout = paneLayout(tab), handle = event.currentTarget;
    if (event.button !== 0 || layout.expanded === panel) return;
    event.preventDefault();
    const { element, minimum, maximum, property, axis } = panelSize(panel);
    const start = position(event), initial = element.getBoundingClientRect()[axis];
    handle.setPointerCapture(event.pointerId);
    handle.onpointermove = current => {
      if (active() !== tab || paneLayout(tab) !== layout) return;
      const size = Math.max(minimum, Math.min(maximum, initial + position(current) - start));
      layout.panelSizes[property] = size;
      applyPanelSizes(tab);
    };
    handle.onlostpointercapture = () => { handle.onpointermove = null; };
  };
}
resizer('.sidebar-resize', 'files', event => event.clientX);
resizer('.terminal-resize', 'terminal', event => -event.clientY);
const terminalResize = new ResizeObserver(fitTerminal);
terminalResize.observe($('#terminal-panel'));
terminalResize.observe($('#reading-stack'));
for (const [selector, id] of [['#files > header', 'files'], ['#terminal-panel > header', 'terminal'], ['#document > header', 'document']]) draggable($(selector), id);
for (const [selector, area] of [['#navigation-area', 'left'], ['#right-panels', 'right'], ['#center-panels', 'center'], ['#terminal-panel', 'bottom']]) {
  const element = $(selector);
  element.ondragover = event => { if (event.dataTransfer.types.includes('application/x-yhwh-panel')) event.preventDefault(); };
  element.ondrop = event => { const id = event.dataTransfer.getData('application/x-yhwh-panel'); if (id) { event.preventDefault(); event.stopPropagation(); try { movePanel(id, area); } catch (error) { notice(error.message); } } };
}

(async () => {
  boot = await call('bootstrap'); words = boot.words;
  for (const button of document.querySelectorAll('[data-command="tty"]')) {
    button.title = 'Terminal (Ctrl+G)';
    button.setAttribute('aria-keyshortcuts', 'Control+G');
  }
  if (boot.interface !== 'mobile') fileRail = installFileRail({ addCommand, active,
    selection: tab => moveRoots(selectedPaths(tab)), copy: copyToDirectory, move: moveToDirectory,
    trash: trashFiles, choose, displayPath, notice,
  });
  if (bridge.desktopWindow) {
    const { controls, reload, maximized } = await bridge.desktopWindow('state');
    if (controls) mountWindowControls(bridge, maximized, () => run('quit'), notice);
    if (reload) addCommand({ id: 'reload-app', name: 'Reload app without saving', run: reloadApp });
  }
  if (boot.nativeTerminal) setInterval(syncNativeTerminal, 100);
  if (boot.externalTerminal) addCommand({ id: 'terminal-external', name: 'Open external terminal', run: () => call('terminal:external', active().id) });
  profiles.render();
  profiles.refresh().catch(error => notice(error.message));
  if (boot.song) songPlayer.update(boot.song);
  if (boot.interface !== 'mobile') addCommand({ id: 'chat-history', name: 'Saved conversations', run: showChatPanel });
  if (boot.terminalAppearance?.theme.background) {
    $('#terminals').style.backgroundColor = boot.terminalAppearance.theme.background;
  }
  $('#merch-shortcut').innerHTML = merch.links();
  try { await openRequest(boot.initial); } catch (error) { notice(error.message); if (!tabs.length) await newTab(boot.home); }
  for (const opening of boot.pending) await openRequest(opening);
  if (bridge.ask) $('[data-command="ask"]').hidden = false;
  if (boot.binnamon) mountBinnamon((...args) => call('binnamon:sync', ...args), changed => bridge.on('binnamon:changed', changed));
  if ('pokeDueAt' in presence) { delete presence.pokeDueAt; savePresence(); }
  mailActivity.sync();
  for (const [id, messages] of pendingTerminal) { if (tabs.some(tab => tab.id === id)) for (const message of messages) terminalMessage(message); }
  pendingTerminal.clear();
  // A small public surface for plugins and interactive inspection. No Node in
  // the renderer; disk operations still cross the explicit preload boundary.
  window.YHWH = { ...pluginAPI(), commands, tabs, active, run, refresh, newTab, openFile, setAnchor, createName: names.create, focusTerminal: revealTerminal };
  if (boot.interface !== 'mobile') setInterval(() => {
    const config = active()?.config;
    if (config) reloadPlugins(config, true).catch(console.error);
  }, 2000);
  const mobile = boot.interface === 'mobile';
  if (mobile) installMan(pluginAPI());
  if (mobile) Object.assign(window.YHWH, { reorderTab, tabTitle, setMailForeground(foreground) {
    mobileMailForeground = foreground;
    mailActivity.sync();
  }, updateMobileHome(home, samuel) {
    if (boot.home === home && boot.samuel === samuel) return;
    Object.assign(boot, { home, samuel });
    update();
  } });
  window.YHWH.initial = installInitial(window.YHWH, {
    get home() { return boot.home; }, mobile, platform: boot.platform, call, promptPath, displayPath,
    settings, changeWorld,
    navigationKey: event => navigationKey(event, 'document'),
  });
  installLogos(window.YHWH, { mobile: boot.interface === 'mobile', call, modal, openBin: (tab, directory) => showFilesAt(directory, { tab }) });
  window.dispatchEvent(new Event('yhwh:ready'));
  if (boot.interface === 'three') {
    try { const { install } = await import(boot.effectsURL); window.YHWH.three = install(window.YHWH); }
    catch (error) { console.error(error); notice('Visual effects could not load. All tools are still available.'); }
  }
})().catch(error => { console.error(error); notice(error.message); });
