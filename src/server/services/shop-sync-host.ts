import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { app, net, safeStorage } from 'electron';
import { setShopSyncSecrets, startShopSync } from './shop-sync';

export function initializeShopSync() {
  const file = join(app.getPath('userData'), 'shop-sync.enc');
  function requireStorage() {
    if (
      !safeStorage.isEncryptionAvailable() ||
      (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
    ) {
      throw new Error('ذخیرهٔ امن اتصال در این سیستم در دسترس نیست.');
    }
  }

  setShopSyncSecrets({
    check: requireStorage,
    async write(ref, site, token) {
      requireStorage();
      const value = JSON.stringify({ ref, site, token });
      const protectedValue = safeStorage.encryptString(value);
      if (safeStorage.decryptString(protectedValue) !== value)
        throw new Error('Credential verification failed');
      const staged = file + '.tmp';
      try {
        await fs.writeFile(staged, protectedValue, { mode: 0o600 });
        await fs.rename(staged, file);
      } finally {
        await fs.rm(staged, { force: true });
      }
    },
    async read(ref, site) {
      requireStorage();
      const value = JSON.parse(safeStorage.decryptString(await fs.readFile(file)));
      return value?.ref === ref && value.site === site && typeof value.token === 'string'
        ? value.token
        : null;
    },
    async clear() {
      await fs.rm(file, { force: true });
    },
  });
  return startShopSync(() => net.isOnline());
}
