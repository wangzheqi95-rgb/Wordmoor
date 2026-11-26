/**
 * Per-user async mutex: every read-modify-write of a user record (battle
 * settlement, shop, likes...) runs through here so concurrent requests can't
 * lose coins or duplicate items. Single-process; a DB transaction replaces it
 * in the Postgres repository.
 */
const chains = new Map<string, Promise<unknown>>();

export function withUserLock<T>(userIds: string | string[], fn: () => Promise<T>): Promise<T> {
  const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])].sort();
  if (ids.length === 0) return fn();
  const [first, ...rest] = ids;
  return lockOne(first, () => withUserLock(rest, fn));
}

function lockOne<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(id) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => {});
  chains.set(id, tail);
  void tail.then(() => { if (chains.get(id) === tail) chains.delete(id); });
  return run;
}
