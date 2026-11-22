import { app } from 'electron';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { setSmsCredentials, startCustomerClub, stopCustomerClub } from './customer-club';

const secretFile = () => join(app.getPath('userData'), 'sms-key.enc');
const restoreFile = () => join(app.getPath('userData'), 'sms-restore-pending');
export async function initializeCustomerClub() {
  const { safeStorage } = await import('electron');
  setSmsCredentials({
    async read() {
      if (
        !safeStorage.isEncryptionAvailable() ||
        (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
      )
        return null;
      try {
        return safeStorage.decryptString(await fs.readFile(secretFile()));
      } catch {
        return null;
      }
    },
    async write(key) {
      if (
        !safeStorage.isEncryptionAvailable() ||
        (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
      )
        throw new Error('ذخیره امن کلید در این سیستم فعال نیست');
      const staged = `${secretFile()}.tmp`;
      await fs.writeFile(staged, safeStorage.encryptString(key), { mode: 0o600 });
      await fs.rename(staged, secretFile());
    },
  });
  const restored = await fs.access(restoreFile()).then(
    () => true,
    () => false,
  );
  await startCustomerClub(restored);
  if (restored) await fs.rm(restoreFile(), { force: true });
}
export async function prepareSmsRestore() {
  await stopCustomerClub();
  await fs.writeFile(restoreFile(), 'pause', { mode: 0o600 });
}
