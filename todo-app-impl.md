## Stock Store app implementation checklist

This file maps the high-level spec in `todo-app.md` to concrete implementation tasks in the codebase.  
Use it to track what is done and what is left.

---

## Invoices

- [x] **DB schema**
  - [x] Add `invoices` table with:
    - `deliveryDate`, `createdDate`, `totalPrice`, `discount`, `paidAmount`, `description`, `type`, `status`, `customerId`, `bankId`, timestamps.
  - [x] Add `invoice_items` table to support:
    - service items (`kind = 'service'`), repair items (`kind = 'repair'`), sell items (`kind = 'sell'` with `productId`), buy items (`kind = 'buy'` with `productId`).
  - [x] Create migration `0001_invoices_products_banks.sql` for these tables.

- [x] **API**
  - [x] `invoices.getInvoices` list with pagination/search (by description).
  - [x] `invoices.getInvoice` single invoice + items.
  - [x] `invoices.createOrUpdateInvoice`:
    - [x] Accept typed arrays for `serviceItems`, `repairItems`, `sellItems`, `buyItems`.
    - [x] Enforce:
      - For `sell`: each `sellItem.productId` must exist and requested `qty` ≤ current `product.qty`.
      - Basic per-type requirement: each invoice must have at least one item of its type.
    - [x] Compute totals:
      - `itemsTotal = sum(service + repair + sell + buy)`.
      - `totalPrice = max(0, itemsTotal - discount)`.
    - [x] Persist invoice and replace items on update inside a transaction.
    - [x] Update product stock:
      - For `sell`: subtract `qty` from product.
      - For `buy`: add `qty` to product.
    - [x] Update bank balance based on `paidAmount`:
      - For `sell`: add `paidAmount` to `banks.balance`.
      - For `buy`: subtract `paidAmount` from `banks.balance`.
  - [x] `invoices.cancelInvoice` (status → `canceled`).

- [ ] **Frontend (future work)**
  - [ ] Create `components/dashboard/invoices` UI:
    - [ ] Invoice list with filters (type, customer, bank, status).
    - [ ] Form to add/edit invoice:
      - [ ] Support all 4 types: `sell`, `service`, `repair`, `buy`.
      - [ ] Enforce product selection for `sell`/`buy` and show current stock.
      - [ ] Show auto-calculated totals (per line and invoice `totalPrice`).
  - [ ] Add "لغو فاکتور" (cancel) and "تسویه و تحویل" actions in UI:
    - [ ] Cancel: call `invoices.cancelInvoice`.
    - [ ] Paid & delivered:
      - [ ] Call `createOrUpdateInvoice` with updated `deliveryDate`, `status = 'paid'`, and correct `paidAmount`.

---

## Products

- [x] **DB schema**
  - [x] Add `products` table `{ id, name, category, qty, price, createdAt, updatedAt }`.
  - [x] Categories: `secondHand` (دسته دوم), `new` (نو), `accessory` (لوازم جانبی).

- [x] **API**
  - [x] `products.getProducts` list with pagination/search.
  - [x] `products.getProduct` by id.
  - [x] `products.createOrUpdateProduct` with:
    - [x] `name`, `category`, `qty`, `price`.
  - [x] `products.deleteProduct`.

- [x] **Frontend**
  - [x] Products page & route:
    - [x] `routes/dashboard/products/route.tsx`.
    - [x] Sidebar entry `/dashboard/products`.
  - [x] `components/dashboard/products`:
    - [x] `ProductForm`: create/edit product with name, category, qty, price.
    - [x] `Products` table:
      - [x] Search by name.
      - [x] Filter by `category`.
      - [x] Show qty and price.
      - [x] Show totals per category (qty sum for secondHand/new/accessory) for quick overview.

---

## Banks

- [x] **DB schema**
  - [x] Add `banks` table `{ id, name, balance, createdAt, updatedAt }`.

- [x] **API**
  - [x] `banks.getBanks` list.
  - [x] `banks.getBank` by id.
  - [x] `banks.createOrUpdateBank` with name and initial balance.
  - [x] `banks.deleteBank`.

- [x] **Frontend**
  - [x] Banks page & route:
    - [x] `routes/dashboard/banks/route.tsx`.
    - [x] Sidebar entry `/dashboard/banks`.
  - [x] `components/dashboard/banks/banks.tsx`:
    - [x] Table of bank accounts (name, balance).
    - [x] Simple inline form dialog to add/edit bank.

> **Note:** Bank balances are also updated automatically inside the `invoices.createOrUpdateInvoice` handler based on `paidAmount` and invoice type.

---

## How to move forward / what to check

1. **Run migrations**
   - Start the app; `initializeDb` already runs Drizzle migrations from `src/server/db/migrations`.
   - Ensure `0001_invoices_products_banks.sql` is applied without errors.
2. **Smoke-test APIs**
   - Use your existing `apiClient` to call:
     - `products.getProducts`, `banks.getBanks`, `invoices.getInvoices` and confirm data shapes match `todo-app.md`.
3. **Wire invoice UI (next step)**
   - Implement the invoices UI (list + form) on top of the existing handler shapes.
   - Add the "لغو فاکتور" and "تسویه و تحویل" buttons and connect them to the API as described above.

