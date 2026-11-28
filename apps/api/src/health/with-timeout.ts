/**
 * Gives any slow operation a time limit.
 *
 * Why: if Postgres hangs, `select 1` might never answer. Without a limit, /health
 * would hang too.
 *
 * Example: withTimeout(database.ping(), 2000) -> fails with "Timed out after 2000 ms"
 */
/** Rejects with a timeout error if `promise` has not settled within `ms` milliseconds. */
export async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${ms} ms`));
    }, ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
