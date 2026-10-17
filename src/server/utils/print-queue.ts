/**
 * Serial job queue: the host prints for every PC, and receipt rendering uses
 * hidden windows + one physical printer, so jobs must never overlap.
 */
export function createSerialQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  let pending = 0;

  return {
    /** Run `job` after every previously queued job has settled (success or failure). */
    run<T>(job: () => Promise<T>): Promise<T> {
      pending++;
      const result = tail.then(job, job);
      tail = result.then(
        () => {
          pending--;
        },
        () => {
          pending--;
        },
      );
      return result;
    },
    get pending() {
      return pending;
    },
  };
}

export const printQueue = createSerialQueue();
