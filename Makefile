.DEFAULT_GOAL := build
PREFIX ?= $(HOME)/.global
NODE ?= node
NPM ?= npm
PYTHON ?= python3
export YHWH_NODE := $(NODE)

.PHONY: deps build run test test-ui check install develop uninstall wheel nix-shell world-install world-develop world-uninstall
src/node_modules/.package-lock.json: src/package.json src/package-lock.json
	@command -v "$(NODE)" >/dev/null && command -v "$(NPM)" >/dev/null || { printf '%s\n' 'Install Node.js 22.12 or newer and npm.' >&2; exit 1; }
	$(NPM) --prefix src ci --include=dev --no-audit --no-fund

deps: src/node_modules/.package-lock.json

build: deps
	$(NODE) src/tools/default/build.cjs

run: build
	./bin/yhwh-el $(OPEN)

test: build
	$(NODE) --test src/yhwh-default/test/*.test.cjs

test-ui: build
	$(NODE) src/tools/default/headless.cjs src/yhwh-default/test/markdown-images-ui.cjs
	$(NODE) src/tools/default/headless.cjs src/yhwh-default/test/ui.cjs src/yhwh-default/test/window-close-ui.cjs src/yhwh-default/test/keys-ui.cjs src/yhwh-default/test/desktop-tabs-ui.cjs src/yhwh-default/test/initial-ui.cjs src/yhwh-default/test/big-shell-ui.cjs src/yhwh-default/test/workspace-command-ui.cjs
	$(NODE) src/tools/default/headless.cjs src/yhwh-default/test/interface-history-ui.cjs src/yhwh-default/test/workspace-preview-ui.cjs src/yhwh-default/test/workspace-pager-ui.cjs src/yhwh-default/test/exodus-auth-ui.cjs
	$(NODE) src/tools/default/headless.cjs src/yhwh-default/test/db-ui.cjs src/yhwh-default/test/db-website-ui.cjs
	$(NODE) src/tools/default/headless.cjs src/yhwh-default/test/ask-ui.cjs src/yhwh-default/test/clouds-ui.cjs
	$(NODE) src/tools/default/headless.cjs src/yhwh-default/test/man-mode-ui.cjs src/yhwh-default/test/environment-ui.cjs

check: test test-ui

install develop: build
	$(PYTHON) scripts/install.py $@ "$(DESTDIR)$(PREFIX)"

uninstall:
	$(PYTHON) scripts/install.py $@ "$(DESTDIR)$(PREFIX)"

world-install: install
	$(NODE) src/tools/desktop.cjs install "$(DESTDIR)$(PREFIX)/lib/yhwh-el"

world-develop: develop
	$(NODE) src/tools/desktop.cjs develop "$(CURDIR)"

world-uninstall: uninstall
	$(NODE) src/tools/desktop.cjs uninstall

wheel:
	$(PYTHON) -m build

nix-shell:
	nix-shell src/yhwh-default/shell.nix

.PHONY: db db-open
db:
	@printf '%s\n' '{"version":1,"kind":"launch","title":"YHWH El","target":"db-open","auto":true,"notes":"Open the desktop app to review its current interface. Use Notes to describe the changes you want to make."}'

db-open: build
	env -u YHWH_DATA_DIR YHWH_DESKTOP_FLAVOR=development ./bin/yhwh-el --desktop-launch

# Keep the desktop DAV bridge and reconciler usable in a standalone clone.
YHWH_CLOUD ?= ../yhwh-cloud
.PHONY: cloud-sync
cloud-sync:
	cp "$(YHWH_CLOUD)/box/sync.mjs" "$(YHWH_CLOUD)/desktop/files.cjs" "$(YHWH_CLOUD)/desktop/dav.cjs" src/yhwh-default/app/cloud/
