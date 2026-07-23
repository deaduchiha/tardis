/* eslint-disable node/prefer-global/process */
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { onError, ORPCError, ValidationError } from '@orpc/server'
import { RPCHandler } from '@orpc/server/node'
import { RequestHeadersPlugin } from '@orpc/server/plugins'
import z from 'zod'
import { router } from '@/server/api/router'
import { logError, logInfo } from '@/server/utils/logger'

export interface NetworkServerOptions {
  port: number
  host?: string
}

export interface NetworkServer {
  port: number
  host: string
  serverId: string
  close: () => Promise<void>
}

const SERVER_ID = randomUUID()
const PACKAGE_VERSION = process.env.npm_package_version || '0.0.0'

function buildHealthBody() {
  return {
    ok: true,
    serverId: SERVER_ID,
    serverVersion: PACKAGE_VERSION,
    schemaVersion: 10,
    minimumClientVersion: '0.0.0',
    serverTime: new Date().toISOString(),
    product: 'tardis',
  }
}

export async function startNetworkServer(options: NetworkServerOptions): Promise<NetworkServer> {
  const listenHost = options.host ?? '0.0.0.0'
  const port = options.port

  const rpcHandler = new RPCHandler(router, {
    plugins: [
      new RequestHeadersPlugin(),
    ],
    clientInterceptors: [
      onError((error) => {
        if (
          error instanceof ORPCError
          && error.code === 'BAD_REQUEST'
          && error.cause instanceof ValidationError
        ) {
          const zodError = new z.ZodError(error.cause.issues as z.core.$ZodIssue[])
          throw new ORPCError('INPUT_VALIDATION_FAILED', {
            status: 422,
            message: z.prettifyError(zodError),
            data: z.flattenError(zodError),
            cause: error.cause,
          })
        }
      }),
    ],
    interceptors: [
      onError((error) => {
        logError('ORPC HTTP error', error)
      }),
    ],
  })

  const server = createServer(async (req, res) => {
    const requestId = randomUUID()
    res.setHeader('X-Request-Id', requestId)
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-orpc-source')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')

    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)

    if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/')) {
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(buildHealthBody()))
      return
    }

    try {
      const result = await rpcHandler.handle(req, res, {
        prefix: '/rpc',
        context: {},
      })

      if (!result.matched) {
        res.statusCode = 404
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ error: 'Not found' }))
      }
    }
    catch (err) {
      logError('Network request failed', err)
      if (!res.headersSent) {
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ error: 'Internal server error' }))
      }
    }
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, listenHost, () => {
      server.off('error', reject)
      resolve()
    })
  })

  logInfo('Tardis network API listening', { host: listenHost, port, serverId: SERVER_ID })

  return {
    port,
    host: listenHost,
    serverId: SERVER_ID,
    close: () => new Promise((resolve, reject) => {
      server.close(err => (err ? reject(err) : resolve()))
    }),
  }
}
