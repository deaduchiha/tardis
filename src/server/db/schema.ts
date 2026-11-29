import type { Role } from '@/constants/permissions';
import { relations, sql } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer().primaryKey(),
  name: text().notNull(),
  password: text(),
  username: text().unique(),
  phoneNumber: text().notNull(),
  birthDate: integer({ mode: 'timestamp' }),
  gender: text({ enum: ['male', 'female'] }),
  role: text({ enum: ['sudo', 'admin', 'accountant', 'technician'] })
    .$type<Role>()
    .notNull()
    .default('admin'),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

export const customers = sqliteTable('customers', {
  id: integer().primaryKey(),
  firstName: text().notNull(),
  lastName: text().notNull().default(''),
  // Django: choices=Gender.choices()
  gender: text(),
  phone: text().unique(), // only phone is unique
  birthDate: integer({ mode: 'timestamp' }),
  address: text(),
  isPartner: integer({ mode: 'boolean' }).default(false),
  /** Contact we buy from (shown in the purchases supplier picker) */
  isSupplier: integer({ mode: 'boolean' }).notNull().default(false),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

export const currencies = sqliteTable('currencies', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull().unique(),
  price: integer().notNull(),
  symbol: text().notNull(),
  isMainCurrency: integer({ mode: 'boolean' }).default(false),
});

/**
 * Logical products (e.g., "PS5 Slim - 2016").
 *
 * - price: Suggested sale price / base price for UI and bulk price updates.
 *   Inventory value (ارزش فروش موجودی) uses this for simple products, and
 *   sum of in-stock productItems.price for unit-managed products.
 * - boughtPrice: Acquisition cost for products that are not managed as physical units.
 *   Unit-managed inventory uses productItems.boughtPrice instead.
 *
 * - qty: Aggregate inventory count maintained for compatibility with current logic:
 *   Updated via buy/sell logic in invoices.ts and kept in sync with the count of in_stock units in product_items.
 */
export const products = sqliteTable('products', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  // category: secondHand | new | accessory
  category: text().notNull(),
  // When true, this product is managed via physical units (product_items / serials)
  hasSubProducts: integer({ mode: 'boolean' }).notNull().default(false),
  qty: integer().notNull().default(0),
  /** Weighted-average unit cost, maintained by purchases */
  boughtPrice: integer().notNull().default(0),
  price: integer().notNull(),
  /** Unit cost of the most recent purchase */
  lastBoughtPrice: integer(),
  lastBoughtAt: integer({ mode: 'timestamp' }),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

export const banks = sqliteTable('banks', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull().unique(),
  cardNumber: text().unique(),
  balance: integer().notNull().default(0),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

export const invoices = sqliteTable(
  'invoices',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    clientRequestId: text().unique(),
    revision: integer().notNull().default(0),
    costSource: text({ enum: ['manual', 'derived'] })
      .notNull()
      .default('manual'),
    postedAt: integer({ mode: 'timestamp' }),
    deliveryDate: integer({ mode: 'timestamp' }),
    createdDate: integer({ mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    totalPrice: integer().notNull().default(0),
    discount: integer().notNull().default(0),
    paidAmount: integer().notNull().default(0),
    description: text(),
    // type: sell | service | repair | buy
    type: text().notNull(),
    // When type is repair: true = consumable (expense, decreases bank), false = income
    repairIsConsumable: integer({ mode: 'boolean' }).default(false),
    status: text().notNull().default('draft'), // draft | paid | canceled
    // Optional cost amount (for sell | service | repair only). Not used for buy.
    costAmount: integer(),
    customerId: integer().references(() => customers.id),
    bankId: integer().references(() => banks.id),
    /** @deprecated Superseded by `invoice_staff` (several technicians per job). No longer read or written. */
    staffId: integer().references((): AnySQLiteColumn => employees.id),
    createdAt: integer({ mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    updatedAt: integer({ mode: 'timestamp' })
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [index('invoices_staff_idx').on(table.staffId)],
);

/** Shared app-wide settings stored on the host (JSON values), e.g. `print`. */
export const appSettings = sqliteTable('app_settings', {
  key: text().primaryKey(),
  value: text().notNull(),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date())
    .$onUpdate(() => new Date()),
});

/** One-off seed job flags (e.g. contacts_imported). Used to run imports only once. */
export const seedFlags = sqliteTable('_seed_flags', {
  flag: text().primaryKey(),
});

export const invoiceItems = sqliteTable(
  'invoice_items',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    invoiceId: integer()
      .notNull()
      .references(() => invoices.id),
    // kind: service | repair | sell | buy
    kind: text().notNull(),
    partId: integer().references((): AnySQLiteColumn => parts.id),
    partItemId: integer().references((): AnySQLiteColumn => partItems.id),
    jobInvoiceId: integer().references(() => invoices.id),
    // For service/repair items
    name: text(),
    description: text(),
    // For sell/buy items
    productId: integer().references(() => products.id),
    productName: text(),
    qty: integer().notNull().default(1),
    price: integer().notNull().default(0),
    totalPrice: integer().notNull().default(0),
  },
  (table) => [index('invoice_items_job_idx').on(table.jobInvoiceId)],
);

export const supplierPayments = sqliteTable(
  'supplier_payments',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    invoiceId: integer()
      .notNull()
      .references(() => invoices.id),
    kind: text({ enum: ['payment', 'refund'] }).notNull(),
    amount: integer().notNull(),
    paidAt: integer({ mode: 'timestamp' }).notNull(),
    bankId: integer().references(() => banks.id),
    reference: text(),
    notes: text(),
    isLegacy: integer({ mode: 'boolean' }).notNull().default(false),
    status: text({ enum: ['active', 'voided'] })
      .notNull()
      .default('active'),
    voidedAt: integer({ mode: 'timestamp' }),
    voidedByUserId: integer().references(() => users.id),
    createdByUserId: integer().references(() => users.id),
    clientRequestId: text().notNull().unique(),
    createdAt: integer({ mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (table) => [
    index('supplier_payments_invoice_status_idx').on(table.invoiceId, table.status),
    check('supplier_payment_positive', sql`${table.amount} > 0`),
    check('supplier_payment_kind', sql`${table.kind} in ('payment', 'refund')`),
    check('supplier_payment_status', sql`${table.status} in ('active', 'voided')`),
    check('supplier_payment_bank', sql`${table.bankId} is not null or ${table.isLegacy} = 1`),
  ],
);

/**
 * زیرمحصول‌ها / واحدهای فیزیکی هر محصول (برای سریال، قیمت و توضیحات اختصاصی).
 * قیمت کل و موجودی واقعی می‌تواند بر اساس این جدول محاسبه شود.
 */
export const productItems = sqliteTable('product_items', {
  id: integer().primaryKey({ autoIncrement: true }),
  productId: integer()
    .notNull()
    .references(() => products.id),
  // شماره سریال هر دستگاه (اختیاری، ولی در صورت استفاده باید یکتا باشد)
  serialNumber: text().unique(),
  /** قیمت فروش / لیست برای این واحد */
  price: integer().notNull(),
  /** بهای تمام‌شده / قیمت خریداری این واحد */
  boughtPrice: integer().notNull().default(0),
  /** قیمت پیشنهادی برای همکار (اختیاری) */
  partnerPrice: integer(),
  description: text(),
  // in_stock | reserved | sold
  status: text().notNull().default('in_stock'),
  invoiceItemId: integer().references(() => invoiceItems.id),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

/** قطعات (parent tools) — sumPrice / itemCount computed in API from part_items. */
export const parts = sqliteTable('parts', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

/** زیرقطعه‌ها — totalPrice = cost × qty (خرید), sellTotalPrice = sellPrice × qty (فروش). */
export const partItems = sqliteTable('part_items', {
  sourceInvoiceItemId: integer().references((): AnySQLiteColumn => invoiceItems.id),
  id: integer().primaryKey({ autoIncrement: true }),
  partId: integer()
    .notNull()
    .references(() => parts.id, { onDelete: 'cascade' }),
  serial: text().unique(),
  /** قیمت خرید هر واحد */
  cost: integer().notNull().default(0),
  /** قیمت فروش هر واحد */
  sellPrice: integer().notNull().default(0),
  quantity: integer().notNull().default(1),
  /** جمع خرید = cost × quantity */
  totalPrice: integer().notNull().default(0),
  /** جمع فروش = sellPrice × quantity */
  sellTotalPrice: integer().notNull().default(0),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

/** قطعات مصرفی روی فاکتور تعمیر — unitPrice سفارشی؛ موجودی از quantity کم می‌شود. */
export const invoicePartUsages = sqliteTable('invoice_part_usages', {
  unitCost: integer(),
  id: integer().primaryKey({ autoIncrement: true }),
  invoiceId: integer()
    .notNull()
    .references(() => invoices.id, { onDelete: 'cascade' }),
  partItemId: integer()
    .notNull()
    .references(() => partItems.id),
  quantity: integer().notNull().default(1),
  /** قیمت فروش واحد روی این فاکتور (قابل سفارشی‌سازی) */
  unitPrice: integer().notNull().default(0),
  totalPrice: integer().notNull().default(0),
  usedByUserId: integer().references(() => users.id),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

/**
 * مصرف کارگاه — کاهش موجودی زیرقطعه بدون فاکتور/مشتری.
 * status: active | voided
 */
export const workshopPartUsages = sqliteTable('workshop_part_usages', {
  unitCost: integer(),
  id: integer().primaryKey({ autoIncrement: true }),
  partItemId: integer()
    .notNull()
    .references(() => partItems.id),
  quantity: integer().notNull().default(1),
  unitPrice: integer().notNull().default(0),
  totalPrice: integer().notNull().default(0),
  usedByUserId: integer()
    .notNull()
    .references(() => users.id),
  notes: text(),
  /** محصول تعمیرشده — فقط زمینه؛ موجودی محصول تغییر نمی‌کند */
  productId: integer().references(() => products.id),
  status: text().notNull().default('active'),
  voidedAt: integer({ mode: 'timestamp' }),
  voidedByUserId: integer().references(() => users.id),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

/**
 * درخواست تکنسین (تعمیر یا سرویس) — قبل از پذیرش فاکتور واقعی ساخته نمی‌شود.
 * type: repair | service
 * status: pending | accepted | rejected
 */
export const repairRequests = sqliteTable('repair_requests', {
  id: integer().primaryKey({ autoIncrement: true }),
  /** repair | service */
  type: text().notNull().default('repair'),
  status: text().notNull().default('pending'),
  createdDate: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  discount: integer().notNull().default(0),
  paidAmount: integer().notNull().default(0),
  totalPrice: integer().notNull().default(0),
  costAmount: integer(),
  description: text(),
  repairIsConsumable: integer({ mode: 'boolean' }).default(false),
  customerId: integer().references(() => customers.id),
  bankId: integer().references(() => banks.id),
  createdByUserId: integer()
    .notNull()
    .references(() => users.id),
  reviewedByUserId: integer().references(() => users.id),
  reviewedAt: integer({ mode: 'timestamp' }),
  rejectReason: text(),
  acceptedInvoiceId: integer().references(() => invoices.id),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

export const repairRequestItems = sqliteTable('repair_request_items', {
  id: integer().primaryKey({ autoIncrement: true }),
  repairRequestId: integer()
    .notNull()
    .references(() => repairRequests.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  /** Required for repair lines; empty for service lines */
  description: text().notNull().default(''),
  price: integer().notNull().default(0),
});

export const repairRequestToolItems = sqliteTable('repair_request_tool_items', {
  unitCost: integer(),
  id: integer().primaryKey({ autoIncrement: true }),
  repairRequestId: integer()
    .notNull()
    .references(() => repairRequests.id, { onDelete: 'cascade' }),
  partItemId: integer()
    .notNull()
    .references(() => partItems.id),
  quantity: integer().notNull().default(1),
  unitPrice: integer().notNull().default(0),
  totalPrice: integer().notNull().default(0),
});

/**
 * ثبت چک‌ها — مستقل از فاکتور / بانک / مشتری.
 * status: pending | cleared | bounced — پس از ثبت از لیست مدیریت می‌شود
 */
export const checks = sqliteTable('checks', {
  id: integer().primaryKey({ autoIncrement: true }),
  checkDate: integer({ mode: 'timestamp' }).notNull(),
  amount: integer().notNull(),
  status: text().notNull().default('pending'),
  notes: text(),
  createdByUserId: integer()
    .notNull()
    .references(() => users.id),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

/** کارمندان حقوق‌بگیر — optionally linked to a login user. */
export const employees = sqliteTable('employees', {
  id: integer().primaryKey({ autoIncrement: true }),
  firstName: text().notNull(),
  lastName: text().notNull().default(''),
  fatherName: text(),
  nationalId: text().unique(),
  phone: text(),
  /** بخش، مثلاً «فروش» یا «سرویس و تعمیر» */
  department: text(),
  userId: integer()
    .unique()
    .references(() => users.id),
  isActive: integer({ mode: 'boolean' }).notNull().default(true),
  hireDate: integer({ mode: 'timestamp' }),
  notes: text(),
  createdAt: integer({ mode: 'timestamp' })
    .notNull()
    .$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' })
    .notNull()
    .$onUpdate(() => new Date()),
});

/**
 * Versioned salary plan. Active plan for a month = latest row with effectiveFrom <= month.
 * effectiveFrom: Jalali month key, e.g. `1405-07`. Percentages live on commission_rules.
 */
export const salaryPlans = sqliteTable(
  'salary_plans',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    employeeId: integer()
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    baseSalary: integer().notNull().default(0),
    effectiveFrom: text().notNull(),
    createdByUserId: integer().references(() => users.id),
    createdAt: integer({ mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (table) => [
    index('salary_plans_employee_from_idx').on(table.employeeId, table.effectiveFrom),
    check('salary_plan_base_nonneg', sql`${table.baseSalary} >= 0`),
  ],
);

/**
 * One commission rule of a plan.
 * invoiceTypes: JSON array of `sell | service | repair`.
 * scope: always `own` — commission is earned only on invoices the employee worked on, on their
 * invoice_staff share. (`all` pools were removed; the column stays because SQLite cannot drop it.)
 * rateBp: percent in basis points (5000 = 50%).
 */
export const commissionRules = sqliteTable(
  'commission_rules',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    planId: integer()
      .notNull()
      .references(() => salaryPlans.id, { onDelete: 'cascade' }),
    label: text().notNull(),
    invoiceTypes: text().notNull(),
    scope: text({ enum: ['own'] })
      .notNull()
      .default('own'),
    rateBp: integer().notNull(),
    sortOrder: integer().notNull().default(0),
  },
  (table) => [
    check('commission_rate_range', sql`${table.rateBp} >= 0 and ${table.rateBp} <= 10000`),
    check('commission_scope', sql`${table.scope} in ('own', 'all')`),
  ],
);

/**
 * Who worked on an invoice and how the job (and its profit) is split between them.
 * shareBp is in basis points; the shares of one invoice add up to 10000. A job done by
 * two technicians is two rows, usually 5000 each.
 */
export const invoiceStaff = sqliteTable(
  'invoice_staff',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    invoiceId: integer()
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    employeeId: integer()
      .notNull()
      .references(() => employees.id),
    shareBp: integer().notNull(),
  },
  (table) => [
    uniqueIndex('invoice_staff_invoice_employee_idx').on(table.invoiceId, table.employeeId),
    index('invoice_staff_employee_idx').on(table.employeeId),
    check('invoice_staff_share_range', sql`${table.shareBp} > 0 and ${table.shareBp} <= 10000`),
  ],
);

/**
 * Monthly payslip (فرم پرداخت حقوق). status: draft | finalized | paid | voided.
 * Amounts are snapshotted when finalized so later invoice edits don't change them.
 */
export const payslips = sqliteTable(
  'payslips',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    formNumber: integer().notNull().unique(),
    employeeId: integer()
      .notNull()
      .references(() => employees.id),
    periodKey: text().notNull(),
    periodStart: integer({ mode: 'timestamp' }).notNull(),
    periodEnd: integer({ mode: 'timestamp' }).notNull(),
    baseSalary: integer().notNull().default(0),
    commissionTotal: integer().notNull().default(0),
    bonus: integer().notNull().default(0),
    bonusNote: text(),
    deductions: integer().notNull().default(0),
    deductionNote: text(),
    netAmount: integer().notNull().default(0),
    status: text({ enum: ['draft', 'finalized', 'paid', 'voided'] })
      .notNull()
      .default('draft'),
    finalizedAt: integer({ mode: 'timestamp' }),
    finalizedByUserId: integer().references(() => users.id),
    voidedAt: integer({ mode: 'timestamp' }),
    voidedByUserId: integer().references(() => users.id),
    createdAt: integer({ mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    updatedAt: integer({ mode: 'timestamp' })
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('payslips_employee_period_idx').on(table.employeeId, table.periodKey),
    check('payslip_status', sql`${table.status} in ('draft', 'finalized', 'paid', 'voided')`),
    check(
      'payslip_amounts_nonneg',
      sql`${table.netAmount} >= 0 and ${table.bonus} >= 0 and ${table.deductions} >= 0`,
    ),
  ],
);

/** Snapshot of each commission rule's result on a payslip. */
export const payslipLines = sqliteTable('payslip_lines', {
  id: integer().primaryKey({ autoIncrement: true }),
  payslipId: integer()
    .notNull()
    .references(() => payslips.id, { onDelete: 'cascade' }),
  ruleId: integer().references(() => commissionRules.id),
  label: text().notNull(),
  invoiceTypes: text().notNull(),
  rateBp: integer().notNull(),
  basisAmount: integer().notNull().default(0),
  amount: integer().notNull().default(0),
  invoiceCount: integer().notNull().default(0),
});

/** Audit trail: which invoice produced how much of a commission line. */
export const payslipLineInvoices = sqliteTable(
  'payslip_line_invoices',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    payslipLineId: integer()
      .notNull()
      .references(() => payslipLines.id, { onDelete: 'cascade' }),
    invoiceId: integer()
      .notNull()
      .references(() => invoices.id),
    /** The employee's part of the invoice profit (already multiplied by the share) */
    profit: integer().notNull().default(0),
    /** Share of the invoice this employee worked on, in basis points (10000 = whole job) */
    shareBp: integer().notNull().default(10000),
  },
  (table) => [index('payslip_line_invoices_line_idx').on(table.payslipLineId)],
);

/** Salary payments, mirroring supplier_payments. Reduces the chosen bank balance. */
export const payslipPayments = sqliteTable(
  'payslip_payments',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    payslipId: integer()
      .notNull()
      .references(() => payslips.id),
    amount: integer().notNull(),
    kind: text({ enum: ['salary', 'bonus'] })
      .notNull()
      .default('salary'),
    method: text({ enum: ['bank_transfer', 'cash', 'other'] }).notNull(),
    bankId: integer().references(() => banks.id),
    paidAt: integer({ mode: 'timestamp' }).notNull(),
    reference: text(),
    notes: text(),
    status: text({ enum: ['active', 'voided'] })
      .notNull()
      .default('active'),
    voidedAt: integer({ mode: 'timestamp' }),
    voidedByUserId: integer().references(() => users.id),
    createdByUserId: integer().references(() => users.id),
    clientRequestId: text().notNull().unique(),
    createdAt: integer({ mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (table) => [
    index('payslip_payments_payslip_status_idx').on(table.payslipId, table.status),
    check('payslip_payment_positive', sql`${table.amount} > 0`),
    check('payslip_payment_status', sql`${table.status} in ('active', 'voided')`),
    check(
      'payslip_payment_bank',
      sql`${table.method} <> 'bank_transfer' or ${table.bankId} is not null`,
    ),
  ],
);

// Relations definitions
export const usersRelations = relations(users, () => ({}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  customer: one(customers, {
    fields: [invoices.customerId],
    references: [customers.id],
  }),
  bank: one(banks, {
    fields: [invoices.bankId],
    references: [banks.id],
  }),
  items: many(invoiceItems),
  partUsages: many(invoicePartUsages),
}));

export const invoiceItemsRelations = relations(invoiceItems, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceItems.invoiceId],
    references: [invoices.id],
  }),
  product: one(products, {
    fields: [invoiceItems.productId],
    references: [products.id],
  }),
}));

export const productsRelations = relations(products, ({ many }) => ({
  items: many(productItems),
}));

export const productItemsRelations = relations(productItems, ({ one }) => ({
  product: one(products, {
    fields: [productItems.productId],
    references: [products.id],
  }),
  invoiceItem: one(invoiceItems, {
    fields: [productItems.invoiceItemId],
    references: [invoiceItems.id],
  }),
}));

export const partsRelations = relations(parts, ({ many }) => ({
  items: many(partItems),
}));

export const partItemsRelations = relations(partItems, ({ one, many }) => ({
  part: one(parts, {
    fields: [partItems.partId],
    references: [parts.id],
  }),
  invoiceUsages: many(invoicePartUsages),
  workshopUsages: many(workshopPartUsages),
}));

export const invoicePartUsagesRelations = relations(invoicePartUsages, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoicePartUsages.invoiceId],
    references: [invoices.id],
  }),
  partItem: one(partItems, {
    fields: [invoicePartUsages.partItemId],
    references: [partItems.id],
  }),
  usedByUser: one(users, {
    fields: [invoicePartUsages.usedByUserId],
    references: [users.id],
  }),
}));

export const workshopPartUsagesRelations = relations(workshopPartUsages, ({ one }) => ({
  partItem: one(partItems, {
    fields: [workshopPartUsages.partItemId],
    references: [partItems.id],
  }),
  usedByUser: one(users, {
    fields: [workshopPartUsages.usedByUserId],
    references: [users.id],
    relationName: 'workshopUsageUsedBy',
  }),
  voidedByUser: one(users, {
    fields: [workshopPartUsages.voidedByUserId],
    references: [users.id],
    relationName: 'workshopUsageVoidedBy',
  }),
  product: one(products, {
    fields: [workshopPartUsages.productId],
    references: [products.id],
  }),
}));

export const repairRequestsRelations = relations(repairRequests, ({ one, many }) => ({
  customer: one(customers, {
    fields: [repairRequests.customerId],
    references: [customers.id],
  }),
  bank: one(banks, {
    fields: [repairRequests.bankId],
    references: [banks.id],
  }),
  createdBy: one(users, {
    fields: [repairRequests.createdByUserId],
    references: [users.id],
    relationName: 'repairRequestCreatedBy',
  }),
  reviewedBy: one(users, {
    fields: [repairRequests.reviewedByUserId],
    references: [users.id],
    relationName: 'repairRequestReviewedBy',
  }),
  acceptedInvoice: one(invoices, {
    fields: [repairRequests.acceptedInvoiceId],
    references: [invoices.id],
  }),
  items: many(repairRequestItems),
  toolItems: many(repairRequestToolItems),
}));

export const repairRequestItemsRelations = relations(repairRequestItems, ({ one }) => ({
  repairRequest: one(repairRequests, {
    fields: [repairRequestItems.repairRequestId],
    references: [repairRequests.id],
  }),
}));

export const repairRequestToolItemsRelations = relations(repairRequestToolItems, ({ one }) => ({
  repairRequest: one(repairRequests, {
    fields: [repairRequestToolItems.repairRequestId],
    references: [repairRequests.id],
  }),
  partItem: one(partItems, {
    fields: [repairRequestToolItems.partItemId],
    references: [partItems.id],
  }),
}));

export const checksRelations = relations(checks, ({ one }) => ({
  createdBy: one(users, {
    fields: [checks.createdByUserId],
    references: [users.id],
  }),
}));

export type User = typeof users.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Currency = typeof currencies.$inferSelect;
export type Product = typeof products.$inferSelect;
export type ProductItem = typeof productItems.$inferSelect;
export type Part = typeof parts.$inferSelect;
export type PartItem = typeof partItems.$inferSelect;
export type InvoicePartUsage = typeof invoicePartUsages.$inferSelect;
export type WorkshopPartUsage = typeof workshopPartUsages.$inferSelect;
export type RepairRequest = typeof repairRequests.$inferSelect;
export type RepairRequestItem = typeof repairRequestItems.$inferSelect;
export type RepairRequestToolItem = typeof repairRequestToolItems.$inferSelect;
export type Bank = typeof banks.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type InvoiceItem = typeof invoiceItems.$inferSelect;
export type Check = typeof checks.$inferSelect;

/** SMS club data is host-owned; API keys are deliberately kept outside the database. */
export const smsPreferences = sqliteTable('sms_preferences', {
  customerId: integer()
    .primaryKey()
    .references(() => customers.id, { onDelete: 'cascade' }),
  phone: text(),
  consent: text().notNull().default('unknown'),
  serviceEnabled: integer({ mode: 'boolean' }).notNull().default(true),
  tags: text().notNull().default('[]'),
});
export const smsConsentEvents = sqliteTable('sms_consent_events', {
  id: integer().primaryKey({ autoIncrement: true }),
  customerId: integer().notNull(),
  phone: text(),
  consent: text().notNull(),
  source: text().notNull(),
  actorId: integer().notNull(),
  at: integer().notNull(),
});
export const smsSuppressions = sqliteTable('sms_suppressions', {
  phone: text().primaryKey(),
  reason: text().notNull(),
  at: integer().notNull(),
});
export const smsTemplates = sqliteTable('sms_templates', {
  id: integer().primaryKey({ autoIncrement: true }),
  key: text().notNull(),
  name: text().notNull(),
  kind: text().notNull(),
  body: text().notNull(),
  version: integer().notNull(),
  active: integer({ mode: 'boolean' }).notNull().default(true),
});
export const smsCampaigns = sqliteTable('sms_campaigns', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  kind: text().notNull(),
  status: text().notNull().default('draft'),
  templateId: integer().notNull(),
  body: text().notNull(),
  audience: text().notNull(),
  exclusions: text().notNull(),
  variables: text().notNull(),
  invoiceId: integer(),
  readyVersion: integer(),
  actorId: integer().notNull(),
  createdAt: integer().notNull(),
  scheduledAt: integer().notNull(),
  expiresAt: integer(),
  confirmedAt: integer(),
  budgetRials: integer().notNull(),
  estimatedRials: integer().notNull(),
  configHash: text().notNull(),
});
export const smsMessages = sqliteTable(
  'sms_messages',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    campaignId: integer()
      .notNull()
      .references(() => smsCampaigns.id),
    customerId: integer().notNull(),
    phone: text().notNull(),
    name: text().notNull(),
    text: text().notNull(),
    parts: integer().notNull(),
    localId: text().notNull().unique(),
    providerId: text(),
    status: text().notNull().default('draft'),
    reason: text(),
    costRials: integer(),
    attempts: integer().notNull().default(0),
    nextAttemptAt: integer().notNull().default(0),
    submittedAt: integer(),
    updatedAt: integer().notNull(),
  },
  (table) => [
    index('sms_queue_idx').on(table.status, table.nextAttemptAt),
    index('sms_phone_idx').on(table.phone),
  ],
);
export const smsAttempts = sqliteTable('sms_attempts', {
  id: integer().primaryKey({ autoIncrement: true }),
  messageId: integer().notNull(),
  at: integer().notNull(),
  result: text().notNull(),
});
export const smsFulfillment = sqliteTable('sms_fulfillment', {
  invoiceId: integer()
    .primaryKey()
    .references(() => invoices.id, { onDelete: 'cascade' }),
  status: text().notNull().default('pending'),
  version: integer().notNull().default(0),
  updatedAt: integer().notNull(),
});
export const smsSegments = sqliteTable('sms_segments', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  filter: text().notNull(),
});
export const smsRedemptions = sqliteTable(
  'sms_redemptions',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    campaignId: integer()
      .notNull()
      .references(() => smsCampaigns.id),
    invoiceId: integer()
      .notNull()
      .references(() => invoices.id),
    actorId: integer().notNull(),
    at: integer().notNull(),
  },
  (table) => [uniqueIndex('sms_redemption_unique').on(table.campaignId, table.invoiceId)],
);
