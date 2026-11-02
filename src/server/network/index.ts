import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { onError, ORPCError, ValidationError } from '@orpc/server';
import { RPCHandler } from '@orpc/server/node';
import { CORSPlugin, RequestHeadersPlugin } from '@orpc/server/plugins';
import { app } from 'electron';
import z from 'zod';
import { router } from '@/server/api/router';
import { logError, logInfo } from '@/server/utils/logger';

export interface NetworkServerOptions {
  port: number;
  host?: string;
  /** Persistent host identity advertised to clients (survives IP changes). */
  hostId?: string;
  /** Computer name advertised to clients. */
  hostName?: string;
}

export interface NetworkServer {
  port: number;
  host: string;
  serverId: string;
  lanAddresses: string[];
  close: () => Promise<void>;
}

const SERVER_ID = randomUUID();

export const REMOTE_ADDRESS_HEADER = 'x-tardis-remote';

function getAppVersion() {
  try {
    return app.getVersion() || '0.0.0';
  } catch {
    return process.env.npm_package_version || '0.0.0';
  }
}

/** Non-internal IPv4 addresses suitable for LAN client URLs. */
export function listLanIpv4Addresses(): string[] {
  const nets = networkInterfaces();
  const addresses: string[] = [];
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4') continue;
      if (entry.internal) continue;
      if (!addresses.includes(entry.address)) addresses.push(entry.address);
    }
  }
  return addresses;
}

function buildHealthBody(options: NetworkServerOptions) {
  return {
    ok: true,
    serverId: SERVER_ID,
    hostId: options.hostId ?? SERVER_ID,
    hostName: options.hostName ?? null,
    apiPort: options.port,
    serverVersion: getAppVersion(),
    schemaVersion: 10,
    minimumClientVersion: '0.0.0',
    serverTime: new Date().toISOString(),
    product: 'tardis',
  };
}

export async function startNetworkServer(options: NetworkServerOptions): Promise<NetworkServer> {
  const listenHost = options.host ?? '0.0.0.0';
  const port = options.port;

  const devOrigin = process.env.ELECTRON_RENDERER_URL
    ? new URL(process.env.ELECTRON_RENDERER_URL).origin
    : null;

  const rpcHandler = new RPCHandler(router, {
    plugins: [
      // Renderer origin is `null` (file://) in production and the Vite dev server in dev
      new CORSPlugin({
        // Only the app itself: file:// renderer (origin "null") or the dev server
        origin: (origin) =>
          origin === 'null' || (devOrigin && origin === devOrigin) ? origin : null,
        allowMethods: ['GET', 'POST', 'OPTIONS'],
        allowHeaders: ['Content-Type', 'Authorization'],
        exposeHeaders: ['X-Request-Id'],
      }),
      new RequestHeadersPlugin(),
    ],
    clientInterceptors: [
      onError((error) => {
        if (
          error instanceof ORPCError &&
          error.code === 'BAD_REQUEST' &&
          error.cause instanceof ValidationError
        ) {
          const zodError = new z.ZodError(error.cause.issues as z.core.$ZodIssue[]);
          throw new ORPCError('INPUT_VALIDATION_FAILED', {
            status: 422,
            message: z.prettifyError(zodError),
            data: z.flattenError(zodError),
            cause: error.cause,
          });
        }
      }),
    ],
    interceptors: [
      onError((error) => {
        logError('ORPC HTTP error', error);
      }),
    ],
  });

  const server = createServer(async (req, res) => {
    const requestId = randomUUID();
    const remoteAddress = req.socket.remoteAddress ?? 'unknown';
    // Overwrite whatever the client sent: login throttling trusts this header
    req.headers[REMOTE_ADDRESS_HEADER] = remoteAddress;
    const startedAt = Date.now();
    res.setHeader('X-Request-Id', requestId);

    const logFailure = (status: number, path: string) => {
      logError('HTTP request failed', {
        id: requestId,
        method: req.method,
        path,
        remote: remoteAddress,
        status,
        ms: Date.now() - startedAt,
      });
    };

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/')) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(buildHealthBody(options)));
      return;
    }

    try {
      const result = await rpcHandler.handle(req, res, {
        prefix: '/rpc',
        context: {},
      });

      if (!result.matched) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Not found' }));
        logFailure(404, url.pathname);
      }
    } catch (err) {
      logError('Network request failed', {
        id: requestId,
        remote: remoteAddress,
        path: url.pathname,
        err,
      });
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Internal server error' }));
        logFailure(500, url.pathname);
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, listenHost, () => {
      server.off('error', reject);
      resolve();
    });
  });

  const lanAddresses = listLanIpv4Addresses();
  logInfo('Tardis network API listening', {
    host: listenHost,
    port,
    serverId: SERVER_ID,
    lanAddresses,
    clientUrls: lanAddresses.map((ip) => `http://${ip}:${port}`),
  });

  return {
    port,
    host: listenHost,
    serverId: SERVER_ID,
    lanAddresses,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        // Keep-alive sockets from LAN clients would otherwise hold close() open
        server.closeAllConnections();
      }),
  };
}
