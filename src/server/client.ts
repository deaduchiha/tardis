import type { RouterClient } from '@orpc/server'
import type { AppRouter, RouterInputs, RouterOutputs } from './routers'
import process from 'node:process'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'

function getBaseUrl() {
  if (typeof window !== 'undefined') {
    return (import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL ?? 'http://localhost:3000'
  }
  return process.env.API_URL ?? 'http://localhost:3000'
}

const link = new RPCLink({
  url: `${getBaseUrl()}/rpc`,
  fetch: (request, init) =>
    globalThis.fetch(request, { ...init, credentials: 'include' }),
})

export const apiClient = createORPCClient(link) as RouterClient<AppRouter>

export type { AppRouter, RouterInputs, RouterOutputs }
