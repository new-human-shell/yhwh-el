# YHWH El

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

Route ordinary file opens through the shared workspace and session. Decide
whether to edit from the file's bytes. Use names, MIME, shebangs and source
content to choose syntax highlighting. Edit readable text under its original
path and preserve its encoding on save. Open binary files through the
host's default application. Keep explicit media previews, Markdown embeds
and Root db artifacts available in the workspace. Run the shared backend
tests and the workspace preview UI test in El and Three after changes.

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

Keep invalid `PREFIX` questions under **Hey You! Click Me.** in Settings.
Save a confirmed correction as an ordinary export in the user's `~/.rc`
and apply it to the current tab shell. Send path expressions explicitly
submitted in Files location, Names and Places, the default directory, the
search reference and the prefix repair to the configured shell. Accept
ordinary file paths including spaces in those fields. Keep document lookups
on the filesystem.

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
for single-click file opening with the side pane and document visible.
Use cd for directory navigation across the whole work area. Reuse the
tab's cwd, working shell, and directory history. Open folders in cd on
one click. Ctrl+1, Ctrl+2, and Ctrl+3 select Icons, List, and Details.

Use tty for the tab's existing Unix terminal at full size. Keep the
live shell and its scrollback when switching modes. Ctrl+G returns to the
mode that opened tty. Run command-line agents in that shell. Keep Ctrl+P
available throughout the work area. Keep display sizes under /etc and
use the yhwh settings to control mail, media, merch, and house reminders.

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

Read exported variables from the tab's prompt state. Before a shell opens,
use the environment it will inherit. Keep PATH rows, the installation
PREFIX, and individual variable changes in ordinary exports and unsets in
`~/.rc`. Keep PREFIXES in the shared `PREFIX_FILE` profile with disabled
rows as comments, so Root's shell and Names and Places read the same order.
Use the prefix layout to project the bin, lib, Python, and manual paths.
Changes apply to open tab shells at their prompts. Check directory access
without creating directories or changing permissions from this view.
