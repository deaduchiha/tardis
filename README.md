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
- `bun run build:mac | build:win | build:linux` builds an installer.

## Layout

- `electron/` main process, preload, host connection, auto update
- `src/server/` API handlers (`api/handlers`), business logic (`services`), database (`db`), network (`network`)
- `src/components`, `src/routes` React UI
- `src/constants/permissions.ts` which role may do what; every API route must use `requirePermission`
