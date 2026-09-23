# Feature priorities for an Iranian stock and repair shop

Updated: 2026-09-23

> **Priority update:** The client’s clarified need is reliable financial review, month-end reporting, and inflation-aware capital analysis. Follow [the detailed implementation plan](plan.md) as the primary roadmap. The market-search and pricing features below are supporting ideas; their earlier build order is superseded by that plan.

## Product direction

**Help the shop find a credible market price, sell without losing its ability to restock, and answer customers quickly.**

The previous roadmap was too broad. Repair workflows, loyalty campaigns, and more dashboards can be useful, but there is not enough evidence to make them the next investment. Inflation protection and faster internet price research belong at the beginning.

Working assumption: the client is a shop owner or salesperson who checks prices online, while their customers also compare offers online. The first release should help the shop do that daily work. Public product discovery is a separate, later opportunity if interviews confirm demand.

These are prioritized product hypotheses, not proven willingness to pay. Start with the shop's actual best-selling products and validate before building expensive integrations.

## What the app already provides

The repository includes products and serialized inventory, purchase/sale/service/repair invoices, customers, parts, repair requests, technician monitoring, bank balances, analytics, printing, permissions, backups, and LAN operation. It also has:

- Currency retrieval from TGJU and currency updates in `src/lib/get-currencies-price.ts` and `src/server/api/handlers/currencies.ts`.
- Bulk product price changes in `src/server/api/handlers/products.ts`.
- Invoice cost and profit helpers in `src/lib/invoice-cost.ts`.

Extend these foundations with price provenance, freshness, approval, and historical snapshots. A currency ticker or another percentage-based price update alone does not solve the problem.

## Recommended build order

| Priority | Feature | Daily benefit | Scope |
|---|---|---|---|
| 1 | Market search and saved price evidence | Less switching between websites; faster answers | Small manual-first release |
| 2 | Replacement-cost pricing and safe repricing | Identify sales that leave insufficient money to restock | Medium; needs trustworthy cost inputs |
| 3 | Expiring quotes and stock reservations | Prevent stale promises and repeated invoice entry | Medium; reservations require inventory checks |
| 4 | Supplier comparison and restocking budget | Choose an available supplier and understand cash needed | Medium; builds on replacement quotes |
| 5 | Payment history and overdue collections | Know what was actually collected and what remains due | Larger; requires payment/bank reconciliation |
| 6 | Public catalog and online discovery | Turn online comparison into inquiries for this shop | Separate hosted component; validate demand first |

The first useful package is **search → verify replacement cost → review selling price → issue a time-limited quote**. Do not wait for a complete accounting system to offer a manually verified replacement-cost warning.

## 1. Market search and saved price evidence — جستجو و مقایسه قیمت

**Problem:** staff repeatedly search for the same model and compare offers that may have different specifications, condition, warranty, or availability.

### First release

- Add a market-search action to product details and invoice/quote entry.
- Build an editable search query from brand, exact model, capacity, variant, and condition; open Google, Torob, or Emalls in the browser.
- Save selected product/supplier URLs against a product so the next lookup is immediate.
- Allow staff to record an observed offer: seller, price, currency/unit, stock status, warranty, shipping, source URL, observation time, and verification status.
- Show comparable offers beside the shop price, replacement quote, and available stock.
- Support Persian/Arabic character normalization, Persian/Latin digits, and model aliases in local product search.

**Comparison rules:** distinguish new from used/refurbished goods; match capacity, region, accessories, warranty, and relevant condition. Separate advertised prices from confirmed offers. An unavailable listing or a different model must not become the recommended selling price.

**Automation later:** add a provider adapter only after confirming permitted access, coverage, cost, and reliability. Search links and manual observations are the fallback. Do not promise an unrestricted Torob/Emalls API or make broad scraping a release dependency.

**Acceptance:** staff can open an exact-model search, save a comparable offer, and see its source and age without leaving the product workflow permanently. Unknown prices remain unknown, never zero.

**Measure:** median time from customer inquiry to a verified price; number of corrected product matches.

## 2. Replacement-cost pricing and safe repricing — حفظ توان خرید مجدد

**Problem:** a sale can show a gain against the old purchase price while leaving too little money to buy the same stock again.

For each product, show these separately:

| Value | Meaning |
|---|---|
| Historical purchase cost | What the shop actually paid; preserved with the transaction |
| Current replacement cost | A dated estimate of the cost to obtain equivalent stock now |
| Historical gross contribution | Net sale proceeds minus historical cost |
| Replacement contribution | Net sale proceeds minus current replacement cost |

Here, net sale proceeds means the price after discounts minus selling fees and seller-paid delivery, with taxes treated consistently. These contributions exclude general overhead and are not net profit or CPI-adjusted profit.

**Example, in تومان:** historical cost 20,000,000; current landed replacement quote 28,000,000; sale price 25,000,000. With no selling fees or delivery cost, historical contribution is +5,000,000 but replacement contribution is −3,000,000. Show both; do not rewrite the old purchase cost.

### First release

- Store dated supplier replacement quotes separately from purchase costs and public competitor prices.
- Include freight and other applicable acquisition costs in replacement cost, with an explicit breakdown.
- Show source, last verification time, availability, and a shop-configurable freshness limit.
- Prefer a confirmed supplier quote. A foreign-currency estimate is a labeled fallback: foreign supplier cost × selected exchange rate + acquisition costs. Save currency, rate source, rate time, and assumptions.
- Never apply general inflation or the USD percentage change blindly to every product.
- Warn before discounting/selling below the replacement floor. Permit an authorized override with a reason, such as damaged stock or deliberate clearance.
- If replacement data is stale or missing, request verification and label the margin unavailable; do not claim the price is safe.
- Extend bulk repricing with before/after preview, per-product exclusions, rounding, approval, and an audit record. Recheck changed inputs before applying a preview.
- Preserve completed invoices and accepted quote terms. Reversing a price batch must not overwrite subsequent independent edits.

For a target margin on selling price, with fixed per-unit selling costs and no percentage fees:

`Suggested price = (replacement cost + fixed selling costs) / (1 − target margin)`

For a 10% target margin, divide by 0.90; multiplying by 1.10 gives a markup instead. Percentage selling fees require their own term in the denominator. Reject invalid inputs and show the calculation rather than hiding assumptions.

**Acceptance:** changing today's rate or supplier quote cannot change yesterday's invoice cost/profit. A stale quote never produces a confident green margin indicator.

**Measure:** sales below verified replacement cost, overrides and reasons, repricing time, and share of active products with fresh replacement quotes.

## 3. Expiring quotes and reservations — پیش‌فاکتور با اعتبار مشخص

**Problem:** a customer returns with yesterday's price after supplier costs change, or two staff promise the same serialized item.

- Create a quote with exact product/condition, quantity, price unit, warranty, delivery terms, and explicit expiry date/time.
- Let the shop configure validity by product or quote; do not assume every price lasts a full day.
- Print/export a Persian quote or copy a message for staff to share. A hosted link is optional later.
- Distinguish an indicative quote from an accepted price commitment. State whether stock is reserved and what a deposit secures.
- Reconfirm expired quotes instead of silently changing a customer's accepted terms.
- Reserve quantity or a specific serial atomically, with expiry/release and visible available-to-sell stock.
- Convert a quote to an invoice once, without duplicate stock deductions. Recheck stock and validity at conversion.
- Add deposit receipts/refunds only with the payment history in feature 5; initially support quotes without deposits.

**Acceptance:** concurrent staff cannot reserve the same last unit; expired reservations release safely; conversion is repeat-safe and preserves agreed prices.

**Measure:** quote preparation time, quote-to-sale conversion, and disputes caused by stale prices or unavailable stock.

## 4. Supplier comparison and restocking budget — تأمین و سرمایه لازم

Build on saved replacement quotes before building a full procurement system.

- Compare supplier landed cost, confirmed quantity, quote expiry, lead time, and payment terms for equivalent products.
- Keep supplier price history and flag large changes for review.
- Create a simple restock list with quantities and estimated total cash requirement; clearly identify lines with missing/stale costs.
- Suggest quantities using recent unit sales, lead time, stock on hand, reservations, and incoming orders. Allow manual correction when history is sparse or sales were constrained by stockouts.
- Flag aging/slow-moving inventory and show the cash tied up in it; rising nominal prices alone are not a reason to buy more.
- Add an explicitly hypothetical supplier-cost scenario, such as +10%, with the additional cash required. It is not an exchange-rate forecast.

**Acceptance:** every estimated restock amount can be traced to quantity and a dated quote. A partial estimate is never presented as the complete funding requirement.

**Measure:** time spent preparing orders, stockouts, and difference between estimated and actual replenishment cost.

## 5. Payment history and overdue collections — وصول مطالبات

Delayed collections matter when the cost of replacement rises. Build accurate collection records before offering installment products.

- Record payments independently: amount, date, method, bank, reference, invoice allocation, and reversal/refund.
- Support deposits, partial payments, remaining balances, due dates, and customer statements.
- Derive balances from recorded events and reconcile them with invoice allocations and bank movements.
- Show overdue amounts with a daily collection list. Add reminders only with customer communication preferences and a supported provider.
- Separate received cash from sales and estimated margin in reports.
- Do not automatically index existing debts to exchange rates or add inflation penalties.

**Acceptance:** multiple payments and a refund reconcile to the invoice balance and bank activity; retrying a payment operation cannot duplicate it.

**Measure:** overdue balance, average collection delay, and unresolved payment discrepancies.

## 6. Public catalog and online discovery — دیده‌شدن در جستجوی اینترنتی

Prioritize this sooner only if the client mainly means “customers need to find my shop online.” A desktop/LAN screen is not a publicly searchable product page.

- Publish a small mobile-friendly catalog with stable product URLs, exact specifications, condition, warranty, shop contact, and clear availability.
- Display approved prices with last-updated time and quote validity. When freshness expires, suppress the firm offer and require confirmation.
- Publish only approved public fields; never purchase costs, supplier details, customer records, or internal margins.
- Queue updates with visible synchronization status; handle an offline shop computer and failed updates without leaving an indefinitely valid old price online.
- Start with an inquiry/quote request rather than checkout. Add online checkout only after reservations and payments are dependable.
- Explore Torob/Emalls merchant onboarding after checking current eligibility, commercial terms, and integration requirements for this shop.
- For Google discovery, add crawlable content and appropriate Product structured data where eligible. Structured data does not guarantee indexing or rich results.

**Acceptance:** unpublished/internal data stays private; unavailable stock and expired prices cannot appear as confirmed purchase offers.

**Measure:** qualified inquiries and completed sales by source, stale-price incidents, and acquisition cost. Traffic alone is insufficient.

## Foundations required alongside the roadmap

- **Currency clarity:** use one explicit storage unit; label تومان versus ریال on entry, imports, comparisons, and exports. Convert explicitly and test the factor-of-ten boundary. Preserve original currency and rate snapshots.
- **Offline continuity:** product lookup, quotes, and invoicing should continue locally. Internet-dependent results show their last successful refresh and failure state.
- **Traceability:** retain actor, timestamp, source, and before/after values for pricing decisions and overrides.
- **Reliable transactions:** verify invoice cancellation, stock changes, historical cost snapshots, payment reconciliation, and backup restoration before dependent features ship.
- **Recovery:** keep export and tested backup/recovery available as core reliability features.

The earlier document and [financial plan](plan.md) list possible reliability problems. Treat those as items to reproduce and verify against current code, not as newly confirmed defects from this roadmap review. Full accounting and CPI-adjusted financial reporting still need a stronger historical ledger; the manual replacement-cost estimate above can ship earlier with clear limitations.

## Defer until clients demonstrate demand

- Expanded repair lifecycle, signatures, and automated repair notifications: prioritize if repair delays or disputes are a measured main pain.
- Loyalty points, birthday campaigns, gift cards, and generic CRM: validate repeat-purchase value before building.
- Multi-branch operations and a full accounting suite: large separate projects.
- Autonomous repricing, broad web crawling, AI price prediction, and automatic cheapest-price matching: unreliable inputs can amplify losses.
- New subscription tiers: validate willingness to pay for the first useful workflow before designing packaging.

## Validation and first release

1. Observe 3–5 target shops handling real price inquiries. Confirm whether “internet search” means checking competitors, finding suppliers, or acquiring online customers.
2. Record a baseline for lookup time, repricing effort, stale-price disputes, and replacement-cost availability.
3. Pilot features 1–2 plus printable expiring quotes on a small set of frequently sold products. Keep observations and supplier verification manual initially.
4. Compare results over two weeks. Proposed pilot targets: 30% faster median quote preparation, complete source/unit/time fields for saved prices, and no historical invoice changes caused by repricing.
5. Continue only if staff repeatedly use the workflow and can identify avoided mistakes or saved time. Ask for a concrete paid-pilot commitment before expanding automation.

Targets are proposed validation criteria, not forecasts or market evidence. Implement transactional reservations, deposits, hosted catalogs, and integrations only as their dependencies become reliable.

## Research basis and limits

Sources checked on 2026-09-23:

- [Torob](https://torob.com/) presents product/store search and price comparison. This supports evaluating a market-search workflow, but does not establish API access or prove demand from this app's clients.
- [Emalls](https://emalls.ir/) describes its role as a product search/comparison service and provides merchant registration links. Automated access and onboarding requirements must be verified separately.
- [IMF research on inflation in Iran](https://www.imf.org/en/publications/wp/issues/2022/09/09/determinants-of-inflation-in-iran-and-policies-to-curb-it-523280) discusses persistent inflation and exchange-rate effects using 2004–2021 data. It supports the problem context, not a current inflation rate or a product-level pricing formula.
- [Google Product structured-data documentation](https://developers.google.com/search/docs/appearance/structured-data/product) describes product search appearances and eligibility. It informs the later public-catalog proposal, not a promise of search placement.

The feature ranking is a product recommendation based on these sources, the repository, and the client's stated priorities. Interviews and observed usage must determine the final investment order.
