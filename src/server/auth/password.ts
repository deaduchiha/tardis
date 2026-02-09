import { Buffer } from 'node:buffer'
import crypto from 'node:crypto'

const SALT_LEN = 16
const KEY_LEN = 64
const ITERATIONS = 100000

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(SALT_LEN)
  const hash = await new Promise<Buffer>((resolve, reject) => {
    crypto.pbkdf2(password, salt, ITERATIONS, KEY_LEN, 'sha256', (err, derived) => {
      if (err)
        reject(err)
      else resolve(derived)
    })
  })
  return `${salt.toString('hex')}:${hash.toString('hex')}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltHex, hashHex] = stored.split(':')
  if (!saltHex || !hashHex)
    return false

  const salt = Buffer.from(saltHex, 'hex')
  const expectedHash = Buffer.from(hashHex, 'hex')

  const hash = await new Promise<Buffer>((resolve, reject) => {
    crypto.pbkdf2(password, salt, ITERATIONS, KEY_LEN, 'sha256', (err, derived) => {
      if (err)
        reject(err)
      else resolve(derived)
    })
  })

  return crypto.timingSafeEqual(hash, expectedHash)
}
