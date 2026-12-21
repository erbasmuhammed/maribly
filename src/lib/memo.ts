/** Remembers the last result for the same argument identities. Several components call the same data hooks
 * (welcome page, News, item page); with this they share one computed result instead of rebuilding it on every
 * mount, which made opening News block the page for seconds. */
export function memoByRefs<A extends readonly unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  let last: A | null = null;
  let value: R;
  return (...args: A) => {
    if (last && last.length === args.length && args.every((x, i) => x === last![i])) return value;
    value = fn(...args);
    last = args;
    return value;
  };
}

/** Records a User Timing measure (visible in the browser's performance tools) around a computation. */
export function timed<R>(name: string, fn: () => R): R {
  if (typeof performance === "undefined" || !performance.mark) return fn();
  const t = performance.now();
  try { return fn(); } finally { try { performance.measure(name, { start: t, end: performance.now() }); } catch { /* old browsers */ } }
}

/** Share derived data across routes for an immutable query snapshot. A replacement
 * array gets its own result, and the cache cannot keep old snapshots alive. */
export function memoBySnapshot<T extends object, R extends object>(build: (input: T) => R) {
  const values = new WeakMap<T, R>();
  return (input: T): R => {
    const cached = values.get(input);
    if (cached) return cached;
    const value = build(input);
    values.set(input, value);
    return value;
  };
}
