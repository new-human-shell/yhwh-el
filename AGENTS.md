# YHWH El

## Desktop launches

Start El and Three through the desktop CLI in a separate session. Return
after spawning and keep terminal streams with the calling shell. Append
app output to the installation prefix's `var/log/yhwh`, with a fallback to
`yhwh/desktop.log` under the XDG state directory when the prefix can't be
written. Keep terminal tools on the caller's streams.

## Desktop branding

Use the Paleo-Hebrew `𐤉𐤄` mark for the desktop launcher and Electron
window icon, and `𐤉𐤄𐤅𐤄` for the title bar. Edit the launcher artwork in
`share/yhwh/assets/icon.svg` and run `node src/tools/icons.cjs` to export
the desktop variants. Keep the title bar's About action and layout.

Use `YHWH` for the installed launcher and `YHWH Development` for the
checkout launcher so Cinnamon can display each name directly.

## About YHWH

Exodus uses its own editable About copy from `etc/default/words.json`.
Set its website link in the Exodus entry in `etc/default/levels.json`.

## Links in Markdown

Live Preview and Reading follow a link on click or tap. Ctrl/Cmd-click
opens it in a new tab. Source keeps a plain click for editing the text.
Ctrl/Cmd-click follows in Source, and adding Shift opens a new tab.
Middle-click opens a new tab in all three modes. In Live Preview, Alt-click
or move the caret into the link to reveal the Markdown for editing. Keep
pointer selection and ordinary clicks on revealed syntax available for editing.

Follow local links through the shared resolver. Preserve the view when
following a link in the same tab, including heading links. A new tab uses
its normal default view. Honor the selected folder root, and resolve
document-relative links from the real target of a file shortcut in the
regular filesystem view. Exercise the gestures in the desktop UI tests,
including middle-click on X11.

## Opening files

Route file opens through the shared workspace and session. Decide whether
to edit from the file's bytes. A single click in the desktop navigator
opens the full editor for text and the workspace viewer for supported
binary types. Double-click or press Enter on a binary file to use the
host's default application. Keep Open in system app available in the
context menu. The PDF preference applies to opens outside these gestures.

Use names, MIME, shebangs and source content to choose a CodeMirror
language. Use Linguist's filenames, suffixes, and interpreters for fallback
hints backed by an available grammar. Register new grammars in
`src/lib/editor-language.mjs`. Edit readable text under its original path
and preserve its encoding on save. Keep explicit media previews, Markdown
modes and embeds, and Root db artifacts available. Run the shared backend
tests and the workspace preview UI test in El and Three after changes.

Keep PDF previews as reading surfaces. Use the tab for the filename and
one compact toolbar for navigation, zoom, outline, search, and viewer
actions. Fit the page to the available pane on open. Keep Fit width and
fullscreen within reach and preserve selectable text in the page itself.
Keep Ctrl+F on PDF search while the viewer has focus.

## Images in Markdown

Render Markdown images and wiki image embeds in Live Preview and Reading.
Resolve existing paths from a shortcut's real document. For an image without
a direct match, read the tab shell's image environment and search
`IMAGE_PATH` in order. Resolve relative entries under `PREFIX` and each
`PREFIXES` entry, or under the tab's working directory if none are set.
Resolve literal `$PWD` and `${PWD}` in configured paths at lookup time.
With `IMAGE_PATH` unset also search `PREFIX/etc`. Search every
`PREFIXES` entry's `etc` recursively. Recursion in `IMAGE_PATH`
defaults to enabled and an explicitly empty `IMAGE_PATH_IS_RECURSIVE`
disables it. Treat note destinations as file names. Center each image on
its own line and keep images within prose inline. The Live
Preview widget keeps the image visible on selection. Enter or Alt-click
reveals the markup for editing, and clicking a selected image opens the
preview dialog. In Source, show the original markup throughout. Run
`node src/tools/default/headless.cjs src/yhwh-default/test/markdown-images-ui.cjs`
after building to exercise the On The Lamb trail and first-line embeds.

Show invalid `PREFIX` paths and edit them in **env → Prefixes**. Send path
expressions explicitly submitted in Files location, Names and Places, the
default directory, the search reference and the environment editor to the
configured shell. Accept ordinary file paths including spaces in those
fields. Keep document lookups on the filesystem.

Read the working bookmark with Bash's builtin `read` and batch completion
names by kind in the prompt hook. Keep the live inventory available after
every shell command.

## Markdown Live Preview

Use Reading as the visual reference. Keep the document editable in place
and reveal the relevant syntax at the caret or on an explicit edit gesture.
Use the reading renderer's sanitized HTML for standalone media and tables.
Keep native media controls interactive and retain their playback on edits
elsewhere. Fences, rules, and quotes keep their source in the editor; hide
their inactive delimiters and use the same typography and margins as Reading.

## Workspace modes

Keep the mode on the app tab. Use ls for the ordinary side pane and ed
to keep the side pane and document visible. Use cd for directory
navigation across the whole work area. Reuse the tab's cwd, working
shell, and directory history. Open folders in cd on one click.
Ctrl+1, Ctrl+2, and Ctrl+3 select Icons, List, and Details.

Use tty for the tab's existing Unix terminal at full size. Keep the
live shell and its scrollback when switching modes. Ctrl+G returns to the
mode that opened tty. Run command-line agents in that shell. Keep Ctrl+P
available throughout the work area. Keep display sizes under /etc and
use the yhwh settings to control mail, media, merch, and house reminders.

## Exodus entry

Open the masked Sinai password dialog for desktop Exodus authorization.
Use the Root wallpaper at `share/yhwh/assets/sinai.png` in the dialog.
Validate through system sudo and keep the resulting grant in the app tab.
Show the Exodus welcome and its OS pitch after authorization. Open a
welcome tab when a document is already open so it stays available.
Keep the `/mnt/sinai` file view behind its own confirmation. After
`make build`, test with fixture credentials using
`node src/tools/default/headless.cjs src/yhwh-default/test/exodus-auth-ui.cjs`.

## Song playback

Keep the title-bar player for background audio. Show its loading icon until
mpv starts playback. Open song videos through `/media`, above the thumbnail
grid. Use the current audio track or the first song in the mode's catalog.
Use the video ID in each YouTube URL for its embed and thumbnail. For a
bundled video, keep a JPEG still with the same basename. Release embedded
players when the media pane is hidden.

## Pane shortcuts

Use Left, Down, Up, Right and H, J, K, L as matching directions.
Alt+Shift moves an existing divider by the configured pixel step and
keeps focus. Ctrl+Shift steps Files or Terminal through hidden, split,
and maximized. Keep these chords on the shared pane commands. Open Hotkeys
from **/lib** or **F12** to inspect and rebind each chord. Native desktop
sessions forward the arrows by default.

## Root db

Keep db on the repository's Make interface. Discover only physical
two-level Git checkouts with Root's `gits` and `makes --if db`. Each
application tab owns its checkout, navigator history, and open review.
Use the application tabs for parallel reviews. Use the existing Markdown
editor and PDF viewer. Keep website previews in a
separate Electron guest and serve the declared publication directory on
loopback. Drafts live in the selected repository as `EDITING-before.md`,
`EDITING-after.md`, and `EDITING-site.json`. Keep the before snapshot
from the first review while the author is working. Website operations
identify the page source, selector, field and before and after values.

## Manual pages

Use the selected tab’s exported environment and working directory to
discover the effective manual paths. Include all of them by default.
Turning off Global keeps the paths under that shell’s HOME. Browse by
section and complete names by prefix. A name without a section uses
the system man command’s section order. Format pages with the tab’s
man command so installed aliases and translations work.

## Ask

Share `src/yhwh-default/app/ask.cjs` between the desktop **ask** button and
Root's `bin/ask`. Read the active workspace when Ask opens. Prefer the
enclosing Root checkout for its nested repos. Keep the proposal request in
`etc/workflow/ask.txt` and run Codex read-only on an empty queue.
Accept and edited accept write the chosen document. Reject advances the
queue. Store the queue by workspace and destination in Git metadata.
Run `make test` for backend verification. After building, run
`node src/tools/default/headless.cjs src/yhwh-default/test/ask-ui.cjs` to
exercise the desktop flow with a fixture agent.

## Environment

Read the authored env sketch in the Root checkout at
`doc/yhwh-env-prompt.md`. The original is archived under
`notarealdeveloper/var-yamr/20261214-YHWH-ENV-PROMPT.md`.

Read the environment from the shell and show its home paths as `~`. Preserve
original spellings and literal tildes during edits. Keep the Env tabs All,
Prefixes, Paths, CDPATH, and ~/.rc. Make prefix-provided rows grey and keep
their order and enabled state editable.

Use ordinary shell commands in `$PREFIX/etc/rc`. Link `~/.rc` through
`$PREFIX/etc/.rc` to that file and show its source in the ~/.rc tab.
Evaluate the file in the shell to recover the settings. Commit only
`etc/rc` in the prefix repository with `etc/rc` as the entire commit
message. Apply edits to open Bash tab shells at their prompts. Keep
app-specific shell settings in the YHWH user configuration as
`settings.rc`.

Use each enabled prefix's `bin` and `lib/bash` on PATH and source its Bash
completion files. Add `lib` to LD_LIBRARY_PATH and `lib/python` to
PYTHONPATH. Project MANPATH from the relative entries in MANDIRS, which
defaults to `etc/man:share/man`. Keep `prefix(7)`, `prefixes(7)`, and
`rc(5)` aligned with the implementation.

## Clouds

Keep the cloud action on the left rail and in the command palette. Browse
WebDAV and preview remote files in El. Open paired directories as ordinary
local tabs. Keep sync in the main process so closing a tab leaves it running.
Use Electron safeStorage with a system keyring or keep passwords in memory
for the session. Keep credentials out of shortcuts and the renderer's saved state.
Read the Cloud desktop registry from the personal prefix with home config
as fallback. Avoid overlapping sync roots. Offer /mnt/horeb without clearing it
and verify the folder marker before propagating changes on removable drives.
Edit shared sync and transfer code in the sibling yhwh-cloud checkout and run
`make cloud-sync` here to refresh the standalone copy. Test with `make test` and
`node src/tools/default/headless.cjs src/yhwh-default/test/clouds-ui.cjs`.
