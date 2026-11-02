import { describe, expect, it } from 'bun:test';
import { REMOTE_ADDRESS_HEADER, stampRemoteAddress } from './remote-address';

describe('stampRemoteAddress', () => {
  it('overwrites a header the client forged', () => {
    const req = {
      headers: { [REMOTE_ADDRESS_HEADER]: '127.0.0.1' },
      socket: { remoteAddress: '192.168.1.9' },
    };
    expect(stampRemoteAddress(req as never)).toBe('192.168.1.9');
    expect(req.headers[REMOTE_ADDRESS_HEADER]).toBe('192.168.1.9');
  });
});
