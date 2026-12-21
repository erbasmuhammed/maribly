// After a deploy, a tab that was already open still asks for the previous build's file names, which the host no
// longer serves; the dynamic import then fails ("Failed to fetch dynamically imported module") and the page shows an
// error. Reloading once picks up the new build. A guard stops reload loops if the file is genuinely missing.
import { lazy, type ComponentType } from "react";

const KEY = "maribly-chunk-reload";
export const isChunkError = (e: unknown) => /dynamically imported module|Importing a module script failed|error loading dynamically imported|Loading chunk|ChunkLoadError/i.test(String((e as Error)?.message ?? e));

/** Reloads the page unless it already did so in the last minute. Returns whether a reload was started. */
export function reloadForNewBuild(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch { /* storage unavailable: still reload once */ }
  window.location.reload();
  return true;
}

/** React.lazy that recovers from a stale build by reloading instead of throwing. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyChunk<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try { return await load(); }
    catch (e) {
      if (isChunkError(e) && reloadForNewBuild()) return new Promise<never>(() => {});
      throw e;
    }
  });
}
