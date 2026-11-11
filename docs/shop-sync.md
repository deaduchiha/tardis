# Online read-only view (shop sync)

The shop PC (host) pushes a small read-only snapshot to the `tardis-games` site. The site shows it at
`/admin/shop` (admins only): app users, product quantities, analytics. Nothing online can reach the
shop database, and the site has no way to change shop data.

## How it works

```
Tardis settings → "داشبورد آنلاین": admin phone + password
  --POST /api/shop/link-->  tardis-games signs in (better-auth, same rate limit), checks role = admin,
                            issues a random sync token, stores only its SHA-256 (table shop_link)
  <--{ token, linkedAs }--  Tardis host keeps the token in app_settings (key "shopSync")

Tardis host  --HTTPS POST + bearer token every 15 min-->  tardis-games /api/ingest/shop
                                                           stores ONE row (latest copy)
                                                           /admin/shop reads it (admin login)
```

- Sent: app users (name, username, role), products (name, category, qty, sell price), analytics for the
  last 7/30/90 days (totals, per type, per day) and inventory value.
- Never sent: passwords, phone numbers, customer names, purchase costs per product, invoices.
- The admin's site password is only forwarded once to log in; it is never stored. The login session
  the site creates is deleted right away: the shop only ever holds the sync token.
- A non-admin account is refused (403) and nothing is stored on either side.
- Offline shop: the push just fails and retries; the shop never waits for the internet.
- A snapshot older than the stored one is ignored (no replays or out-of-order overwrites).

## Setup

1. Online: `orbito deploy` (runs the `shop_link` migration). No secret to set.
2. In Tardis, sign in as admin/sudo, open Settings → **داشبورد آنلاین**, enter the phone number and
   password of an **admin** account on the site, press **اتصال**. The first push starts right away.
3. Open `/admin/shop` on the site while signed in as an admin.

The tab shows who linked it, when, and the last push. **قطع اتصال** forgets the token on the host and
revokes it on the site (if the site is offline the host still forgets it; link again later to rotate).
Linking again (from this or another PC) replaces the token, so only one shop can push at a time.

Dev: `TARDIS_SYNC_SITE=http://localhost:3000` points the link at a local tardis-games (default
`https://games.tardistech.ir`). The old `shop-sync.json`, `TARDIS_SYNC_URL`/`TARDIS_SYNC_TOKEN` and
`SHOP_INGEST_TOKEN` are no longer used.

## Code

- Tardis: `src/server/services/shop-sync.ts` (link/unlink, builds + pushes),
  `src/server/api/handlers/shop-sync.ts` (admin-only API), `src/components/dashboard/settings/online-dashboard.tsx`,
  `analytics.ts` (`computeSummary`,
  `computeInventoryValue` shared with the dashboard), started from `electron/main/index.ts`.
- tardis-games: `src/lib/shop-link.ts` (link/unlink, token check), `src/routes/api/shop/{link,unlink}.ts`,
  `src/lib/shop-snapshot.ts` (validation, storage), `src/routes/api/ingest/shop.ts`,
  `src/orpc/router/shop.ts`, `src/routes/admin/shop.tsx`.
