import { relations } from 'drizzle-orm'
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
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

export const customers = sqliteTable('customers', {
  id: integer().primaryKey(),
  name: text().notNull(),
  // Django: choices=Gender.choices()
  gender: text(),
  phone: text().unique(), // only phone is unique
  birthDate: integer({ mode: 'timestamp' }),
  address: text(),
  isPartner: integer({ mode: 'boolean' }).default(false),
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

// Relations definitions
export const usersRelations = relations(users, () => ({}))

export type User = typeof users.$inferSelect
export type Customer = typeof customers.$inferSelect
export type Currency = typeof currencies.$inferSelect
