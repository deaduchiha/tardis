import fs from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { app } from 'electron'

const ENV_KEYS = ['TARDIS_GH_UPDATE_TOKEN', 'GH_TOKEN'] as const

interface UpdateAuthFile {
  githubToken?: string
}

function authFilePath() {
  return join(app.getPath('userData'), 'tardis-update-auth.json')
}

function readAuthFile(): UpdateAuthFile {
  try {
    const raw = fs.readFileSync(authFilePath(), 'utf8')
    const parsed = JSON.parse(raw) as UpdateAuthFile
    return typeof parsed.githubToken === 'string' ? parsed : {}
  }
  catch {
    return {}
  }
}

export type UpdateAuthState
  = | { configured: true, source: 'env' | 'file' }
    | { configured: false, source: 'none' }

/** Token for private GitHub Releases. Never log or expose the raw value. */
export function resolveGithubUpdateToken(): string | null {
  for (const key of ENV_KEYS) {
    const value = process.env[key]?.trim()
    if (value)
      return value
  }
  const fromFile = readAuthFile().githubToken?.trim()
  return fromFile || null
}

export function getGithubUpdateAuthState(): UpdateAuthState {
  for (const key of ENV_KEYS) {
    if (process.env[key]?.trim())
      return { configured: true, source: 'env' }
  }
  if (readAuthFile().githubToken?.trim())
    return { configured: true, source: 'file' }
  return { configured: false, source: 'none' }
}

export function saveGithubUpdateToken(token: string | null | undefined) {
  const trimmed = token?.trim() ?? ''
  const path = authFilePath()
  if (!trimmed) {
    try {
      if (fs.existsSync(path))
        fs.unlinkSync(path)
    }
    catch {
      // ignore
    }
    return getGithubUpdateAuthState()
  }
  fs.writeFileSync(path, JSON.stringify({ githubToken: trimmed }, null, 2), 'utf8')
  return getGithubUpdateAuthState()
}
