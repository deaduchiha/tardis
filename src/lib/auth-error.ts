import { ORPCError } from '@orpc/client';

/** The host answered "your token is not valid" (not a network problem). */
export const isUnauthorized = (error: unknown) =>
  error instanceof ORPCError && error.code === 'UNAUTHORIZED';

/** Retry network failures a couple of times; never retry an answer the host already gave. */
export const shouldRetryQuery = (failureCount: number, error: unknown) =>
  !(error instanceof ORPCError) && failureCount < 2;
