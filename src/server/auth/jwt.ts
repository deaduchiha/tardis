import { Buffer } from 'node:buffer'
import crypto from 'node:crypto'
import process from 'node:process'

const ALGORITHM = 'HS256'
const TOKEN_EXPIRY = 60 * 60 * 24 * 30 // 30 days
const SESSION_COOKIE = 'session_token'

function getSecret() {
  const secret = process.env.JWT_SECRET ?? 'dev-secret-change-in-production'
  return crypto.createHash('sha256').update(secret).digest()
}

function base64UrlEncode(data: Buffer | string): string {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data
  return buf.toString('base64url')
}

function base64UrlDecode(str: string): Buffer {
  return Buffer.from(str, 'base64url')
}

export interface JWTPayload {
  userId: string
  iat: number
  exp: number
}

export function signToken(payload: Omit<JWTPayload, 'iat' | 'exp'>): string {
  const now = Math.floor(Date.now() / 1000)
  const fullPayload: JWTPayload = {
    ...payload,
    iat: now,
    exp: now + TOKEN_EXPIRY,
  }

  const header = { alg: ALGORITHM, typ: 'JWT' }
  const headerB64 = base64UrlEncode(JSON.stringify(header))
  const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload))
  const signatureInput = `${headerB64}.${payloadB64}`

  const signature = crypto
    .createHmac('sha256', getSecret())
    .update(signatureInput)
    .digest()

  return `${signatureInput}.${base64UrlEncode(signature)}`
}

export function verifyToken(token: string): JWTPayload | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3)
      return null

    const [headerB64, payloadB64, signatureB64] = parts
    const signatureInput = `${headerB64}.${payloadB64}`

    const expectedSignature = crypto
      .createHmac('sha256', getSecret())
      .update(signatureInput)
      .digest()

    const signature = base64UrlDecode(signatureB64)
    if (!crypto.timingSafeEqual(expectedSignature, signature))
      return null

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'))
    if (payload.exp < Math.floor(Date.now() / 1000))
      return null

    return payload
  }
  catch {
    return null
  }
}

export function getTokenFromHeaders(headers: Headers): string | null {
  const auth = headers.get('authorization')
  if (auth?.startsWith('Bearer ')) {
    return auth.slice(7)
  }

  const cookie = headers.get('cookie')
  if (!cookie)
    return null

  const match = cookie.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))
  return match ? decodeURIComponent(match[1].trim()) : null
}

export { SESSION_COOKIE, TOKEN_EXPIRY }
