import fs from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { app, safeStorage } from 'electron';

const ENV_KEYS = ['TARDIS_GH_UPDATE_TOKEN', 'GH_TOKEN'] as const;

interface UpdateAuthFile {
  /** Plain token: only written when the OS cannot encrypt, and read for older installs. */
  githubToken?: string;
  /** Token encrypted with the OS keychain, base64. */
  githubTokenEnc?: string;
}

function authFilePath() {
  return join(app.getPath('userData'), 'tardis-update-auth.json');
}

function readAuthFile(): UpdateAuthFile {
  try {
    const raw = fs.readFileSync(authFilePath(), 'utf8');
    const parsed = JSON.parse(raw) as UpdateAuthFile;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function storedToken(): string {
  const file = readAuthFile();
  if (file.githubTokenEnc) {
    try {
      return safeStorage.decryptString(Buffer.from(file.githubTokenEnc, 'base64')).trim();
    } catch {
      return '';
    }
  }
  return file.githubToken?.trim() ?? '';
}

export type UpdateAuthState =
  | { configured: true; source: 'env' | 'file' }
  | { configured: false; source: 'none' };

/** Token for private GitHub Releases. Never log or expose the raw value. */
export function resolveGithubUpdateToken(): string | null {
  for (const key of ENV_KEYS) {
    const value = process.env[key]?.trim();
    if (value) return value;
  }
  return storedToken() || null;
}

export function getGithubUpdateAuthState(): UpdateAuthState {
  for (const key of ENV_KEYS) {
    if (process.env[key]?.trim()) return { configured: true, source: 'env' };
  }
  if (storedToken()) return { configured: true, source: 'file' };
  return { configured: false, source: 'none' };
}

export function saveGithubUpdateToken(token: string | null | undefined) {
  const trimmed = token?.trim() ?? '';
  const path = authFilePath();
  if (!trimmed) {
    try {
      if (fs.existsSync(path)) fs.unlinkSync(path);
    } catch {
      // ignore
    }
    return getGithubUpdateAuthState();
  }
  const content: UpdateAuthFile = safeStorage.isEncryptionAvailable()
    ? { githubTokenEnc: safeStorage.encryptString(trimmed).toString('base64') }
    : { githubToken: trimmed };
  fs.writeFileSync(path, JSON.stringify(content, null, 2), { encoding: 'utf8', mode: 0o600 });
  return getGithubUpdateAuthState();
}
