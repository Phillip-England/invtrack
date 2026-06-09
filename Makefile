PREFIX ?= $(HOME)/.local
APP_DIR ?= $(PREFIX)/share/invtrack
BIN_DIR ?= $(PREFIX)/bin

.PHONY: install
install:
	cargo build --release
	install -d "$(APP_DIR)" "$(APP_DIR)/static" "$(BIN_DIR)"
	install -m 755 target/release/invtrack "$(APP_DIR)/invtrack"
	cp -R static/. "$(APP_DIR)/static/"
	printf '%s\n' '#!/bin/sh' 'export INVTRACK_STATIC_DIR="$${INVTRACK_STATIC_DIR:-$(APP_DIR)/static}"' 'export DATABASE_URL="$${DATABASE_URL:-sqlite:$(APP_DIR)/invtrack.db}"' 'exec "$(APP_DIR)/invtrack" "$$@"' > "$(BIN_DIR)/invtrack"
	chmod 755 "$(BIN_DIR)/invtrack"
