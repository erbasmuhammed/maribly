/** Browser-safe feed helpers shared by ingestion (server) and the Feed UI. */
export type FeedSettings = { threshold: number; daily_cap: number };
export const DEFAULT_FEED_SETTINGS: FeedSettings = { threshold: 0.5, daily_cap: 40 };

/** A missing/negative triage verdict must be checked again before extraction. */
export function retryFeedStatus(item: { relevance: number | null; triaged_at: string | null } | null, threshold: number) {
  return item?.triaged_at && item.relevance !== null && item.relevance >= threshold ? "relevant" : "queued";
}

const MARITIME = ["ship", "ships", "vessel", "vessels", "maritime", "marine", "port", "ports", "shipping", "seafarer", "navy", "naval", "offshore", "tanker", "container ship", "cargo",
  "ais", "gnss", "gps", "pnt", "vsat", "inmarsat", "iridium", "cobham", "sailor", "kvh", "furuno", "jrc", "kongsberg", "wärtsilä", "wartsila", "transas", "ecdis", "nmea",
  "radar", "arpa", "vdr", "autopilot", "gmdss", "vts", "msci", "marad", "imo", "uscg", "coast guard", "autonomous vessel", "usv", "sonar", "steering gear", "propulsion", "satellite"];
const CYBER = ["cyber", "vulnerability", "exploit", "malware", "ransomware", "spoofing", "jamming", "attack", "cve-", "phishing", "backdoor", "unauthenticated", "remote code", "hack", "intrusion", "interference"];
const re = (ws: string[]) => new RegExp(`(?<![a-z0-9])(${ws.map((w) => w.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&").replace(/ /g, "\\s+")).join("|")})(?![a-z0-9])`, "gi");
const MAR_RE = re(MARITIME), CY_RE = re(CYBER);

export function maritimeKeywordScore(text: string) {
  const maritime = new Set((text.match(MAR_RE) ?? []).map((m) => m.toLowerCase())).size;
  const cyber = new Set((text.match(CY_RE) ?? []).map((m) => m.toLowerCase())).size;
  return { maritime, cyber, score: Math.min(1, maritime * 0.2 + cyber * 0.1) };
}

/** True for an absolute http(s) link. */
export function isWebUrl(u: string) {
  try { const p = new URL(u).protocol; return p === "https:" || p === "http:"; } catch { return false; }
}
export function canonicalUrl(u: string) {
  try {
    const url = new URL(u.trim());
    url.hash = ""; url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    [...url.searchParams.keys()].filter((k) => /^(utm_|fbclid|gclid|ref$|source$)/i.test(k)).forEach((k) => url.searchParams.delete(k));
    return url.toString().replace(/\/$/, "");
  } catch { return u.trim(); }
}

const tokens = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((t) => t.length > 2));
export function titleSimilarity(a: string, b: string) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let i = 0; A.forEach((t) => { if (B.has(t)) i++; });
  return i / (A.size + B.size - i);
}

export type Board = { id: string; label: string; match: (componentId: string) => boolean };
export const BOARDS: Board[] = [
  { id: "gnss", label: "GNSS / PNT", match: (c) => ["1.3.4", "1.4.1", "1.4.7"].includes(c) },
  { id: "ais", label: "AIS / VTS", match: (c) => ["1.3.2", "1.1.2", "2.4"].includes(c) },
  { id: "comms", label: "Communications", match: (c) => c.startsWith("1.1.") },
  { id: "navigation", label: "Navigation & sensors", match: (c) => c.startsWith("1.3.") || c.startsWith("1.4.") },
  { id: "propulsion", label: "Propulsion & Steering", match: (c) => c.startsWith("1.2.") },
  { id: "autonomy", label: "Autonomy & AI", match: (c) => c.startsWith("2.") || c.startsWith("3.") },
];

export const STATUS_LABEL: Record<string, string> = { queued: "Queued", triaging: "Triaging", not_relevant: "Not relevant", relevant: "Queued for analysis", extracting: "Extracting", done: "Done", failed: "Failed", duplicate: "Duplicate", info: "KB update" };

export function hoursBetween(a: string | null | undefined, b: string | null | undefined) {
  if (!a || !b) return null;
  const h = (Date.parse(b) - Date.parse(a)) / 3600e3;
  return h < 0 ? null : h;
}
export function formatLag(h: number | null) {
  if (h === null) return "—";
  const mins = Math.round(h * 60);
  if (mins < 60) return `${mins} min`;
  const d = Math.floor(mins / 1440), hh = Math.floor((mins % 1440) / 60), mm = mins % 60;
  if (d > 0) return `${d} d ${hh} h`;
  return `${hh} h ${mm} min`;
}
/** Publication → integration, only for items that came in through a feed source (manual imports return null).
 * integrated_at (pipeline finished; legacy fallback processed_at) minus a known publication date. */
export function integrationLag(it: { published_at: string | null; processed_at: string | null; triaged_at?: string | null; integrated_at?: string | null; integrated_trigger?: string | null; fetched_at: string; date_flag?: string | null }, sourceKind: string | null | undefined) {
  // Manual imports and items analysed by a hand-started (MANUAL) run are excluded from the live latency statistic.
  if (sourceKind === "manual" || it.integrated_trigger === "manual") return null;
  // Unknown or flagged publication date: latency is not computable (shown as "n/a (date unknown)").
  if (!it.published_at || it.date_flag) return null;
  const end = it.integrated_at ?? it.processed_at;
  if (!end) return null;
  const start = it.published_at;
  const h = (Date.parse(end) - Date.parse(start)) / 3600e3;
  return Number.isFinite(h) ? Math.max(0, h) : null;
}
export function lagStats(values: (number | null)[]) {
  const v = values.filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (!v.length) return { n: 0, median: null as number | null, mean: null as number | null, p90: null as number | null };
  const m = v.length >> 1;
  return { n: v.length, median: v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2, mean: v.reduce((a, b) => a + b, 0) / v.length, p90: v[Math.min(v.length - 1, Math.ceil(0.9 * v.length) - 1)]! };
}
export const MIN_LIVE_FOR_METRIC = 5;
export type Liveness = "live" | "backfill" | "undated" | "manual";
/** Live = published on/after the source's monitoring start; older items are backlog ("backfill") and excluded from latency. */
export function liveness(it: { published_at: string | null }, src: { kind: string; monitoring_started_at?: string | null } | undefined): Liveness {
  if (src?.kind === "manual") return "manual";
  if (!it.published_at) return "undated";
  if (!src?.monitoring_started_at) return "live";
  return Date.parse(it.published_at) >= Date.parse(src.monitoring_started_at) ? "live" : "backfill";
}

/** Items triaged before triage-v4 (rule tied to the ship's parts) are offered for a re-check. */
export const isCurrentTriage = (model: string | null | undefined) => /triage-v([4-9]|\d{2,})\b/.test(String(model ?? ""));

const DAY_MS = 86400e3;
/** The one definition of "new" used by Home, Overview and News: collected in the last 24 hours and not an old
 * backlog item (published within the last 7 days, or undated). A paper or archive post first fetched today
 * but published months ago is not new news. */
export function isNewItem(item: { fetched_at: string; published_at: string | null }, now = Date.now()): boolean {
  if (now - Date.parse(item.fetched_at) > DAY_MS) return false;
  return !item.published_at || now - Date.parse(item.published_at) <= 7 * DAY_MS;
}
/** Items the triage kept as security-relevant (whether or not analysis has finished). */
export const isRelevantStatus = (status: string) => status === "relevant" || status === "extracting" || status === "done";
