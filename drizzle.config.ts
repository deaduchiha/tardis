import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './src/server/schema.ts',
  out: './src/server/drizzle',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'file:./local.db',
  },
})
