# Local Wi‑Fi Shared Database Guide

## Purpose

This document explains how to change Tardis so two or more accountants can use the same data over a local Wi‑Fi network.

It is an architecture and implementation guide only. It does not implement the change.

## Short answer

Yes, this is possible.

Do **not** synchronize two separate database files, and do **not** put the current `.db` file in a Windows shared folder, NAS folder, Dropbox, or other network-mounted folder.

Use one computer as the **Tardis host**:

- The host owns the only database file.
- The database file stays on the host's local disk.
- A central Tardis API runs on the host.
- Every installed Tardis desktop app connects to that API through Wi‑Fi.
- The host can also run the desktop app and act as one of the clients.

This gives every accountant the same invoices, customers, products, bank balances, and users without attempting to merge databases.

```text
Accountant 1 desktop app ──┐
                           ├── Wi‑Fi/LAN ── Tardis API on host ── local Tardis.db
Accountant 2 desktop app ──┘
```

SQLite itself recommends keeping the SQLite engine and database file on the same machine and putting the network between the app client and an API/proxy. Opening one SQLite file directly from multiple computers can have unreliable locking and can corrupt the database. See [SQLite Over a Network](https://www.sqlite.org/useovernet.html) and [Appropriate Uses for SQLite](https://www.sqlite.org/whentouse.html).

## What “sync” means in this design

There is no background merge between two databases. There is one source of truth.

When Accountant A saves a service invoice, the API writes it to the host database. Accountant B then reads that same invoice from the same API. The second app can refresh immediately through server events, or within a few seconds through polling.

This first version should be **online-on-LAN only**:

- If Wi‑Fi is disconnected, users may view data already cached in the UI, but must not create or edit invoices.
- If the host is off, the other clients cannot work.
- Do not add offline writes and later synchronization in the first version. Offline merging needs conflict resolution, stable globally unique IDs, ordered change logs, and much more testing.

## Current Tardis architecture

The relevant current files are:

- `src/server/db/index.ts` opens a local libSQL/SQLite file with a `file:` URL.
- `src/server/utils/platform-dir.ts` chooses a database path on each computer.
- `electron/main/index.ts` initializes the database inside each Electron app.
- `src/server/api/client.ts` uses an in-process `MessageChannel`.
- `electron/preload/index.ts` connects the renderer to the API inside the same Electron process.
- `src/server/api/router.ts` contains reusable application procedures.
- `src/server/api/handlers/invoices.tsx` contains invoice transactions.
- `src/constants/permissions.ts` currently has only `admin` and `accountant`.

Therefore, installing the current build on two computers creates two independent databases. The apps do not communicate over the network.

There are also several important permission and operational gaps:

1. Every authenticated user currently reaches the invoice create/update/cancel handlers through `authMiddleware`.
2. An `accountant` can submit `sell`, `service`, `repair`, or `buy`, because invoice type is not restricted by a server permission.
3. Product and customer write handlers also use general authentication rather than specific write permissions.
4. An invoice does not record which user created or last edited it.
5. A write in one app does not invalidate React Query data cached by the other app.
6. Backup currently copies the live database file directly. That should be replaced by a database-safe snapshot process before multi-user use.
7. Printing and printer discovery currently run in Electron. If all API calls are moved to the host without separating device operations, a remote user's invoice may print on the host computer.

## Recommended target architecture

### Central components on the host

The host should run:

- A network API process.
- The existing oRPC router and business rules.
- Authentication and authorization checks.
- Database migrations, exactly once during startup or deployment.
- The only read/write connection path to the database.
- Scheduled backups and restore administration.
- A health endpoint such as `/health`.

The host may be a normal office computer, but it must:

- Stay powered on while accountants work.
- Use a wired connection if convenient, or reliable Wi‑Fi.
- Have a reserved LAN IP address, for example `192.168.1.20`.
- Automatically start the Tardis host service after reboot.
- Prevent sleep during working hours.

### Components in every desktop client

Each Electron app should contain:

- The existing React user interface.
- A configurable server URL, for example `https://192.168.1.20:4317`.
- An HTTP oRPC client instead of the current `MessageChannel` transport.
- Local printer discovery and local printing.
- A clear connected/offline indicator.
- A client version sent with requests.

oRPC supports an RPC handler over HTTP, so the existing router can remain the center of the API while its transport is changed. See the [oRPC RPC Handler documentation](https://orpc.dev/docs/rpc-handler).

### Central data versus local device actions

Split procedures into two groups:

| Central host API | Local Electron operation |
| --- | --- |
| Login and users | Discover printers |
| Customers | Select a local printer |
| Products and stock | Render/print on the current computer |
| Invoices | Open local save dialogs |
| Banks and balances | Store local printer preferences |
| Analytics | |
| Backup scheduling and restore control | |

The client may request invoice data from the host, but the final printer command should execute on the client computer unless the user explicitly selects a host-attached shared printer.

## Suggested implementation phases

## Phase 1: Define the operating rules

Before coding, record these decisions:

- Which computer is the permanent host?
- Can both accountants see every invoice?
- Can the service accountant edit only invoices they created, or every service invoice?
- Can the service accountant cancel invoices?
- Can the service accountant create customers?
- Can the service accountant see bank names, balances, and analytics?
- What should happen when an invoice is already open on another computer?
- How quickly must changes appear on other screens: immediately or within 5–10 seconds?

Suggested starting policy:

- `admin`: full access.
- `accountant`: normal operational access allowed by explicit permissions.
- `service_accountant`: read the minimum necessary customer/bank information; create service invoices; edit or cancel only their own service invoices while still in an allowed status.
- Only `admin` manages users, backups, currencies, banks, and analytics.

## Phase 2: Separate the network server from Electron

Create a dedicated host entry point, for example:

```text
src/server/network/index.ts
```

Its responsibilities should be:

1. Load server-only configuration.
2. Initialize the database.
3. Run migrations.
4. Start an HTTP/HTTPS listener on a configured LAN address and port.
5. Attach the existing oRPC router to the HTTP handler.
6. Add request logging, request IDs, size limits, timeouts, and a health endpoint.
7. Shut down gracefully after active writes complete.

Only the host process may call `initializeDb()`. Client installations must never initialize a separate operational database.

Do not expose raw SQL or database credentials to Electron renderers. Clients must call business operations such as `createInvoice`, not send arbitrary SQL.

Two packaging approaches are reasonable:

### Option A: One installer with Host and Client modes

- Host mode starts the central service and can also open the UI.
- Client mode asks for the host address and opens only the UI.
- Easier for a small office to distribute one installer.

### Option B: Separate host-service and desktop-client packages

- Clearer security and deployment boundary.
- Easier to auto-start the host without logging in.
- Slightly more deployment work.

For this small installation, Option A is acceptable if the two modes are clearly separated in code and configuration. A standalone host service is cleaner for long-term maintenance.

## Phase 3: Change the client transport

Replace the in-process-only transport in `src/server/api/client.ts` with the oRPC HTTP transport.

The app should obtain its API URL from client configuration, not from a hard-coded source value. Store configuration in the Electron main process or an OS application-data file, not in an editable browser `localStorage` value alone.

Provide a connection screen that can:

- Accept a host name or LAN IP and port.
- Test `/health`.
- Show the server identity so the user does not connect to the wrong host.
- Save the verified endpoint.
- Report useful errors for host off, Wi‑Fi disconnected, certificate invalid, incompatible version, and unauthorized login.

Keep the existing message-port transport only for local device operations, or replace those with narrowly scoped preload APIs.

## Phase 4: Add server-enforced roles and invoice ownership

The UI hiding a button is not security. A modified client can still send a forged request. Every restriction must be checked by the host API.

### Role model

The smallest change is to add a third role:

```text
admin
accountant
service_accountant
```

A more flexible future design would use `roles`, `permissions`, and role-permission tables. For three stable roles, the enum approach is simpler.

Add invoice permissions such as:

```text
api:invoices:read
api:invoices:create:sell
api:invoices:create:service
api:invoices:create:repair
api:invoices:create:buy
api:invoices:update:any
api:invoices:update:own-service
api:invoices:cancel:any
api:invoices:cancel:own-service
```

Add separate permissions for customer and product writes instead of using general authentication.

### Schema additions

Add a migration with fields similar to:

```text
invoices.createdByUserId  -> users.id, required for new records
invoices.updatedByUserId  -> users.id
invoices.version          -> integer, default 1
invoices.requestId        -> unique text value for idempotent creates
```

Do not silently invent ownership for old invoices. During migration either:

- Assign old invoices to a documented system/admin user, or
- Leave old ownership nullable and apply a specific legacy-record policy.

An optional `audit_events` table is strongly recommended:

```text
id
userId
action
entityType
entityId
requestId
beforeJson
afterJson
createdAt
```

Do not store password hashes or authentication tokens in audit JSON.

### Service-only enforcement

In the create/update invoice handler:

1. Read the authenticated user from server context.
2. If their role is `service_accountant`, reject every `type` except `service`.
3. On update/cancel, load the existing invoice first.
4. Verify that the existing invoice is a service invoice.
5. If policy is “own only,” verify `createdByUserId === context.user.id`.
6. Check the allowed status transition.
7. Set `createdByUserId` and `updatedByUserId` on the server; never trust IDs supplied by the client.

Apply filters on read endpoints as well if the service accountant must not see other invoice types.

## Phase 5: Make concurrent writes safe

The current invoice handler already uses database transactions, which is a good base. Multi-user traffic adds cases that must be handled explicitly.

### Avoid lost balance and stock updates

Some current logic reads a balance or quantity and later writes `oldValue + delta`. Two near-simultaneous requests must not overwrite one another.

Use one of these server-side patterns:

- Atomic SQL increments/decrements.
- Conditional updates such as “decrement only where quantity is sufficient.”
- Appropriately serialized write transactions.

Return a business error if stock, bank, or invoice state changed before a request could commit. Keep all invoice rows, stock changes, product-unit assignments, and bank changes in the same transaction.

### Prevent duplicate invoices

Each create submission should have a client-generated random `requestId`.

- Store it with a unique constraint.
- If a client retries after a timeout, return the already-created invoice for that `requestId`.
- Disable the submit button while the first request is pending, but do not rely on the UI alone.

This prevents a Wi‑Fi interruption from turning one click into two invoices.

### Prevent silent edit overwrites

Use `invoices.version` for optimistic concurrency:

1. The client reads invoice version 3.
2. It submits an update with expected version 3.
3. The server updates only if the stored version is still 3, then changes it to 4.
4. If another user already created version 4, return a conflict response.
5. Show the user that the invoice changed and require a reload/review.

Do not silently use “last save wins” for financial records.

### Use server time

Audit timestamps and record update timestamps should come from the host. User-selectable invoice dates may still come from form input.

## Phase 6: Refresh data between clients

React Query invalidation only affects the app that performed the mutation. Add cross-client refresh.

For the first release, use:

- Refetch when a window regains focus.
- Refetch invoice lists every 5–10 seconds while visible.
- Immediately update the app that made the change.

Later, add Server-Sent Events or WebSocket notifications:

```text
invoice.created
invoice.updated
invoice.canceled
customer.updated
product.updated
bank.updated
```

Events should contain an entity ID and revision, not sensitive full records. A client receiving an event invalidates the corresponding React Query keys and fetches authoritative data.

## Phase 7: Secure the local network service

“Only on Wi‑Fi” is not enough security by itself.

Minimum requirements:

- WPA2 or WPA3 Wi‑Fi with a strong password.
- No router port-forwarding to the Tardis API.
- Host firewall permits the API only on the private LAN and intended subnet.
- A random, server-only JWT secret.
- Do not use a `VITE_`-prefixed variable for the production server secret, because Vite-prefixed values are intended for client exposure.
- Password hashes and JWT signing remain only on the host.
- Rate-limit login attempts.
- Use short request body limits and validate all input.
- Log login failures, permission denials, invoice changes, backup, and restore operations.
- Do not log passwords, tokens, or complete authorization headers.

HTTPS is recommended because bearer tokens and accounting data should not travel as plain text, even on a LAN. Use a locally trusted certificate or a reverse proxy with a certificate that each client trusts. Do not “solve” certificate errors by disabling certificate verification.

The existing long-lived token design should also gain:

- A server-side token/session revocation mechanism.
- Session expiration appropriate for the office.
- Logout that revokes the session, not only deletes browser storage.
- Password-change behavior that revokes older sessions if required.

## Phase 8: Backups and recovery

The host is now a single source of truth, so backup is mandatory.

Do not copy or replace a live SQLite database file with a normal filesystem copy while clients are writing. SQLite provides safe snapshot approaches such as its [Online Backup API](https://www.sqlite.org/backup.html) and `VACUUM INTO`.

Recommended policy:

- Automated backup every night.
- Additional backup before every migration or application upgrade.
- Keep several daily, weekly, and monthly versions.
- Store at least one copy on another physical device.
- Do not use the backup location as the live database location.
- Encrypt backup media if it can leave the office.
- Regularly restore a backup into a test location and verify it.

A restore should:

1. Put the server into maintenance mode.
2. Block new logins and writes.
3. Wait for active transactions to finish.
4. Close database connections.
5. Preserve the current database as a rollback copy.
6. Validate the selected backup and its expected schema.
7. Restore it.
8. Run an integrity check.
9. Restart the server.
10. Make clients discard stale caches and sign in again if necessary.

Only an admin on the host should be able to restore. A remote Electron file picker must not be allowed to overwrite the host database arbitrarily.

## Phase 9: Deployment and compatibility

Give the host a stable address:

- Prefer a DHCP reservation in the router.
- Optionally use a local DNS name such as `tardis-office.local`.
- Avoid depending only on an IP that the router can change.

Add an API metadata endpoint returning:

```text
serverVersion
schemaVersion
minimumClientVersion
serverId
serverTime
```

The client should refuse unsafe operations when it is incompatible and show an upgrade message.

Upgrade order:

1. Announce a short maintenance window.
2. Make and verify a backup.
3. Stop or place the host in maintenance mode.
4. Upgrade the host and run migrations once.
5. Test health, login, and a read operation.
6. Upgrade clients.
7. Run a controlled write test.

Never let every client independently run migrations against the shared database.

## Failure behavior

The UI must distinguish:

- **Offline:** no connection to host.
- **Unauthorized:** session expired or revoked.
- **Forbidden:** user lacks permission.
- **Conflict:** another user changed the record.
- **Unknown result:** connection was lost after submission; retry with the same `requestId`.
- **Validation error:** request is connected but invalid.
- **Server busy:** a safe retry may be offered.

When disconnected:

- Show a persistent red/offline banner.
- Disable create, edit, cancel, settlement, and other writes.
- Do not pretend an invoice was saved.
- Keep unsent form values locally so the user can copy or retry them after reconnecting.
- Retry a create only with the original `requestId`.

## Verification checklist

### Shared-data tests

- Create a customer on Accountant A and see it on Accountant B.
- Create a service invoice and see the same ID and totals on both computers.
- Restart both clients and confirm the data remains on the host.
- Confirm no operational `.db` file is created or used by client mode.

### Permission tests

- A service accountant can create a service invoice.
- The same user cannot create a sell, repair, or buy invoice by changing the request manually.
- The same user cannot change an existing invoice from service to another type.
- Ownership and edit/cancel rules work for both UI and direct API requests.
- A normal accountant cannot access admin-only users, backups, analytics, or bank writes unless explicitly permitted.
- Audit rows identify the correct user and action.

### Concurrency tests

- Both accountants create invoices at the same time.
- Both invoices affect the same bank without losing either balance change.
- Two users try to edit the same invoice; the second receives a conflict.
- Two users try to use the last unit of the same serialized product; only one succeeds.
- A create request is sent twice with the same `requestId`; only one invoice exists.

### Network-failure tests

- Disconnect Wi‑Fi before submission.
- Disconnect Wi‑Fi during submission.
- Turn off the host during a read and during a test write.
- Reconnect and verify that the result is either committed once or clearly not committed.
- Restart the host and confirm it starts automatically.

### Backup tests

- Create a safe backup while clients are active.
- Restore into a separate test database.
- Run an integrity check.
- Verify users, customers, invoice items, stock, bank balances, and ownership/audit records.

### Printing tests

- Each accountant prints to their own selected printer.
- A remote print does not unexpectedly print on the host.
- Printer settings remain local to each computer.

## Acceptance criteria

The LAN version is ready only when:

- All users read and write one authoritative host database.
- The database file is never opened through a network share.
- Only the host performs migrations.
- Service-only restrictions are enforced by the API.
- Every new invoice records its creator.
- Duplicate submission and concurrent editing are handled safely.
- Other clients see changes within the agreed refresh time.
- Loss of Wi‑Fi never produces a false “saved” message.
- Backups use a database-safe snapshot method.
- A tested restore procedure exists.
- Printing occurs on the intended computer.
- The service is not reachable from the public internet.

## When to move from SQLite to PostgreSQL

For two accountants and modest invoice traffic, one host API with a locally stored SQLite/libSQL database is a reasonable first design.

Consider PostgreSQL behind the same API if:

- The number of simultaneous users grows significantly.
- Writes become frequent and lock contention is visible.
- Reporting queries interfere with operational writes.
- High availability or replication becomes necessary.
- The system expands across multiple offices.

Even with PostgreSQL, clients should call the central API rather than connect directly to the database.

## Final recommendation

Implement this as a **central host API plus desktop clients**, not as file synchronization.

Start with LAN-online operation, explicit roles, invoice ownership, idempotent creates, optimistic edit conflicts, polling, and safe backups. Add real-time events only after the core multi-user transactions and permissions are proven.

The most important first engineering tasks are:

1. Extract the reusable oRPC router into an HTTP host service.
2. Change Electron clients from the local message-port data API to the host URL.
3. Separate central data procedures from local printing/device procedures.
4. Add `service_accountant`, invoice permissions, and creator/audit fields.
5. Harden concurrent stock and bank updates.
6. Replace raw live-file backup and restore behavior.

