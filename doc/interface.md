# Interface

- Start with readable files and an editor, no vault or required narrative. Interface/editor/terminal default to 16/18/15px and remain configurable.
- The quiet grey “Need Some Help?” button opens the God and Man views of the desktop’s mounted sources. The mobile equivalent opens Files and backups.
- Settings use categories, switches, sliders, and bounded numbers; rc remains the advanced escape hatch. Preserve directory scope and handwritten rc.
- On desktop, click a file row to edit text or preview supported binary files. Double-click or press Enter to open a folder or use the system app for a binary file. Ctrl/Cmd+click toggles an item, and Shift+click selects a range. Use the chevron to toggle folder expansion. Use the Files toolbar to switch between list and icon view. Keep filters, scroll positions, and views per tab.
- Ctrl+L in Files and Alt+O expand Files and focus its location field. A focused shell receives Ctrl+L directly. Explicit terminal actions focus the terminal when they reveal it.
- A shell launch inherits the caller’s directory. Launchers use **Settings → Files & editor → Default directory**. Desktop defaults to the user’s home. Mobile defaults to its storage root.
- Ctrl+H/J/K/L move within app panes and Alt+H/J/K/L move between panes. On desktop, Alt+Shift with Left/Down/Up/Right or H/J/K/L moves a visible divider in that direction. Hold the shortcut to repeat it. Ctrl+Shift with either key set steps Files or Terminal between hidden, split, and maximized. **Settings → Hotkeys** edits shortcuts. **Pane sizing** sets the divider step in pixels.
- Use clear tool labels and restrained Unix-style marks, not decorative platform symbols. Keep the first screen quiet.
- The document pane uses Everforest and Noto typography. Markdown Live Preview, Source, and Reading share the six colors from `.obsidian/snippets/ld.css` in dark mode. Light mode uses deeper shades of the same hues for contrast. Markdown notes honor `font-serif`, `font-mono` (or `monospace`), and `large-text` in the frontmatter `cssclasses` field. Reading hides properties, preserves paragraph indentation, and centers images. The image classes `w50`, `w75`, and `w100` set their width.

- Desktop windows start as normal windows; do not force fullscreen or maximization. Autosave starts enabled, remains configurable, and preserves explicit Save/Save as.
- Markdown opens in Live Preview. Inline syntax becomes visible at the cursor and the document remains a single editable CodeMirror buffer. Ctrl/Alt+E toggles Source and Ctrl/Alt+R toggles Reading. In Live Preview and Reading, click a link to follow it or Ctrl/Cmd+click to open another tab. In Source, a click places the caret, Ctrl/Cmd+click follows, and Ctrl/Cmd+Shift+click opens another tab. Middle-click opens a new tab in each view. **Open link at cursor** follows an editor link from the keyboard. Same-tab navigation keeps the current view. A new tab uses its default view.
- Open a book’s `etc/dict` folder as `/` to browse its extensionless vocabulary. Word files open in Reading. Ctrl/Alt+R returns to editing. Wiki links support `[[name|label]]` and `[[note#Heading|label]]`. The editor checks beside the current file and then within the selected folder root. A link with a leading slash starts at that root. A new link tab keeps the same folder root.
- Reading shows one definition per line and labels scoped meanings. Each note has one headword. Kernel notes can give several unmarked meanings. A field adds a line ending in `@ [scope]` while keeping the kernel lines. **Help → Dictionary scopes** explains the shared book scopes and third-party scopes. The same guide is available at `yhwh help dict` and in Shaddai with `:dict`.
- Background saves serialize per buffer, preserve the original newline, and flush when leaving the app or before replacing/closing documents without prompting on normal autosave. Pause on concurrent edits or errors. Never force an autosave over a changed or removed file.
- Each app tab has a shell PTY and can start a separate Eternal PTY. Ctrl+Shift+backtick and Ctrl+backtick toggle the terminal. Ctrl or Alt with 1–9 selects a tab by position. Ctrl+Tab and Ctrl+PageUp/Down cycle app tabs. Shell CLI opens route to the owning tab. The terminal header switches between Terminal and Eternal at the same pane height. Big Shell sends commands to the tab’s terminal shell. Both PTYs can keep running in the background.
- The workspace previews binary images, videos, and PDFs on single click. PDF links and open commands use the PDF preference in Settings. Use the context menu or viewer toolbar to open a file in the system app. CSV, TSV, and SVG open as text on single click. External opens preserve the current buffer and report launch failures.
- Trash actions await context-menu closure before opening confirmation, retain recoverability, and never fall back to permanent deletion. Provide full and relative path-copy actions.

## Directory shortcuts and folder actions

The Files directory row is `一 十 .. ～ ＠ /`. The first two buttons step
back and forward through the tab’s directory history. The remaining buttons
open the parent, home, working bookmark, and root directories. **Set @** at the bottom saves
the current directory as the bookmark. Path labels and tooltips use `~` for home. A guest’s `~` uses
`/root` inside the guest. The God view uses
YHWH’s `/home/yhwh`. A folder view whose home is outside its root uses the
view’s root as home. The Obsidian navigator uses the vault root as home.

The **…** menu assigns the selected folder, or the current folder when none
is selected. `cd` updates only `.`. Setting `@` preserves `.` and `/`. A new
tab starts with `@` set to its opening directory. The `/` setter opens the selected directory as a folder root.

`cwat` prints `@`; `cwat DIRECTORY` sets it. `cd @` and `cd @/subdir`
work in the tab shell and mobile sh. **Confirm bookmark changes** asks for
confirmation when assigning the bookmark from Files.

Add menu items under `${YHWH_CONFIG_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/yhwh}/etc/folder-menu`.
A UTF-8 `.txt` file adds an item named after the file and displays its contents.
The bundled **Hello world** is one such file. Desktop also runs executable
files with the clicked folder as both the working directory and the first
argument. For example, save this as `Show folder` and run `chmod +x 'Show folder'`.

```sh
#!/bin/sh
printf '%s\n' "$1"
```

Reopen the menu to pick up changes. Android and iOS read `.txt` actions from
`/.yhwh/etc/folder-menu` under the app storage root.

## Places and names

Press Ctrl+N to create and open `Nameless` in the working directory. If that
name is taken, YHWH adds a number. On mobile, tap **New file** for the same action.

Open **grep** from the left rail or the mobile menu. Choose **File contents**
to find matching lines or **Paths** to match names and directories. Select
items in Files to narrow the scope, or search from the working directory.
Expand **find filters** for type, extension, size, and date comparisons.
Paths can be searched with the filters alone. Click a matching line to open it
in the editor. Search uses PCRE2 and offers **Stop** while it runs.

Select files or folders and open **sed**, or press F2 with several selected.
Enter a regex and replacement, then review the **Before** and **After** names.
Click **Rename** to apply the preview. In replacements, use `&` for the entire
match and `\1` through `\9` for capture groups.

Open **Add name** from Files or the command palette. Choose **Place** to make a
directory. A civilized place starts with `bin`, `lib`, and `etc`. An
anarchic place starts empty. A custom place records its architecture in
`.arch`.

Choose **Thing** to make a plain file or a name. A plain file goes in the
working directory. Use **Bin** for commands, **Lib** for imports scoped by
language, **Etc** for named text, or enter a custom type to use a directory
of that name. **All** opens a Bash function under `lib/bash` and adds a
same-named command in `bin` and source entry in `etc`.

In Eternal, `/name` opens the same form with **Skill** selected. Codex
skills live at `.agents/skills/NAME/SKILL.md` and Claude Code skills live
at `.claude/skills/NAME/SKILL.md` under the selected directory. `/place`
opens the place form.

Use **Places** to enable a civilized place for discovery. On Unix, the list
is in `${PREFIX_FILE:-$HOME/.config/root/prefixes}`, one absolute path per
line. On desktop and mobile, **Find names** searches the enabled places
by basename in `bin`, `lib`, or `etc`. The Root Enterprise checkout
and `${PREFIX:-$HOME/.global}` are the Unix
defaults. An empty file enables no prefixes. Bash sessions read the file
through Root Enterprise’s Bash startup. The embedded shell looks in
`~/root`, the containing Root Enterprise checkout, and the older `~/src/root`
location. Set `YHWH_ROOT_BASHRC` to point to another copy. The embedded
shell uses `lib/bash/root-init.sh` when the checkout provides it. In an
ordinary Bash session, use `load_prefixes` after editing the profile.

```bash
add_prefix "$HOME/work"       # enable in this shell
import path                  # source the first lib/bash/path.sh in $PREFIXES
del_prefix "$HOME/work"
yhwh name create . place civ work
yhwh name create work thing all hello
yhwh name enable work        # save in the prefix profile
load_prefixes                # apply the saved profile to this shell
```

`add_bin`, `add_lib`, and `add_etc` and their `del_*` counterparts take
directories. `PREFIX_PATHS` defaults to `bin:lib:etc`; omit a category to
skip its search-path additions. Enabled prefixes always expose `lib/bash`.
`up bin lib etc` finds enclosing places and `dn bin lib etc` finds
descendants. Use `--from DIRECTORY` to start elsewhere.

Mobile creates and opens the same ordinary files and keeps its enabled places
inside app storage. Bash and executable commands use the Unix host.

The Man and God file views open the checkout’s `mnt/roots` and `mnt/sinai`
with shared files from `mnt/we`. The separately built system from
`make world` lives at `/mnt/sinai`.

## Editing keys

Use Ctrl on Linux and Windows or Cmd on macOS for editor formatting and search.
**Ctrl+B** and **Ctrl+I** toggle bold or italic in Markdown. Choose
**Insert Markdown link** from the command palette. **Ctrl+Shift+C** inserts a
fenced code block, and **Ctrl+Shift+Q** toggles a blockquote. **Alt+Up/Down**
moves the selected lines. **Tab** and **Shift+Tab** indent and outdent.
**Ctrl+F** searches the active buffer. Click a Markdown task checkbox in Live
Preview to update the source. **Ctrl+B** keeps its terminal shortcut outside
the Markdown editor, and **Ctrl+backtick** opens the terminal from the editor.

## Syntax highlighting

The lower-right picker shows **Auto** and the language it found. Desktop uses
`xdg-mime`, with `file --mime-type` as a fallback. Both desktop and mobile use
known filenames and extensions, executable shebangs, and recognizable HTML,
XML, or JSON for files with generic types. Pick any listed language to override
highlighting in the open buffer. Use **Plain Text** to turn it off.

After choosing a language, open **Why?** to save an explanation locally. Use
the same form to make a language the Auto choice for a filename, extension,
or extension under the file's folder. The explanation is a record for review.
Auto applies explicit rules.

YHWH looks for `etc/editor/languages` under the system, user, and ancestor
`.yhwh` prefixes, in that order. The settings form writes to the user prefix,
normally `~/.config/yhwh` or `$YHWH_CONFIG_HOME`. Rules are UTF-8, one per line,
with tab-separated fields. Blank lines and comments beginning with `#` are
ignored. The last matching rule wins. A fourth field optionally limits a rule
to files under that absolute directory. Old `file_types` settings still work
and are applied before the flat rules.

```text
filename	notes	markdown
extension	logconf	properties files
extension	conf	nginx	/home/abe/sites
mime	text/x-tex	latex
```

Explanations go to `var/lib/editor/language-feedback.tsv` under the same user
prefix. Each row contains the UTC timestamp, path, MIME type, Auto language,
chosen language, and explanation. The rule and feedback files escape literal
backslashes, tabs, CR, and LF as `\\`, `\t`, `\r`, and `\n`.
Android and iOS store the same files in the app's private Library.

## Editing keys

Use Ctrl on Linux and Windows or Cmd on macOS for editor formatting and search.
**Ctrl+B** and **Ctrl+I** toggle bold or italic in Markdown. Choose
**Insert Markdown link** from the command palette. **Ctrl+Shift+C** inserts a
fenced code block, and **Ctrl+Shift+Q** toggles a blockquote. **Alt+Up/Down**
moves the selected lines. **Tab** and **Shift+Tab** indent and outdent.
**Ctrl+F** searches the active buffer. Click a Markdown task checkbox in Live
Preview to update the source. **Ctrl+B** keeps its terminal shortcut outside
the Markdown editor, and **Ctrl+backtick** opens the terminal from the editor.

## Syntax highlighting

The lower-right picker shows **Auto** and the language it found. Desktop uses
`xdg-mime`, with `file --mime-type` as a fallback. Both desktop and mobile use
known filenames and extensions, executable shebangs, and recognizable HTML,
XML, or JSON for files with generic types. Pick any listed language to override
highlighting in the open buffer. Use **Plain Text** to turn it off.

After choosing a language, open **Why?** to save an explanation locally. Use
the same form to make a language the Auto choice for a filename, extension,
or extension under the file's folder. The explanation is a record for review.
Auto applies explicit rules.

YHWH looks for `etc/editor/languages` under the system, user, and ancestor
`.yhwh` prefixes, in that order. The settings form writes to the user prefix,
normally `~/.config/yhwh` or `$YHWH_CONFIG_HOME`. Rules are UTF-8, one per line,
with tab-separated fields. Blank lines and comments beginning with `#` are
ignored. The last matching rule wins. A fourth field optionally limits a rule
to files under that absolute directory. Old `file_types` settings still work
and are applied before the flat rules.

```text
filename	notes	markdown
extension	logconf	properties files
extension	conf	nginx	/home/abe/sites
mime	text/x-tex	latex
```

Explanations go to `var/lib/editor/language-feedback.tsv` under the same user
prefix. Each row contains the UTC timestamp, path, MIME type, Auto language,
chosen language, and explanation. The rule and feedback files escape literal
backslashes, tabs, CR, and LF as `\\`, `\t`, `\r`, and `\n`.
Android and iOS store the same files in the app's private Library.
