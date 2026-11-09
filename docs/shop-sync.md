# Online read-only view (shop sync)

The shop PC (host) pushes a small read-only snapshot to the `tardis-games` site. The site shows it at
`/admin/shop` (admins only): app users, product quantities, analytics. Nothing online can reach the
shop database, and the site has no way to change shop data.

## How it works

```
Tardis host  --HTTPS POST + bearer token every 15 min-->  tardis-games /api/ingest/shop
                                                           stores ONE row (latest copy)
                                                           /admin/shop reads it (admin login)
```

- Sent: app users (name, username, role), products (name, category, qty, sell price), analytics for the
  last 7/30/90 days (totals, per type, per day) and inventory value.
- Never sent: passwords, phone numbers, customer names, purchase costs per product, invoices.
- Offline shop: the push just fails and retries; the shop never waits for the internet.
- A snapshot older than the stored one is ignored (no replays or out-of-order overwrites).

## Setup

1. Make a token: `openssl rand -hex 32`
2. Online: `orbito env set SHOP_INGEST_TOKEN --secret`, then `orbito deploy` (the deploy also runs the
   new `shop_snapshot` migration; `orbito.json` lists the secret as required).
3. Shop PC: create `shop-sync.json` in the Tardis data folder (the folder that holds `Tardis.db`):
   `{ "url": "https://games.tardistech.ir/api/ingest/shop", "token": "<same token>" }`
   (or set `TARDIS_SYNC_URL` / `TARDIS_SYNC_TOKEN`). Restart Tardis. The first push happens ~30 s later.
4. Open `/admin/shop` while signed in as an admin.

To stop syncing, delete the file and restart. To rotate the token, change it in both places.

## Code

- Tardis: `src/server/services/shop-sync.ts` (builds + pushes), `analytics.ts` (`computeSummary`,
  `computeInventoryValue` shared with the dashboard), started from `electron/main/index.ts`.
- tardis-games: `src/lib/shop-snapshot.ts` (validation, token check, storage), `src/routes/api/ingest/shop.ts`,
  `src/orpc/router/shop.ts`, `src/routes/admin/shop.tsx`.
