import type { IncomingMessage } from 'node:http';

export const REMOTE_ADDRESS_HEADER = 'x-tardis-remote';

/** Writes the real socket address into the request, replacing anything the client sent. */
export function stampRemoteAddress(req: Pick<IncomingMessage, 'headers' | 'socket'>) {
  const address = req.socket.remoteAddress ?? 'unknown';
  req.headers[REMOTE_ADDRESS_HEADER] = address;
  return address;
}
