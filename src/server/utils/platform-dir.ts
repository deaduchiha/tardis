import fs from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import envPaths from 'env-paths';

function getAppPaths() {
  const appName = process.env.VITE_APP_NAME || import.meta.env?.VITE_APP_NAME;
  return envPaths(appName!, { suffix: '' });
}

function createDirIfNotExists(path: string) {
  if (!fs.existsSync(path)) {
    fs.mkdirSync(path, { recursive: true });
  }
}

export function getDataDir() {
  const dir = getAppPaths().data;
  createDirIfNotExists(dir);
  return dir;
}

export function getDbPaths() {
  const appName = process.env.VITE_APP_NAME || import.meta.env?.VITE_APP_NAME;

  createDirIfNotExists(getAppPaths().data);

  const path = join(getAppPaths().data, `${appName}.db`);

  console.warn('Database path:', path);
  return path;
}

export function getTempDir() {
  const tempPath = join(getAppPaths().temp, 'tardis-temp');
  createDirIfNotExists(tempPath);
  return tempPath;
}
