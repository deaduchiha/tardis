import crypto from 'node:crypto'
import process from 'node:process'
import { eq } from 'drizzle-orm'
import { hashPassword } from './auth'
import { db } from './db'
import { account, user } from './schema'

const SEED_USER = {
  username: 'uchiha',
  password: 'deaduzumaki',
  name: 'Uchiha',
  email: 'uchiha@local.dev',
}

async function seed() {
  const [existing] = await db
    .select()
    .from(user)
    .where(eq(user.username, SEED_USER.username))
    .limit(1)

  if (existing) {
    console.log('User already exists.')
    return
  }

  const userId = crypto.randomUUID()
  const accountId = crypto.randomUUID()
  const hashedPassword = await hashPassword(SEED_USER.password)

  await db.insert(user).values({
    id: userId,
    name: SEED_USER.name,
    email: SEED_USER.email,
    username: SEED_USER.username,
    emailVerified: false,
  })

  await db.insert(account).values({
    id: accountId,
    accountId: SEED_USER.username,
    providerId: 'username',
    userId,
    password: hashedPassword,
    updatedAt: new Date(),
  })

  console.log('User created:', SEED_USER.username)
}

seed().catch((err) => {
  console.error('Seed failed:', err)
  process.exit(1)
})
