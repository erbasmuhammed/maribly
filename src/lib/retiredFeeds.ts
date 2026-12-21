/** Feeds whose publisher verifiably stopped offering RSS/Atom (checked by hand, dated). Shared by the server
 * (which records them as "retired" instead of fetching) and the client (which never counts them as failing,
 * even while an older error is still stored for the row). */
export const RETIRED_FEEDS: Record<string, string> = {
  "https://www.enisa.europa.eu/news/rss": "Retired by publisher: ENISA discontinued its RSS feeds (enisa.europa.eu/rss-feeds-discontinued-new-subscription-mechanism-coming-soon; checked 2026-10-09).",
  "https://safety4sea.com/feed/": "Retired by publisher: /feed/ redirects to the homepage and the site offers no RSS/Atom feed (checked 2026-10-09).",
  "https://marlink.com/feed/": "Retired by publisher: /feed/ returns HTTP 404 and marlink.com offers no RSS/Atom feed (checked 2026-10-09).",
  "https://github.com/aliasrobotics/RVD/issues.atom": "Retired: GitHub offers no Atom feed for issues (issues.atom answers HTTP 406, also in a browser), and RVD has had no new vulnerability report since February 2023 (checked 2026-10-13).",
};
export const retiredFeed = (url: string) => RETIRED_FEEDS[url.trim()] ?? null;

/** How a source's last fetch should be read. "failing" is only a problem on our side that has lasted long enough to
 * need action (the address answers "not found", the response is no longer a feed, a key is refused). A publisher
 * that refuses automated requests (HTTP 403) is "blocked", one that dropped its feed is "retired", one whose own
 * servers do not answer (HTTP 5xx, connection errors) is "unavailable" for as long as that lasts, and any other
 * temporary problem is "retrying" until it lasts too long. */
export type SourceHealth = "off" | "ok" | "failing" | "blocked" | "retired" | "limited" | "retrying" | "maintenance" | "unavailable" | "unchecked";
/** Notes of fetches that failed on the publisher's side for longer than the retry window start with this. */
export const UNAVAILABLE_NOTE = "Publisher unavailable";
/** An error that comes from the publisher's own servers or the connection to them, not from how we ask: nothing to
 * correct on our side, so such a source is retried on every run and never counted as failing. */
export function publisherSide(message: string): boolean {
  return /\bHTTP 5\d\d\b|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|socket hang up|fetch failed|network|certificate|ended early|operation was aborted/i.test(message);
}
/** Notes of fetches that hit a publisher's maintenance page start with this; such a source is never "failing". */
export const MAINTENANCE_NOTE = "Publisher maintenance";
/** A page a publisher serves while its service is down for maintenance (NGA's MSI portal answers HTTP 503 with one). */
export function looksLikeMaintenance(body: string): boolean {
  return /under maintenance|down for maintenance|scheduled maintenance|maintenance mode|undergoing maintenance|currently unavailable/i.test(body.slice(0, 20_000));
}
export function sourceHealth(s: { enabled: boolean; url: string; last_status?: string | null; last_error?: string | null }): SourceHealth {
  if (!s.enabled) return "off";
  if (retiredFeed(s.url) || s.last_status === "retired") return "retired";
  if (s.last_status === "ok") return "ok";
  if (s.last_status === "blocked") return "blocked";
  // An API answered 429 (quota spent); the source stays due and is retried on the next run. Not a failure.
  if (s.last_status === "rate_limited") return "limited";
  // A temporary problem, retried on the following runs. Becomes "error" only if it lasts (failedFetchStatus).
  if ((s.last_status === "retrying" || s.last_status === "error") && typeof s.last_error === "string" && s.last_error.startsWith(MAINTENANCE_NOTE)) return "maintenance";
  if ((s.last_status === "retrying" || s.last_status === "error") && typeof s.last_error === "string" && s.last_error.startsWith(UNAVAILABLE_NOTE)) return "unavailable";
  if (s.last_status === "retrying") return "retrying";
  if (s.last_status === "error") {
    // Stored before publisher-side outages were told apart: a lasting HTTP 5xx is the publisher's, not a fault here.
    if (typeof s.last_error === "string" && s.last_error.startsWith("Failing for more than") && publisherSide(s.last_error)) return "unavailable";
    // Stored before a lasting HTTP 429 was read as the publisher refusing automated requests.
    if (typeof s.last_error === "string" && s.last_error.startsWith("Failing for more than") && TOO_MANY.test(s.last_error)) return "blocked";
    // Errors stored before the retry window existed carry no "Failing for more than" note: they were single failures,
    // shown as retrying until the next fetch records the source's status again.
    if (typeof s.last_error === "string" && !s.last_error.startsWith("Failing for more than")) return "retrying";
    return "failing";
  }
  return "unchecked";
}

const TIMEOUT = /aborted due to timeout|timed? ?out|did not answer/i;
/** HTTP 429 from a publisher's site (not an API with a quota, which is handled as "rate_limited"). */
const TOO_MANY = /\bHTTP 429\b/;
/** A page a publisher's bot protection serves instead of the requested feed. Treated like HTTP 403 (blocked by the
 * publisher, shown but not counted as failing); the protection is never worked around. */
export function looksLikeBotChallenge(body: string): boolean {
  const head = body.slice(0, 20_000);
  if (!/<html[\s>]|<!doctype html/i.test(head)) return false;
  return /just a moment|attention required|cf-browser-verification|challenge-platform|captcha|are you a (human|robot)|verify you are human|access denied|request blocked|enable javascript and cookies|unusual traffic|bot protection|ddos protection/i.test(head);
}
/** How long a problem may last before the source counts as failing. Public sources are routinely slow or briefly
 * down (NVD's API often needs more than 30 s; publishers show maintenance pages), so one bad fetch is not a fault. */
export const RETRY_WINDOW_HOURS = 48;
const SINCE = /^Temporary problem since (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/;
const MAINT_SINCE = /^Publisher maintenance since (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/;
const DOWN_SINCE = /^Publisher unavailable since (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/;
const FAILING_SINCE = /^Failing for more than \d+ hours \(since (\d{4}-\d{2}-\d{2}T[\d:.]+Z)\)/;
/** Status to store after a failed fetch.
 *  - HTTP 403 (blocked = true): blocked by the publisher at once; never worked around.
 *  - Any other error: "retrying" for up to RETRY_WINDOW_HOURS since the first failure (kept in the message). After
 *    that: a timeout means the host does not answer automated requests, so it is recorded as blocked by the
 *    publisher; an error from the publisher's own servers (HTTP 5xx, connection errors) stays "retrying" with a
 *    "Publisher unavailable since" note, tried on every run; anything else is "error" (failing: needs action). */
export function failedFetchStatus(err: { name?: string; message: string }, blocked: boolean, prev: { last_status?: string | null; last_error?: string | null }, host: string, now: Date = new Date()): { status: "blocked" | "error" | "retrying"; message: string } {
  if (blocked) return { status: "blocked", message: err.message };
  // A maintenance page says the publisher is down on purpose: retried on every run for as long as it lasts, never failing.
  if (err.name === "MaintenanceError") {
    const was = prev.last_status === "retrying" ? MAINT_SINCE.exec(prev.last_error ?? "")?.[1] ?? SINCE.exec(prev.last_error ?? "")?.[1] ?? null : null;
    const from = was && !isNaN(Date.parse(was)) ? was : now.toISOString();
    return { status: "retrying", message: `${MAINTENANCE_NOTE} since ${from}: ${err.message}` };
  }
  const timedOut = err.name === "TimeoutError" || TIMEOUT.test(err.message);
  if (prev.last_status === "blocked" && timedOut && TIMEOUT.test(prev.last_error ?? "")) return { status: "blocked", message: prev.last_error ?? err.message };
  const since = prev.last_status === "retrying" ? SINCE.exec(prev.last_error ?? "")?.[1] ?? DOWN_SINCE.exec(prev.last_error ?? "")?.[1] ?? null
    : prev.last_status === "error" ? FAILING_SINCE.exec(prev.last_error ?? "")?.[1] ?? null : null;
  const first = since && !isNaN(Date.parse(since)) ? since : now.toISOString();
  const hours = (now.getTime() - Date.parse(first)) / 3600e3;
  if (hours < RETRY_WINDOW_HOURS) return { status: "retrying", message: `Temporary problem since ${first}; retried on the next runs: ${err.message}` };
  // A publisher that answers "too many requests" to every run for two days limits automated access: blocked, never worked around.
  if (TOO_MANY.test(err.message)) return { status: "blocked", message: `${host} answered HTTP 429 (too many requests) to every automated request for ${RETRY_WINDOW_HOURS} hours (since ${first}). The publisher limits automated access; add its reports manually with “Add report from URL”.` };
  if (timedOut) return { status: "blocked", message: `${host} did not answer automated requests for ${RETRY_WINDOW_HOURS} hours (timeout since ${first}). The site may filter cloud traffic; add its reports manually with “Add report from URL”.` };
  if (publisherSide(err.message)) return { status: "retrying", message: `${UNAVAILABLE_NOTE} since ${first}: ${err.message}. The publisher's servers are not answering; the source is tried again on every run and is not counted as failing.` };
  return { status: "error", message: `Failing for more than ${RETRY_WINDOW_HOURS} hours (since ${first}): ${err.message}` };
}
