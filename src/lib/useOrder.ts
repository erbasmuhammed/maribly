import { useCallback, useSyncExternalStore } from "react";

/** A user's own ordering of a list (feed sections, layers, AI feeds, boards), kept in this browser.
 * Items missing from a saved order keep their natural place after the ordered ones. */
const PREFIX = "order:";
const cache = new Map<string, string[]>();
const listeners = new Set<() => void>();
const EMPTY: string[] = [];
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

function read(key: string): string[] {
  let v = cache.get(key);
  if (v) return v;
  v = EMPTY;
  try { const s = localStorage.getItem(PREFIX + key); const parsed: unknown = s ? JSON.parse(s) : null; if (Array.isArray(parsed)) v = parsed.filter((x): x is string => typeof x === "string"); } catch { /* storage unavailable */ }
  cache.set(key, v);
  return v;
}

export function useOrder(key: string) {
  const order = useSyncExternalStore(subscribe, () => read(key), () => EMPTY);
  const set = useCallback((ids: string[]) => {
    cache.set(key, ids);
    try { localStorage.setItem(PREFIX + key, JSON.stringify(ids)); } catch { /* storage unavailable */ }
    notify();
  }, [key]);
  return [order, set] as const;
}

export function applyOrder<T>(items: readonly T[], order: readonly string[], id: (x: T) => string): T[] {
  if (!order.length) return [...items];
  const pos = new Map(order.map((k, i) => [k, i]));
  return items.map((x, i) => ({ x, i, p: pos.get(id(x)) })).sort((a, b) =>
    a.p !== undefined && b.p !== undefined ? a.p - b.p : a.p === undefined && b.p === undefined ? a.i - b.i : a.p === undefined ? 1 : -1,
  ).map((o) => o.x);
}

/** Moves `from` to where `to` is, as a drop does. */
export function moved(ids: readonly string[], from: string, to: string): string[] {
  const a = ids.indexOf(from), b = ids.indexOf(to);
  if (a < 0 || b < 0 || a === b) return [...ids];
  const out = [...ids]; out.splice(a, 1); out.splice(b, 0, from);
  return out;
}

/** After reordering only the visible part of a list, put it back into the full list: hidden items keep their slots. */
export function mergeVisible(full: readonly string[], visible: readonly string[]): string[] {
  const shown = new Set(visible); let i = 0;
  return full.map((k) => (shown.has(k) ? visible[i++]! : k));
}

const scan = (group: string) => { try { for (let i = 0; i < localStorage.length; i++) if (localStorage.key(i)?.startsWith(`${PREFIX}${group}`)) return true; } catch { /* storage unavailable */ } return false; };

/** Whether any order under `group` has been changed, and a way to put them all back. */
export function useOrderGroup(group: string) {
  const custom = useSyncExternalStore(subscribe, () => scan(group), () => false);
  const reset = useCallback(() => {
    try { const keys: string[] = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(`${PREFIX}${group}`)) keys.push(k); } keys.forEach((k) => localStorage.removeItem(k)); } catch { /* storage unavailable */ }
    for (const k of [...cache.keys()]) if (k.startsWith(group)) cache.delete(k);
    notify();
  }, [group]);
  return { custom, reset };
}
