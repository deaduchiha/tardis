# Supplier bills and job costing

Purchases remain `invoices.type = buy`. Their document status is `draft`, `posted`, or `canceled`. Payment status is calculated from the net active payment amount, independently of document status. Customer invoices retain their existing statuses.

## Workflow

- Save a draft to prepare a supplier bill without receiving stock or recognizing a payable.
- Post to receive products and part lots and recognize the bill's payable. Purchased services do not affect stock.
- Add payments or refunds from the bill detail. Each record has its own bank, date, reference, notes, and request key. The cached `paidAmount` is recomputed transactionally.
- An administrator can void an erroneous payment. Voiding corrects its original bank movement; record a refund for money actually returned by a supplier.
- Refund or void all net payments before canceling a posted bill. Cancellation reverses inventory and removes linked service costs from jobs. A used or referenced part lot cannot be deleted by reversal.
- Edits require the latest bill `revision`. An intervening edit or payment causes a conflict rather than silently overwriting another client's changes. Posted bills cannot return to draft.

## Cost rules

`buy` lines receive products. `buy_part` lines create distinct fixed-cost part lots. `buy_service` lines record purchased services, optionally assigned to a service or repair invoice. A supplier bill can contain lines for multiple jobs. Split a shared supplier charge into separate lines to allocate it.

A part purchase is inventory, not a job cost. Job cost is recognized on consumption using a stored unit-cost snapshot. Editing a job preserves snapshots for retained part lots. Outsourced cost is the sum of linked service lines on posted bills. Supplier payments do not change job profit.

New service/repair invoices derive their `costAmount` cache from parts consumed and outsourced work. Existing invoices retain manual costs as the authoritative profit basis, including unknown (`null`) costs. The legacy job card labels its breakdown as supplemental information; it does not add that breakdown to the manual cost.

General supplier services and workshop part consumption are overhead. Supplier costs linked to canceled jobs are reported separately as canceled-job overhead. Legacy consumable repairs remain expense documents; their original financial meaning is preserved. New consumable repair records are rejected.

Header discounts reduce the amount payable, but are not allocated to inventory or job-cost lines in this release. Enter the negotiated net service amount on the service line. Line-type reports are explicitly before header discounts. Goods returns, supplier credit notes, partial receiving, customer payment records, and overhead dashboard screens are deferred.

## History and migration

Migration `0024_supplier_bills` does not write to `banks.balance`.

- Active legacy purchases become posted, retaining totals, paid amounts, and remaining balances.
- Old paid purchases receive one legacy payment record dated at the bill date. These dates and collapsed payment details are approximate.
- Old draft purchases with a paid amount receive a legacy external payment with no bank movement, preserving their visible remaining amounts.
- Canceled historical purchases are left canceled, including their historical cached paid amount; they have no active migrated payments and no outstanding payable. The payment-cache invariant applies to active posted bills.
- Existing part-usage costs are backfilled from the current lot cost, because actual historical acquisition costs cannot be reconstructed. The `cost_snapshot_backfilled_at` setting records the cutover.
- Historical manual job costs and legacy repair expense flags remain unchanged.

Before rollout, stop old LAN clients and update host and clients together. Back up the database. Never run the application against a production database merely to test a migration.

To verify an existing consistent SQLite backup without changing it:

```sh
bun scripts/verify-supplier-bill-migration.ts /absolute/path/to/backup.db
```

The script migrates a disposable copy and checks every bank balance, bill paid/remaining amount, historical manual cost, and posted-bill payment cache.

Focused checks:

```sh
bun test src/server/services src/lib/invoice-analytics.test.ts src/lib/invoice-cost.test.ts src/lib/purchases src/server/api/handlers/invoice-balance.test.ts
bun run lint
bunx tsc --noEmit -p tsconfig.web.json
bunx electron-vite build
```

Local verification also migrated a disposable read-only-source backup of the configured local database, preserving 3 bank balances, 1 purchase, and 308 historical customer/expense costs. No migration was applied to the live database by this implementation task.

Final automated verification: 190 tests passed, lint completed with warnings, and the Electron production bundle built. The explicit web TypeScript check still reports project-wide Electron declarations and other existing integration errors. The GUI was not launched against the live database.

During implementation, shared UI primitives were concurrently migrated to Base UI. The local-date helper exports were preserved and a small `legacy-render` adapter keeps existing composed links and triggers working with the new primitives. Purchase picker focus restoration uses Base UI's `finalFocus` API. Render tests cover mixed bill links and derived-cost form visibility with the new primitives.
