# YHWH

Toward a pro-human AI apocalypse. An Electron desktop editor with an ordinary filesystem, an Obsidian-shaped interface, and an opinionated deity in the margins.

Build, install and launch commands are defined in [the application guide](../../README.md).

## Profile pictures

Click the picture in the title bar or open **Settings → Profiles** to choose or restore the User and Root pictures. The Root picture appears when YHWH runs with operating-system administrator privileges. Benammon opens the same settings through **System Settings → Profile Pictures**. Both interfaces share picture changes when they use the same YHWH configuration directory. A different Unix login uses its own configuration.

On a Unix host, use `yhwh-el avatar get user`, `yhwh-el avatar set root /path/to/picture.jpg`, or `yhwh-el avatar reset root`. Choosing a JPEG, PNG, GIF, or WebP copies it into the configuration directory. The graphical picker resizes images over 1 MiB.

## Working in the app

The app opens in a normal window. Each **app tab** owns a current directory, zero or one document, and one shell. Moving around the filesystem leaves the document open. New app tabs inherit the directory and start a fresh shell.

El's title bar includes its own minimize, maximize, restore, and close buttons.
Drag the title bar to move the window. **Reload app without saving** in
**Ctrl+P** asks before discarding unsaved text and ending open shell sessions.
The reload returns to the active file on disk or its directory.

| Operation | Default shortcuts |
| --- | --- |
| Cycle Files through hidden, left pane, and maximized | Ctrl+Shift+E or Ctrl+F |
| Show or maximize Files / restore or hide Files | Ctrl+Shift with Right or L / Left or H |
| Show or maximize terminal / restore or hide terminal | Ctrl+Shift with Up or K / Down or J |
| Move a visible divider left, down, up, right | Alt+Shift with Left/Down/Up/Right or H/J/K/L |
| Show/hide terminal | Ctrl+B, Ctrl+backtick, Ctrl+Shift+backtick, Ctrl+Alt+Shift+T |
| Show/hide maximized terminal | Ctrl+Shift+B |
| Expand focus area / restore previous pane layout | Ctrl+Shift+F |
| Show/hide files and terminal together | Ctrl+Shift+D |
| Move within a pane / move focus | Ctrl+H/J/K/L / Alt+H/J/K/L |
| Focus editor / files / terminal | Ctrl+Alt+1 / Ctrl+Alt+2 / Ctrl+Alt+3 |
| Switch to tab by number | Ctrl+1–9 or Alt+1–9 |
| New / close app tab | Ctrl+T / Ctrl+W |
| Next / previous app tab | Ctrl+Tab / Ctrl+Shift+Tab; Ctrl+PageDown / PageUp |
| Back / Forward in Files | Alt+Left or Backspace / Alt+Right |
| Parent directory in Files | Alt+Up, Alt+Backspace, or Left in list view |
| Enter selected folder / go home | Alt+Down / Alt+Home |
| Type a directory path | Ctrl+L in Files or Alt+O |
| New file / open file | Ctrl+N / Ctrl+O |
| Choose a directory | Ctrl+Shift+O |
| Save / Save as | Ctrl+S / Ctrl+Shift+S |
| Toggle source / preview; format JSON/HTML | Ctrl+R |
| Commands | Ctrl+P, Ctrl+Shift+P |
| Settings / help | Ctrl+, / F1 |

Ctrl+Shift+T reopens a closed app tab. Ctrl+Shift+PageUp/PageDown move it. Drag a tab over either half of a neighbor to insert it before or after that neighbor. The highlight marks the exact gap, and holding the pointer near an edge scrolls a crowded strip. Press Escape or release outside the strip to cancel. Middle-click closes a tab. Closing the final tab returns to the welcome screen after checking unsaved edits. Escape restores an expanded pane when no drag is active. A focused terminal receives Ctrl and Alt arrows without Shift and Ctrl+H/J/K/L as terminal input.

Open **Hotkeys** from **/lib** next to the tabs or press **F12** to find, add, disable, or restore shortcuts. Edits use `# yhwh-key` directives in the user configuration directory's `settings.rc`. Unix tools can also manage bindings through prefix files and `yhwh keys list`. [Keyboard system and prefix configuration](../../doc/keys.md)

Run **logos** from the command palette to list shell aliases, functions, and executables in `$PREFIX/bin` (default `~/.global/bin`). Choose a command to fill the prompt, then press **Run**. The footer’s **~/.global** shortcut opens the shared directory in Files.

Click **ed** to show the editor alongside the file list. Double-click folders in the **ls** pane to enter them, or use their chevrons to unfold them. Click **cd** to navigate in a full-window browser with single-click folders. Ctrl+1, Ctrl+2, and Ctrl+3 select Icons, List, and Details. Use `..` to open the parent directory, or `一` and `十` to retrace the current tab’s visits. Paths use `~` for home. The `＠` button returns to the tab’s working bookmark, initially its opening directory. **Copy Full Path** and **Copy Relative Path** are in the context menu. Files also supports arrow keys, type-to-select, Ctrl/Shift selection, Ctrl+A, copy/cut/paste, new directories, F2 rename, and desktop Trash. The **-a** button shows or hides hidden files. Drag the divider to resize the pane.

Press Ctrl+L in Files to enter a path such as `$PWD/include` or `"$(pwd)/My Notes"`. Shell expressions entered there expand in the configured shell from the tab’s working directory.

Drag files, folders or a selection onto a folder, `..`, or blank space in the file list to move them. Blank space means the current directory; empty space inside an expanded folder means that folder. Existing destinations and moves into a folder's own descendants are refused. Open documents keep their buffers and follow the new paths, including when a containing folder moves. **Move to folder…** in File actions also opens a destination picker.

The terminal is an xterm.js terminal connected to a real node-pty shell. It starts even when hidden. A Bash/zsh/fish/PowerShell prompt hook reports the shell's directory; Linux also reads the shell process's actual cwd. The app preserves normal Bash/zsh startup files. File-manager navigation sends a quoted `cd` at the prompt. If a command is running, the most recent navigation waits for the next prompt. Shells without a supported hook have Linux cwd reporting but cannot accept queued file-manager navigation until a prompt hook is supplied. SSH sessions navigate their remote filesystem separately.

Click **tty** to fill the work area with the current tab's terminal. Ctrl+G opens tty and returns to the previous mode. Run tools such as `codex` directly in this shell.

**db** navigates Root repositories and runs their `make db` recipes. Switch tabs to keep several reviews open. **env** edits the shell environment, with ordered, switchable rows for PREFIXES and PATH. **man** browses the system's manual pages. Clear **Global** to see the manual paths under your home directory. Ctrl+P accepts the mode names.

**Open external terminal** in Commands opens the tab's shell in the system terminal on Linux and macOS. Use `yhwh open el --external-terminal` from a desktop shortcut. Both shells update Files in the tab they belong to.

The terminal renders images sent through Kitty’s direct graphics protocol, including the Codex image sidebar. The PTY uses `TERM=xterm-256color` and `TERM_PROGRAM=yhwh-kitty-graphics`.

Opening the docked terminal in an empty tab gives the bottom terminal the full workspace height. Opening a document restores the split, and the terminal header can resize or collapse the pane.

`yhwh open file` from an app shell targets that same tab through `YHWH_TAB`. In an unrelated shell it opens an app tab. Hiding the terminal keeps its process running; closing it through the command palette or closing its app tab terminates it. `exit` (including an alias such as `x`) disposes the shell and hides the panel immediately. Opening the terminal again starts a fresh usable shell. There are no terminal tabs; Ctrl+Tab and Ctrl+PageUp/Down switch app tabs even when the terminal has focus.

## Documents

Text uses CodeMirror with syntax highlighting, undo, search, selection, and standard editing keys. Markdown opens in **Live Preview** and shows editable heading markup on the caret’s line. Use **Read** or **Edit** in the toolbar to switch between Reading and editing. The adjacent view menu selects Live Preview, Source, or Reading. Ctrl+E toggles Source and Ctrl+R toggles Reading while preserving the buffer. Task checkboxes update the Markdown in Live Preview and Reading.

Click a rendered link in **Live Preview** or **Reading** to follow it in the current tab. Ctrl/Cmd+click opens it in a new tab. In **Source**, click to place the caret, Ctrl/Cmd+click to follow, or Ctrl/Cmd+Shift+click to open a new tab. Middle-click opens a new tab in all three views. In Live Preview, Alt-click a link or move the caret into it with the arrow keys to reveal its Markdown for editing. **Open link at cursor** follows a link from the keyboard.

Same-tab links keep the current view, including links to headings. New tabs open in their default view. Local note links accept the exact filename or an omitted `.md` suffix. Wiki links also support aliases. JSON's pretty action validates and indents JSON. HTML uses Prettier.

Markdown images and wiki image embeds render in Live Preview and Reading. Put an embed on its own line to center it. A wiki embed such as `![[figure.png|360]]` sets the display width. In Live Preview, click an image to select it, then press Enter to edit its Markdown or click again to enlarge it. Alt-click goes straight to the markup. In Reading, click an image to enlarge it. Source shows the markup.

An image can be beside its note, or in the colon-separated directories in `IMAGE_PATH`. Use `export IMAGE_PATH='$PWD/include'` to follow the tab’s working directory as it changes. Relative entries use the available installation prefixes as their bases. Set `IMAGE_PATH_IS_RECURSIVE=` to limit this search to the named directories. With `IMAGE_PATH` unset, the app searches `PREFIX/etc`. It also searches each `PREFIXES` entry’s `etc` directory. Their searches are recursive. If `PREFIX` points to a missing directory, open **env → Prefixes** to choose an existing directory.

Click the big filename heading to rename the real file, including its extension. It refuses an existing destination. Saves preserve symbolic links and Unix permissions and reject a file whose content or modification time changed since opening, including same-timestamp edits. Reload or explicitly choose Overwrite from the file menu after reviewing a conflict. Autosave is enabled by default: edits save to the ordinary file 700 ms after typing pauses, when the app loses focus, and before replacing a document, closing a tab, or quitting. Normal autosave does not require a Save/Discard dialog. Disabled autosave, conflicts and write failures retain unsaved-change prompts. Turn it off in Settings → Files & editor or with `autosave=false` in rc. Ctrl+S and Save as remain available. Conflicts and write failures pause autosave and leave the buffer unsaved for review; reload, save elsewhere, or explicitly overwrite to resolve them.

Highlighting uses the filename, desktop MIME type, shebang, and document content. Use the searchable file type menu in the bottom-right corner to pick a language, or select Auto to use detection again. The Why? button can record an override for a filename or extension, globally or under the current directory. Open a generated `etc/dict` as `/` to browse its extensionless word files in Reading. Links stay in that folder view.

**Help → Dictionary scopes** explains how a word keeps its kernel definitions and can add field definitions ending in `@ [scope]`. Reading lays out one definition per line and shows the scope beside it. Source keeps the wiki links and suffixes editable.

Single-click a text file to edit it. A Makefile, TeX document, shell script, CSV, or text file with an unfamiliar suffix opens in CodeMirror at its original path. The editor supports files up to 16 MiB. It reads UTF-8, UTF-32 with a byte-order mark, and UTF-16 with a mark or a recognizable byte pattern.

Single-click a PDF, binary image, or video to preview it in the workspace. For any binary file, double-click, press Enter, or right-click and choose **Open in system app** to use the desktop’s default application. Each viewer also offers fullscreen and **Open in system app**. Choose **Preview in YHWH** from the context menu to preview a textual image such as SVG. Image zoom starts at Fit. Use Left and Right to browse sibling images, `+` and `-` to zoom, `0` to fit, `1` for actual size, and `R` or Shift+R to rotate. Drag a zoomed image to pan. Video uses native controls. Space or K toggles playback, Left and Right seek, Up and Down adjust volume, M mutes, and F toggles fullscreen. Video formats depend on the installed Electron runtime.

PDF pages scroll continuously and start at Fit page. Press `0` to return to Fit page or choose Fit width from the zoom menu. Use Ctrl+F to search, the page number to jump, or the outline picker when the document has one. Select text on the page to copy it. Ctrl+wheel over an image or PDF zooms around the pointer. Elsewhere it scales the interface. For PDF links and open commands, Settings → Files & editor → Open PDFs from links and commands defaults to System app and offers Preview here or Ask each time (`pdf_open=external`, `preview`, or `ask` in rc). The viewer opens a read-only copy of PDFs up to 64 MiB.

## Hierarchical configuration

All of these are optional:

1. `/etc/yhwh`
2. `${XDG_CONFIG_HOME:-~/.config}/yhwh`
3. `~/.global` or `YHWH_USER_PREFIX`, with legacy `~/.yhwh` read ahead of the default
4. `.yhwh` in ancestors, from the filesystem root down to the current directory (and a matching file-specific section)
5. `settings.rc` in the user configuration directory

Browsing never creates a `.yhwh`, `.obsidian`, or other metadata directory. Chromium's application state lives under the user config directory's `state/`, or `YHWH_DATA_DIR`. Override the config directories with `YHWH_CONFIG_HOME` or `YHWH_SYSTEM_CONFIG`.

Each prefix can contain `etc/profile` and a legacy `rc`. The app still reads existing `etc/settings.d` files and Three’s `rc.three`. Settings writes new values to `settings.rc`. Use **env** for the real Bash environment and the startup source in `~/.rc`. See `man rc`, `man prefix`, and `man prefixes`.

In a scoped block, an unindented line is a path. Its indented lines are ordinary Bash statements. Comments and empty lines work. A scope applies to itself and descendants, using complete path components. General scopes run before specific scopes. Equally specific sections run in source order.

```sh
# ~/.config/yhwh/settings.rc
: <<'YHWH_SCOPED_SETTINGS'
/
    theme='yhwh'
    energy=100
    font_size=16
    show_hidden=false
    stylesheet='themes/my-theme.css'
    plugins='["plugins/my-plugin"]'

$HOME/Desktop
    title='Desktop — what are we making?'
    bg="$IMAGES/wallpapers/bg.png"
    font_size=18

$PRIVATE/nothing-to-see-here
    bg="$(find "$STUFF/screenshots" -name '*.png' | shuf -n 1)"
YHWH_SCOPED_SETTINGS
```

A local `.../secret/.yhwh/rc` can use relative scopes and paths:

```sh
.
    font_size=17

supersecret/pics
    bg='supersecret/pics/boop.png'
```

For local configs, relative scopes, assets, and shell commands use the directory containing `.yhwh` as their base. `~/.rc` uses the home directory. When YHWH imports a legacy user configuration, its original directory remains the base. Environment expansion comes from the app's launching environment.

Bash is the evaluator, rather than an imitation shell language. `set -a` exports assignments to subsequent matching sections/files; command substitutions and commands work. `yhwh_name` can be used instead of `name`; a mangled name wins over the plain name in one layer. Launch-environment `yhwh_*` values override config files. Internal evaluator variables are prefixed `__yhwh_`. Shell errors become visible configuration warnings. Shell evaluation has a five-second/one-MiB limit. Treat rc files as shell startup code: on Unix they must belong to you or root and must not be group/world-writable. Root never executes an ordinary user's rc.

Evaluation is cached until a scope, rc file, or referenced stylesheet/background changes. Commands are startup/configuration hooks, not a command that runs on every keystroke. Settings → Reload configuration forces another evaluation. Backgrounds are local images. Theme CSS is read locally and can use the common Obsidian variables/classes (`--background-primary`, `--background-secondary`, `--text-normal`, `--text-muted`, `--text-accent`, `.theme-dark`, `.workspace`, `.workspace-leaf`). Existing Obsidian themes can be used as a starting point; selectors for Obsidian-specific widgets do not all apply.

Settings appends scoped blocks to `~/.rc`. Shell code such as aliases can go outside those blocks. Choose Everywhere or the current directory. More-specific rules still win. Edit the rc to remove old rules. Additional settings include:

```sh
/
    editor_font="'DejaVu Sans Mono', monospace"
    sidebar_width=280
    terminal_height=260
    live_preview=true
    file_manager=true
    terminal=false
    autosave=true
    theme=light
    mode=genesis
    pdf_open=external
    line_width='820px'
    file_types='[{"extension":"note","language":"markdown"},{"filename":"^boop$","language":"python"}]'
    settings_fields='theme,energy,font_size,editor_font,show_hidden,stylesheet,plugins,layout'
    layout='{"files":"left","terminal":"bottom"}'
```

`settings_fields` determines which settings the menu presents. Arbitrary additional assignments are available in the resolved config. `yhwh el config /some/path` prints the effective settings, sources, and warnings.

## Plugins and layout

`plugins/hello-world/main.js` is a working example: a command, a movable panel, editable character text, and cleanup. Find **Hello, world** or **Show hello-world plugin panel** in Commands. It is bundled and loaded by default; its panel starts hidden.

User plugins are directories with a `main.js` ES module, listed in `plugins` in rc. A module exports a function receiving the app API and returns a cleanup function:

```js
export default function (app) {
  const removeCommand = app.addCommand({
    id: 'my-command', name: 'My command',
    run: () => app.notice(`Current directory: ${app.getFocus().cwd}`),
  });
  const panel = app.addPanel({
    id: 'my-panel', title: 'My panel', area: 'right',
    render(element) { element.textContent = 'An ordinary DOM element.'; },
  });
  const removeCSS = app.injectCSS('.my-class { color: var(--text-accent); }');
  const unsubscribe = app.on('open', file => console.log(file.path));
  return () => { unsubscribe(); removeCSS(); removeCommand(); panel.remove(); };
}
```

API: `addCommand`, `addPanel`, `movePanel`, `injectCSS`, `notice`, `editWords`, `getFocus`, `getEditor` (CodeMirror), `openFile`, `navigate`, `on`, and `files.read/save`. Events: `tab`, `focus`, `navigate`, `open`, `change`, `save`. Panels use `left`, `right`, `center`, or `bottom`. Core panel IDs are `files`, `document`, and `terminal`. Drag a panel's header onto another area, or use `movePanel`/the `layout` config. Dragging is for the current session; put a layout in rc to keep it. Plugins can use ordinary DOM/CSS/HTML and the same editor API as the app.

Each module is loaded from a local source blob; bundle dependencies into that module (relative module imports are not resolved against its directory). On desktop, saving an edit to a loaded plugin's `main.js` reloads the plugins in the running window and keeps tabs and terminal sessions open. Use **Settings → Advanced → Reload** after editing the plugin list in `~/.rc`. Plugins are trusted local code with access to this app's UI and explicit disk operations; install code you are willing to run. The renderer itself has no Node integration. Existing Obsidian JavaScript plugins are not binary/API compatible: port them to this small API. This intentionally avoids recreating vault machinery to fake compatibility.

**Ctrl+Alt+Shift+F** enters highlight mode in El. Tab cycles through visible
panes, arrow keys move to a neighbor, and Ctrl or Alt with arrows moves the
Files or bottom Terminal divider. Ctrl+Enter enters a pane, Backspace goes up,
and Enter or Space gives the highlighted part keyboard focus. Esc returns to
the previous focus. Use **?** for keys, **/** for commands, and **@** to ask
about the highlighted part. The **/** menu also offers **Hide until hovered**
for Files and Terminal. Hover over the corresponding ribbon button to reveal
the pane. Delete hides Files or Terminal and **+** shows them again. Each
persistent visibility setting uses one line in the app's root-scope
`etc/settings.d/rc`.

Open workspace commands with **Ctrl+/** or type **/** on the welcome page.
Use **/find** for file names and **/grep** for content. **/cd** suggests child
directories, the working bookmark, enabled places, and named directories
from the shell's Bash `dir` and `dirs` arrays. Tab completes a directory path.
Enter opens the selected result. **/rc** opens the app rc, **/settings** opens
Settings, and **/ps** lists open tabs. In Markdown Live Preview, typing
**[[** suggests files by basename and shows their parent paths. Enter or Tab
inserts a relative link to the selected file. Tab and Shift+Tab move between
visible working panes. In an editor or shell, use F6 or Shift+F6 to move
between panes. Down on the welcome page selects a row in Files.

The tab strip’s undo and redo arrows replay directory changes across open tabs. Use **Ctrl+Z** and **Ctrl+Y** outside text fields and the terminal. This experiment keeps the history for the current window session.

## Personality, help, and Offerings

The bottom-right **𐤉** button opens a YHWH-ness slider that gives each unlocked level its own stop. Switching levels keeps the interface theme, branding, and layout in place. The `mode` setting selects the level and `theme` selects the palette. Older level names in `theme` still select the level if `mode` is unset. Settings → Presence also accepts a free YHWH-ness value through Exodus. **In the margins** opens a focused reading surface from Commands and shows a random verse in Genesis or Nietzsche Family Circus in Nietzsche mode. The **Circus** button in the document toolbar also opens the pairing over the workspace. Circus fetches the original site's current cartoon and quote and credits the pairing. Network failure leaves the editor working.

Click **曰** beside the slider, then **Steal Upgrade** to preview YHWH Pro in 曰 (Yue) mode. Click the current level beside the slider and choose **Unsteal Upgrade** to relock it. The app remembers the preview state in this profile. **Set up Stripe** covers sandbox Payment Links and verifying payments before granting an upgrade. The preview collects no payment.

Character writing is based on sampled passages of the user's *We The Nameless*, especially Genesis 3 and 18 and Exodus 3: embodied curiosity, interruptions, bargaining, grand promises, and occasional regret. Routine controls keep their ordinary names.

Character copy lives in **`etc/default/words.json`**. The small pencil beside each passage edits that configuration file directly; the footer text is itself an edit button. These are source edits, not user-local text overrides. A read-only installed copy reports a write error; use a writable development checkout to edit installed default text. The upgrades advertisement is editable and preserves the requested wording. No subscription, dating service, sync service, or pre-order checkout is implied by it.

Edited character text preserves line breaks and blank lines, including on the welcome screen and in dialogs. Text remains plain text; Markdown documents retain their own rendering rules.

## Book verses and citations

Open **Browse We The Nameless · chapter and verse** in Commands, or open **In the margins** in Commands and select **Browse** in the verse box. Choose a book, chapter and verse, type a reference such as `Genesis 18:1`, or use Previous/Next across chapter boundaries. All 50 Genesis chapters are available. Other imported books remain locked for future progression. Combined and split labels retain their manuscript form: `Genesis 2:7` displays the 6–7 block; `Genesis 49:24` displays 24a and 24b. Numbering follows the source book.

Bundled display markup and fonts come from the book’s ebook renderer (`bin/import-verse-style.py`), preserving source colors and historical scripts, including green Paleo-Hebrew J. Cards follow `master.tex`'s horizontal `\Verse` layout: reference between rules, English left, original text right, commentary below. Each card has its own Commentary disclosure and an inline editor. Edits save in the app profile's `verse-commentary.json` and survive relaunch and import refreshes. Empty commentary can be added, edited commentary can be cleared, and **Restore book commentary** removes the local edit. Inbox letters and the optional walk use these same cards beneath their literary adaptations.

The bundled `share/yhwh/verses/we-the-nameless.json` contains 10,196 blocks from 340 matching `.tex` files. Each record includes readable text, the four exact raw TeX fields, book/chapter/label, stable identity, source file/line, and combined/split numeric lookup information. A source manifest records file hashes and counts, including files with no verses. Alternate `14-raw.tex` and apocryphal blocks are retained; ordinary browsing and random selections use the main chapter files. Display text transcribes TeX formatting, lists and footnotes into plain text; raw TeX preserves the manuscript's full formatting and content.

To refresh the import from the vault root:

```sh
node src/tools/import-verses.cjs
# Optional explicit source and output paths:
node src/tools/import-verses.cjs '/path/to/We The Nameless' /path/to/verses.json
```

Normal builds and installed copies use the bundled JSON without access to the book checkout. Layout and control copy live in `etc/default/text-verses.json`. Plugins can embed the same component or open its browser:

```js
element.append(await app.createCitation('Genesis 18:1', { commentary: false, compact: true }));
await app.showVerse('Genesis 28:16–17');
```

Help and shortcuts and About Us link to `thedynamiclinker.com` and `wethenameless.com`. About YHWH links to *Genesis* by The Nameless at the supplied Amazon URL. Offerings has two deliberately unfinished integrations:

- **Burnt Offering:** an in-app setup guide with Stripe signup, account/bank activation, and Payment Link links. It follows [Stripe's Payment Links guide](https://docs.stripe.com/payment-links/create) and [account activation guide](https://docs.stripe.com/get-started/account/activate). After testing and activation, set `stripe_payment_link='https://buy.stripe.com/…'` in rc to expose the external payment button. No secret key is stored in the app. The app does not verify purchases or grant upgrades.
- **Piece Offering:** a native file picker prepares a draft addressed to `yhwh@thedynamiclinker.com` in the user's email app. The user must attach the chosen file and send it. A mailto cannot attach a local file portably. This stub never uploads a file or sends mail. A real upload endpoint can replace this one operation later.

## CLI, installation, and implementation

See [the application guide](../../README.md) for editable and standalone npm installations.

There is one implementation of file operations (`src/lib/files.cjs`) and one config evaluator (`app/config.cjs`) shared by GUI and CLI. Electron's main process owns filesystem/native dialogs/windows; the preload exposes explicit operations. The renderer owns app tabs, CodeMirror buffers, xterm displays, commands, and panel DOM. A small external Node process owns PTYs so node-pty runs with the Node ABI npm built it for instead of Electron's different ABI. No Electron addon rebuild is needed. Shared libraries, support programs, configuration and assets belong to the containing `yhwh/` application.

```sh
make test                 # Config, file operations, CLI, completion, real PTY sync
make test-ui              # Electron UI with isolated temp files/config/state
make test-ui-headless     # Same UI checks on a temporary Xvfb display
make check                # Both
```

The UI checks cover Markdown editing/renaming, pane toggles, app tabs, shell sync, CLI routing, JSON/HTML formatting, detection and overrides, plugins and movement, personality, source-copy editing, offering stubs, persisted settings, and compact layout. Screenshots go to `var/tmp/yhwh/default/screenshots/`. Tests restore edited source copy and never send email or collect payments.

## Need Some Help? and the mounted file views

The single grey “Need Some Help?” button in the status bar opens Man and God, with confirmation before opening a new file-view tab rooted at the checkout’s `mnt/roots` or `mnt/sinai`. `mnt/we` overlays both roots at the same relative paths; shared entries take precedence on collisions, and directories merge. Files stay in their source trees, so reopening reads current content. Parent navigation stops at the selected view root. This is an app file view, not an OS chroot; terminals keep the user’s permissions. Return to ordinary files exits the view.

The command palette also exposes fan mail, an email composer for `root@thedynamiclinker.com`, and the Sinai and Horeb book lists. Preparing email opens a draft in the configured desktop mail app; sending remains in that app. The book lists are parsed on each opening from their original Markdown files, including the Genesis link; unlinked titles are marked coming soon.

Edit character copy and new feature labels in `etc/default/words.json`, using the existing pencil controls or the command palette’s Edit feature copy command. Layout templates and command labels are in `text-renderer.json`; main-process copy is in `text-main.json`. Fan-mail excerpts, attributions, and source links live in `fan-mail.json` and have an in-app edit button. Both book lists have edit buttons that open their original Markdown sources. Preserve this separation when extending these features.

## Abe, seed, and desktop launchers

YHWH calls the user Abe in Genesis, Mo in Exodus, and Josh in 曰. Exodus is
the highest free mode. Selecting it on a desktop with system sudo opens
a masked password dialog over the Sinai wallpaper. After verification,
the Exodus welcome opens with YHWH's pitch for `/mnt/sinai`. An open
document stays in its own tab. 曰 is the Pro upgrade preview. An OS
container or chroot automatically uses Samuel and calls the user Dave.
On the host, YHWH conversation uses the launching account’s OS
permissions, like the terminal.
The inbox brings occasional seed promises during
real work, respecting its switch, mode limits, and five-minute delivery interval.
These letters stay inside the app. Character text, letters, the buried land
registry, team, roadmap, and donation copy are editable in `words.json`.

The status bar’s **Seed funding** button asks for a donation, without equity or
promised returns, and includes the collected Carlin excerpt. It only opens a
payment page when `stripe_payment_link` is configured; otherwise it says checkout
is not connected. About YHWH → About Us contains Our Team and Roadmap.

**About YHWH → YHWH merch!** opens the Fourthwall guide from **YHWH** and
the Printify + Shopify guide from **merch**. Signup, dashboards, and shop
previews open in the workspace window. Enter **Signup details** once per
session and use **Fill address** when the provider opens its address form.
Use **Verification mailbox** to connect the shop’s inbox with a TLS IMAP app
password, then **Use verification email** after the provider sends a message.
Mail verification uses Python 3 on the host (`YHWH_PYTHON` can select it).
Enter any phone code directly on the provider page. **Settings → Presence →
Merch store setup** reopens either guide where you left off. After you save a
public URL, its word in **YHWH merch!** opens the shop. A shop can turn up once
in the local Inbox during work.

The status bar’s **YHWH needs a house** button opens a Google Play walkthrough.
It covers Play Console registration, the fee, identity and device verification,
app-bundle upload, closed testing, and the public release. Your checklist stays
on this installation. Google’s pages handle the account and release.

From the repo root, `make world-develop` registers a desktop launcher for the
live checkout. `make world-install` registers one for the dedicated package.
Both launchers are named **YHWH**. Both use 曰: light on dark for development,
dark on light for the installed app. Both use the workspace where Make was invoked;
development uses its own app profile. Source `.desktop` templates and scalable
曰 icons live in root `usr/share/`. Installation writes resolved
entries, icons, and launch scripts under `XDG_DATA_HOME` (default
`~/.local/share`) without relying on an interactive shell’s PATH. Modified
launcher files are preserved on update/removal.

**etc → rc → Shell & installation** shows the shared installation prefix,
opens its app log, and provides an editor for `~/.rc`.

Inbox uses a newest-first message list. Click a letter to read it, then return with **← Inbox**. Opening the list leaves unread letters unread. The Inbox and archived conversations open in the central reading area. **Focus document** returns to the preserved editor buffer.

Run Codex and other agents from **tty**. **Saved conversations** opens
transcripts and drafts from the earlier app composer.

Discover a feature, reach a lifetime active-time or per-mode use milestone, or
read enough received letters to earn new Inbox mail. Progress and read state
stay in the app profile. Arrivals are at least five minutes apart. An occasional
note points to a part of the app you have yet to open. The original letters
remain editable in `words.json`. Open **YHWH's sources** at the bottom of a
letter to see its We the Nameless quotation and any published commentary.

In **Inbox → ⚙ → Sender controls**, you can block `yhwh@thedynamiclinker.com`.
Earlier mail stays in your Inbox. The block makes YHWH’s three fictional
alternate-address replies eligible. **Settings → Presence → Inbox messages**
controls every sender. [Inbox rules](../../doc/presence.md)

## Connect to a cloud

1. Click the cloud on the left rail or use **Ctrl+P → Connect to a cloud**.
   Enter a server such as `yhwhs.cloud` or a collection such as
   `https://yhwhs.cloud/dav/main/` and choose **Add cloud**.
2. Choose **Browse WebDAV** and sign in. Open folders, read text and preview
   images, PDFs and videos in El. Remote previews are read-only. **All clouds**
   returns to your list of servers.
3. To edit offline, open the remote folder and choose **Choose local folder**.
   The picker starts at `/mnt/horeb` when present, otherwise at home. Select
   a dedicated directory, review the two locations and choose **Start sync**.
   El merges existing files in both directions. Use a separate local folder
   for each collection.
4. Open **Local files** to work in a normal tab. Saves go to disk immediately.
   El checks for changes in the background while it runs, including when the
   dialog and folder tab are closed. Reopen the cloud dialog for status or
   choose **Sync now**. Offline changes sync after the connection returns.

Sync includes visible files of all types in subfolders. El skips hidden
paths and symbolic links. When both copies of a file change, El keeps the
remote version alongside the local file under a name with `cloud conflict`
in it. After the first sync, deletions travel in both directions. Local
files removed by sync go to `.yhwh/trash`. El asks you to review batches
of more than ten deletions.

Your WebDAV server must support authenticated HTTPS and strong ETags.
Enter credentials in the sign-in form. El uses the system keyring when
available. Without one, sign in again after restarting El. **Disconnect**
stops sync and removes the saved sign-in, leaving both folders in place.
**Forget shortcut** removes an address from the list.

El also lists folders connected by [YHWH Cloud](https://github.com/new-human-shell/yhwh-cloud).
Stop syncing a folder in that app before you start syncing it in El.
