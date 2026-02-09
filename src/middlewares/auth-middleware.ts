import type { AuthUser } from '@/server/utils/session'
import { createContext, redirect } from 'react-router'
import { getAuthToken } from '@/lib/auth'
import { queryClient } from '@/query-client'
import { apiClient } from '@/server/api/client'

export const userContext = createContext<AuthUser | null>(null)

export async function authMiddleware({ context }) {
  const token = getAuthToken()

  if (!token)
    throw redirect('/login')

  const userProfile = await queryClient.fetchQuery(apiClient.user.me.queryOptions({ staleTime: 60_000 })).catch((e) => {
    console.log(e)
    console.log('eee')
    throw redirect('/login')
  })

  context.set(userContext, userProfile.user)
}
