# Keyboard bindings are files

The desktop, Three and Shaddai clients read bindings from ordinary prefix directories.
The default shell prefix is `~/.yhwh`. The existing app configuration lives in
`${XDG_CONFIG_HOME:-~/.config}/yhwh`; `YHWH_CONFIG_HOME` can select another location.
The app inherits its shipped bindings directly. An empty file in the user's `etc/keys`
disables an inherited binding. Existing custom files retain priority. Unmodified copies
of retired defaults in the user prefix inherit their replacements.

The layers, from least to most specific, are:

1. Shipped `etc/keys`.
2. `/etc/yhwh/etc/keys` (`YHWH_SYSTEM_CONFIG` selects another system prefix).
3. `~/.config/yhwh/etc/keys`.
4. `~/.yhwh/etc/keys` or the prefix selected by `YHWH_USER_PREFIX`.
5. Each existing ancestor `.yhwh/etc/keys`, starting at `/` and ending at the
   current directory. A deeper directory overrides its ancestors.
6. Key directives in the user configuration directory's `settings.rc`. A later line for the same chord wins.

No directory is created in a browsed project. A `.yhwh` prefix is optional.
Tab changes and directory navigation select the corresponding configuration.
**Reload keys**, F5, or **Reload configuration and keys** in the command palette
reread external changes without closing the app or discarding editor buffers.
Profile changes are included in that reload. Shells source their prefix startup
files when they start and can source additional files through a directory hook.
The shell environment retains its ordinary lifetime when leaving a directory.

Shaddai uses the same shipped bindings, overrides, and pane-specific actions.
Its extra console shortcuts live in `etc/shaddai/config.toml`. Executable bindings
receive the same tab-separated context. The terminal runs portable `api.run('command')`
modules. Shaddai can use Alt+number in classic terminals. Ctrl+number requires a
distinct sequence such as CSI-u or modifyOtherKeys.

## Names and behavior

`ctrl/alt/k.js` and `alt/ctrl/k.js` mean the same combination. Modifier names
are `ctrl`, `alt`, `shift`, and `meta`; their order is irrelevant. The last
component names one key. Examples include `ctrl/b`, `ctrl/shift/tab.js`,
`alt/k.js`, and `f5.js`. Punctuation has filesystem-safe names such as
`comma`, `backtick`, `slash`, `backslash`, `period`, `plus`, and `space`.

An executable file is a program, regardless of its suffix. Executable symlinks
work too. A script includes a shebang and executable permission, for example:

```sh
mkdir -p ~/.config/yhwh/etc/keys/ctrl/alt
cat > ~/.config/yhwh/etc/keys/ctrl/alt/u <<'SH'
#!/bin/sh
printf 'Current directory: %s\n' "$PWD"
cat
SH
chmod +x ~/.config/yhwh/etc/keys/ctrl/alt/u
```

The app executes it in the tab's physical working directory. Stdin is a
tab-separated list of context lines: `cwd`, `file`, and repeated `selected`
paths. `YHWH_KEY`, `YHWH_TAB`, and `YHWH_PREFIX` (the binding’s owning prefix) are
environment variables.
The resolved profile environment is inherited. Stdout, stderr, and a nonzero
exit status appear in a plain-text dialog. Programs receive EOF on stdin;
interactive programs belong in the terminal. Executable rows have a `--help`
button that delegates usage text to the program. Captured jobs have a 30-second
time limit and a 1 MiB combined output limit.

A non-executable `.js` file is an ES module running in the isolated interface:

```js
// command: toggle-terminal
export default api => api.run('toggle-terminal');
```

The optional `// command:` line labels the action. `// when: files`,
`// when: terminal`, or `// when: editor` limits it to the file list, terminal, or editor; omission
means any focus. The API includes the existing plugin API (`run`, `notice`,
`refresh`, command/event registration and interface helpers), plus `active`,
`newTab`, and `openFile`. Desktop key modules also receive `keyContext`, the
focus at dispatch (`files`, `terminal`, `editor`, or an empty string). Modules are loaded through a blob URL; relative
imports beside the source file are not resolved. There is no Node integration
in the renderer. Native work belongs in an executable or the existing explicit
bridge operations.

A non-executable empty file disables an inherited combination and lets the
focused control handle it. A non-executable `.sh` or `.py` is identified as
unsupported by the JavaScript host; making it executable with a shebang gives
it an interpreter. The suffix never outranks executable permission.

Within one layer, executables outrank importables, and extensionless files
outrank suffixed importables. Thus a new `ctrl/b` program replaces the copied
`ctrl/b.js` default. Remaining ties resolve in sorted filename order, with the
later file winning and a warning in the dialog. Removing a
user file reveals the inherited binding. Empty files mask it. The GUI refuses
to replace hand-written modules, executables, or symlinks; **Open source** is
the editing route for those files.

## Inspect, search, edit

Open **Hotkeys** from **/lib** or press **F12**, **Alt+?**, or
**Ctrl+Alt+Shift+K** when the host delivers the combination. Search by command
or shortcut. Use **+** to add a combination, select an existing key to edit it,
or use **×** to disable it. **Capture key** looks up a combination directly. Escape exits
capture. **Restore inherited** removes your override. Press **Ctrl+?**
(**Ctrl+Shift+/**) for the shortcut guide where the host delivers that chord.
**Help rebinding recently triggered key combos** opens the latest chords
and the full session history. Select an entry to edit that chord in Hotkeys.
The history clears when the interface closes. Changes use the same directives
you can enter in a text editor.

```sh
# yhwh-key ctrl/alt/k hotkeys
# yhwh-key alt/d location files
# yhwh-key ctrl/shift/b off
```

El, Three, Shdi, Shaddai, and the shared GTK workspace evaluate the
`yhwh_keys` Bash array from `settings.rc`. The array can use ordinary shell
variables, conditionals, and appends.

```bash
yhwh_keys=(
  'ctrl/alt/k hotkeys'
  'alt/d location files'
  'ctrl/shift/b off'
)

files_key=ctrl/alt/f
yhwh_keys+=("$files_key focus-files")
export yhwh_desktop_keys="ctrl/1 ctrl/2 $files_key ctrl/shift/e"
```

The optional last word limits a shortcut to `files`, `editor`, `terminal`, or
`video` and keeps inherited shortcuts available in other panes.
`off` removes the app binding for the chord in that scope. Delete the directive or choose
**Restore inherited** to reveal the lower layers. Each interface can run
the commands it provides. On Android and iOS, edit `/.bshrc` at the workspace root.

Cinnamon and QDE read the effective desktop shortcuts when the session starts.
With no `yhwh_desktop_keys` setting they use Ctrl/Alt+1–9, Ctrl+F,
Ctrl+Shift+B/E/F, and the Ctrl+Shift and Alt+Shift arrows.
Set it to an empty string to release all of those shortcuts to hosted apps.
The desktop accepts modified chords for workspace tab and pane actions.
Ctrl+D, Ctrl+L, Ctrl+Y, and Ctrl+Z reach the hosted app with the default bindings. Use
`yhwh-el --workspace-cli desktop-keys` to see the active registrations.

`export yhwh_workspace_shell=false` keeps bare typing out of the idle workspace
shell. The **sh** control can still open it. El and Three use
`export yhwh_files_focus_pulse=false` to turn off the Files cue after `ls`.

Advanced mode searches text, wildcards, or regular expressions. `ctrl`,
`ctrl/*/k`, and `/ctrl.*shift/` are examples. Invalid expressions produce a
visible message. **Run shell** runs the command with the current effective
list on stdin.

```sh
grep ctrl | grep -v alt
awk -F '\t' '$2 == "exec"'
```

`cd ctrl/alt` and `cd alt/ctrl` enter the same virtual modifier namespace.
`ls` shows all effective binding files involving those modifiers, including
bindings with additional modifiers. `pwd`, `cd /`, `cd ..`, and `cd ./shift`
support browsing. A bare modifier path is root-relative in this virtual view.
Other commands run in the tab's real working directory with the namespace's
list on stdin. The virtual namespace is a view; it is not a FUSE mount.

The same list is available outside the GUI:

```sh
yhwh keys list | grep ctrl | grep -v alt
yhwh keys paths
yhwh keys cd alt/ctrl /path/to/directory
find ~/.config/yhwh/etc/keys -type f
```

The list has one tab-separated line per effective combination, including
disabled entries: combination, kind, command, focus, source filename. The
files and this reusable conversion are the configuration.

## Prefix shell configuration

Every prefix can contain `etc/profile`, a normal Bash source file. It runs
before the scoped `rc` and Three's visual settings. In `settings.rc`, `yhwh_`
assignments set initial app values, and `# yhwh-key` directives bind actions.
The app reads assignments in a noninteractive Bash with `YHWH_CONFIG_ONLY=1`.
Prefix and directory settings can refine those defaults. Profile variables can
configure the layout.

```sh
export yhwh_keys_directory=etc/keys
export yhwh_bashrc_file=etc/bashrc
export yhwh_completions_directory=lib/bash/completions
export yhwh_terminal_font_size=16
```

The effective layout variables select those paths beneath each active prefix.
Profiles execute with `YHWH_PREFIX` set to their prefix; legacy relative asset
paths retain their previous base-directory behavior. `etc/profile` and legacy
rc files follow the existing owner/permissions rules for shell configuration.
On Unix, desktop and Shaddai start Bash by default. New tabs read the host
startup and prefix profiles, then apply the environment in `~/.rc`.
`YHWH_NO_SHELL_RC=1` skips home shell configuration. Set `yhwh_home_rc=no`
in the launch environment or a prefix profile to skip the host rc.
`YHWH_SHELL` selects a different shell.
Windows defaults to PowerShell. **logos** lists active aliases, shell functions,
and executables in the prefix’s bin directory.
Bash-specific prefix completions are loaded only in Bash.

**Manage ~/.rc** in `/lib` opens the startup file. `~/.rc` links through
`$PREFIX/etc/.rc` to the tracked `$PREFIX/etc/rc`. **Connect shell startup**
adds a guarded source line. To connect it by hand, put this line near the
end of `~/.bashrc`:

```sh
. "$HOME/.rc"
```

`yhwh rc --rc-only` installs the setup from the command line. See `rc(5)`
for the startup file format and history.

Desktop Settings writes scoped assignments in `settings.rc` under
`${YHWH_CONFIG_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/yhwh}`. Specific scopes
override broader ones, and later assignments at the same scope win.

To source a file on each successful `cd`, set `yhwh_cd_rc=.yhwh/etc/cd` in
your shell profile. Relative paths are resolved in the new working directory.
The sourced file receives the new and previous directories as `$1` and
`$2`, and can change the live shell environment. Enable this for directories
whose shell files you trust. The existing `yhwh_cd` function runs afterward.

## Default changes and platform boundaries

Ctrl+B cycles the terminal through hidden, the tab's last split height, and
vertically maximized. In Markdown editors, Ctrl+B applies bold formatting.
Ctrl+Shift+B shows the terminal at full height in the main area. Press it again
to hide the terminal. Ctrl+Shift+E cycles Files through hidden, the tab's
small left pane, and maximized. Ctrl+F opens search in a focused PDF
preview and cycles Files elsewhere. Ctrl+D stays with the focused
application. F3 opens text search in the editor.
On Android and iOS, the vertical arrows size the built-in sh when used with
a hardware keyboard.
Ctrl+Shift+F hides both panes to expand the focus area. Press it again to restore
their prior visibility and sizes, including a maximized terminal. These
shortcuts work in app tabs, external application tabs in Binnamon and QDE,
and Shaddai. Ctrl+E reaches the terminal's readline editing.

Ctrl+T opens an app tab; Ctrl+W closes it; Ctrl+Shift+T restores closed directory/file
tabs in reverse closing order. Ctrl+Tab / Ctrl+Shift+Tab and Ctrl+PageDown /
Ctrl+PageUp cycle app tabs from every pane, including the terminal.
Ctrl+Shift+backtick toggles the terminal, just like Ctrl+backtick. Each app
tab has one shell; exiting it hides the panel, and reopening starts a fresh
shell. Ctrl+Shift+W remains Quit.
Ctrl+1–9 and Alt+1–9 select tabs by position from Files, the editor, Terminal,
Big Shell, and Eternal. In Binnamon and QDE, the numbers follow the full tab
bar, including native applications and Binnamon's Desktop tab when it is
visible. The shortcuts also work while a native application has focus.
Pressing a number with no tab leaves the selection where it is.
The Files toolbar and command palette switch between icon and list view.
Ctrl+Shift+PageUp / PageDown move the active tab. Middle-click closes a tab.
Dragging reorders tabs. Closing the selected tab activates its right neighbor,
or its left neighbor at the end of the bar. Closing a background tab retains
the selection. Closing the final graphical workspace tab opens Welcome after
the normal unsaved-file check.
Reopening starts a new shell, since the closed shell process has exited.

| Action | El and Three defaults |
| --- | --- |
| Move left, down, up, right in the current pane | Ctrl+H/J/K/L |
| Move focus left, down, up, right | Alt+H/J/K/L |
| Move a visible divider left, down, up, right | Alt+Shift with Left/Down/Up/Right or H/J/K/L |
| Show or maximize Files / restore or hide Files | Ctrl+Shift with Right or L / Left or H |
| Show or maximize terminal vertically / restore or hide terminal | Ctrl+Shift with Up or K / Down or J |
| Focus Editor, Files, Terminal | Ctrl+Alt+1/2/3 |
| Cycle Files, Shell, and main pane | F6 / Shift+F6 or Ctrl+F6 / Ctrl+Shift+F6 |
| Open sh | Ctrl+Alt+I |
| Maximize or restore the focused pane | Alt+Enter |
| Edit the Files location | Alt+O |
| Go back or forward in folder history | Alt+`[` / Alt+`]` |
| Visit the parent from Files | Alt+Backspace |

The divider moves one step while keeping focus and the draft in place.
**Settings → Pane sizing** controls the step. Cinnamon and QDE forward the
shifted arrows to YHWH by default, including when a native tab has focus.
Ctrl and Alt arrows without Shift go to the focused control. Shell and agent
input also receives Ctrl+H/J/K/L. Alt+`[` returns one level from a letter,
catalog, or inbox.
Ctrl bindings are literal. A `meta` file can define a separate Command binding
on macOS.

App-wide bindings work throughout the workspace. Pane shortcuts use the
focused pane. When a video has focus, Left and Right seek 10 seconds with or
without Alt. Shift changes the jump to 3 seconds, Ctrl to 60 seconds, and
Ctrl+Alt to 5 minutes. Up and Down adjust volume, Space toggles playback,
`M` toggles mute, `[` and `]` change speed, `F` toggles fullscreen, and `Q`
closes the video in the main pane.
Opening a viewer focuses it. Closing a pane restores the most recently used
visible surface. Selecting a tab restores focus within that tab. Text fields,
the terminal, and modal dialogs retain their normal input behavior.

Android and iOS share key capture, search, bundled defaults and tab behavior
when their hardware keyboard delivers the combination. Shell pipelines and
arbitrary executable bindings require desktop process APIs. Closing the last
mobile tab leaves a usable blank tab. Shaddai reads the same prefix overrides,
executes programs, and resolves simple command references against its action
list. The outer terminal determines which modified keys Shaddai receives.
Browser modules need a graphical JavaScript host. Obsidian uses the same
numbered shortcuts within its current document tab group and its own dividers
for resizing. Open **YHWH Hotkeys** in the command palette or YHWH plugin
settings to configure supported actions. Linux and macOS use `yhwh` on PATH
to edit `settings.rc`. Mobile Obsidian writes `.bshrc` at the vault root.
