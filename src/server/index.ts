import process from 'node:process'
import { onError, ORPCError } from '@orpc/server'
import { RPCHandler } from '@orpc/server/fetch'
import { appRouter } from './routers'

const CORS_ORIGINS = ['http://localhost:5173', 'http://localhost:3000']

function corsHeaders(origin: string | null): HeadersInit {
  const allowOrigin = origin && CORS_ORIGINS.includes(origin) ? origin : CORS_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Credentials': 'true',
  }
}

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })
}

const rpcHandler = new RPCHandler(appRouter, {
  interceptors: [
    onError((error) => {
      if (error instanceof ORPCError) {
        console.error('[oRPC]', error.code, error.message)
      }
      else {
        console.error('[oRPC]', error)
      }
    }),
  ],
})

async function handleRequest(request: Request): Promise<Response> {
  const origin = request.headers.get('origin')
  const headers = corsHeaders(origin)

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers })
  }

  const url = new URL(request.url)

  if (url.pathname.startsWith('/rpc')) {
    const { matched, response } = await rpcHandler.handle(request, {
      prefix: '/rpc',
      context: { headers: request.headers },
    })

    if (matched) {
      return new Response(response.body, {
        status: response.status,
        headers: { ...Object.fromEntries(response.headers), ...headers },
      })
    }
  }

  if (url.pathname === '/') {
    return jsonResponse(
      { message: 'Stock Store API', version: '1.0.0' },
      { headers },
    )
  }

  return jsonResponse({ error: 'Not found' }, { status: 404, headers })
}

const port = Number(process.env.PORT) || 3000

const server = Bun.serve({
  port,
  fetch: handleRequest,
})

console.log(`Server running at http://localhost:${server.port}`)
console.log(`  - RPC:  http://localhost:${server.port}/rpc/*`)
