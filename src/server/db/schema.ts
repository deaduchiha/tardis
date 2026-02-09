import { relations } from 'drizzle-orm'
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { passwordText } from '../utils/password'

export const users = sqliteTable('users', {
  id: integer().primaryKey(),
  name: text().notNull(),
  password: passwordText(),
  username: text().unique(),
  phoneNumber: text().notNull(),
  birthDate: integer({ mode: 'timestamp' }),
  gender: text({ enum: ['male', 'female'] }),
  createdAt: integer({ mode: 'timestamp' }).notNull().$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$onUpdate(() => new Date()),
})

export const brands = sqliteTable('brands', {
  id: integer().primaryKey(),
  name: text().notNull().unique(),
  createdAt: integer({ mode: 'timestamp' }).notNull().$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$onUpdate(() => new Date()),
})

export const companies = sqliteTable('companies', {
  id: integer().primaryKey(),
  name: text().notNull().unique(),
  phone: text(),
  address: text(),
  createdAt: integer({ mode: 'timestamp' }).notNull().$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$onUpdate(() => new Date()),
})

export const doctors = sqliteTable('doctors', {
  id: integer().primaryKey(),
  name: text().notNull().unique(),
  createdAt: integer({ mode: 'timestamp' }).notNull().$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$onUpdate(() => new Date()),
})

export const banks = sqliteTable('banks', {
  id: integer().primaryKey(),
  name: text().notNull().unique(),
  createdAt: integer({ mode: 'timestamp' }).notNull().$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$onUpdate(() => new Date()),
})

export const lenses = sqliteTable('lenses', {
  id: integer().primaryKey(),
  name: text().notNull(),
  type: text({ enum: ['NORMAL', 'TWO_CENTERS', 'GRADUAL'] }).notNull(),
  groupName: text().notNull(),
  price: integer(),
  refractiveIndex: integer(),
  coating: text(),
  color: text(),
  createdAt: integer({ mode: 'timestamp' }).notNull().$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$onUpdate(() => new Date()),
})

export const customers = sqliteTable('customers', {
  id: integer().primaryKey(),
  name: text().notNull(),
  // Django: choices=Gender.choices()
  gender: text(),
  phone: text().unique(), // only phone is unique
  birthDate: integer({ mode: 'timestamp' }),
  address: text(),
  createdAt: integer({ mode: 'timestamp' }).notNull().$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$onUpdate(() => new Date()),
})

export const currencies = sqliteTable('currencies', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull().unique(),
  price: integer().notNull(),
  symbol: text().notNull(),
  isMainCurrency: integer({ mode: 'boolean' }).default(false),
})

export const frames = sqliteTable('frames', {
  id: integer().primaryKey(),
  brandId: integer().references(() => brands.id, { onDelete: 'restrict' }),
  companyId: integer().references(() => companies.id, { onDelete: 'restrict' }),
  group: text({ enum: ['SUNNY', 'MEDICAL'] }).notNull(),
  gender: text({ enum: ['MALE', 'FEMALE', 'KIDS', 'SPORT'] }).notNull(),
  type: text({ enum: ['CAOUTCHOUC', 'METAL', 'METAL_CAOUTCHOUC', 'RIMLESS', 'GRIEF'] }).notNull(),
  modelCode: text().notNull(),
  colorCode: text().notNull(),
  size: integer().notNull(),
  price: integer().notNull(),
  currencyId: integer().references(() => currencies.id, { onDelete: 'restrict' }).notNull(),
  createdAt: integer({ mode: 'timestamp' }).notNull().$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$onUpdate(() => new Date()),
}, table => ([
  // TODO: is it necessary to have a unique index on all these fields?
  uniqueIndex('frames_unique_together').on(
    table.brandId,
    table.group,
    table.gender,
    table.type,
    table.companyId,
    table.modelCode,
    table.colorCode,
    table.size,
  ),
]
))

export const eyeNumbers = sqliteTable('eye_numbers', {
  id: integer().primaryKey(),
  sphRight: integer().notNull().default(0),
  clyRight: integer().notNull().default(0),
  axeRight: integer().notNull().default(0),
  prismRight: integer().notNull().default(0),
  sphLeft: integer().notNull().default(0),
  clyLeft: integer().notNull().default(0),
  axeLeft: integer().notNull().default(0),
  prismLeft: integer().notNull().default(0),
  pd: integer().notNull().default(0),
})

export const medicalGlasses = sqliteTable('medical_glasses', {
  id: integer().primaryKey(),
  distanceLensId: integer().references(() => lenses.id, { onDelete: 'restrict' }),
  readingLensId: integer().references(() => lenses.id, { onDelete: 'restrict' }),

  distanceFrameId: integer().references(() => frames.id, { onDelete: 'restrict' }),
  readingFrameId: integer().references(() => frames.id, { onDelete: 'restrict' }),

  distanceEyeNumberId: integer().references(() => eyeNumbers.id, { onDelete: 'restrict' }),
  readingEyeNumberId: integer().references(() => eyeNumbers.id, { onDelete: 'restrict' }),

  readingLensPrice: integer().notNull().default(0),
  distanceLensPrice: integer().notNull().default(0),
  readingFramePrice: integer().notNull().default(0),
  distanceFramePrice: integer().notNull().default(0),
  doctorId: integer().references(() => doctors.id, { onDelete: 'restrict' }),
})

export const bills = sqliteTable('bills', {
  id: integer().primaryKey(),

  ticketNumber: integer().notNull(), // شاره قبض دستی وارد میشه
  type: text({ enum: ['SUNNY', 'MEDICAL', 'REPAIR'] }).notNull(),
  customerId: integer().notNull().references(() => customers.id, { onDelete: 'restrict' }),

  note: text(),

  // only if type is MEDICAL
  medicalGlassId: integer().references(() => medicalGlasses.id, { onDelete: 'restrict' }),
  billLensType: text({ enum: ['NORMAL', 'TWO_CENTERS', 'GRADUAL'] }),

  // repair only fields
  repairItems: text({ mode: 'json' }).$type<(
    'TAVIZ_FANAR'
    | 'TAVIZ_LOULA'
    | 'TAVIZ_DASTE'
    | 'TAMIR_BADANE'
    | 'TAMIR_DASTE'
    | 'JOOSH_MAMOULI'
    | 'JOOSH_TITANIUM'
    | 'SAKHT')[]>(),
  repairSend: text({ enum: ['COMPANY', 'TEHRAN', 'SARI'] }),

  // costs
  totalCost: integer().notNull().default(0),
  off: integer().notNull().default(0),
  depositCost: integer().notNull().default(0),
  remainingCost: integer().notNull().default(0),

  // pos device
  depositBankId: integer().references(() => banks.id, { onDelete: 'restrict' }),
  totalBankId: integer().references(() => banks.id, { onDelete: 'restrict' }),

  hasGuarantee: integer({ mode: 'boolean' }).notNull().default(false),
  orderDate: integer({ mode: 'timestamp' }).notNull(),
  deliveryDate: integer({ mode: 'timestamp' }),
  description: text().notNull(),
  createdAt: integer({ mode: 'timestamp' }).notNull().$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$onUpdate(() => new Date()),
})

// Many-to-many: Bill.sun_glasses <-> Frame
export const billSunGlasses = sqliteTable('bill_sun_glasses', {
  id: integer().primaryKey(),
  billId: integer().notNull().references(() => bills.id, { onDelete: 'cascade' }),
  frameId: integer().notNull().references(() => frames.id, { onDelete: 'cascade' }),
})

export const insuranceForms = sqliteTable('insurance_forms', {
  id: integer().primaryKey(),
  billId: integer().references(() => bills.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  frameCost: integer().notNull().default(0),
  lensCost: integer().notNull().default(0),
  totalCost: integer().notNull().default(0),
  date: integer({ mode: 'timestamp' }),
  createdAt: integer({ mode: 'timestamp' }).notNull().$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$onUpdate(() => new Date()),
})

export const checks = sqliteTable('checks', {
  id: integer().primaryKey(),
  name: text().notNull(),
  billId: integer().notNull().references(() => bills.id, { onDelete: 'cascade' }),
  amount: integer().notNull().default(0),
  isPass: integer({ mode: 'boolean' }).notNull().default(false),
  bankName: text().notNull(),
  checkDesc: text(),
  date: integer({ mode: 'timestamp' }).notNull(),
  createdAt: integer({ mode: 'timestamp' }).notNull().$default(() => new Date()),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$onUpdate(() => new Date()),
})

// Relations definitions
export const usersRelations = relations(users, () => ({}))

export const brandsRelations = relations(brands, ({ many }) => ({
  frames: many(frames),
}))

export const companiesRelations = relations(companies, ({ many }) => ({
  frames: many(frames),
}))

export const doctorsRelations = relations(doctors, ({ many }) => ({
  medicalGlasses: many(medicalGlasses),
}))

export const banksRelations = relations(banks, ({ many }) => ({
  depositBills: many(bills, { relationName: 'depositBank' }),
  totalBills: many(bills, { relationName: 'totalBank' }),
}))

export const lensesRelations = relations(lenses, ({ many }) => ({
  medicalGlassesDistance: many(medicalGlasses, { relationName: 'distanceLens' }),
  medicalGlassesReading: many(medicalGlasses, { relationName: 'readingLens' }),
}))

export const customersRelations = relations(customers, ({ many }) => ({
  bills: many(bills),
}))

export const framesRelations = relations(frames, ({ one, many }) => ({
  brand: one(brands, {
    fields: [frames.brandId],
    references: [brands.id],
  }),
  company: one(companies, {
    fields: [frames.companyId],
    references: [companies.id],
  }),
  currency: one(currencies, {
    fields: [frames.currencyId],
    references: [currencies.id],
  }),
  billSunGlasses: many(billSunGlasses),
  medicalGlassesDistance: many(medicalGlasses, { relationName: 'distanceFrame' }),
  medicalGlassesReading: many(medicalGlasses, { relationName: 'readingFrame' }),
}))

export const currenciesRelations = relations(currencies, ({ many }) => ({
  frames: many(frames),
}))

export const eyeNumbersRelations = relations(eyeNumbers, ({ many }) => ({
  medicalGlassesDistance: many(medicalGlasses, { relationName: 'distanceEyeNumber' }),
  medicalGlassesReading: many(medicalGlasses, { relationName: 'readingEyeNumber' }),
}))

export const medicalGlassesRelations = relations(medicalGlasses, ({ one }) => ({
  distanceLens: one(lenses, {
    fields: [medicalGlasses.distanceLensId],
    references: [lenses.id],
  }),
  readingLens: one(lenses, {
    fields: [medicalGlasses.readingLensId],
    references: [lenses.id],
  }),
  distanceFrame: one(frames, {
    fields: [medicalGlasses.distanceFrameId],
    references: [frames.id],
  }),
  readingFrame: one(frames, {
    fields: [medicalGlasses.readingFrameId],
    references: [frames.id],
  }),
  distanceEyeNumber: one(eyeNumbers, {
    fields: [medicalGlasses.distanceEyeNumberId],
    references: [eyeNumbers.id],
  }),
  readingEyeNumber: one(eyeNumbers, {
    fields: [medicalGlasses.readingEyeNumberId],
    references: [eyeNumbers.id],
  }),
  doctor: one(doctors, {
    fields: [medicalGlasses.doctorId],
    references: [doctors.id],
  }),
}))

export const billsRelations = relations(bills, ({ one, many }) => ({
  customer: one(customers, {
    fields: [bills.customerId],
    references: [customers.id],
  }),
  medicalGlass: one(medicalGlasses, {
    fields: [bills.medicalGlassId],
    references: [medicalGlasses.id],
  }),
  depositBank: one(banks, {
    fields: [bills.depositBankId],
    references: [banks.id],
  }),
  totalBank: one(banks, {
    fields: [bills.totalBankId],
    references: [banks.id],
  }),
  billSunGlasses: many(billSunGlasses),
  insuranceForms: many(insuranceForms),
  checks: many(checks),
}))

export const billSunGlassesRelations = relations(billSunGlasses, ({ one }) => ({
  bill: one(bills, {
    fields: [billSunGlasses.billId],
    references: [bills.id],
  }),
  frame: one(frames, {
    fields: [billSunGlasses.frameId],
    references: [frames.id],
  }),
}))

export const insuranceFormsRelations = relations(insuranceForms, ({ one }) => ({
  bill: one(bills, {
    fields: [insuranceForms.billId],
    references: [bills.id],
  }),
}))

export const checksRelations = relations(checks, ({ one }) => ({
  bill: one(bills, {
    fields: [checks.billId],
    references: [bills.id],
  }),
}))

export type User = typeof users.$inferSelect
export type Brand = typeof brands.$inferSelect
export type Company = typeof companies.$inferSelect
export type Doctor = typeof doctors.$inferSelect
export type Bank = typeof banks.$inferSelect
export type Lens = typeof lenses.$inferSelect
export type Frame = typeof frames.$inferSelect
export type Customer = typeof customers.$inferSelect
export type EyeNumber = typeof eyeNumbers.$inferSelect
export type MedicalGlass = typeof medicalGlasses.$inferSelect
export type Bill = typeof bills.$inferSelect
export type InsuranceForm = typeof insuranceForms.$inferSelect
export type Check = typeof checks.$inferSelect
export type Currency = typeof currencies.$inferSelect
