// App version and build commit. The commit is injected at build time (vite `define`) from
// GIT_COMMIT or `git rev-parse --short HEAD`; it falls back to "unknown" outside a git checkout.
declare const __APP_COMMIT__: string | undefined;
export const APP_VERSION = "1.1.1";
export const APP_COMMIT: string = typeof __APP_COMMIT__ === "string" && __APP_COMMIT__ ? __APP_COMMIT__ : "unknown";
/** Stored on every analysed item, e.g. "v1.1.1+<commit>". */
export const APP_BUILD_TAG = `v${APP_VERSION}+${APP_COMMIT}`;
