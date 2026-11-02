import { ORPCError } from '@orpc/server';

function isForeignKeyError(err: unknown): boolean {
  for (
    let e = err as { message?: string; cause?: unknown } | undefined;
    e;
    e = e.cause as typeof e
  ) {
    if (typeof e.message === 'string' && e.message.includes('FOREIGN KEY')) return true;
  }
  return false;
}

/** Runs a delete; if other rows still point at the target, answers with a clear message instead of a blank 500. */
export async function deleteUnlessInUse<T>(run: () => Promise<T>, message: string): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (isForeignKeyError(err)) throw new ORPCError('BAD_REQUEST', { message });
    throw err;
  }
}
