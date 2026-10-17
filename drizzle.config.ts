import { defineConfig } from 'drizzle-kit';
import { getDbPaths } from './src/server/utils/platform-dir';

export default defineConfig({
  dialect: 'sqlite',
  dbCredentials: {
    url: `file:${getDbPaths()}`,
  },
  schema: './src/server/db/schema.ts',
  out: './src/server/db/migrations',
});
