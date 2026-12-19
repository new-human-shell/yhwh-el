# YHWH El

Toward a pro-human AI apocalypse. El is the Electron workspace with a file browser, editor, and terminal. It is the default interface for `yhwh open`.

Install the default interfaces with `pip install yhwh`, or install this interface with `pip install yhwh-el`. The first graphical launch prepares the locked npm runtime under `$XDG_CACHE_HOME/yhwh/el` (default `~/.cache/yhwh/el`). Install Node.js 22.12 or newer and npm first. Native Node modules may also need Python 3, a C/C++ compiler, and make. On NixOS use the supplied Nix shell or set `YHWH_ELECTRON` to a native Electron executable.

Run `yhwh el [path]` or `yhwh-el [path]`. The [desktop guide](src/yhwh-default/README.md) covers editing, keyboard shortcuts, shell integration, and the app's inbox.

Use [Connect to a cloud](src/yhwh-default/README.md#connect-to-a-cloud) on the left rail to browse multiple WebDAV servers or link each collection to a local folder. Keep [YHWH Cloud](https://github.com/new-human-shell/yhwh-cloud) running to sync those folders while you edit in El.

From a source checkout, run `make build`, then `make run`. `make install` installs a built copy and `make develop` links the checkout. Both support `PREFIX` and `DESTDIR`. Run `make uninstall` with the same prefix to remove the command and runtime. El provides the source and runtime directories to other interfaces through `yhwh-el --source-root` and `yhwh-el --runtime-root`.

The desktop and workspace code moved here from [the YHWH monolith](https://github.com/yhwhs-sacred-landfill/yhwh-monolith).
