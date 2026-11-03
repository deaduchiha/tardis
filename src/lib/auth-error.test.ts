import { describe, expect, it } from 'bun:test';
import { ORPCError } from '@orpc/client';
import { isUnauthorized, shouldRetryQuery } from './auth-error';

describe('auth errors', () => {
  it('tells a bad token apart from a network failure', () => {
    expect(isUnauthorized(new ORPCError('UNAUTHORIZED'))).toBe(true);
    expect(isUnauthorized(new ORPCError('FORBIDDEN'))).toBe(false);
    expect(isUnauthorized(new TypeError('Failed to fetch'))).toBe(false);
  });

  it('retries network failures twice but never an answer from the host', () => {
    const network = new TypeError('Failed to fetch');
    expect(shouldRetryQuery(0, network)).toBe(true);
    expect(shouldRetryQuery(1, network)).toBe(true);
    expect(shouldRetryQuery(2, network)).toBe(false);
    expect(shouldRetryQuery(0, new ORPCError('UNAUTHORIZED'))).toBe(false);
    expect(shouldRetryQuery(0, new ORPCError('FORBIDDEN'))).toBe(false);
  });
});
