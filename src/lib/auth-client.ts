import type { auth } from '@/server/auth'
import { inferAdditionalFields } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'

export const authClient = createAuthClient({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:3000',
  plugins: [inferAdditionalFields<typeof auth>()],
})

export type Session = typeof authClient.$Infer.Session
