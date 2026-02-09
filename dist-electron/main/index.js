import { join as join$1 } from "node:path";
import { electronApp, optimizer, is } from "@electron-toolkit/utils";
import { os, ORPCError, onError, ValidationError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/message-port";
import { RequestHeadersPlugin } from "@orpc/server/plugins";
import { app, ipcMain, BrowserWindow, shell } from "electron";
import z from "zod";
import require$$0, { join } from "path";
import { relations, getTableColumns, and, eq, like, or, asc, desc, sql, gte, lte, ne } from "drizzle-orm";
import * as cheerio from "cheerio";
import jwt from "jsonwebtoken";
import "node:process";
import { migrate } from "drizzle-orm/libsql/migrator";
import { drizzle } from "drizzle-orm/libsql/node";
import { customType, sqliteTable, integer, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import require$$1 from "os";
import __cjs_mod__ from "node:module";
const __filename = import.meta.filename;
const __dirname = import.meta.dirname;
const require2 = __cjs_mod__.createRequire(import.meta.url);
const icon = join(import.meta.dirname, "./chunks/electron-vite-B3lHkTgr.svg");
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
const brands = sqliteTable("brands", {
  id: integer().primaryKey(),
  name: text().notNull().unique(),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const companies = sqliteTable("companies", {
  id: integer().primaryKey(),
  name: text().notNull().unique(),
  phone: text(),
  address: text(),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const doctors = sqliteTable("doctors", {
  id: integer().primaryKey(),
  name: text().notNull().unique(),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const banks = sqliteTable("banks", {
  id: integer().primaryKey(),
  name: text().notNull().unique(),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const lenses = sqliteTable("lenses", {
  id: integer().primaryKey(),
  name: text().notNull(),
  type: text({ enum: ["NORMAL", "TWO_CENTERS", "GRADUAL"] }).notNull(),
  groupName: text().notNull(),
  price: integer(),
  refractiveIndex: integer(),
  coating: text(),
  color: text(),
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
const frames = sqliteTable("frames", {
  id: integer().primaryKey(),
  brandId: integer().references(() => brands.id, { onDelete: "restrict" }),
  companyId: integer().references(() => companies.id, { onDelete: "restrict" }),
  group: text({ enum: ["SUNNY", "MEDICAL"] }).notNull(),
  gender: text({ enum: ["MALE", "FEMALE", "KIDS", "SPORT"] }).notNull(),
  type: text({ enum: ["CAOUTCHOUC", "METAL", "METAL_CAOUTCHOUC", "RIMLESS", "GRIEF"] }).notNull(),
  modelCode: text().notNull(),
  colorCode: text().notNull(),
  size: integer().notNull(),
  price: integer().notNull(),
  currencyId: integer().references(() => currencies$1.id, { onDelete: "restrict" }).notNull(),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
}, (table) => [
  // TODO: is it necessary to have a unique index on all these fields?
  uniqueIndex("frames_unique_together").on(
    table.brandId,
    table.group,
    table.gender,
    table.type,
    table.companyId,
    table.modelCode,
    table.colorCode,
    table.size
  )
]);
const eyeNumbers = sqliteTable("eye_numbers", {
  id: integer().primaryKey(),
  sphRight: integer().notNull().default(0),
  clyRight: integer().notNull().default(0),
  axeRight: integer().notNull().default(0),
  prismRight: integer().notNull().default(0),
  sphLeft: integer().notNull().default(0),
  clyLeft: integer().notNull().default(0),
  axeLeft: integer().notNull().default(0),
  prismLeft: integer().notNull().default(0),
  pd: integer().notNull().default(0)
});
const medicalGlasses = sqliteTable("medical_glasses", {
  id: integer().primaryKey(),
  distanceLensId: integer().references(() => lenses.id, { onDelete: "restrict" }),
  readingLensId: integer().references(() => lenses.id, { onDelete: "restrict" }),
  distanceFrameId: integer().references(() => frames.id, { onDelete: "restrict" }),
  readingFrameId: integer().references(() => frames.id, { onDelete: "restrict" }),
  distanceEyeNumberId: integer().references(() => eyeNumbers.id, { onDelete: "restrict" }),
  readingEyeNumberId: integer().references(() => eyeNumbers.id, { onDelete: "restrict" }),
  readingLensPrice: integer().notNull().default(0),
  distanceLensPrice: integer().notNull().default(0),
  readingFramePrice: integer().notNull().default(0),
  distanceFramePrice: integer().notNull().default(0),
  doctorId: integer().references(() => doctors.id, { onDelete: "restrict" })
});
const bills = sqliteTable("bills", {
  id: integer().primaryKey(),
  ticketNumber: integer().notNull(),
  // شاره قبض دستی وارد میشه
  type: text({ enum: ["SUNNY", "MEDICAL", "REPAIR"] }).notNull(),
  customerId: integer().notNull().references(() => customers$1.id, { onDelete: "restrict" }),
  note: text(),
  // only if type is MEDICAL
  medicalGlassId: integer().references(() => medicalGlasses.id, { onDelete: "restrict" }),
  billLensType: text({ enum: ["NORMAL", "TWO_CENTERS", "GRADUAL"] }),
  // repair only fields
  repairItems: text({ mode: "json" }).$type(),
  repairSend: text({ enum: ["COMPANY", "TEHRAN", "SARI"] }),
  // costs
  totalCost: integer().notNull().default(0),
  off: integer().notNull().default(0),
  depositCost: integer().notNull().default(0),
  remainingCost: integer().notNull().default(0),
  // pos device
  depositBankId: integer().references(() => banks.id, { onDelete: "restrict" }),
  totalBankId: integer().references(() => banks.id, { onDelete: "restrict" }),
  hasGuarantee: integer({ mode: "boolean" }).notNull().default(false),
  orderDate: integer({ mode: "timestamp" }).notNull(),
  deliveryDate: integer({ mode: "timestamp" }),
  description: text().notNull(),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const billSunGlasses = sqliteTable("bill_sun_glasses", {
  id: integer().primaryKey(),
  billId: integer().notNull().references(() => bills.id, { onDelete: "cascade" }),
  frameId: integer().notNull().references(() => frames.id, { onDelete: "cascade" })
});
const insuranceForms = sqliteTable("insurance_forms", {
  id: integer().primaryKey(),
  billId: integer().references(() => bills.id, { onDelete: "cascade" }),
  name: text().notNull(),
  frameCost: integer().notNull().default(0),
  lensCost: integer().notNull().default(0),
  totalCost: integer().notNull().default(0),
  date: integer({ mode: "timestamp" }),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const checks = sqliteTable("checks", {
  id: integer().primaryKey(),
  name: text().notNull(),
  billId: integer().notNull().references(() => bills.id, { onDelete: "cascade" }),
  amount: integer().notNull().default(0),
  isPass: integer({ mode: "boolean" }).notNull().default(false),
  bankName: text().notNull(),
  checkDesc: text(),
  date: integer({ mode: "timestamp" }).notNull(),
  createdAt: integer({ mode: "timestamp" }).notNull().$default(() => /* @__PURE__ */ new Date()),
  updatedAt: integer({ mode: "timestamp" }).notNull().$onUpdate(() => /* @__PURE__ */ new Date())
});
const usersRelations = relations(users, () => ({}));
const brandsRelations = relations(brands, ({ many }) => ({
  frames: many(frames)
}));
const companiesRelations = relations(companies, ({ many }) => ({
  frames: many(frames)
}));
const doctorsRelations = relations(doctors, ({ many }) => ({
  medicalGlasses: many(medicalGlasses)
}));
const banksRelations = relations(banks, ({ many }) => ({
  depositBills: many(bills, { relationName: "depositBank" }),
  totalBills: many(bills, { relationName: "totalBank" })
}));
const lensesRelations = relations(lenses, ({ many }) => ({
  medicalGlassesDistance: many(medicalGlasses, { relationName: "distanceLens" }),
  medicalGlassesReading: many(medicalGlasses, { relationName: "readingLens" })
}));
const customersRelations = relations(customers$1, ({ many }) => ({
  bills: many(bills)
}));
const framesRelations = relations(frames, ({ one, many }) => ({
  brand: one(brands, {
    fields: [frames.brandId],
    references: [brands.id]
  }),
  company: one(companies, {
    fields: [frames.companyId],
    references: [companies.id]
  }),
  currency: one(currencies$1, {
    fields: [frames.currencyId],
    references: [currencies$1.id]
  }),
  billSunGlasses: many(billSunGlasses),
  medicalGlassesDistance: many(medicalGlasses, { relationName: "distanceFrame" }),
  medicalGlassesReading: many(medicalGlasses, { relationName: "readingFrame" })
}));
const currenciesRelations = relations(currencies$1, ({ many }) => ({
  frames: many(frames)
}));
const eyeNumbersRelations = relations(eyeNumbers, ({ many }) => ({
  medicalGlassesDistance: many(medicalGlasses, { relationName: "distanceEyeNumber" }),
  medicalGlassesReading: many(medicalGlasses, { relationName: "readingEyeNumber" })
}));
const medicalGlassesRelations = relations(medicalGlasses, ({ one }) => ({
  distanceLens: one(lenses, {
    fields: [medicalGlasses.distanceLensId],
    references: [lenses.id]
  }),
  readingLens: one(lenses, {
    fields: [medicalGlasses.readingLensId],
    references: [lenses.id]
  }),
  distanceFrame: one(frames, {
    fields: [medicalGlasses.distanceFrameId],
    references: [frames.id]
  }),
  readingFrame: one(frames, {
    fields: [medicalGlasses.readingFrameId],
    references: [frames.id]
  }),
  distanceEyeNumber: one(eyeNumbers, {
    fields: [medicalGlasses.distanceEyeNumberId],
    references: [eyeNumbers.id]
  }),
  readingEyeNumber: one(eyeNumbers, {
    fields: [medicalGlasses.readingEyeNumberId],
    references: [eyeNumbers.id]
  }),
  doctor: one(doctors, {
    fields: [medicalGlasses.doctorId],
    references: [doctors.id]
  })
}));
const billsRelations = relations(bills, ({ one, many }) => ({
  customer: one(customers$1, {
    fields: [bills.customerId],
    references: [customers$1.id]
  }),
  medicalGlass: one(medicalGlasses, {
    fields: [bills.medicalGlassId],
    references: [medicalGlasses.id]
  }),
  depositBank: one(banks, {
    fields: [bills.depositBankId],
    references: [banks.id]
  }),
  totalBank: one(banks, {
    fields: [bills.totalBankId],
    references: [banks.id]
  }),
  billSunGlasses: many(billSunGlasses),
  insuranceForms: many(insuranceForms),
  checks: many(checks)
}));
const billSunGlassesRelations = relations(billSunGlasses, ({ one }) => ({
  bill: one(bills, {
    fields: [billSunGlasses.billId],
    references: [bills.id]
  }),
  frame: one(frames, {
    fields: [billSunGlasses.frameId],
    references: [frames.id]
  })
}));
const insuranceFormsRelations = relations(insuranceForms, ({ one }) => ({
  bill: one(bills, {
    fields: [insuranceForms.billId],
    references: [bills.id]
  })
}));
const checksRelations = relations(checks, ({ one }) => ({
  bill: one(bills, {
    fields: [checks.billId],
    references: [bills.id]
  })
}));
const schema = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  banks,
  banksRelations,
  billSunGlasses,
  billSunGlassesRelations,
  bills,
  billsRelations,
  brands,
  brandsRelations,
  checks,
  checksRelations,
  companies,
  companiesRelations,
  currencies: currencies$1,
  currenciesRelations,
  customers: customers$1,
  customersRelations,
  doctors,
  doctorsRelations,
  eyeNumbers,
  eyeNumbersRelations,
  frames,
  framesRelations,
  insuranceForms,
  insuranceFormsRelations,
  lenses,
  lensesRelations,
  medicalGlasses,
  medicalGlassesRelations,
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
  const path = require$$0;
  const os2 = require$$1;
  const homedir = os2.homedir();
  const tmpdir = os2.tmpdir();
  const { env } = process;
  const macos = (name) => {
    const library = path.join(homedir, "Library");
    return {
      data: path.join(library, "Application Support", name),
      config: path.join(library, "Preferences", name),
      cache: path.join(library, "Caches", name),
      log: path.join(library, "Logs", name),
      temp: path.join(tmpdir, name)
    };
  };
  const windows = (name) => {
    const appData = env.APPDATA || path.join(homedir, "AppData", "Roaming");
    const localAppData = env.LOCALAPPDATA || path.join(homedir, "AppData", "Local");
    return {
      // Data/config/cache/log are invented by me as Windows isn't opinionated about this
      data: path.join(localAppData, name, "Data"),
      config: path.join(appData, name, "Config"),
      cache: path.join(localAppData, name, "Cache"),
      log: path.join(localAppData, name, "Log"),
      temp: path.join(tmpdir, name)
    };
  };
  const linux = (name) => {
    const username = path.basename(homedir);
    return {
      data: path.join(env.XDG_DATA_HOME || path.join(homedir, ".local", "share"), name),
      config: path.join(env.XDG_CONFIG_HOME || path.join(homedir, ".config"), name),
      cache: path.join(env.XDG_CACHE_HOME || path.join(homedir, ".cache"), name),
      // https://wiki.debian.org/XDGBaseDirectorySpecification#state
      log: path.join(env.XDG_STATE_HOME || path.join(homedir, ".local", "state"), name),
      temp: path.join(tmpdir, username, name)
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
function createDirIfNotExists(path) {
  if (!fs.existsSync(path)) {
    fs.mkdirSync(path, { recursive: true });
  }
}
function getDbPaths() {
  const appName = process.env.VITE_APP_NAME || "Stock Store";
  createDirIfNotExists(getAppPaths().data);
  const path = join$1(getAppPaths().data, `${appName}.db`);
  console.log("Database path:", path);
  return path;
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
  await migrate(db, { migrationsFolder: getMigrationsPath() }).catch((err) => {
    console.error("Migration failed:", err);
    throw err;
  });
  await db.insert(users).values({
    name: "admin",
    username: "admin",
    password: "admin123",
    phoneNumber: "09120000000",
    birthDate: /* @__PURE__ */ new Date("1990-01-01"),
    gender: "male"
  }).onConflictDoNothing().run();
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
  if (input.search && params.searchColumns?.length) {
    const q = input.search;
    const searchParts = params.searchColumns.map((key) => columns[key]).filter(Boolean).map((col) => like(col, `%${q}%`));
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
  address: z.string().trim().min(1).nullable().optional()
})).handler(async ({ input }) => {
  if (input.phone) {
    const existing = await db.select({ id: customers$1.id }).from(customers$1).where(
      input.id ? and(eq(customers$1.phone, input.phone), ne(customers$1.id, input.id)) : eq(customers$1.phone, input.phone)
    ).get();
    if (existing) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Phone number already exists"
      });
    }
  }
  if (input.id) {
    const [customer2] = await db.update(customers$1).set({
      name: input.name,
      gender: input.gender,
      phone: input.phone,
      birthDate: input.birthDate,
      address: input.address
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
    address: input.address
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
  currencies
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
  await initializeDb();
  electronApp.setAppUserModelId("com.electron");
  app.on("browser-window-created", (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });
  createWindow();
  ipcMain.on("start-orpc-server", async (event) => {
    const [serverPort] = event.ports;
    handler.upgrade(serverPort);
    serverPort.start();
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
