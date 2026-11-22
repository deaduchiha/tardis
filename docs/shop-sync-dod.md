# Tardis desktop shop sync

The host PC publishes an aggregate, read-only shop report to Tardis Games. Sales and stock operations continue while the website is unavailable. The website receiver and its rollout checklist live in the sibling `tardis-games` repository.

## Setup

1. Deploy the compatible website receiver and its database migration first. Configure `SHOP_LINK_PHONES` for linking and `SHOP_REPORT_PHONES` for report access. Keep the v1 receiver available during the upgrade. The website must accept the extended v2 report before installing a desktop that sends daily invoice counts and 100 days of history.
2. On the host PC, open **Settings → داشبورد آنلاین** as an admin or system administrator. Link using a website account on the linking allowlist. The first report is queued after linking.
3. Open **/admin/shop** on the website using an account on the report allowlist. Compare the visible totals and capture time with the desktop.
4. The desktop defaults to `https://games.tardistech.ir`. For local verification, set `TARDIS_SYNC_SITE=http://localhost:3000` on the host.

## Implemented

- [x] V2 reports use one database batch to read completed product sales in toman and stock counts. Sales are grouped by Tehran calendar days and Saturday-starting weeks. The report contains 100 daily totals and invoice counts so the website can compare complete Persian months and equal-length periods. Inventory includes category totals and at most 20 low-stock products. The desktop and website share the same example payload.
- [x] Linking and unlinking require an authorized user on the host. The host sends the website password during linking and stores the resulting token using Electron safe storage. Legacy tokens are read back successfully from secure storage before removal from database settings.
- [x] The host saves each revision and its request body before posting. Interrupted uploads retry the same bytes. A successful or duplicate acknowledgement clears the pending revision. Relinking clears the previous delivery state.
- [x] Sync runs on link, reconnect, and every 15 minutes. Transient failures use capped exponential backoff with jitter. A pending report retains its server-requested retry time across restart. An unchanged rejected report is held until report data changes or the shop is relinked.
- [x] Host settings display the last successful upload, pending work, and recovery instructions for rejected reports and unavailable credentials. Logs record outcomes without including the report or token.
- [x] New backups and staged restores remove shop link and queue data. A restored desktop requires relinking. If local disconnect cannot revoke access online, revoke the link in the website dashboard.

## Rollout verification

- [x] Desktop tests cover the shared report fixture, Tehran week rollover, host authorization, an interrupted upload followed by a duplicate acknowledgement, and rejection of unchanged content.
- [x] Website tests cover the linking and receiving endpoints, including v1 compatibility and v2 duplicates.
- [ ] Run a synthetic shop through the installed desktop and deployed website. Verify secure storage, offline sales, restart recovery, reconnect, credential rotation, and dashboard totals.
- [ ] Verify the first production host and record the desktop and website versions, accepted revision, and dashboard capture time. If rollout fails, disconnect the host and revoke the token from the website if needed.

Older backups can contain legacy credentials. Restrict access to those copies and rotate the token by relinking. A new revision captures the latest report after an earlier pending revision is acknowledged.
