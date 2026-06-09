# InvTrack

A small Axum + SQLite web app for tracking vendor invoice days on store calendars.

## Run

```sh
cargo run
```

Open `http://127.0.0.1:3000`.

Optional environment variables:

- `PORT=3001` to use another local port
- `DATABASE_URL=sqlite:invtrack.db` to choose the SQLite database file
- `INVTRACK_STATIC_DIR=static` to choose where CSS and JavaScript are served from

## Install

```sh
make install
```

This installs the app under `~/.local/share/invtrack` and creates a launcher at `~/.local/bin/invtrack`. Make sure `~/.local/bin` is on your `PATH`, then run:

```sh
invtrack
```

## Workflow

Create a store, add vendors with hex colors, select a month, then click a calendar day to add an invoice dot for a vendor. Use `Export PNG` to download the visible month with the store name and vendor color key.
