import type { InferRouterInputs, InferRouterOutputs, RouterClient } from '@orpc/server'
import type { Router } from '@/server/api/router'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/message-port'
import { createTanstackQueryUtils } from '@orpc/tanstack-query'
import { getAuthToken } from '@/lib/auth'

const { port1: clientPort, port2: serverPort } = new MessageChannel()
window.postMessage('start-orpc-client', '*', [serverPort])

const link = new RPCLink({
  port: clientPort,
  clientInterceptors: [
    ({ request, next }) => {
      const token = getAuthToken()
      if (token)
        request.headers.Authorization = `Bearer ${token}`
      return next()
    },
  ],
})
clientPort.start()

export const api: RouterClient<Router> = createORPCClient(link)

export const apiClient = createTanstackQueryUtils(api)

export type ApiClientInputs = InferRouterInputs<Router>
export type ApiClientOutputs = InferRouterOutputs<Router>
