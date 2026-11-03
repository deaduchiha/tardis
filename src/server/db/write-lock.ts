import type { Client } from '@libsql/client';

const WAIT_LIMIT_MS = 15_000;

/**
 * SQLite allows one writer, and the libsql driver answers SQLITE_BUSY at once (it cannot wait,
 * because it blocks the same thread that would finish the other write). So two clients saving
 * at the same moment made one of them fail. This lets one transaction run at a time and makes
 * plain writes wait until it ends. Reads are never held back.
 *
 * shortcut: one host process owns the database; a second process would need a real lock.
 */
export function installWriteLock(client: Client): Client {
  let held = false;
  let waiters: (() => void)[] = [];

  const wake = () => {
    const list = waiters;
    waiters = [];
    for (const resolve of list) resolve();
  };

  // With `claim`, the check and the take share one synchronous step (no await between them),
  // or two callers could both see "free".
  async function waitUntilFree(claim = false) {
    const startedAt = Date.now();
    while (held) {
      if (Date.now() - startedAt > WAIT_LIMIT_MS) {
        // A write inside a transaction that used the global db instead of the tx would wait on itself
        throw new Error('Database is busy: waited too long for another write to finish');
      }
      await new Promise<void>((resolve) => {
        waiters.push(resolve);
        setTimeout(resolve, 1_000).unref?.();
      });
    }
    if (claim) held = true;
  }

  const execute = client.execute.bind(client);
  const batch = client.batch.bind(client);
  const executeMultiple = client.executeMultiple.bind(client);
  const transaction = client.transaction.bind(client);

  const isRead = (stmt: unknown) => {
    const text = typeof stmt === 'string' ? stmt : ((stmt as { sql?: string })?.sql ?? '');
    return /^\s*(select|pragma|explain)\b/i.test(text);
  };

  client.execute = (async (stmt: never) => {
    if (!isRead(stmt)) await waitUntilFree();
    return execute(stmt);
  }) as Client['execute'];

  client.executeMultiple = (async (sql: string) => {
    await waitUntilFree();
    return executeMultiple(sql);
  }) as Client['executeMultiple'];

  client.batch = (async (stmts: never, mode?: never) => {
    await waitUntilFree();
    return batch(stmts, mode);
  }) as Client['batch'];

  client.transaction = (async (mode?: never) => {
    if (mode === 'read') return transaction(mode);
    await waitUntilFree(true);
    let tx: Awaited<ReturnType<Client['transaction']>>;
    try {
      tx = await transaction(mode);
    } catch (err) {
      held = false;
      wake();
      throw err;
    }
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      held = false;
      wake();
    };
    const commit = tx.commit.bind(tx);
    const rollback = tx.rollback.bind(tx);
    const close = tx.close.bind(tx);
    tx.commit = async () => {
      try {
        await commit();
      } finally {
        release();
      }
    };
    tx.rollback = async () => {
      try {
        await rollback();
      } finally {
        release();
      }
    };
    tx.close = () => {
      close();
      release();
    };
    return tx;
  }) as Client['transaction'];

  return client;
}
