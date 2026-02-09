/* eslint-disable node/prefer-global/process */
import fs from 'node:fs'
import { join } from 'node:path'
import envPaths from 'env-paths'

function getAppPaths() {
  const appName = process.env.VITE_APP_NAME || import.meta.env?.VITE_APP_NAME
  return envPaths(appName!, { suffix: '' })
}

function createDirIfNotExists(path: string) {
  if (!fs.existsSync(path)) {
    fs.mkdirSync(path, { recursive: true })
  }
}

export function getDbPaths() {
  const appName = process.env.VITE_APP_NAME || import.meta.env?.VITE_APP_NAME

  createDirIfNotExists(getAppPaths().data)

  const path = join(getAppPaths().data, `${appName}.db`)

  console.log('Database path:', path)
  return path
}

export function getTempDir() {
  const tempPath = join(getAppPaths().temp, 'stock-store-temp')
  createDirIfNotExists(tempPath)
  return tempPath
}
