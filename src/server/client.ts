import type { RouterClient } from '@orpc/server'
import type { AppRouter, RouterInputs, RouterOutputs } from './routers'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'

function getBaseUrl() {
  const url = (import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL
  if (url)
    return url
  return typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
}

const link = new RPCLink({
  url: `${getBaseUrl()}/rpc`,
  fetch: (request, init) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('session_token') : null
    const initTyped = init as RequestInit | undefined
    const headers = new Headers(initTyped?.headers)
    if (token)
      headers.set('Authorization', `Bearer ${token}`)
    return globalThis.fetch(request, { ...initTyped, credentials: 'include', headers })
  },
})

export const apiClient = createORPCClient(link) as RouterClient<AppRouter>

export type { AppRouter, RouterInputs, RouterOutputs }
