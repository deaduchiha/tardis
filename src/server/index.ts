import process from 'node:process'
import { serve } from '@hono/node-server'
import { onError, ORPCError } from '@orpc/server'
import { RPCHandler } from '@orpc/server/fetch'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { auth } from './auth'
import { appRouter } from './routers'

const app = new Hono()

app.use('*', cors({
  origin: ['http://localhost:5173', 'http://localhost:3000'],
  credentials: true,
}))

app.on(['POST', 'GET'], '/api/auth/*', c => auth.handler(c.req.raw))

const BODY_PARSER_METHODS = new Set(['arrayBuffer', 'blob', 'formData', 'json', 'text'] as const)
type BodyParserMethod = (typeof BODY_PARSER_METHODS extends Set<infer T> ? T : never)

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

app.use('/rpc/*', async (c, next) => {
  const request = new Proxy(c.req.raw, {
    get(target, prop) {
      if (BODY_PARSER_METHODS.has(prop as BodyParserMethod)) {
        return () => c.req[prop as BodyParserMethod]()
      }
      return Reflect.get(target, prop, target)
    },
  })

  const { matched, response } = await rpcHandler.handle(request, {
    prefix: '/rpc',
    context: { headers: request.headers },
  })

  if (matched) {
    return c.newResponse(response.body, response)
  }
  await next()
})

app.get('/', c => c.json({ message: 'Stock Store API', version: '1.0.0' }))

const port = Number(process.env.PORT) || 3000

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Server running at http://localhost:${info.port}`)
  console.log(`  - Auth: http://localhost:${info.port}/api/auth/*`)
  console.log(`  - RPC:  http://localhost:${info.port}/rpc/*`)
})
