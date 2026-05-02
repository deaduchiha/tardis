import path, { join as join$1, basename } from "node:path";
import { electronApp, optimizer, is } from "@electron-toolkit/utils";
import { os, ORPCError, onError, ValidationError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/message-port";
import { RequestHeadersPlugin } from "@orpc/server/plugins";
import { dialog, app, ipcMain, BrowserWindow, shell } from "electron";
import z from "zod";
import require$$0, { join } from "path";
import { relations, eq, getTableColumns, and, sql, desc, or, gte, lte, ne, like, asc, inArray } from "drizzle-orm";
import jwt from "jsonwebtoken";
import process$1 from "node:process";
import { migrate } from "drizzle-orm/libsql/migrator";
import { drizzle } from "drizzle-orm/libsql/node";
import { customType, sqliteTable, integer, text } from "drizzle-orm/sqlite-core";
import { randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import require$$1 from "os";
import fs$1 from "node:fs/promises";
import * as cheerio from "cheerio";
import __cjs_mod__ from "node:module";
const __filename = import.meta.filename;
const __dirname = import.meta.dirname;
const require2 = __cjs_mod__.createRequire(import.meta.url);
const icon = join(import.meta.dirname, "./chunks/electron-vite-B3lHkTgr.svg");
const passwordText = customType({
  dataType() {
    return "text";
  },
  fromDriver(value) {
    return value;
  },
  toDriver(value) {
    return hashPassword(value);
  }
});
function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}
function verifyPassword(plainPassword, hashedPassword) {
  const [salt, hash] = hashedPassword.split(":");
  const hashToVerify = scryptSync(plainPassword, salt, 64).toString("hex");
  return hash === hashToVerify;
}
const users = sqliteTable("users", {
  id: integer().primaryKey(),
  name: text().notNull(),
  password: passwordText(),
  username: text().unique(),
  phoneNumber: text().notNull(),
  birthDate: integer({ mode: "timestamp" }),
  gender: text({ enum: ["male", "female"] }),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const customers$1 = sqliteTable("customers", {
  id: integer().primaryKey(),
  name: text().notNull(),
  // Django: choices=Gender.choices()
  gender: text(),
  phone: text().unique(),
  // only phone is unique
  birthDate: integer({ mode: "timestamp" }),
  address: text(),
  isPartner: integer({ mode: "boolean" }).default(false),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const currencies$1 = sqliteTable("currencies", {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull().unique(),
  price: integer().notNull(),
  symbol: text().notNull(),
  isMainCurrency: integer({ mode: "boolean" }).default(false)
});
const products$1 = sqliteTable("products", {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  // category: secondHand | new | accessory
  category: text().notNull(),
  // When true, this product is managed via physical units (product_items / serials)
  hasSubProducts: integer({ mode: "boolean" }).notNull().default(false),
  qty: integer().notNull().default(0),
  price: integer().notNull(),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const banks$1 = sqliteTable("banks", {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull().unique(),
  cardNumber: text().unique(),
  balance: integer().notNull().default(0),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const invoices$1 = sqliteTable("invoices", {
  id: integer().primaryKey({ autoIncrement: true }),
  deliveryDate: integer({ mode: "timestamp" }),
  createdDate: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  totalPrice: integer().notNull().default(0),
  discount: integer().notNull().default(0),
  paidAmount: integer().notNull().default(0),
  description: text(),
  // type: sell | service | repair | buy
  type: text().notNull(),
  // When type is repair: true = consumable (expense, decreases bank), false = income
  repairIsConsumable: integer({ mode: "boolean" }).default(false),
  status: text().notNull().default("draft"),
  // draft | paid | canceled
  // Optional cost amount (for sell | service | repair only). Not used for buy.
  costAmount: integer(),
  customerId: integer().references(() => customers$1.id),
  bankId: integer().references(() => banks$1.id),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const seedFlags = sqliteTable("_seed_flags", {
  flag: text().primaryKey()
});
const invoiceItems = sqliteTable("invoice_items", {
  id: integer().primaryKey({ autoIncrement: true }),
  invoiceId: integer().notNull().references(() => invoices$1.id),
  // kind: service | repair | sell | buy
  kind: text().notNull(),
  // For service/repair items
  name: text(),
  description: text(),
  // For sell/buy items
  productId: integer().references(() => products$1.id),
  productName: text(),
  qty: integer().notNull().default(1),
  price: integer().notNull().default(0),
  totalPrice: integer().notNull().default(0)
});
const productItems = sqliteTable("product_items", {
  id: integer().primaryKey({ autoIncrement: true }),
  productId: integer().notNull().references(() => products$1.id),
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
  status: text().notNull().default("in_stock"),
  invoiceItemId: integer().references(() => invoiceItems.id),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const usersRelations = relations(users, () => ({}));
const invoicesRelations = relations(invoices$1, ({ one, many }) => ({
  customer: one(customers$1, {
    fields: [invoices$1.customerId],
    references: [customers$1.id]
  }),
  bank: one(banks$1, {
    fields: [invoices$1.bankId],
    references: [banks$1.id]
  }),
  items: many(invoiceItems)
}));
const invoiceItemsRelations = relations(invoiceItems, ({ one }) => ({
  invoice: one(invoices$1, {
    fields: [invoiceItems.invoiceId],
    references: [invoices$1.id]
  }),
  product: one(products$1, {
    fields: [invoiceItems.productId],
    references: [products$1.id]
  })
}));
const productsRelations = relations(products$1, ({ many }) => ({
  items: many(productItems)
}));
const productItemsRelations = relations(productItems, ({ one }) => ({
  product: one(products$1, {
    fields: [productItems.productId],
    references: [products$1.id]
  }),
  invoiceItem: one(invoiceItems, {
    fields: [productItems.invoiceItemId],
    references: [invoiceItems.id]
  })
}));
const schema = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  banks: banks$1,
  currencies: currencies$1,
  customers: customers$1,
  invoiceItems,
  invoiceItemsRelations,
  invoices: invoices$1,
  invoicesRelations,
  productItems,
  productItemsRelations,
  products: products$1,
  productsRelations,
  seedFlags,
  users,
  usersRelations
}, Symbol.toStringTag, { value: "Module" }));
function getDefaultExportFromCjs(x) {
  return x && x.__esModule && Object.prototype.hasOwnProperty.call(x, "default") ? x["default"] : x;
}
var envPaths$1 = { exports: {} };
var hasRequiredEnvPaths;
function requireEnvPaths() {
  if (hasRequiredEnvPaths) return envPaths$1.exports;
  hasRequiredEnvPaths = 1;
  const path2 = require$$0;
  const os2 = require$$1;
  const homedir = os2.homedir();
  const tmpdir = os2.tmpdir();
  const { env } = process;
  const macos = (name) => {
    const library = path2.join(homedir, "Library");
    return {
      data: path2.join(library, "Application Support", name),
      config: path2.join(library, "Preferences", name),
      cache: path2.join(library, "Caches", name),
      log: path2.join(library, "Logs", name),
      temp: path2.join(tmpdir, name)
    };
  };
  const windows = (name) => {
    const appData = env.APPDATA || path2.join(homedir, "AppData", "Roaming");
    const localAppData = env.LOCALAPPDATA || path2.join(homedir, "AppData", "Local");
    return {
      // Data/config/cache/log are invented by me as Windows isn't opinionated about this
      data: path2.join(localAppData, name, "Data"),
      config: path2.join(appData, name, "Config"),
      cache: path2.join(localAppData, name, "Cache"),
      log: path2.join(localAppData, name, "Log"),
      temp: path2.join(tmpdir, name)
    };
  };
  const linux = (name) => {
    const username = path2.basename(homedir);
    return {
      data: path2.join(env.XDG_DATA_HOME || path2.join(homedir, ".local", "share"), name),
      config: path2.join(env.XDG_CONFIG_HOME || path2.join(homedir, ".config"), name),
      cache: path2.join(env.XDG_CACHE_HOME || path2.join(homedir, ".cache"), name),
      // https://wiki.debian.org/XDGBaseDirectorySpecification#state
      log: path2.join(env.XDG_STATE_HOME || path2.join(homedir, ".local", "state"), name),
      temp: path2.join(tmpdir, username, name)
    };
  };
  const envPaths2 = (name, options) => {
    if (typeof name !== "string") {
      throw new TypeError(`Expected string, got ${typeof name}`);
    }
    options = Object.assign({ suffix: "nodejs" }, options);
    if (options.suffix) {
      name += `-${options.suffix}`;
    }
    if (process.platform === "darwin") {
      return macos(name);
    }
    if (process.platform === "win32") {
      return windows(name);
    }
    return linux(name);
  };
  envPaths$1.exports = envPaths2;
  envPaths$1.exports.default = envPaths2;
  return envPaths$1.exports;
}
var envPathsExports = requireEnvPaths();
const envPaths = /* @__PURE__ */ getDefaultExportFromCjs(envPathsExports);
function getAppPaths() {
  const appName = process.env.VITE_APP_NAME || "Stock Store";
  return envPaths(appName, { suffix: "" });
}
function createDirIfNotExists(path2) {
  if (!fs.existsSync(path2)) {
    fs.mkdirSync(path2, { recursive: true });
  }
}
function getDbPaths() {
  const appName = process.env.VITE_APP_NAME || "Stock Store";
  createDirIfNotExists(getAppPaths().data);
  const path2 = join$1(getAppPaths().data, `${appName}.db`);
  console.log("Database path:", path2);
  return path2;
}
function getLogFilePath() {
  const dbPath = getDbPaths();
  const dir = path.dirname(dbPath);
  return path.join(dir, "app.log");
}
function formatLine(level, parts) {
  const ts = (/* @__PURE__ */ new Date()).toISOString();
  const message = parts.map((p) => {
    if (p instanceof Error)
      return `${p.name}: ${p.message}`;
    if (typeof p === "string")
      return p;
    try {
      return JSON.stringify(p);
    } catch {
      return String(p);
    }
  }).join(" ");
  return `[${ts}] [${level}] ${message}
`;
}
function logInfo(...parts) {
  const line = formatLine("INFO", parts);
  try {
    fs.appendFileSync(getLogFilePath(), line, "utf8");
  } catch {
  }
  console.log(...parts);
}
function logError(...parts) {
  const line = formatLine("ERROR", parts);
  try {
    fs.appendFileSync(getLogFilePath(), line, "utf8");
  } catch {
  }
  console.error(...parts);
}
const CONTACTS_IMPORT_FLAG = "contacts_vcf_imported";
function normalizeIranMobile(raw) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("9"))
    return `0${digits}`;
  if (digits.length === 11 && digits.startsWith("09"))
    return digits;
  if (digits.length === 12 && digits.startsWith("98")) {
    const rest = digits.slice(2);
    if (rest.startsWith("9") && rest.length === 10)
      return `0${rest}`;
  }
  if (digits.length === 11 && digits.startsWith("98")) {
    const rest = digits.slice(2);
    if (rest.startsWith("9"))
      return `0${rest}`;
  }
  return null;
}
function parseVcf(content) {
  const blocks = content.split(/\r?\nBEGIN:VCARD\r?\n/i).filter(Boolean);
  const results = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    let name = "";
    let phone = "";
    for (const line of lines) {
      if (line.startsWith("FN:")) {
        name = line.slice(3).trim();
      } else if (/^(?:item\d+\.)?TEL[^:]*:/i.test(line)) {
        const value = line.replace(/^[^:]+:/, "").trim();
        if (value && !phone)
          phone = value;
      } else if (line.startsWith("TEL;") || line.startsWith("TEL:")) {
        const value = line.replace(/^[^:]+:/, "").trim();
        if (value && !phone)
          phone = value;
      }
    }
    if (name && phone)
      results.push({ name, phone });
  }
  return results;
}
function getDefaultContactsVcfPath() {
  const dbPath = getDbPaths();
  const nextToDb = path.join(path.dirname(dbPath), "contacts.vcf");
  if (fs.existsSync(nextToDb))
    return nextToDb;
  const inResources = path.join(process$1.resourcesPath, "contacts.vcf");
  if (fs.existsSync(inResources))
    return inResources;
  return path.join(process$1.cwd(), "contacts.vcf");
}
async function runContactsImport(db2, vcfPath) {
  try {
    const existing = await db2.select().from(seedFlags).where(eq(seedFlags.flag, CONTACTS_IMPORT_FLAG)).get();
    if (existing)
      return { ran: false, inserted: 0 };
    const filePath = vcfPath ?? getDefaultContactsVcfPath();
    if (!fs.existsSync(filePath))
      return { ran: false, inserted: 0 };
    const content = fs.readFileSync(filePath, "utf-8");
    const entries = parseVcf(content);
    const toInsert = [];
    const seenPhones = /* @__PURE__ */ new Set();
    for (const { name, phone } of entries) {
      const normalized = normalizeIranMobile(phone);
      if (!normalized || seenPhones.has(normalized))
        continue;
      seenPhones.add(normalized);
      toInsert.push({
        name: name.trim() || "بدون نام",
        phone: normalized,
        isPartner: name.toLowerCase().includes("hamkar")
      });
    }
    let inserted = 0;
    for (const row of toInsert) {
      try {
        await db2.insert(customers$1).values({
          name: row.name,
          phone: row.phone,
          isPartner: row.isPartner
        }).onConflictDoNothing({ target: customers$1.phone }).run();
        inserted += 1;
      } catch {
      }
    }
    await db2.insert(seedFlags).values({ flag: CONTACTS_IMPORT_FLAG }).run();
    logInfo("Contacts import completed", { inserted });
    return { ran: true, inserted };
  } catch (err) {
    logError("Contacts import error", err);
    return { ran: false, inserted: 0 };
  }
}
let db;
function getMigrationsPath() {
  {
    return join$1(import.meta.dirname, "../../src/server/db/migrations");
  }
}
async function initializeDb() {
  db = drizzle({
    connection: {
      url: `file:${getDbPaths()}`
    },
    casing: "camelCase",
    schema
  });
  let migrationsOk = false;
  try {
    await migrate(db, { migrationsFolder: getMigrationsPath() });
    migrationsOk = true;
  } catch (err) {
    logError("Migration failed", err);
  }
  if (migrationsOk) {
    try {
      await db.insert(users).values({
        name: "admin",
        username: "admin",
        password: "admin123",
        phoneNumber: "09120000000",
        birthDate: /* @__PURE__ */ new Date("1990-01-01"),
        gender: "male"
      }).onConflictDoNothing().run();
      logInfo("Default admin user ensured");
    } catch (err) {
      logError("Default admin seed failed", err);
    }
    await runContactsImport(db).catch((err) => {
      logError("Contacts import failed", err);
    });
  }
}
const JWT_SECRET = "i59Ly7s97wZo1ZhsE8NrNnVea9Yk/lMing6erVMAwTI=";
const JWT_EXPIRES_IN = "30d";
function createSession(user2) {
  return jwt.sign(
    {
      id: user2.id
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}
async function getUserByToken(token) {
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.id) {
      const user2 = await db.select(getTableColumns(users)).from(users).where(and(eq(users.id, decoded.id))).get();
      if (user2) {
        const { password: _, ...authUser } = user2;
        return authUser;
      }
    }
    return null;
  } catch (error) {
    return null;
  }
}
z.config({
  customError: (issue) => {
    if (issue.code === "too_small" || issue.code === "invalid_type" || issue.code === "invalid_value") {
      return {
        message: "این فیلد اجباری است"
      };
    }
  }
});
const base = os.$context();
const server = base.errors({
  INPUT_VALIDATION_FAILED: {
    status: 422,
    data: z.object({
      formErrors: z.array(z.string()).optional(),
      fieldErrors: z.record(z.string(), z.array(z.string()).optional()).optional(),
      message: z.string().optional()
    })
  }
});
const authMiddleware = server.$context().use(async ({ context, next }) => {
  const token = context.reqHeaders?.get("Authorization")?.replace("Bearer ", "");
  if (!token) {
    throw new ORPCError("UNAUTHORIZED", {
      message: "Authentication token is required"
    });
  }
  const user2 = await getUserByToken(token);
  if (!user2) {
    throw new ORPCError("UNAUTHORIZED", {
      message: "Invalid or expired token"
    });
  }
  return next({
    context: {
      user: user2
    }
  });
});
const analyticsFilterInput = z.object({
  fromDate: z.coerce.number().optional(),
  toDate: z.coerce.number().optional(),
  type: z.enum(["sell", "service", "repair", "buy"]).optional(),
  status: z.enum(["draft", "paid", "canceled"]).optional(),
  customerId: z.coerce.number().int().optional(),
  bankId: z.coerce.number().int().optional()
});
function buildInvoiceConditions(input) {
  const conds = [];
  if (input.fromDate != null)
    conds.push(gte(invoices$1.createdDate, new Date(input.fromDate)));
  if (input.toDate != null)
    conds.push(lte(invoices$1.createdDate, new Date(input.toDate)));
  if (input.type)
    conds.push(eq(invoices$1.type, input.type));
  if (input.status)
    conds.push(eq(invoices$1.status, input.status));
  else
    conds.push(ne(invoices$1.status, "canceled"));
  if (input.customerId != null)
    conds.push(eq(invoices$1.customerId, input.customerId));
  if (input.bankId != null)
    conds.push(eq(invoices$1.bankId, input.bankId));
  return conds;
}
const getSummary = authMiddleware.input(analyticsFilterInput).handler(async ({ input }) => {
  const conds = buildInvoiceConditions(input);
  const where = conds.length ? and(...conds) : void 0;
  const list = await db.select().from(invoices$1).where(where);
  let totalAmount = 0;
  let totalDiscount = 0;
  let totalOutstanding = 0;
  let totalIncome = 0;
  let totalExpense = 0;
  let totalCost = 0;
  let totalIncomeAmount = 0;
  const byType = {};
  const byDay = {};
  for (const inv of list) {
    const total = inv.totalPrice ?? 0;
    const discount = inv.discount ?? 0;
    const paid = inv.paidAmount ?? 0;
    const outstanding = total - paid;
    const costAmount = inv.costAmount ?? 0;
    const isIncomeType = inv.type === "sell" || inv.type === "service" || inv.type === "repair" && !inv.repairIsConsumable;
    const hasCost = (inv.type === "sell" || inv.type === "service" || inv.type === "repair") && costAmount > 0;
    const profit = isIncomeType && hasCost ? total - costAmount : 0;
    totalAmount += total;
    totalDiscount += discount;
    totalOutstanding += outstanding;
    if (inv.type === "sell" || inv.type === "service" || inv.type === "repair")
      totalCost += costAmount;
    if (isIncomeType)
      totalIncomeAmount += total;
    const isExpense = inv.type === "buy" || inv.type === "repair" && Boolean(inv.repairIsConsumable);
    if (isExpense)
      totalExpense += paid;
    else
      totalIncome += paid;
    const tKey = inv.type;
    if (!byType[tKey]) {
      byType[tKey] = {
        type: tKey,
        total: 0,
        cost: 0,
        profit: 0
      };
    }
    byType[tKey].total += total;
    if (hasCost) {
      byType[tKey].cost += costAmount;
      byType[tKey].profit += profit;
    }
    const created = inv.createdDate;
    if (created) {
      const d = new Date(created);
      const dayKey = d.toISOString().slice(0, 10);
      if (!byDay[dayKey]) {
        byDay[dayKey] = {
          date: dayKey,
          total: 0,
          count: 0,
          cost: 0,
          profit: 0
        };
      }
      byDay[dayKey].total += total;
      byDay[dayKey].count += 1;
      if (hasCost) {
        byDay[dayKey].cost += costAmount;
        byDay[dayKey].profit += profit;
      }
    }
  }
  const netPaid = totalIncome - totalExpense;
  const totalProfit = totalIncomeAmount - totalCost;
  return {
    success: true,
    summary: {
      totalAmount,
      totalDiscount,
      totalPaid: netPaid,
      totalOutstanding,
      totalIncome,
      totalExpense,
      totalCost,
      totalProfit
    },
    byType: Object.values(byType),
    byDay: Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date))
  };
});
const getCustomerAnalytics = authMiddleware.input(
  analyticsFilterInput.extend({
    limit: z.coerce.number().int().min(1).max(200).optional(),
    /** When true, only partners; when false, only non-partners; when undefined, all. */
    isPartner: z.boolean().optional()
  })
).handler(async ({ input }) => {
  const limit = input.limit ?? 50;
  const conds = buildInvoiceConditions(input);
  const baseCond = eq(invoices$1.customerId, customers$1.id);
  const allConds = conds.length ? and(baseCond, ...conds) : baseCond;
  const customerConds = [];
  if (input.isPartner === true)
    customerConds.push(eq(customers$1.isPartner, true));
  else if (input.isPartner === false)
    customerConds.push(eq(customers$1.isPartner, false));
  const invoiceCount = sql`count(${invoices$1.id})`.as("invoiceCount");
  const totalAmount = sql`coalesce(sum(${invoices$1.totalPrice}), 0)`.as("totalAmount");
  const lastInvoiceDate = sql`max(${invoices$1.createdDate})`.as("lastInvoiceDate");
  const baseQuery = db.select({
    id: customers$1.id,
    name: customers$1.name,
    phone: customers$1.phone,
    isPartner: customers$1.isPartner,
    invoiceCount,
    totalAmount,
    lastInvoiceDate
  }).from(customers$1).leftJoin(invoices$1, allConds).$dynamic();
  const withWhere = customerConds.length ? baseQuery.where(and(...customerConds)) : baseQuery;
  const rows = await withWhere.groupBy(customers$1.id).having(
    and(
      sql`count(${invoices$1.id}) > 0`,
      sql`coalesce(sum(${invoices$1.totalPrice}), 0) > 0`
    )
  ).orderBy(desc(totalAmount)).limit(limit);
  return {
    success: true,
    data: rows
  };
});
const getProductAnalytics = authMiddleware.input(
  analyticsFilterInput.extend({
    limit: z.coerce.number().int().min(1).max(200).optional()
  })
).handler(async ({ input }) => {
  const limit = input.limit ?? 50;
  const itemBaseCond = and(
    eq(invoiceItems.productId, products$1.id),
    eq(invoiceItems.kind, "sell")
  );
  const invoiceConds = buildInvoiceConditions(input);
  const invoiceWhere = invoiceConds.length ? and(...invoiceConds) : void 0;
  const soldQty = sql`coalesce(sum(${invoiceItems.qty}), 0)`.as("soldQty");
  const soldAmount = sql`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as("soldAmount");
  const rows = await db.select({
    id: products$1.id,
    name: products$1.name,
    category: products$1.category,
    currentQty: products$1.qty,
    soldQty,
    soldAmount
  }).from(products$1).leftJoin(invoiceItems, itemBaseCond).leftJoin(
    invoices$1,
    and(eq(invoices$1.id, invoiceItems.invoiceId), invoiceWhere ?? sql`1=1`)
  ).groupBy(products$1.id).orderBy(desc(soldAmount)).limit(limit);
  return {
    success: true,
    data: rows
  };
});
const getBankAnalytics = authMiddleware.input(
  analyticsFilterInput.extend({
    limit: z.coerce.number().int().min(1).max(200).optional()
  })
).handler(async ({ input }) => {
  const limit = input.limit ?? 50;
  const conds = buildInvoiceConditions(input);
  const baseCond = eq(invoices$1.bankId, banks$1.id);
  const allConds = conds.length ? and(baseCond, ...conds) : baseCond;
  const invoiceCount = sql`count(${invoices$1.id})`.as("invoiceCount");
  const totalIn = sql`
      coalesce(sum(
        case
          when ${invoices$1.type} in ('sell','service') then ${invoices$1.paidAmount}
          when ${invoices$1.type} = 'repair' and (${invoices$1.repairIsConsumable} = 0 or ${invoices$1.repairIsConsumable} is null) then ${invoices$1.paidAmount}
          when ${invoices$1.type} = 'repair' and ${invoices$1.repairIsConsumable} = 1 then -${invoices$1.paidAmount}
          when ${invoices$1.type} = 'buy' then -${invoices$1.paidAmount}
          else 0
        end
      ), 0)
    `.as("totalIn");
  const rows = await db.select({
    id: banks$1.id,
    name: banks$1.name,
    balance: banks$1.balance,
    invoiceCount,
    totalIn
  }).from(banks$1).leftJoin(invoices$1, allConds).groupBy(banks$1.id).orderBy(desc(totalIn)).limit(limit);
  return {
    success: true,
    data: rows
  };
});
const getCategoryTotals = authMiddleware.input(analyticsFilterInput).handler(async ({ input }) => {
  const invoiceConds = buildInvoiceConditions(input);
  const invoiceWhere = invoiceConds.length ? and(...invoiceConds) : void 0;
  const baseCond = eq(invoiceItems.kind, "sell");
  const joinWhere = invoiceWhere ? and(baseCond, invoiceWhere) : baseCond;
  const totalByCategory = sql`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as("total");
  const rows = await db.select({
    category: products$1.category,
    total: totalByCategory
  }).from(invoiceItems).innerJoin(invoices$1, eq(invoices$1.id, invoiceItems.invoiceId)).innerJoin(products$1, eq(products$1.id, invoiceItems.productId)).where(joinWhere).groupBy(products$1.category);
  const byCategory = {
    secondHand: 0,
    new: 0,
    accessory: 0
  };
  let total = 0;
  for (const row of rows) {
    const t = Number(row.total) || 0;
    total += t;
    if (row.category === "secondHand")
      byCategory.secondHand = t;
    else if (row.category === "new")
      byCategory.new = t;
    else if (row.category === "accessory")
      byCategory.accessory = t;
  }
  return {
    success: true,
    byCategory,
    total
  };
});
const getInventoryValueByCategory = authMiddleware.input(z.object({})).handler(async () => {
  const simpleRows = await db.select({
    category: products$1.category,
    value: sql`(${products$1.qty} * ${products$1.price})`.as("value")
  }).from(products$1).where(eq(products$1.hasSubProducts, false));
  const subRows = await db.select({
    category: products$1.category,
    value: sql`coalesce(sum(${productItems.price}), 0)`.as("value")
  }).from(products$1).innerJoin(productItems, eq(productItems.productId, products$1.id)).leftJoin(invoiceItems, eq(productItems.invoiceItemId, invoiceItems.id)).where(
    and(
      eq(products$1.hasSubProducts, true),
      eq(productItems.status, "in_stock"),
      or(
        sql`${productItems.invoiceItemId} IS NULL`,
        eq(invoiceItems.kind, "buy")
      )
    )
  ).groupBy(products$1.id, products$1.category);
  const byCategory = {
    secondHand: 0,
    new: 0,
    accessory: 0
  };
  let total = 0;
  const add = (category, v) => {
    const n = Number(v) || 0;
    total += n;
    if (category === "secondHand")
      byCategory.secondHand += n;
    else if (category === "new")
      byCategory.new += n;
    else if (category === "accessory")
      byCategory.accessory += n;
  };
  for (const row of simpleRows)
    add(row.category, row.value);
  for (const row of subRows)
    add(row.category, row.value);
  return {
    success: true,
    byCategory,
    total
  };
});
const analytics = {
  getSummary,
  getCustomerAnalytics,
  getProductAnalytics,
  getBankAnalytics,
  getCategoryTotals,
  getInventoryValueByCategory
};
function formatTimestamp() {
  const now = /* @__PURE__ */ new Date();
  const pad = (value) => value.toString().padStart(2, "0");
  const year = now.getFullYear();
  const month = pad(now.getMonth() + 1);
  const day = pad(now.getDate());
  const hour = pad(now.getHours());
  const minute = pad(now.getMinutes());
  const second = pad(now.getSeconds());
  return `${year}-${month}-${day}_${hour}-${minute}-${second}`;
}
const pickBackupDirectory = authMiddleware.handler(async () => {
  try {
    const result = await dialog.showOpenDialog({
      title: "انتخاب پوشه برای ذخیره پشتیبان‌ها",
      properties: ["openDirectory", "createDirectory"]
    });
    if (result.canceled || !result.filePaths[0]) {
      return {
        success: false,
        canceled: true
      };
    }
    const baseDir = result.filePaths[0];
    return {
      success: true,
      canceled: false,
      baseDir
    };
  } catch (err) {
    logError("Pick backup directory failed", err);
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "انتخاب پوشهٔ پشتیبان‌گیری با خطا مواجه شد"
    });
  }
});
const backupDatabase = authMiddleware.input(z.object({
  baseDir: z.string().min(1)
})).handler(async ({ input }) => {
  const dbPath = getDbPaths();
  try {
    const timestamp = formatTimestamp();
    const backupDirName = `stock-store-backup-${timestamp}`;
    const backupDir = join$1(input.baseDir, backupDirName);
    await fs$1.mkdir(backupDir, { recursive: true });
    const dbFileName = basename(dbPath);
    const backupFile = join$1(backupDir, dbFileName);
    await fs$1.copyFile(dbPath, backupFile);
    logInfo("Database backup created", {
      dbPath,
      backupFile
    });
    return {
      success: true,
      canceled: false,
      backupDir,
      backupFile
    };
  } catch (err) {
    logError("Database backup failed", err);
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "ساخت پشتیبان دیتابیس با خطا مواجه شد"
    });
  }
});
const restoreDatabase = authMiddleware.handler(async () => {
  const dbPath = getDbPaths();
  try {
    const result = await dialog.showOpenDialog({
      title: "انتخاب فایل پشتیبان دیتابیس",
      properties: ["openFile"],
      filters: [
        { name: "SQLite / libSQL database", extensions: ["db"] },
        { name: "All files", extensions: ["*"] }
      ]
    });
    if (result.canceled || !result.filePaths[0]) {
      return {
        success: false,
        canceled: true
      };
    }
    const sourcePath = result.filePaths[0];
    if (sourcePath === dbPath) {
      throw new ORPCError("BAD_REQUEST", {
        message: "نمی‌توانید همان فایل دیتابیس جاری را به‌عنوان پشتیبان انتخاب کنید."
      });
    }
    await fs$1.copyFile(sourcePath, dbPath);
    logInfo("Database restored from backup", {
      dbPath,
      sourcePath
    });
    return {
      success: true,
      canceled: false
    };
  } catch (err) {
    logError("Restore database from backup failed", err);
    if (err instanceof ORPCError)
      throw err;
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "بازیابی پشتیبان دیتابیس با خطا مواجه شد"
    });
  }
});
const backup = {
  pickBackupDirectory,
  backupDatabase,
  restoreDatabase
};
const filterValueSchema = z.union([
  z.string(),
  z.number(),
  z.object({ eq: z.union([z.string(), z.number()]) }),
  z.object({ like: z.string() }),
  z.object({ from: z.any() }),
  z.object({ to: z.any() })
]);
function listQueryInputSchema(table) {
  const columns = getTableColumns(table);
  const fields = Object.keys(columns);
  const filtersShape = Object.fromEntries(
    Object.keys(columns).map((key) => [key, filterValueSchema])
  );
  const schema2 = z.object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(200).default(20),
    search: z.string().trim().min(1).optional(),
    sort: z.object({
      field: z.enum(fields),
      direction: z.enum(["asc", "desc"]).default("desc")
    }).optional(),
    filters: z.object(filtersShape).partial().optional()
  });
  return schema2;
}
function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);
}
function buildCondition(column, value) {
  if (value === void 0)
    return void 0;
  if (isPlainObject(value)) {
    const obj = value;
    const parts = [];
    if (obj.eq !== void 0)
      parts.push(eq(column, obj.eq));
    if (obj.like !== void 0)
      parts.push(like(column, `%${String(obj.like)}%`));
    const from = obj.from ?? obj.gte;
    if (from !== void 0)
      parts.push(gte(column, from));
    const to = obj.to ?? obj.lte;
    if (to !== void 0)
      parts.push(lte(column, to));
    if (!parts.length)
      return void 0;
    return parts.length === 1 ? parts[0] : and(...parts);
  }
  if (typeof value === "string")
    return like(column, `%${value}%`);
  return eq(column, value);
}
async function runListQuery(params) {
  const { table, input } = params;
  const columns = getTableColumns(table);
  const whereParts = [];
  if (input.filters) {
    for (const [key, value] of Object.entries(input.filters)) {
      const column = columns[key];
      if (!column)
        continue;
      const condition = buildCondition(column, value);
      if (condition)
        whereParts.push(condition);
    }
  }
  if (input.search) {
    const searchParts = [];
    if (params.searchColumns?.length) {
      const q = input.search;
      params.searchColumns.map((key) => columns[key]).filter(Boolean).forEach((col) => searchParts.push(like(col, `%${q}%`)));
    }
    if (params.extraSearchConditions?.length)
      searchParts.push(...params.extraSearchConditions);
    if (searchParts.length)
      whereParts.push(or(...searchParts));
  }
  const whereClause = whereParts.length ? and(...whereParts) : void 0;
  const sortField = input.sort?.field ?? params.defaultSort?.field ?? "id";
  const sortDir = input.sort?.direction ?? params.defaultSort?.direction ?? "desc";
  const sortColumn = columns[sortField] ?? columns.id;
  const offset = (input.page - 1) * input.pageSize;
  const [items, totalRow] = await Promise.all([
    db.select().from(table).where(whereClause).orderBy(sortDir === "asc" ? asc(sortColumn) : desc(sortColumn)).limit(input.pageSize).offset(offset),
    db.select({ total: sql`count(*)` }).from(table).where(whereClause).get()
  ]);
  const total = totalRow?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / input.pageSize));
  return {
    items,
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages
    }
  };
}
const getBanks = authMiddleware.input(listQueryInputSchema(banks$1)).handler(async ({ input }) => {
  const { items, pagination } = await runListQuery({
    table: banks$1,
    input,
    searchColumns: ["name", "cardNumber"],
    defaultSort: { field: "id", direction: "desc" }
  });
  return {
    success: true,
    data: items,
    pagination
  };
});
const getBank = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  const bank = await db.select().from(banks$1).where(eq(banks$1.id, input.id)).get();
  if (!bank) {
    throw new ORPCError("NOT_FOUND", {
      message: "Bank not found"
    });
  }
  return {
    success: true,
    bank
  };
});
const createOrUpdateBank = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1).optional(),
  name: z.string().trim().min(1),
  cardNumber: z.string().trim().min(1),
  balance: z.coerce.number().int().min(0).default(0)
})).handler(async ({ input }) => {
  if (input.id) {
    const [bank2] = await db.update(banks$1).set({
      name: input.name,
      cardNumber: input.cardNumber,
      balance: input.balance
    }).where(eq(banks$1.id, input.id)).returning();
    if (!bank2) {
      throw new ORPCError("NOT_FOUND", {
        message: "Bank not found"
      });
    }
    return {
      success: true,
      bank: bank2
    };
  }
  const [bank] = await db.insert(banks$1).values({
    name: input.name,
    cardNumber: input.cardNumber,
    balance: input.balance
  }).returning();
  if (!bank) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Failed to create bank"
    });
  }
  return {
    success: true,
    bank
  };
});
const deleteBank = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  const [bank] = await db.delete(banks$1).where(eq(banks$1.id, input.id)).returning();
  if (!bank) {
    throw new ORPCError("NOT_FOUND", {
      message: "Bank not found"
    });
  }
  return {
    success: true,
    bank
  };
});
const banks = {
  getBanks,
  getBank,
  createOrUpdateBank,
  deleteBank
};
const allowedCurrencies = {
  USD: {
    name: "دلار",
    symbol: "$"
  },
  EUR: {
    name: "یورو",
    symbol: "€"
  },
  AED: {
    name: "درهم امارات",
    symbol: "AED"
  },
  IRT: {
    name: "تومان",
    symbol: "تومان"
  }
};
async function getLatestPricesFromTJGU() {
  const URL = "https://www.tgju.org/currency";
  const data = await fetch(URL).then((r) => r.text());
  const $ = cheerio.load(data);
  const extractPrice = (marketSlug) => {
    const row = $(`tr[data-market-nameslug="${marketSlug}"]`);
    const priceText = row.find("td.nf").first().text().trim();
    if (!priceText) {
      throw new TypeError(`Price not found for market ${marketSlug}`);
    }
    const numeric = Number(priceText.replace(/,/g, ""));
    if (!Number.isFinite(numeric)) {
      throw new TypeError(`Invalid price value for market ${marketSlug}: "${priceText}"`);
    }
    return rialToToman(numeric);
  };
  const USD = extractPrice("price_dollar_rl");
  const EUR = extractPrice("price_eur");
  const AED = extractPrice("price_aed");
  const IRT = 1;
  console.log({
    USD,
    EUR,
    AED,
    IRT
  });
  return {
    USD,
    EUR,
    AED,
    IRT
  };
}
function rialToToman(rial) {
  if (!Number.isFinite(rial)) {
    throw new TypeError("Invalid Rial amount");
  }
  return rial / 10;
}
const getMainCurrency = authMiddleware.handler(async () => {
  const mainCurrency = await db.select().from(currencies$1).where(eq(currencies$1.isMainCurrency, true)).get();
  return mainCurrency;
});
const getCurrencies = authMiddleware.input(listQueryInputSchema(currencies$1)).handler(async ({ input }) => {
  const { items, pagination } = await runListQuery({
    table: currencies$1,
    input,
    searchColumns: ["name"],
    defaultSort: { field: "id", direction: "desc" }
  });
  return {
    success: true,
    data: items,
    pagination
  };
});
const getCurrency = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  const currency = await db.select().from(currencies$1).where(eq(currencies$1.id, input.id)).get();
  if (!currency) {
    throw new ORPCError("NOT_FOUND", {
      message: "Currency not found"
    });
  }
  return {
    success: true,
    currency
  };
});
const createOrUpdateCurrency = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1).optional(),
  currencyId: z.enum(Object.keys(allowedCurrencies)),
  price: z.number(),
  isMainCurrency: z.boolean().default(false)
})).handler(async ({ input }) => {
  const selectedCurrency = allowedCurrencies[input.currencyId];
  if (input.id) {
    if (input.isMainCurrency) {
      await db.update(currencies$1).set({ isMainCurrency: false });
    }
    const [currency2] = await db.update(currencies$1).set(input).where(eq(currencies$1.id, input.id)).returning();
    if (!currency2) {
      throw new ORPCError("NOT_FOUND", {
        message: "Currency not found"
      });
    }
    return {
      success: true,
      currency: currency2
    };
  }
  if (input.isMainCurrency) {
    await db.update(currencies$1).set({ isMainCurrency: false });
  }
  const [currency] = await db.insert(currencies$1).values({ ...input, ...selectedCurrency }).returning();
  if (!currency) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Failed to create currency"
    });
  }
  return {
    success: true,
    currency
  };
});
const deleteCurrency = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  const [currency] = await db.delete(currencies$1).where(eq(currencies$1.id, input.id)).returning();
  if (!currency) {
    throw new ORPCError("NOT_FOUND", {
      message: "Currency not found"
    });
  }
  return {
    success: true,
    currency
  };
});
async function fetchLatestCurrencies() {
  return getLatestPricesFromTJGU();
}
const getLatestCurrencies = authMiddleware.handler(async () => {
  return fetchLatestCurrencies();
});
const updateCurrenciesFromTGJU = authMiddleware.handler(async () => {
  const prices = await fetchLatestCurrencies();
  const updatePromises = Object.entries(prices).map(async ([code, priceValue]) => {
    if (!(code in allowedCurrencies))
      return;
    const currencyMeta = allowedCurrencies[code];
    const price = Number(priceValue);
    await db.update(currencies$1).set({ price }).where(
      and(
        eq(currencies$1.name, currencyMeta.name),
        eq(currencies$1.symbol, currencyMeta.symbol)
      )
    );
  });
  await Promise.all(updatePromises);
  return {
    success: true,
    prices
  };
});
const currencies = {
  getMainCurrency,
  getCurrencies,
  getCurrency,
  createOrUpdateCurrency,
  deleteCurrency,
  getLatestCurrencies,
  updateCurrenciesFromTGJU
};
const getCustomers = authMiddleware.input(listQueryInputSchema(customers$1)).handler(async ({ input }) => {
  const { items, pagination } = await runListQuery({
    table: customers$1,
    input,
    searchColumns: ["name", "phone"],
    defaultSort: { field: "id", direction: "desc" }
  });
  return {
    success: true,
    data: items,
    pagination
  };
});
const getCustomer = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  const customer = await db.select().from(customers$1).where(eq(customers$1.id, input.id)).get();
  if (!customer) {
    throw new ORPCError("NOT_FOUND", {
      message: "Customer not found"
    });
  }
  return {
    success: true,
    customer
  };
});
const createOrUpdateCustomer = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1).optional(),
  name: z.string().trim().min(1),
  gender: z.string().nullable().refine((value) => ["male", "female"].includes(value || "male")).optional(),
  phone: z.string().trim().min(1).nullable().optional(),
  birthDate: z.coerce.date().optional(),
  address: z.string().trim().min(1).nullable().optional(),
  isPartner: z.boolean().optional()
})).handler(async ({ input }) => {
  if (input.phone) {
    const existing = await db.select({ id: customers$1.id }).from(customers$1).where(
      input.id ? and(eq(customers$1.phone, input.phone), ne(customers$1.id, input.id)) : eq(customers$1.phone, input.phone)
    ).get();
    if (existing) {
      throw new ORPCError("BAD_REQUEST", {
        message: "شماره تماس قبلاً ثبت شده است"
      });
    }
  }
  if (input.id) {
    const [customer2] = await db.update(customers$1).set({
      name: input.name,
      gender: input.gender,
      phone: input.phone,
      birthDate: input.birthDate,
      address: input.address,
      isPartner: input.isPartner ?? false
    }).where(eq(customers$1.id, input.id)).returning();
    if (!customer2) {
      throw new ORPCError("NOT_FOUND", {
        message: "Customer not found"
      });
    }
    return {
      success: true,
      customer: customer2
    };
  }
  const [customer] = await db.insert(customers$1).values({
    name: input.name,
    gender: input.gender,
    phone: input.phone,
    birthDate: input.birthDate,
    address: input.address,
    isPartner: input.isPartner ?? false
  }).returning();
  if (!customer) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Failed to create customer"
    });
  }
  return {
    success: true,
    customer
  };
});
const deleteCustomer = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  const [customer] = await db.delete(customers$1).where(eq(customers$1.id, input.id)).returning();
  if (!customer) {
    throw new ORPCError("NOT_FOUND", {
      message: "Customer not found"
    });
  }
  return {
    success: true,
    customer
  };
});
const customers = {
  getCustomers,
  getCustomer,
  createOrUpdateCustomer,
  deleteCustomer
};
const getInvoices = authMiddleware.input(listQueryInputSchema(invoices$1)).handler(async ({ input }) => {
  let extraSearchConditions = [];
  if (input.search?.trim()) {
    const q = `%${input.search.trim()}%`;
    const customerRows = await db.select({ id: customers$1.id }).from(customers$1).where(or(
      like(customers$1.name, q),
      like(customers$1.phone, q)
    ));
    const customerIds2 = customerRows.map((c) => c.id);
    if (customerIds2.length)
      extraSearchConditions = [inArray(invoices$1.customerId, customerIds2)];
  }
  const { items, pagination } = await runListQuery({
    table: invoices$1,
    input,
    searchColumns: ["description"],
    extraSearchConditions: extraSearchConditions.length ? extraSearchConditions : void 0,
    defaultSort: { field: "createdDate", direction: "desc" }
  });
  const customerIds = Array.from(
    new Set(
      items.map((i) => i.customerId).filter((id) => id != null)
    )
  );
  let customerMap = /* @__PURE__ */ new Map();
  if (customerIds.length) {
    const customerRows = await db.select({ id: customers$1.id, name: customers$1.name, phone: customers$1.phone }).from(customers$1).where(inArray(customers$1.id, customerIds));
    customerMap = new Map(
      customerRows.map((c) => [c.id, { name: c.name, phone: c.phone ?? null }])
    );
  }
  const data = items.map((inv) => {
    const customer = inv.customerId != null ? customerMap.get(inv.customerId) ?? null : null;
    return {
      ...inv,
      customer
    };
  });
  return {
    success: true,
    data,
    pagination
  };
});
const getInvoice = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  const invoice = await db.select().from(invoices$1).where(eq(invoices$1.id, input.id)).get();
  if (!invoice) {
    throw new ORPCError("NOT_FOUND", {
      message: "Invoice not found"
    });
  }
  let customer = null;
  if (invoice.customerId != null) {
    const row = await db.select({ name: customers$1.name, phone: customers$1.phone }).from(customers$1).where(eq(customers$1.id, invoice.customerId)).get();
    if (row)
      customer = { name: row.name, phone: row.phone ?? null };
  }
  const items = await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, invoice.id));
  let itemsWithUnit = items;
  if (items.length) {
    const itemIds = items.map((i) => i.id);
    const productIds = Array.from(
      new Set(
        items.map((i) => i.productId).filter((id) => id != null)
      )
    );
    let productMap = /* @__PURE__ */ new Map();
    if (productIds.length) {
      const productRows = await db.select().from(products$1).where(inArray(products$1.id, productIds));
      productMap = new Map(productRows.map((p) => [p.id, p]));
    }
    const unitRows = await db.select().from(productItems).where(inArray(productItems.invoiceItemId, itemIds));
    const unitsByInvoiceItemId = /* @__PURE__ */ new Map();
    for (const u of unitRows) {
      if (u.invoiceItemId == null)
        continue;
      const existing = unitsByInvoiceItemId.get(u.invoiceItemId) ?? [];
      existing.push(u);
      unitsByInvoiceItemId.set(u.invoiceItemId, existing);
    }
    itemsWithUnit = items.map((it) => {
      const units = unitsByInvoiceItemId.get(it.id) ?? [];
      const first = units[0];
      const product = it.productId != null ? productMap.get(it.productId) : void 0;
      const hasSubProducts = product ? Boolean(product.hasSubProducts) : false;
      return {
        ...it,
        unitId: first?.id ?? null,
        unitSerialNumber: first?.serialNumber ?? null,
        unitPrice: first?.price ?? null,
        unitDescription: first?.description ?? null,
        units,
        hasSubProducts
      };
    });
  }
  return {
    success: true,
    invoice: { ...invoice, customer },
    items: itemsWithUnit
  };
});
const serviceItemSchema = z.object({
  name: z.string().trim().min(1),
  price: z.coerce.number().int().min(0)
});
const repairItemSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().min(1),
  price: z.coerce.number().int().min(0)
});
const sellItemSchema = z.object({
  productId: z.coerce.number().int().min(1),
  qty: z.coerce.number().int().min(1),
  price: z.coerce.number().int().min(0),
  /**
   * Optional physical unit (sub-product / serial) to attach to this sell item.
   * For products with hasSubProducts=true, the UI enforces qty=1 and requires a unitId.
   */
  unitId: z.coerce.number().int().min(1).optional()
});
const buyItemSchema = z.object({
  productId: z.coerce.number().int().min(1),
  qty: z.coerce.number().int().min(1),
  price: z.coerce.number().int().min(0),
  /**
   * Optional details for each physical unit when buying products that have sub-products.
   * When provided, units.length must equal qty.
   */
  units: z.array(z.object({
    serialNumber: z.string().trim().min(1).optional().nullable(),
    price: z.coerce.number().int().min(0).optional(),
    description: z.string().trim().optional().nullable()
  })).optional()
});
const createOrUpdateInvoiceInput = z.object({
  id: z.coerce.number().int().min(1).optional(),
  deliveryDate: z.coerce.date().optional(),
  createdDate: z.coerce.date().optional(),
  discount: z.coerce.number().int().min(0).default(0),
  paidAmount: z.coerce.number().int().min(0).default(0),
  description: z.string().trim().optional(),
  type: z.enum(["sell", "service", "repair", "buy"]),
  repairIsConsumable: z.boolean().optional(),
  /** Optional cost amount; only for sell, service, repair. Ignored for buy. */
  costAmount: z.coerce.number().int().min(0).optional(),
  customerId: z.coerce.number().int().min(1).optional(),
  bankId: z.coerce.number().int().min(1).optional(),
  status: z.enum(["draft", "paid", "canceled"]).optional(),
  serviceItems: z.array(serviceItemSchema).optional(),
  repairItems: z.array(repairItemSchema).optional(),
  sellItems: z.array(sellItemSchema).optional(),
  buyItems: z.array(buyItemSchema).optional()
});
const createOrUpdateInvoice = authMiddleware.input(createOrUpdateInvoiceInput).handler(async ({ input }) => {
  return db.transaction(async (tx) => {
    const isUpdate = !!input.id;
    let originalInvoice = null;
    if (isUpdate && input.id) {
      originalInvoice = await tx.select().from(invoices$1).where(eq(invoices$1.id, input.id)).get() ?? null;
      if (!originalInvoice) {
        throw new ORPCError("NOT_FOUND", { message: "Invoice not found" });
      }
    }
    if (!input.bankId) {
      throw new ORPCError("BAD_REQUEST", { message: "Bank is required" });
    }
    const serviceItems = input.serviceItems ?? [];
    const repairItems = input.repairItems ?? [];
    const sellItems = input.sellItems ?? [];
    const buyItems = input.buyItems ?? [];
    let originalSellMap = /* @__PURE__ */ new Map();
    let originalBuyMap = /* @__PURE__ */ new Map();
    let existingItems = [];
    if (isUpdate && input.id) {
      existingItems = await tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, input.id));
      for (const row of existingItems) {
        if (row.kind === "sell" && row.productId != null) {
          originalSellMap.set(row.productId, (originalSellMap.get(row.productId) ?? 0) + (row.qty ?? 0));
        } else if (row.kind === "buy" && row.productId != null) {
          originalBuyMap.set(row.productId, (originalBuyMap.get(row.productId) ?? 0) + (row.qty ?? 0));
        }
      }
      if (existingItems.length) {
        const existingItemIds = existingItems.map((i) => i.id);
        await tx.update(productItems).set({
          invoiceItemId: null,
          status: "in_stock"
        }).where(inArray(productItems.invoiceItemId, existingItemIds));
      }
    }
    if (input.type === "service" && !serviceItems.length)
      throw new ORPCError("BAD_REQUEST", { message: "Service invoice must have at least one service item" });
    if (input.type === "repair" && !repairItems.length)
      throw new ORPCError("BAD_REQUEST", { message: "Repair invoice must have at least one repair item" });
    if (input.type === "sell" && !sellItems.length)
      throw new ORPCError("BAD_REQUEST", { message: "Sell invoice must have at least one sell item" });
    if (input.type === "buy") {
      if (!buyItems.length) {
        throw new ORPCError("BAD_REQUEST", { message: "Buy invoice must have at least one buy item" });
      }
      for (const item of buyItems) {
        if (item.units && item.units.length !== item.qty) {
          throw new ORPCError("BAD_REQUEST", {
            message: "تعداد زیرمحصول‌های واردشده باید با تعداد خرید برابر باشد"
          });
        }
      }
    }
    if (input.type === "sell") {
      const productIds = Array.from(new Set(sellItems.map((i) => i.productId)));
      const existingProducts = await tx.select().from(products$1).where(inArray(products$1.id, productIds));
      const productMap = new Map(existingProducts.map((p) => [p.id, p]));
      for (const item of sellItems) {
        const product = productMap.get(item.productId);
        if (!product) {
          throw new ORPCError("BAD_REQUEST", {
            message: `Product with id ${item.productId} not found`
          });
        }
        const hasSub = product.hasSubProducts;
        if (hasSub) {
          if (item.qty !== 1) {
            throw new ORPCError("BAD_REQUEST", {
              message: `برای محصول "${product.name}" که سریال دارد، هر ردیف باید تعداد ۱ داشته باشد`
            });
          }
          if (!item.unitId) {
            throw new ORPCError("BAD_REQUEST", {
              message: `برای محصول "${product.name}" باید یک زیرمحصول / سریال انتخاب کنید`
            });
          }
        }
        const originalQtyForInvoice = isUpdate ? originalSellMap.get(item.productId) ?? 0 : 0;
        const effectiveAvailable = (product.qty ?? 0) + originalQtyForInvoice;
        if (item.qty > effectiveAvailable) {
          throw new ORPCError("BAD_REQUEST", {
            message: `Not enough stock for product "${product.name}". Available: ${effectiveAvailable}, requested: ${item.qty}`
          });
        }
      }
    }
    const serviceTotal = serviceItems.reduce((sum, item) => sum + item.price, 0);
    const repairTotal = repairItems.reduce((sum, item) => sum + item.price, 0);
    const sellTotal = sellItems.reduce((sum, item) => sum + item.price * item.qty, 0);
    const buyTotal = buyItems.reduce((sum, item) => sum + item.price * item.qty, 0);
    const itemsTotal = serviceTotal + repairTotal + sellTotal + buyTotal;
    const discount = input.discount ?? 0;
    const totalPrice = Math.max(0, itemsTotal - discount);
    const paid = input.paidAmount ?? 0;
    if (paid > totalPrice) {
      throw new ORPCError("BAD_REQUEST", {
        message: "مبلغ پرداخت‌شده نمی‌تواند بیشتر از مبلغ نهایی فاکتور باشد"
      });
    }
    const now = /* @__PURE__ */ new Date();
    const createdDate = input.createdDate ?? now;
    let invoiceId;
    let savedInvoice;
    if (isUpdate) {
      const repairIsConsumableValue = input.type === "repair" && input.repairIsConsumable !== void 0 ? input.repairIsConsumable : originalInvoice?.repairIsConsumable ?? false;
      const costAmountValue = input.type === "sell" || input.type === "service" || input.type === "repair" ? input.costAmount ?? null : null;
      const [existing] = await tx.update(invoices$1).set({
        deliveryDate: input.deliveryDate ?? null,
        createdDate: input.createdDate ?? originalInvoice.createdDate,
        discount,
        paidAmount: input.paidAmount ?? 0,
        description: input.description,
        type: input.type,
        repairIsConsumable: repairIsConsumableValue,
        status: input.status ?? "draft",
        costAmount: costAmountValue,
        customerId: input.customerId,
        bankId: input.bankId,
        totalPrice
      }).where(eq(invoices$1.id, input.id)).returning();
      if (!existing) {
        throw new ORPCError("NOT_FOUND", { message: "Invoice not found" });
      }
      invoiceId = existing.id;
      savedInvoice = existing;
      await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId));
    } else {
      const costAmountValue = input.type === "sell" || input.type === "service" || input.type === "repair" ? input.costAmount ?? null : null;
      const [created] = await tx.insert(invoices$1).values({
        deliveryDate: input.deliveryDate ?? null,
        createdDate,
        discount,
        paidAmount: input.paidAmount ?? 0,
        description: input.description,
        type: input.type,
        repairIsConsumable: input.repairIsConsumable ?? false,
        status: input.status ?? "draft",
        costAmount: costAmountValue,
        customerId: input.customerId,
        bankId: input.bankId,
        totalPrice
      }).returning();
      if (!created) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Failed to create invoice" });
      }
      invoiceId = created.id;
      savedInvoice = created;
    }
    const itemsToInsert = [];
    for (const item of serviceItems) {
      itemsToInsert.push({
        invoiceId,
        kind: "service",
        name: item.name,
        description: null,
        productId: null,
        productName: null,
        qty: 1,
        price: item.price,
        totalPrice: item.price
      });
    }
    for (const item of repairItems) {
      itemsToInsert.push({
        invoiceId,
        kind: "repair",
        name: item.name,
        description: item.description,
        productId: null,
        productName: null,
        qty: 1,
        price: item.price,
        totalPrice: item.price
      });
    }
    const sellItemUnitIds = [];
    if (sellItems.length) {
      const productIds = Array.from(new Set(sellItems.map((i) => i.productId)));
      const existingProducts = await tx.select().from(products$1).where(inArray(products$1.id, productIds));
      const productMap = new Map(existingProducts.map((p) => [p.id, p]));
      for (const item of sellItems) {
        const product = productMap.get(item.productId);
        itemsToInsert.push({
          invoiceId,
          kind: "sell",
          name: null,
          description: null,
          productId: product.id,
          productName: product.name,
          qty: item.qty,
          price: item.price,
          totalPrice: item.price * item.qty
        });
        sellItemUnitIds.push(item.unitId ?? null);
      }
    }
    if (buyItems.length) {
      const productIds = Array.from(new Set(buyItems.map((i) => i.productId)));
      const existingProducts = await tx.select().from(products$1).where(inArray(products$1.id, productIds));
      const productMap = new Map(existingProducts.map((p) => [p.id, p]));
      for (const item of buyItems) {
        const product = productMap.get(item.productId);
        if (!product) {
          throw new ORPCError("BAD_REQUEST", {
            message: `Product with id ${item.productId} not found`
          });
        }
        itemsToInsert.push({
          invoiceId,
          kind: "buy",
          name: null,
          description: null,
          productId: product.id,
          productName: product.name,
          qty: item.qty,
          price: item.price,
          totalPrice: item.price * item.qty
        });
      }
    }
    let insertedItems = [];
    if (itemsToInsert.length) {
      insertedItems = await tx.insert(invoiceItems).values(itemsToInsert).returning();
    }
    if (sellItems.length && insertedItems.length && sellItemUnitIds.length) {
      const sellInvoiceItems = insertedItems.filter((i) => i.kind === "sell");
      for (let idx = 0; idx < sellInvoiceItems.length; idx++) {
        const unitId = sellItemUnitIds[idx];
        if (!unitId)
          continue;
        const invItem = sellInvoiceItems[idx];
        const unit = await tx.select().from(productItems).where(eq(productItems.id, unitId)).get();
        if (!unit) {
          throw new ORPCError("BAD_REQUEST", {
            message: "زیرمحصول انتخاب‌شده یافت نشد"
          });
        }
        if (unit.productId !== invItem.productId) {
          throw new ORPCError("BAD_REQUEST", {
            message: "زیرمحصول انتخاب‌شده با محصول این ردیف فاکتور هم‌خوانی ندارد"
          });
        }
        if (unit.invoiceItemId != null) {
          const linkedItem = await tx.select({ kind: invoiceItems.kind }).from(invoiceItems).where(eq(invoiceItems.id, unit.invoiceItemId)).get();
          if (linkedItem?.kind === "sell") {
            throw new ORPCError("BAD_REQUEST", {
              message: "این زیرمحصول قبلاً در یک فاکتور دیگر استفاده شده است"
            });
          }
        }
        await tx.update(productItems).set({
          invoiceItemId: invItem.id,
          status: "sold"
        }).where(eq(productItems.id, unitId));
      }
    }
    if (buyItems.length) {
      const buyInvoiceItems = insertedItems.filter((i) => i.kind === "buy");
      const unitsToInsert = [];
      for (const invItem of buyInvoiceItems) {
        const matchingBuy = buyItems.find((b) => b.productId === invItem.productId);
        if (!matchingBuy)
          continue;
        const qty = matchingBuy.qty ?? 0;
        if (matchingBuy.units && matchingBuy.units.length) {
          for (const u of matchingBuy.units) {
            const unitPrice = u.price ?? matchingBuy.price;
            unitsToInsert.push({
              productId: invItem.productId,
              serialNumber: u.serialNumber ?? null,
              price: unitPrice,
              boughtPrice: unitPrice,
              partnerPrice: null,
              description: u.description ?? null,
              status: "in_stock",
              // Link created units to this invoice item so we can
              // reconstruct sub-product metadata when editing.
              invoiceItemId: invItem.id,
              createdAt: /* @__PURE__ */ new Date(),
              updatedAt: /* @__PURE__ */ new Date()
            });
          }
        } else {
          for (let i = 0; i < qty; i++) {
            unitsToInsert.push({
              productId: invItem.productId,
              serialNumber: null,
              price: matchingBuy.price,
              boughtPrice: matchingBuy.price,
              partnerPrice: null,
              description: null,
              status: "in_stock",
              invoiceItemId: invItem.id,
              createdAt: /* @__PURE__ */ new Date(),
              updatedAt: /* @__PURE__ */ new Date()
            });
          }
        }
      }
      if (unitsToInsert.length) {
        await tx.insert(productItems).values(unitsToInsert);
      }
    }
    if (sellItems.length || buyItems.length || originalSellMap.size > 0 || originalBuyMap.size > 0) {
      const stockChanges = /* @__PURE__ */ new Map();
      if (isUpdate) {
        for (const [productId, qty] of originalSellMap) {
          stockChanges.set(productId, (stockChanges.get(productId) ?? 0) + qty);
        }
        for (const item of sellItems) {
          stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) - item.qty);
        }
        for (const [productId, qty] of originalBuyMap) {
          stockChanges.set(productId, (stockChanges.get(productId) ?? 0) - qty);
        }
        for (const item of buyItems) {
          stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) + item.qty);
        }
      } else {
        for (const item of sellItems) {
          stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) - item.qty);
        }
        for (const item of buyItems) {
          stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) + item.qty);
        }
      }
      const productIds = Array.from(stockChanges.keys());
      const existingProducts = await tx.select().from(products$1).where(inArray(products$1.id, productIds));
      const productMap = new Map(existingProducts.map((p) => [p.id, p]));
      for (const productId of productIds) {
        const product = productMap.get(productId);
        if (!product) {
          throw new ORPCError("BAD_REQUEST", {
            message: `Product with id ${productId} not found`
          });
        }
        const delta = stockChanges.get(productId) ?? 0;
        const newQty = product.qty + delta;
        if (newQty < 0) {
          throw new ORPCError("BAD_REQUEST", {
            message: `Resulting stock for product "${product.name}" would be negative`
          });
        }
        await tx.update(products$1).set({ qty: newQty }).where(eq(products$1.id, productId));
      }
    }
    const bankBalanceChanges = /* @__PURE__ */ new Map();
    const computeSignedAmount = (type, paid2, repairIsConsumable) => {
      if (paid2 <= 0)
        return 0;
      if (type === "sell" || type === "service")
        return paid2;
      if (type === "repair") {
        const isConsumable = repairIsConsumable === true || repairIsConsumable === 1;
        return isConsumable ? -paid2 : paid2;
      }
      if (type === "buy")
        return -paid2;
      return 0;
    };
    if (originalInvoice && originalInvoice.status === "paid" && originalInvoice.bankId != null) {
      const previousRepairConsumable = originalInvoice.type === "repair" ? Boolean(originalInvoice.repairIsConsumable) : false;
      const previousSigned = computeSignedAmount(
        originalInvoice.type,
        originalInvoice.paidAmount ?? 0,
        previousRepairConsumable
      );
      if (previousSigned !== 0) {
        bankBalanceChanges.set(
          originalInvoice.bankId,
          (bankBalanceChanges.get(originalInvoice.bankId) ?? 0) - previousSigned
        );
      }
    }
    if (savedInvoice.status === "paid" && savedInvoice.bankId != null) {
      const repairConsumable = savedInvoice.type === "repair" ? input.repairIsConsumable !== void 0 ? input.repairIsConsumable : Boolean(savedInvoice.repairIsConsumable) : false;
      const newSigned = computeSignedAmount(
        savedInvoice.type,
        savedInvoice.paidAmount ?? 0,
        repairConsumable
      );
      if (newSigned !== 0) {
        bankBalanceChanges.set(
          savedInvoice.bankId,
          (bankBalanceChanges.get(savedInvoice.bankId) ?? 0) + newSigned
        );
      }
    }
    if (bankBalanceChanges.size > 0) {
      const bankIds = Array.from(bankBalanceChanges.keys());
      const existingBanks = await tx.select().from(banks$1).where(inArray(banks$1.id, bankIds));
      const bankMap = new Map(existingBanks.map((b) => [b.id, b]));
      for (const bankId of bankIds) {
        const bank = bankMap.get(bankId);
        if (!bank) {
          throw new ORPCError("BAD_REQUEST", { message: `Bank with id ${bankId} not found` });
        }
        const delta = bankBalanceChanges.get(bankId) ?? 0;
        if (delta === 0)
          continue;
        await tx.update(banks$1).set({ balance: bank.balance + delta }).where(eq(banks$1.id, bankId));
      }
    }
    const items = await tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId));
    return {
      success: true,
      invoice: savedInvoice,
      items
    };
  });
});
const cancelInvoice = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  return db.transaction(async (tx) => {
    const invoice = await tx.select().from(invoices$1).where(eq(invoices$1.id, input.id)).get();
    if (!invoice) {
      throw new ORPCError("NOT_FOUND", { message: "Invoice not found" });
    }
    const items = await tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, input.id));
    if (items.length) {
      const itemIds = items.map((i) => i.id);
      await tx.update(productItems).set({
        invoiceItemId: null,
        status: "in_stock"
      }).where(inArray(productItems.invoiceItemId, itemIds));
    }
    const stockChanges = /* @__PURE__ */ new Map();
    for (const item of items) {
      if (item.kind === "sell" && item.productId != null && item.qty != null) {
        stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) + item.qty);
      } else if (item.kind === "buy" && item.productId != null && item.qty != null) {
        stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) - item.qty);
      }
    }
    if (stockChanges.size > 0) {
      const productIds = Array.from(stockChanges.keys());
      const existingProducts = await tx.select().from(products$1).where(inArray(products$1.id, productIds));
      const productMap = new Map(existingProducts.map((p) => [p.id, p]));
      for (const productId of productIds) {
        const product = productMap.get(productId);
        if (!product)
          continue;
        const delta = stockChanges.get(productId) ?? 0;
        const newQty = product.qty + delta;
        if (newQty < 0) {
          throw new ORPCError("BAD_REQUEST", {
            message: `Cannot cancel: product "${product.name}" stock would become negative (current: ${product.qty}, would subtract: ${-delta})`
          });
        }
        await tx.update(products$1).set({ qty: newQty }).where(eq(products$1.id, productId));
      }
    }
    const paidAmount = invoice.paidAmount ?? 0;
    if (invoice.status === "paid" && paidAmount > 0 && invoice.bankId != null) {
      const bank = await tx.select().from(banks$1).where(eq(banks$1.id, invoice.bankId)).get();
      if (bank) {
        const wasExpense = invoice.type === "buy" || invoice.type === "repair" && Boolean(invoice.repairIsConsumable);
        const sign = wasExpense ? 1 : -1;
        await tx.update(banks$1).set({ balance: bank.balance + sign * paidAmount }).where(eq(banks$1.id, bank.id));
      }
    }
    const [updated] = await tx.update(invoices$1).set({ status: "canceled" }).where(eq(invoices$1.id, input.id)).returning();
    return {
      success: true,
      invoice: updated
    };
  });
});
const invoices = {
  getInvoices,
  getInvoice,
  createOrUpdateInvoice,
  cancelInvoice
};
const getProducts = authMiddleware.input(listQueryInputSchema(products$1)).handler(async ({ input }) => {
  const { items, pagination } = await runListQuery({
    table: products$1,
    input,
    searchColumns: ["name"],
    defaultSort: { field: "id", direction: "desc" }
  });
  const subProductIds = items.filter((p) => p.hasSubProducts).map((p) => p.id);
  let aggregates = /* @__PURE__ */ new Map();
  if (subProductIds.length > 0) {
    const rows = await db.select({
      productId: productItems.productId,
      unitCount: sql`coalesce(sum(case when ${productItems.status} = 'in_stock' then 1 else 0 end), 0)`.as("unitCount"),
      inventoryValue: sql`coalesce(sum(case when ${productItems.status} = 'in_stock' then ${productItems.price} else 0 end), 0)`.as("inventoryValue")
    }).from(productItems).where(inArray(productItems.productId, subProductIds)).groupBy(productItems.productId);
    aggregates = new Map(rows.map((r) => [r.productId, { unitCount: r.unitCount, inventoryValue: r.inventoryValue }]));
  }
  const data = items.map((p) => {
    const hasSub = p.hasSubProducts;
    const baseQty = p.qty ?? 0;
    const basePrice = p.price ?? 0;
    if (!hasSub) {
      return {
        ...p,
        unitCount: baseQty,
        inventoryValue: baseQty * basePrice
      };
    }
    const agg = aggregates.get(p.id) ?? { unitCount: 0, inventoryValue: 0 };
    return {
      ...p,
      unitCount: agg.unitCount,
      inventoryValue: agg.inventoryValue
    };
  });
  const categoryConditions = [];
  if (input.filters && input.filters.category) {
    const catFilter = input.filters.category;
    if (catFilter && typeof catFilter === "object" && "eq" in catFilter && catFilter.eq) {
      categoryConditions.push(eq(products$1.category, catFilter.eq));
    }
  }
  if (input.search && input.search.trim()) {
    categoryConditions.push(like(products$1.name, `%${input.search.trim()}%`));
  }
  const categoryWhere = categoryConditions.length ? and(...categoryConditions) : void 0;
  const categoryRows = await db.select({
    category: products$1.category,
    count: sql`count(*)`.as("count")
  }).from(products$1).where(categoryWhere).groupBy(products$1.category);
  const totalsByCategory = {
    secondHand: 0,
    new: 0,
    accessory: 0
  };
  for (const row of categoryRows) {
    if (row.category === "secondHand")
      totalsByCategory.secondHand = row.count;
    else if (row.category === "new")
      totalsByCategory.new = row.count;
    else if (row.category === "accessory")
      totalsByCategory.accessory = row.count;
  }
  return {
    success: true,
    data,
    pagination,
    totalsByCategory
  };
});
const getProduct = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  const product = await db.select().from(products$1).where(eq(products$1.id, input.id)).get();
  if (!product) {
    throw new ORPCError("NOT_FOUND", {
      message: "Product not found"
    });
  }
  return {
    success: true,
    product
  };
});
const createOrUpdateProduct = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1).optional(),
  name: z.string().trim().min(1),
  category: z.enum(["secondHand", "new", "accessory"]),
  hasSubProducts: z.boolean().optional(),
  qty: z.coerce.number().int().min(0).default(0),
  price: z.coerce.number().int().min(0)
})).handler(async ({ input }) => {
  if (input.id) {
    const [product2] = await db.update(products$1).set({
      name: input.name,
      category: input.category,
      hasSubProducts: input.hasSubProducts ?? false,
      qty: input.qty,
      price: input.price
    }).where(eq(products$1.id, input.id)).returning();
    if (!product2) {
      throw new ORPCError("NOT_FOUND", {
        message: "Product not found"
      });
    }
    return {
      success: true,
      product: product2
    };
  }
  const [product] = await db.insert(products$1).values({
    name: input.name,
    category: input.category,
    hasSubProducts: input.hasSubProducts ?? false,
    qty: input.qty,
    price: input.price
  }).returning();
  if (!product) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Failed to create product"
    });
  }
  return {
    success: true,
    product
  };
});
const deleteProduct = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  const [product] = await db.delete(products$1).where(eq(products$1.id, input.id)).returning();
  if (!product) {
    throw new ORPCError("NOT_FOUND", {
      message: "Product not found"
    });
  }
  return {
    success: true,
    product
  };
});
const getProductStats = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  const product = await db.select().from(products$1).where(eq(products$1.id, input.id)).get();
  if (!product) {
    throw new ORPCError("NOT_FOUND", {
      message: "Product not found"
    });
  }
  const statusCond = ne(invoices$1.status, "canceled");
  const sellAgg = await db.select({
    soldQty: sql`coalesce(sum(${invoiceItems.qty}), 0)`.as("soldQty"),
    soldAmount: sql`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as("soldAmount")
  }).from(invoiceItems).innerJoin(invoices$1, eq(invoices$1.id, invoiceItems.invoiceId)).where(and(
    eq(invoiceItems.productId, input.id),
    eq(invoiceItems.kind, "sell"),
    statusCond
  )).get();
  const buyAgg = await db.select({
    boughtQty: sql`coalesce(sum(${invoiceItems.qty}), 0)`.as("boughtQty"),
    boughtAmount: sql`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as("boughtAmount")
  }).from(invoiceItems).innerJoin(invoices$1, eq(invoices$1.id, invoiceItems.invoiceId)).where(and(
    eq(invoiceItems.productId, input.id),
    eq(invoiceItems.kind, "buy"),
    statusCond
  )).get();
  const invoiceCount = sql`count(distinct ${invoices$1.id})`.as("invoiceCount");
  const totalAmount = sql`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as("totalAmount");
  const customerRows = await db.select({
    id: customers$1.id,
    name: customers$1.name,
    phone: customers$1.phone,
    invoiceCount,
    totalAmount
  }).from(invoiceItems).innerJoin(invoices$1, and(
    eq(invoices$1.id, invoiceItems.invoiceId),
    statusCond
  )).innerJoin(customers$1, eq(customers$1.id, invoices$1.customerId)).where(and(
    eq(invoiceItems.productId, input.id),
    eq(invoiceItems.kind, "sell")
  )).groupBy(customers$1.id).orderBy(desc(totalAmount));
  let unitCountInStock = 0;
  let inventoryValue = 0;
  if (product.hasSubProducts) {
    const unitAgg = await db.select({
      count: sql`count(*)`.as("count"),
      value: sql`coalesce(sum(${productItems.price}), 0)`.as("value")
    }).from(productItems).leftJoin(invoiceItems, eq(productItems.invoiceItemId, invoiceItems.id)).where(
      and(
        eq(productItems.productId, input.id),
        eq(productItems.status, "in_stock"),
        or(
          sql`${productItems.invoiceItemId} IS NULL`,
          ne(invoiceItems.kind, "sell")
        )
      )
    ).get();
    unitCountInStock = Number(unitAgg?.count ?? 0);
    inventoryValue = Number(unitAgg?.value ?? 0);
  }
  return {
    success: true,
    product,
    totals: {
      soldQty: sellAgg?.soldQty ?? 0,
      soldAmount: sellAgg?.soldAmount ?? 0,
      boughtQty: buyAgg?.boughtQty ?? 0,
      boughtAmount: buyAgg?.boughtAmount ?? 0,
      unitCountInStock,
      inventoryValue
    },
    customers: customerRows
  };
});
const getProductUnits = authMiddleware.input(z.object({
  productId: z.coerce.number().int().min(1),
  /**
   * When true, only return units that are currently available for sale/use:
   * - status = 'in_stock'
   * - not sold: either invoiceItemId IS NULL (e.g. manually added) or linked to a *buy* invoice item (came from buy)
   */
  onlyAvailable: z.boolean().optional().default(false),
  /**
   * Always include these unit ids (same product) even when onlyAvailable — e.g. the row's selected
   * serial while editing a sell invoice (unit is linked to this invoice and otherwise excluded).
   */
  includeUnitIds: z.array(z.coerce.number().int().min(1)).max(50).optional(),
  /** Search in serialNumber and description (API-side, use with debounce on client). */
  search: z.string().trim().min(1).optional(),
  /**
   * When `onlyAvailable` is false: narrow listed units (e.g. product detail table).
   * Ignored when `onlyAvailable` is true (invoice unit picker).
   */
  stockFilter: z.enum(["all", "in_stock", "sold"]).optional().default("all"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10)
})).handler(async ({ input }) => {
  const baseCondition = eq(productItems.productId, input.productId);
  const availableOnlyCondition = and(
    baseCondition,
    eq(productItems.status, "in_stock"),
    or(
      sql`${productItems.invoiceItemId} IS NULL`,
      ne(invoiceItems.kind, "sell")
    )
  );
  const soldOnlyCondition = and(
    baseCondition,
    eq(invoiceItems.kind, "sell")
  );
  const includeIds = input.includeUnitIds?.filter(Boolean) ?? [];
  const includeExtraCondition = includeIds.length ? and(baseCondition, inArray(productItems.id, includeIds)) : void 0;
  const withAvailability = input.onlyAvailable ? includeExtraCondition ? or(availableOnlyCondition, includeExtraCondition) : availableOnlyCondition : input.stockFilter === "in_stock" ? availableOnlyCondition : input.stockFilter === "sold" ? soldOnlyCondition : baseCondition;
  const searchTerm = input.search?.trim();
  const searchCondition = searchTerm ? or(
    like(productItems.serialNumber, `%${searchTerm}%`),
    like(productItems.description, `%${searchTerm}%`)
  ) : void 0;
  const whereClause = searchCondition ? and(withAvailability, searchCondition) : withAvailability;
  const baseQuery = db.select({
    id: productItems.id,
    productId: productItems.productId,
    serialNumber: productItems.serialNumber,
    price: productItems.price,
    boughtPrice: productItems.boughtPrice,
    partnerPrice: productItems.partnerPrice,
    description: productItems.description,
    invoiceItemId: productItems.invoiceItemId,
    createdAt: productItems.createdAt,
    updatedAt: productItems.updatedAt,
    linkedItemKind: invoiceItems.kind
  }).from(productItems).leftJoin(invoiceItems, eq(productItems.invoiceItemId, invoiceItems.id)).where(whereClause).orderBy(desc(productItems.id));
  const usePagination = !input.onlyAvailable;
  const [rows, countResult] = await Promise.all([
    usePagination ? baseQuery.limit(input.pageSize).offset((input.page - 1) * input.pageSize) : baseQuery,
    usePagination ? db.select({ total: sql`count(*)` }).from(productItems).leftJoin(invoiceItems, eq(productItems.invoiceItemId, invoiceItems.id)).where(whereClause).get() : Promise.resolve(null)
  ]);
  const total = usePagination ? Number(countResult?.total ?? 0) : rows.length;
  const totalPages = usePagination ? Math.max(1, Math.ceil(total / input.pageSize)) : 1;
  const items = rows.map((row) => {
    const { linkedItemKind, ...rest } = row;
    return {
      ...rest,
      isSold: linkedItemKind === "sell"
    };
  });
  return {
    success: true,
    items,
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages
    }
  };
});
const createOrUpdateProductUnit = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1).optional(),
  productId: z.coerce.number().int().min(1),
  serialNumber: z.string().trim().min(1).optional().nullable(),
  price: z.coerce.number().int().min(0),
  boughtPrice: z.coerce.number().int().min(0),
  partnerPrice: z.coerce.number().int().min(0).optional().nullable(),
  description: z.string().trim().optional().nullable()
})).handler(async ({ input }) => {
  return db.transaction(async (tx) => {
    if (input.id) {
      const existing = await tx.select().from(productItems).where(eq(productItems.id, input.id)).get();
      if (!existing) {
        throw new ORPCError("NOT_FOUND", { message: "Product unit not found" });
      }
      const [updated] = await tx.update(productItems).set({
        serialNumber: input.serialNumber ?? null,
        price: input.price,
        boughtPrice: input.boughtPrice,
        partnerPrice: input.partnerPrice ?? null,
        description: input.description ?? null
      }).where(eq(productItems.id, input.id)).returning();
      if (!updated) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Failed to update product unit" });
      }
      return {
        success: true,
        item: updated
      };
    }
    const [created] = await tx.insert(productItems).values({
      productId: input.productId,
      serialNumber: input.serialNumber ?? null,
      price: input.price,
      boughtPrice: input.boughtPrice,
      partnerPrice: input.partnerPrice ?? null,
      description: input.description ?? null
    }).returning();
    if (!created) {
      throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Failed to create product unit" });
    }
    const productRow = await tx.select().from(products$1).where(eq(products$1.id, created.productId)).get();
    if (productRow) {
      await tx.update(products$1).set({ qty: (productRow.qty ?? 0) + 1 }).where(eq(products$1.id, created.productId));
    }
    return {
      success: true,
      item: created
    };
  });
});
const deleteProductUnit = authMiddleware.input(z.object({
  id: z.coerce.number().int().min(1)
})).handler(async ({ input }) => {
  return db.transaction(async (tx) => {
    const existing = await tx.select().from(productItems).where(eq(productItems.id, input.id)).get();
    if (!existing) {
      throw new ORPCError("NOT_FOUND", { message: "Product unit not found" });
    }
    if (existing.invoiceItemId != null) {
      throw new ORPCError("BAD_REQUEST", {
        message: "امکان حذف واحدی که در فاکتور استفاده شده وجود ندارد."
      });
    }
    const [deleted] = await tx.delete(productItems).where(eq(productItems.id, input.id)).returning();
    if (!deleted) {
      throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Failed to delete product unit" });
    }
    const productRow = await tx.select().from(products$1).where(eq(products$1.id, existing.productId)).get();
    if (productRow) {
      await tx.update(products$1).set({ qty: Math.max(0, (productRow.qty ?? 0) - 1) }).where(eq(products$1.id, existing.productId));
    }
    return {
      success: true,
      item: deleted
    };
  });
});
const bulkUpdatePrices = authMiddleware.input(z.object({
  scope: z.enum(["all", "selected", "category"]),
  productIds: z.array(z.coerce.number().int().min(1)).optional(),
  category: z.enum(["secondHand", "new", "accessory"]).optional(),
  mode: z.enum(["percent", "fixed"]),
  direction: z.enum(["increase", "decrease"]),
  value: z.coerce.number().min(0)
})).handler(async ({ input }) => {
  if (input.scope === "selected" && (!input.productIds || input.productIds.length === 0)) {
    throw new ORPCError("BAD_REQUEST", { message: "برای تغییر گروهی انتخاب‌شده، حداقل یک محصول را انتخاب کنید." });
  }
  if (input.scope === "category" && !input.category) {
    throw new ORPCError("BAD_REQUEST", { message: "برای تغییر بر اساس دسته، دسته را انتخاب کنید." });
  }
  if (input.mode === "percent" && input.value > 100) {
    throw new ORPCError("BAD_REQUEST", { message: "درصد نمی‌تواند بیشتر از ۱۰۰ باشد." });
  }
  const conditions = [];
  if (input.scope === "selected" && input.productIds?.length) {
    conditions.push(inArray(products$1.id, input.productIds));
  }
  if (input.scope === "category" && input.category) {
    conditions.push(eq(products$1.category, input.category));
  }
  const where = conditions.length > 0 ? and(...conditions) : void 0;
  const list = await db.select({
    id: products$1.id,
    price: products$1.price,
    hasSubProducts: products$1.hasSubProducts
  }).from(products$1).where(where);
  if (list.length === 0) {
    throw new ORPCError("BAD_REQUEST", { message: "هیچ محصولی برای به‌روزرسانی یافت نشد." });
  }
  const computeNewPrice = (currentPrice) => {
    const delta = input.mode === "percent" ? Math.round(currentPrice * input.value / 100) : input.value;
    return Math.max(
      0,
      input.direction === "increase" ? currentPrice + delta : currentPrice - delta
    );
  };
  let updated = 0;
  for (const row of list) {
    const newProductPrice = computeNewPrice(row.price ?? 0);
    await db.update(products$1).set({ price: newProductPrice }).where(eq(products$1.id, row.id));
    updated += 1;
    if (row.hasSubProducts) {
      const units = await db.select({ id: productItems.id, price: productItems.price }).from(productItems).where(eq(productItems.productId, row.id));
      for (const unit of units) {
        const newUnitPrice = computeNewPrice(unit.price ?? 0);
        await db.update(productItems).set({ price: newUnitPrice }).where(eq(productItems.id, unit.id));
      }
    }
  }
  return {
    success: true,
    updatedCount: updated
  };
});
const products = {
  getProducts,
  getProduct,
  getProductUnits,
  createOrUpdateProductUnit,
  deleteProductUnit,
  createOrUpdateProduct,
  deleteProduct,
  getProductStats,
  bulkUpdatePrices
};
const login = server.input(z.object({
  username: z.string().min(1),
  password: z.string().min(8)
})).handler(async ({ input }) => {
  const user2 = await db.select().from(users).where(eq(users.username, input.username)).get();
  if (!user2 || !user2.password) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Invalid phone number or password"
    });
  }
  const isPasswordValid = verifyPassword(input.password, user2.password);
  if (!isPasswordValid) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Invalid username or password"
    });
  }
  const token = await createSession(user2);
  const { password: _, ...userData } = user2;
  return {
    success: true,
    token,
    user: userData
  };
});
const me = authMiddleware.handler(async ({ context }) => {
  return {
    success: true,
    user: context.user
  };
});
const user = {
  login,
  me
};
const router = {
  user,
  customers,
  currencies,
  products,
  banks,
  invoices,
  analytics,
  backup
};
const handler = new RPCHandler(router, {
  plugins: [
    new RequestHeadersPlugin()
  ],
  clientInterceptors: [
    onError((error) => {
      if (error instanceof ORPCError && error.code === "BAD_REQUEST" && error.cause instanceof ValidationError) {
        const zodError = new z.ZodError(error.cause.issues);
        throw new ORPCError("INPUT_VALIDATION_FAILED", {
          status: 422,
          message: z.prettifyError(zodError),
          data: z.flattenError(zodError),
          cause: error.cause
        });
      }
    })
  ],
  interceptors: [
    onError((error) => {
      console.error("ORPC Server Error:", error?.message);
    })
  ]
});
let mainWindow;
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 770,
    show: false,
    autoHideMenuBar: true,
    // titleBarStyle: 'hiddenInset',
    ...process.platform === "linux" ? { icon } : {},
    webPreferences: {
      preload: join$1(__dirname, "../preload/index.mjs"),
      sandbox: false
    }
  });
  mainWindow.on("ready-to-show", () => {
    mainWindow?.show();
  });
  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: "deny" };
  });
  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL("http://localhost:5173/#/dashboard");
  } else {
    mainWindow.loadURL(`file://${join$1(__dirname, "../renderer/index.html")}#/dashboard`);
  }
}
app.whenReady().then(async () => {
  try {
    await initializeDb();
  } catch (err) {
    logError("Failed to initialize database", err);
  }
  electronApp.setAppUserModelId("com.electron");
  app.on("browser-window-created", (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });
  createWindow();
  ipcMain.on("start-orpc-server", async (event) => {
    const [serverPort] = event.ports;
    handler.upgrade(serverPort);
    serverPort.start();
    logInfo("ORPC server started");
  });
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0)
      createWindow();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
