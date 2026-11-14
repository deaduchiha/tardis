# Tardis

Electron desktop app for a repair and parts shop: invoices, purchases, stock, repairs, payroll, checks, banks and printing. Persian UI.

## How it runs

- One PC is the **host**. It owns the SQLite database and serves the API on the shop network (`/rpc`, port set in setup).
- Other PCs are **clients**. They find the host automatically and print through the host's printers.
- On a fresh database the login page asks for the first user, who becomes the owner (`sudo`). There are no default accounts.
- The token signing key is generated on first run and stored in the app data folder (`jwt-secret`). It is not in the bundle.

## Develop

```bash
bun install
cp .env.example .env
bun run dev
```

- `bun test` runs the tests (real SQLite test database, no mocks of the API layer).
- `bun run check` runs lint, format check and typecheck.
- `bun run db:migrate` generates a migration after a schema change.
- Before building an installer put your `contacts.txt` (`name | phone` per line) in the repo root. It is not committed (customer data); it is copied into the installer and imported once on a fresh install.
- `bun run build:mac | build:win | build:linux` builds an installer.

## Backups

- Press **Backup** in settings for a manual copy. The folder you pick there is also where the host puts a daily automatic copy (last 7 kept), at start and while it keeps running. Pick a USB drive or network share.
- Until a folder is picked, daily copies go next to the database, which does not survive a dead disk.
- A copy is also taken before every start, ahead of database upgrades. If an upgrade fails, the host does not start and shows an error; the data is untouched.

## Layout

- `electron/` main process, preload, host connection, auto update
- `src/server/` API handlers (`api/handlers`), business logic (`services`), database (`db`), network (`network`)
- `src/components`, `src/routes` React UI
- `src/constants/permissions.ts` which role may do what; every API route must use `requirePermission`
