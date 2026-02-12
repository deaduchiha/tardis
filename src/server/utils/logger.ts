import fs from 'node:fs'
import path from 'node:path'
import { getDbPaths } from './platform-dir'

function getLogFilePath() {
  const dbPath = getDbPaths()
  const dir = path.dirname(dbPath)
  return path.join(dir, 'app.log')
}

function formatLine(level: string, parts: unknown[]) {
  const ts = new Date().toISOString()
  const message = parts
    .map((p) => {
      if (p instanceof Error)
        return `${p.name}: ${p.message}`
      if (typeof p === 'string')
        return p
      try {
        return JSON.stringify(p)
      }
      catch {
        return String(p)
      }
    })
    .join(' ')

  return `[${ts}] [${level}] ${message}\n`
}

export function logInfo(...parts: unknown[]) {
  const line = formatLine('INFO', parts)
  try {
    fs.appendFileSync(getLogFilePath(), line, 'utf8')
  }
  catch {
    // ignore file I/O errors; still log to console
  }
  // Always mirror to console for dev

  console.log(...parts)
}

export function logError(...parts: unknown[]) {
  const line = formatLine('ERROR', parts)
  try {
    fs.appendFileSync(getLogFilePath(), line, 'utf8')
  }
  catch {
    // ignore file I/O errors; still log to console
  }

  console.error(...parts)
}
