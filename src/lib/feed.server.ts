import type { TablesUpdate } from "@/integrations/supabase/types";
import { queueAllowance, scheduledLane } from "./schedule";
import { chainOutcome, isTransientAiFailure } from "./reportText";
import { serverDb } from "./db.server";
import { fetchPublicSource, providerUrl } from "./source-http.server";
import { AsyncLocalStorage } from "node:async_hooks";
import { matchTech, type TechProfile } from "./techProfile";
import { isIcsAdvisoryUrl, topicFilter, topicGroup, type TopicGroup } from "./topicFilter";
import { maritimeKeywordScore, canonicalUrl, isWebUrl, titleSimilarity, type FeedSettings, DEFAULT_FEED_SETTINGS } from "./feed";
import { fetchGhsaRecords } from "./ghsa";
import { isPublisherIndex, parsePublisherIndex } from "./publisherIndex";
export { GHSA_PACKAGES } from "./ghsa";

type Sb = ReturnType<typeof serverDb>;
type Source = { id: string; name: string; kind: string; url: string; fallback_url: string | null; content_policy: string; schedule_hours: number; enabled: boolean; last_fetch_at: string | null; last_status?: string; last_error?: string | null; item_count: number };
type Raw = { url: string; title: string; summary: string; content: string; published_at: string | null; status?: "info"; image_url?: string | null };
export type SourceResult = { source: string; returned: number; inserted: number; duplicates: number; status: "ok" | "error" | "skipped"; error?: string | undefined; note?: string | undefined };

import { jsonCompletion, triageModel, triageModels, shouldTryNextModel, llmConfigured, LlmError } from "./llm.server";
import { APP_BUILD_TAG } from "./version";
import { pickPublicationDate } from "./dates";
import { sha256Hex, stableStringify } from "./sha256";
import { isMissingColumnError } from "./extractionHistory";
export const TRIAGE_PROMPT_VERSION = "triage-v5";
/** v3 only widens v2 (AI/ML, autonomy, ICS/embedded and research papers), so items judged with v2 stay current. */
export { isCurrentTriage } from "./feed";
import { isCurrentTriage } from "./feed";
// Identifies the tool and where to find it, as publishers ask automated clients to do (no impersonation of a browser).
const UA = "Maribly/1.0 (open-source maritime cyber-threat research tool; +https://maribly.com)";
class BlockedError extends Error {}
/** The publisher answered with a maintenance page: retried on every run, not counted as failing. */
class MaintenanceError extends Error { override name = "MaintenanceError"; }
export { retiredFeed } from "./retiredFeeds";
import { retiredFeed, failedFetchStatus, looksLikeBotChallenge, looksLikeMaintenance } from "./retiredFeeds";
const today = () => new Date().toISOString().slice(0, 10);
// One signal covers multi-request sources (CSAF/NVD), not just each HTTP request.
const sourceFetchSignal = new AsyncLocalStorage<AbortSignal>();
/** Hosts that are slow by nature get a longer wait per request and per source: NVD's public API routinely takes
 * 10-40 s to answer one query. */
const SLOW_HOSTS: Record<string, { request: number; source: number }> = { "services.nvd.nist.gov": { request: 60_000, source: 75_000 } };
const hostOf = (url: string) => { try { return new URL(url).host; } catch { return ""; } };
const fetchSignal = (host = "") => AbortSignal.any([AbortSignal.timeout(SLOW_HOSTS[host]?.request ?? 30_000), ...(sourceFetchSignal.getStore() ? [sourceFetchSignal.getStore()!] : [])]);

// ---------- helpers ----------
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => e[0] === "#" ? String.fromCodePoint(e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] ?? m);
const stripHtml = (s: string) => decode(decode(s).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|h\d|li|div|tr)>/gi, "\n").replace(/<[^>]+>/g, " "))
  .replace(/[ \t\r\f\v]+/g, " ").replace(/\n\s*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const tag = (block: string, name: string) => { const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i")); return m ? m[1] ?? "" : ""; };
const iso = (s: string | null | undefined) => { if (!s) return null; const d = new Date(s.trim()); return isNaN(+d) ? null : d.toISOString(); };
async function sha(s: string) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
/** Sites behind bot protection sometimes answer 403/429/503 to one request from a shared cloud address and accept the
 * next; retry once after a short pause before calling the source blocked or failing. */
const TRANSIENT_STATUS = new Set([403, 429, 503]);
/** An API's shared rate limit is spent: try again on the next scheduled run instead of reporting a failure. */
class RateLimitedError extends Error {}
/** Hosts whose API terms set a minimum gap between requests: arXiv asks for one request every 3 seconds,
 * a Semantic Scholar key allows one per second. Calls to them wait their turn within a run. */
const MIN_GAP_MS: Record<string, number> = { "export.arxiv.org": 3500, "api.semanticscholar.org": 1100 };
const lastCall = new Map<string, number>();
async function hostTurn(host: string) {
  const gap = MIN_GAP_MS[host];
  if (!gap) return;
  const wait = (lastCall.get(host) ?? 0) + gap - Date.now();
  if (wait > 0) await new Promise((ok) => setTimeout(ok, wait));
  lastCall.set(host, Date.now());
}
/** APIs that answer 429 when their (often shared) quota is spent: the source stays due for the next run instead of failing. */
const RATE_LIMITED_HOSTS = /(^|\.)(semanticscholar\.org|arxiv\.org)$/;
async function get(url: string, accept = "*/*", extra: Record<string, string> = {}, followRedirects = Object.keys(extra).length === 0, truncate = false) {
  const host = new URL(url).host;
  const once = async () => { await hostTurn(host); return (await fetchPublicSource(url, { signal: fetchSignal(host), headers: { "User-Agent": UA, Accept: accept, "Accept-Language": "en-US,en;q=0.8", "Cache-Control": "no-cache", ...extra }, followRedirects, truncate })).response; };
  let r = await once();
  if (TRANSIENT_STATUS.has(r.status)) {
    await r.body?.cancel();
    // Honour a short Retry-After from rate-limited APIs (arXiv sends one), otherwise pause briefly.
    const after = Number(r.headers.get("retry-after"));
    await new Promise((ok) => setTimeout(ok, r.status === 429 && after > 0 && after <= 10 ? after * 1000 : RATE_LIMITED_HOSTS.test(host) ? 5000 : 2500));
    r = await once();
  }
  if (r.status === 429 && RATE_LIMITED_HOSTS.test(host)) throw new RateLimitedError(`HTTP 429 from ${host}: the API's rate limit was reached; the source is tried again on the next run.${/semanticscholar/.test(host) ? " Set SEMANTIC_SCHOLAR_API_KEY for a reliable quota." : ""}`);
  if (r.status === 403) throw new BlockedError(`HTTP 403 from ${new URL(url).host} — the site blocks automated requests. Add advisories manually with “Add report from URL”.`);
  if (r.status >= 500 && r.status <= 503 && looksLikeMaintenance(await r.text().catch(() => "")))
    throw new MaintenanceError(`${host} shows a maintenance page (HTTP ${r.status}). The source is tried again on every run and is not counted as failing while the publisher is down.`);
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
  return r;
}

/** Lead image the publisher attached to a feed entry (media:content/thumbnail, image enclosure, or the first <img>). Only the URL is kept. */
export function feedImage(block: string, base: string): string | null {
  const raw = block.match(/<media:(?:content|thumbnail)\b[^>]*\burl="([^"]+)"[^>]*>/i)?.[1]
    ?? block.match(/<enclosure\b[^>]*\btype="image\/[^"]*"[^>]*\burl="([^"]+)"/i)?.[1]
    ?? block.match(/<enclosure\b[^>]*\burl="([^"]+\.(?:jpe?g|png|webp|gif))"/i)?.[1]
    ?? decode(block).match(/<img\b[^>]*\bsrc="([^"]+)"/i)?.[1];
  return safeImageUrl(raw, base);
}
export function safeImageUrl(raw: string | null | undefined, base: string): string | null {
  if (!raw) return null;
  try { const u = new URL(decode(raw.trim()), base); return u.protocol === "https:" && !/\.svg(\?|$)/i.test(u.pathname) && !/(pixel|spacer|1x1|tracking|feedburner)/i.test(u.href) ? u.href : null; }
  catch { return null; }
}
/** og:image / twitter:image from the start of an article page. */
export function pageImage(html: string, base: string): string | null {
  const meta = (k: string) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']+)["']`, "i"))?.[1]
    ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${k}["']`, "i"))?.[1];
  return safeImageUrl(meta("og:image") ?? meta("og:image:url") ?? meta("twitter:image") ?? meta("twitter:image:src"), base);
}

/** Look up cover images for items that have none yet: fetch only the head of the public article page. */
export async function fillThumbnails(sb: Sb, ids: string[]) {
  const { data } = await sb.from("feed_items").select("id,url,image_url,image_checked_at").in("id", ids.slice(0, 12));
  const todo = (data ?? []).filter((d) => !d.image_url && !d.image_checked_at && /^https:\/\//.test(d.url));
  const found: Record<string, string> = {};
  await Promise.all(todo.map(async (d) => {
    let img: string | null = null;
    try {
      const { response: r, url } = await fetchPublicSource(d.url, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": UA, Accept: "text/html" } });
      if (r.ok && r.body) {
        const reader = r.body.getReader(); const dec = new TextDecoder(); let html = "";
        while (html.length < 200_000) { const { done, value } = await reader.read(); if (done) break; html += dec.decode(value, { stream: true }); if (/<\/head>/i.test(html)) break; }
        reader.cancel().catch(() => undefined);
        img = pageImage(html, url);
      }
    } catch { img = null; }
    if (img) found[d.id] = img;
    await sb.from("feed_items").update({ image_url: img, image_checked_at: new Date().toISOString() }).eq("id", d.id);
  }));
  return { checked: todo.length, found };
}

// ---------- fetchers ----------
/** A feed whose text stops before its closing tag was cut at the size limit (see `truncate` in source-http.server.ts). */
export const feedCutShort = (xml: string) => /<(rss|feed|rdf:RDF)[\s>]/i.test(xml) && !/<\/(rss|feed|rdf:RDF)>\s*$/i.test(xml);
export function parseFeed(xml: string, policy: string): Raw[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  if (!blocks.length && !/<(rss|feed)[\s>]/i.test(xml)) throw new Error("Response is not an RSS/Atom feed");
  return blocks.slice(0, 50).map((b) => {
    const link = stripHtml(tag(b, "link")) || (b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "") || stripHtml(tag(b, "guid"));
    const desc = stripHtml(tag(b, "description") || tag(b, "summary"));
    const full = policy === "full" ? stripHtml(tag(b, "content:encoded")) || desc : "";
    const summary = desc.length > 700 ? `${desc.slice(0, 700)}…` : desc;
    return { url: decode(link.trim()), title: stripHtml(tag(b, "title")), summary, content: policy === "full" ? full : summary,
      published_at: iso(stripHtml(tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date"))), image_url: feedImage(b, link.trim()) };
  }).filter((r) => r.url && r.title);
}

async function fetchCsaf(base: string): Promise<Raw[]> {
  const years = (await (await get(base, "application/json")).json()) as { name: string; type: string }[];
  const year = years.filter((y) => y.type === "dir").map((y) => y.name).sort().pop();
  if (!year) throw new Error("CSAF repository listing empty");
  const files = ((await (await get(`${base}/${year}`, "application/json")).json()) as { name: string; download_url: string }[])
    .filter((f) => f.name.endsWith(".json")).sort((a, b) => a.name.localeCompare(b.name)).slice(-15);
  const out: Raw[] = [];
  for (const f of files) {
    const d = (await (await get(f.download_url, "application/json")).json()) as { document?: { title?: string; tracking?: { current_release_date?: string; id?: string }; notes?: { category?: string; text?: string }[] } };
    const notes = (d.document?.notes ?? []).map((n) => n.text ?? "").join("\n\n");
    const id = (d.document?.tracking?.id ?? f.name.replace(".json", "")).toLowerCase();
    out.push({ url: `https://www.cisa.gov/news-events/ics-advisories/${id}`, title: d.document?.title ?? id, summary: notes.slice(0, 700), content: notes, published_at: iso(d.document?.tracking?.current_release_date) });
  }
  return out;
}

async function fetchKev(src: Source): Promise<Raw[]> {
  const j = (await (await get(src.url, "application/json")).json()) as { vulnerabilities: { cveID: string; vendorProject: string; product: string; vulnerabilityName: string; dateAdded: string; shortDescription: string; requiredAction: string; knownRansomwareCampaignUse?: string }[] };
  const since = src.last_fetch_at ? Date.parse(src.last_fetch_at) - 2 * 86400e3 : Date.now() - 14 * 86400e3;
  return j.vulnerabilities.filter((v) => Date.parse(v.dateAdded) >= since).map((v) => {
    const text = `${v.cveID} — ${v.vendorProject} ${v.product}: ${v.vulnerabilityName}. ${v.shortDescription} CISA added this vulnerability to the Known Exploited Vulnerabilities catalog on ${v.dateAdded}. Required action: ${v.requiredAction}`;
    return { url: `https://nvd.nist.gov/vuln/detail/${v.cveID}`, title: `KEV: ${v.cveID} ${v.vendorProject} ${v.product} — ${v.vulnerabilityName}`, summary: text.slice(0, 700), content: text, published_at: iso(v.dateAdded) };
  });
}

const NVD_TERMS = ["VSAT", "satellite terminal", "Inmarsat", "Iridium", "Cobham", "Sailor", "KVH", "Furuno", "JRC", "Kongsberg", "Wärtsilä", "Wartsila", "Transas", "ECDIS", "AIS", "GNSS", "GPS receiver", "NMEA", "radar", "ARPA", "VDR", "autopilot", "steering", "marine", "maritime", "vessel", "ship"];
const NVD_RE = new RegExp(`\\b(${NVD_TERMS.map((t) => t.replace(/ /g, "\\s+")).join("|")})\\b`, "i");
type NvdPage = { totalResults: number; vulnerabilities: { cve: { id: string; published: string; descriptions: { lang: string; value: string }[] } }[] };
/** One NVD query. The public API often answers HTTP 503 ("no server is available") for a moment and then works:
 * such an answer is asked again a few seconds later (on top of the one retry every request gets). */
async function nvdJson(url: string): Promise<NvdPage> {
  for (let attempt = 0; ; attempt++) {
    try { return (await (await get(url, "application/json")).json()) as NvdPage; }
    catch (e) {
      if (attempt >= 1 || !/HTTP 5\d\d/.test((e as Error).message) || sourceFetchSignal.getStore()?.aborted) throw e;
      await new Promise((ok) => setTimeout(ok, 6000));
    }
  }
}
async function fetchNvd(src: Source): Promise<Raw[]> {
  const end = new Date();
  const start = new Date(Math.max(src.last_fetch_at ? Date.parse(src.last_fetch_at) - 6 * 3600e3 : 0, end.getTime() - 7 * 86400e3));
  const f = (d: Date) => d.toISOString().replace("Z", "");
  const out: Raw[] = [];
  for (let startIndex = 0, page = 0; page < 5; page++) {
    const j = await nvdJson(`${src.url}?pubStartDate=${f(start)}&pubEndDate=${f(end)}&resultsPerPage=2000&startIndex=${startIndex}`);
    for (const { cve } of j.vulnerabilities) {
      const d = cve.descriptions.find((x) => x.lang === "en")?.value ?? "";
      if (!NVD_RE.test(d)) continue;
      out.push({ url: `https://nvd.nist.gov/vuln/detail/${cve.id}`, title: `${cve.id}: ${d.slice(0, 110)}${d.length > 110 ? "…" : ""}`, summary: d.slice(0, 700), content: `${cve.id}\n\n${d}`, published_at: iso(cve.published) });
    }
    startIndex += j.vulnerabilities.length;
    if (startIndex >= j.totalResults || !j.vulnerabilities.length) break;
    await new Promise((r) => setTimeout(r, 6500)); // public NVD limit: 5 requests / 30 s
  }
  return out;
}

// Layer 2/3 technology stack: NVD keyword queries (public domain → full text).
export const STACK_TERMS = ["ros2", "rclcpp", "Fast DDS", "Cyclone DDS", "RTI Connext", "PyTorch", "TensorFlow", "ONNX Runtime", "TensorRT", "NVIDIA Jetson", "OpenCV", "Mosquitto", "OPC UA"];
/** Terms asked per run. Each query takes NVD 10 s or more, so a run asks a few and the scheduled runs rotate through
 * the list (every term comes round within seven hours; the date window reaches back further than that). */
export const STACK_TERMS_PER_RUN = 2;
async function fetchNvdStack(src: Source): Promise<{ raws: Raw[]; note?: string }> {
  const end = new Date();
  const start = new Date(Math.max(src.last_fetch_at ? Date.parse(src.last_fetch_at) - 2 * 86400e3 : 0, end.getTime() - 60 * 86400e3));
  const f = (d: Date) => d.toISOString().replace("Z", "");
  const out = new Map<string, Raw>();
  const off = (Math.floor(Date.now() / 3600e3) * STACK_TERMS_PER_RUN) % STACK_TERMS.length;
  const slice = Array.from({ length: STACK_TERMS_PER_RUN }, (_, k) => STACK_TERMS[(off + k) % STACK_TERMS.length]!);
  // One query failing does not lose the others: what answered is kept, and the term comes round again.
  const missed: string[] = []; let last: unknown;
  for (const [i, term] of slice.entries()) {
    if (i) await new Promise((r) => setTimeout(r, 2000));
    try {
      const j = await nvdJson(`${src.url}?keywordSearch=${encodeURIComponent(term)}&pubStartDate=${f(start)}&pubEndDate=${f(end)}&resultsPerPage=50`);
      for (const { cve } of j.vulnerabilities ?? []) {
        if (out.has(cve.id)) continue;
        const d = cve.descriptions.find((x) => x.lang === "en")?.value ?? "";
        out.set(cve.id, { url: `https://nvd.nist.gov/vuln/detail/${cve.id}`, title: `${cve.id} (${term}): ${d.slice(0, 100)}${d.length > 100 ? "…" : ""}`, summary: d.slice(0, 700), content: `${cve.id}\n\nQuery: ${term}\n\n${d}`, published_at: iso(cve.published) });
      }
    } catch (e) { missed.push(term); last = e; }
  }
  if (missed.length === slice.length) throw last;
  return { raws: [...out.values()], ...(missed.length ? { note: `NVD did not answer the query for ${missed.join(", ")} this run (${(last as Error).message}); the term is asked again when its turn comes round.` } : {}) };
}

// GitHub Security Advisories (reviewed) for the AI/autonomy stack — title/summary/link only.
async function fetchGhsa(src: Source): Promise<{ raws: Raw[]; note?: string }> {
  const since = new Date(src.last_status === "ok" && src.last_fetch_at ? Date.parse(src.last_fetch_at) - 2 * 86400e3 : Date.now() - 60 * 86400e3).toISOString().slice(0, 10);
  return fetchGhsaRecords(src.url, since, async (url, init) => {
    const headers = new Headers(init?.headers);
    headers.set("User-Agent", UA);
    return (await fetchPublicSource(url, { signal: fetchSignal(), headers, method: init?.method ?? "GET", ...(typeof init?.body === "string" ? { body: init.body } : {}) })).response;
  });
}

async function fetchMarad(src: Source, sb: Sb): Promise<Raw[]> {
  const html = await (await get(src.url, "text/html")).text();
  const links = [...new Set([...html.matchAll(/href="((?:https:\/\/www\.maritime\.dot\.gov)?\/msci\/\d{4}-[^"#?]+)"/gi)].map((m) => new URL(m[1] ?? "", "https://www.maritime.dot.gov").toString()))].slice(0, 20);
  if (!links.length) throw new Error("No advisory links found on listing page (layout may have changed)");
  const out: Raw[] = [];
  for (const url of links) {
    const { data } = await sb.from("feed_items").select("id").eq("url_hash", await sha(canonicalUrl(url))).maybeSingle();
    if (data || out.length >= 6) continue;
    const page = await (await get(url, "text/html")).text();
    const start = Math.max(0, page.indexOf("<article"));
    const end = page.indexOf("</article>", start);
    const text = stripHtml(page.slice(start, end > start ? end : undefined).replace(/^[^>]*>/, "")).slice(0, 20000);
    const title = stripHtml(page.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? url).replace(/\s*\|\s*MARAD\s*$/, "");
    // Advisories mention expiry dates too: take the first date that is not in the future.
    const dates = [...text.matchAll(/\b(\d{1,2}\/\d{1,2}\/\d{4}|(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4})\b/g)].map((m) => iso(m[0]));
    out.push({ url, title, summary: text.slice(0, 700), content: text, published_at: pickPublicationDate(dates) });
  }
  return out;
}

async function fetchNga(src: Source): Promise<Raw[]> {
  const { parseNgaWarnings } = await import("./nga");
  return parseNgaWarnings(await (await get(src.url, "application/json")).json());
}

// OpenAlex works queries: peer-reviewed papers with abstracts, newest first (title/DOI/venue/date/abstract).
const openAlexKey = () => (typeof process !== "undefined" ? process.env["OPENALEX_API_KEY"] : undefined) || undefined;
/** doi.org handle lookup: very new papers often carry a DOI that does not resolve yet. Unknown → assume it works. */
async function registeredDois(dois: string[]): Promise<Set<string>> {
  const ok = new Set<string>();
  // In parallel with a short timeout so a whole source check stays well inside its 30 s budget.
  await Promise.all([...new Set(dois)].slice(0, 40).map(async (doi) => {
    try {
      const { response: r } = await fetchPublicSource(`https://doi.org/api/handles/${encodeURI(doi)}`, { signal: AbortSignal.timeout(4000), headers: { "User-Agent": UA, Accept: "application/json" } });
      if (r.status === 404) return;
      const j = (await r.json().catch(() => ({}))) as { responseCode?: number };
      if (!r.ok || j.responseCode !== 100) ok.add(doi);
    } catch { ok.add(doi); }
  }));
  return ok;
}
/** Paper window: two weeks before the last good run (late indexing), at most 90 days back. */
const paperSince = (src: Source) => new Date(Math.max(src.last_status === "ok" && src.last_fetch_at ? Date.parse(src.last_fetch_at) - 14 * 86400e3 : 0, Date.now() - 90 * 86400e3));
async function fetchSemanticScholar(src: Source): Promise<Raw[]> {
  const { semanticScholarQueryUrl, parseSemanticScholar, s2Dois } = await import("./papers");
  const endpoint = providerUrl(src.url, "https://api.semanticscholar.org/graph/v1/paper/search/bulk", ["query", "match", "sort"]);
  const { url, match } = semanticScholarQueryUrl(endpoint.href, paperSince(src));
  const key = typeof process !== "undefined" ? process.env["SEMANTIC_SCHOLAR_API_KEY"] : undefined;
  const json = await (await get(url, "application/json", key ? { "x-api-key": key } : {})).json();
  const ok = await registeredDois(s2Dois(json));
  return parseSemanticScholar(json, match, (d) => ok.has(d));
}
async function fetchCrossref(src: Source): Promise<Raw[]> {
  const { crossrefQueryUrl, parseCrossref } = await import("./papers");
  const { url, match } = crossrefQueryUrl(src.url, paperSince(src));
  return parseCrossref(await (await get(url, "application/json")).json(), match);
}
/** CSAF provider directory (e.g. Schneider Electric): newest advisories from changes.csv. */
async function fetchCsafDir(src: Source): Promise<Raw[]> {
  const { csafChanges, parseCsafDoc } = await import("./advisorySources");
  const base = src.url.replace(/\/?$/, "/");
  const since = new Date(src.last_status === "ok" && src.last_fetch_at ? Date.parse(src.last_fetch_at) - 2 * 86400e3 : Date.now() - 30 * 86400e3);
  const out: Raw[] = [];
  for (const c of csafChanges(await (await get(`${base}changes.csv`, "text/csv, text/plain, */*")).text(), since)) {
    const url = new URL(c.path, base).toString();
    const raw = parseCsafDoc(await (await get(url, "application/json")).json(), url);
    if (raw) out.push(raw);
  }
  return out;
}
/** ransomware.live recent victims, filtered to the sector and terms stored with the source. */
const envKey = (name: string) => (typeof process !== "undefined" ? process.env[name] : undefined) || undefined;
/** An API key from the environment, or undefined. A value that is not one token (pasted twice, a line break, a
 * label) is refused with a message that never contains the value, so it cannot end up in a source's notes. */
export function apiKey(name: string): string | undefined {
  const v = envKey(name)?.trim();
  if (!v) return undefined;
  if (!/^[A-Za-z0-9._~+/=-]+$/.test(v)) throw new Error(`${name} is not a single key (it contains spaces, line breaks or other characters). In Vercel, set it to the key alone and redeploy.`);
  return v;
}
/** Error text with every configured key value masked: fetch errors can quote a header value. */
const masked = (msg: string) => ["RANSOMWARELIVE_API_KEY", "OTX_API_KEY", "OPENALEX_API_KEY", "SEMANTIC_SCHOLAR_API_KEY"]
  .flatMap((n) => (envKey(n) ?? "").split(/\s+/)).filter((v) => v.length >= 8).reduce((m, v) => m.split(v).join("[key]"), msg);
const claimSince = (src: Source) => new Date(src.last_status === "ok" && src.last_fetch_at ? Date.parse(src.last_fetch_at) - 2 * 86400e3 : Date.now() - 14 * 86400e3);
/** ransomware.live: the key-based PRO API when RANSOMWARELIVE_API_KEY is set (falls back to the free v2 API on any
 * PRO error), otherwise v2. The sector and keyword filters stored in the source URL apply to both. */
async function fetchRansomwareLive(src: Source): Promise<{ raws: Raw[]; note: string }> {
  const { ransomwareFilter, parseVictims, victimRows } = await import("./advisorySources");
  const f = ransomwareFilter(src.url), since = claimSince(src);
  const base = "Ransomware group claims indexed by ransomware.live; not verified.";
  if (envKey("RANSOMWARELIVE_API_KEY")) {
    try {
      const key = apiKey("RANSOMWARELIVE_API_KEY")!;
      const json = await (await get("https://api-pro.ransomware.live/victims/recent?order=discovered", "application/json", { "X-API-KEY": key })).json();
      if (!victimRows(json)) throw new Error("unexpected response shape");
      return { raws: parseVictims(json, f, since), note: `${base} Via the PRO API.` };
    } catch (e) {
      return { raws: parseVictims(await (await get(f.url, "application/json")).json(), f, since), note: `${base} PRO API failed (${masked((e as Error).message)}); used the free API.` };
    }
  }
  return { raws: parseVictims(await (await get(f.url, "application/json")).json(), f, since), note: base };
}
/** RansomLook (CC BY 4.0): posts of the last 3 days, kept when the victim matches the maritime terms in the URL. */
async function fetchRansomLook(src: Source): Promise<Raw[]> {
  const { parseRansomLook } = await import("./advisorySources");
  const { parseMatch } = await import("./papers");
  const u = new URL(src.url); const match = parseMatch(u.searchParams.get("match")); u.searchParams.delete("match");
  return parseRansomLook(await (await get(u.toString(), "application/json")).json(), match, claimSince(src));
}
/** AlienVault OTX: one pulse search per term in `q` (separated by |), with the free OTX_API_KEY. */
async function fetchOtx(src: Source): Promise<{ raws: Raw[]; note?: string }> {
  const key = apiKey("OTX_API_KEY");
  if (!key) return { raws: [], note: "OTX_API_KEY is not set: create a free key at otx.alienvault.com and add it in Vercel to collect pulses." };
  const { parseOtxPulses } = await import("./advisorySources");
  const base = providerUrl(src.url, "https://otx.alienvault.com/api/v1/search/pulses", ["q"]); const terms = (base.searchParams.get("q") ?? "maritime").split("|").map((t) => t.trim()).filter(Boolean).slice(0, 6);
  const since = new Date(src.last_status === "ok" && src.last_fetch_at ? Date.parse(src.last_fetch_at) - 3 * 86400e3 : Date.now() - 60 * 86400e3);
  // OTX search answers slowly: the searches run side by side inside the source's time budget, and the pulses of the
  // searches that answered are kept even when another one times out.
  const results = await Promise.allSettled(terms.map(async (q) => {
    const u = new URL(base); u.searchParams.set("q", q); u.searchParams.set("page", "1"); u.searchParams.set("limit", "20"); u.searchParams.set("sort", "-modified");
    return parseOtxPulses(await (await get(u.toString(), "application/json", { "X-OTX-API-KEY": key })).json(), since);
  }));
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed.length === results.length) throw new Error(masked((failed[0]!.reason as Error).message));
  const seen = new Set<string>(), raws: Raw[] = [];
  for (const r of results) if (r.status === "fulfilled") for (const p of r.value) if (!seen.has(p.url)) { seen.add(p.url); raws.push(p); }
  return { raws, ...(failed.length ? { note: `${failed.length} of ${results.length} OTX searches did not answer in time (${masked((failed[0]!.reason as Error).message)}); the others were kept.` } : {}) };
}
async function fetchOpenAlex(src: Source, sb: Sb): Promise<Raw[]> {
  const { openAlexQueryUrl, parseOpenAlexWorks, doiOf } = await import("./openalex");
  const since = paperSince(src);
  const endpoint = providerUrl(src.url, "https://api.openalex.org/works", ["search", "filter", "sort", "per_page"]);
  const json = (await (await get(openAlexQueryUrl(endpoint.href, since, openAlexKey()), "application/json", {}, false)).json()) as { results?: { doi?: string | null }[] };
  const ok = await registeredDois((json.results ?? []).map((w) => doiOf(w)).filter((d): d is string => !!d));
  await repairPaperLinks(sb, src.id).catch(() => undefined);
  return parseOpenAlexWorks(json, (d) => ok.has(d));
}

/** Earlier paper items linked to doi.org even when the DOI did not resolve; point them at the publisher page
 * (or OpenAlex's page) instead. Bounded per run; keeps the item, only its link and link hash change. */
export async function repairPaperLinks(sb: Sb, sourceId: string, limit = 30) {
  const { paperUrl, doiOf } = await import("./openalex");
  // Same paper stored twice under two links: keep the first one, mark later copies as duplicates and free their link hash.
  const { data: all } = await sb.from("feed_items").select("id,title,fetched_at,status").eq("source_id", sourceId).neq("status", "duplicate").order("fetched_at", { ascending: true }).limit(1000);
  const firstByTitle = new Map<string, string>();
  for (const it of all ?? []) {
    const key = it.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const first = firstByTitle.get(key);
    if (!first) { firstByTitle.set(key, it.id); continue; }
    await sb.from("feed_items").update({ status: "duplicate", duplicate_of: first, url_hash: `dup:${it.id}` }).eq("id", it.id);
  }
  const { data: rows } = await sb.from("feed_items").select("id,url,report_id").eq("source_id", sourceId).neq("status", "duplicate").like("url", "https://doi.org/%").limit(limit);
  let fixed = 0;
  const queue = [...(rows ?? [])];
  const worker = async () => { for (let it = queue.shift(); it; it = queue.shift()) await fixOne(it); };
  const fixOne = async (it: { id: string; url: string; report_id: string | null }) => {
    const doi = it.url.replace(/^https:\/\/doi\.org\//, "");
    try {
      const endpoint = new URL(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}`);
      endpoint.searchParams.set("select", "id,doi,primary_location,locations");
      const key = openAlexKey();
      if (key) endpoint.searchParams.set("api_key", key);
      const w = await (await get(endpoint.href, "application/json", {}, false)).json();
      const ok = await registeredDois([doiOf(w) ?? doi]);
      const url = canonicalUrl(paperUrl(w, (d) => ok.has(d)));
      if (!url || url === it.url) return;
      const { error } = await sb.from("feed_items").update({ url, url_hash: await sha(url) }).eq("id", it.id);
      if (error) return;
      if (it.report_id) await sb.from("reports").update({ url }).eq("id", it.report_id);
      fixed++;
    } catch { /* leave the link as it is */ }
  };
  await Promise.all([1, 2, 3, 4].map(worker)); // a few at a time, to stay under OpenAlex's rate limit
  return fixed;
}

async function fetchKbUpdate(): Promise<Raw[]> {
  const { kbAutoSync } = await import("./kbPins");
  if (!kbAutoSync()) return []; // KB_AUTO_SYNC=false: research runs keep one knowledge-base version
  const { loadKb, runKbSync } = await import("./kb.server");
  const sig = (r: { name: string; deprecated: boolean }) => `${r.name}|${r.deprecated}`;
  const before = new Map((await loadKb()).map((k) => [`${k.framework}|${k.technique_id}`, sig(k)]));
  const res = await runKbSync();
  const after = await loadKb();
  const added = after.filter((k) => !before.has(`${k.framework}|${k.technique_id}`));
  const changed = after.filter((k) => { const b = before.get(`${k.framework}|${k.technique_id}`); return b && b !== sig(k); });
  if (!added.length && !changed.length) return [];
  const versions = res.map((r) => `${r.framework} ${r.version}`).join(", ");
  const list = (xs: typeof after) => xs.slice(0, 40).map((k) => `${k.framework} ${k.technique_id} ${k.name}${k.deprecated ? " (deprecated)" : ""}`).join("\n");
  const content = `Knowledge base sync (${versions}).\n\nNew techniques (${added.length}):\n${list(added)}\n\nChanged techniques (${changed.length}):\n${list(changed)}`;
  return [{ url: `kb-update://${versions}`, title: `Knowledge base update: ${added.length} new, ${changed.length} changed techniques`, summary: content.slice(0, 700), content, published_at: new Date().toISOString(), status: "info" }];
}

async function fetchSource(src: Source, sb: Sb): Promise<{ raws: Raw[]; note?: string }> {
  if (src.kind === "cisa_kev") return { raws: await fetchKev(src) };
  if (src.kind === "nvd") return { raws: await fetchNvd(src) };
  if (src.kind === "marad") return { raws: await fetchMarad(src, sb) };
  if (src.kind === "nga_msi") return { raws: await fetchNga(src) };
  if (src.kind === "kb") return { raws: await fetchKbUpdate() };
  if (src.kind === "nvd_stack") return fetchNvdStack(src);
  if (src.kind === "ghsa") return fetchGhsa(src);
  if (src.kind === "openalex") return { raws: await fetchOpenAlex(src, sb) };
  if (src.kind === "semantic_scholar") return { raws: await fetchSemanticScholar(src) };
  if (src.kind === "crossref") return { raws: await fetchCrossref(src) };
  if (src.kind === "csaf_dir") return { raws: await fetchCsafDir(src) };
  if (src.kind === "ransomware_live") return fetchRansomwareLive(src);
  if (src.kind === "ransomlook") return { raws: await fetchRansomLook(src), note: "Ransomware group claims indexed by RansomLook (CC BY 4.0); not verified." };
  if (src.kind === "otx") return fetchOtx(src);
  if (src.kind === "rss" && isPublisherIndex(src.url)) return {
    raws: parsePublisherIndex(await (await get(src.url, "text/html")).text(), src.url),
    note: "Publisher index: title/link only (latest 50); publication dates unknown. No article bodies fetched. Analysis has title-only evidence.",
  };
  try {
    // A feed larger than the size limit is read up to the limit: feeds list the newest entries first, so the entries
    // that arrived whole are kept and the rest are left out, with a note.
    const res = await get(src.url, "application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.1", {}, true, true);
    const body = await res.text();
    if (looksLikeBotChallenge(body)) throw new BlockedError(`${new URL(src.url).host} answered with a bot-protection page instead of the feed — the site blocks automated requests. Add advisories manually with “Add report from URL”.`);
    try {
      const raws = parseFeed(body, src.content_policy);
      const cut = feedCutShort(body);
      if (cut && !raws.length) throw new Error("The feed is larger than the size limit and no entry fits inside it");
      return { raws, ...(cut ? { note: `The feed is larger than the ${Math.round(body.length / 1048576)} MB size limit: the ${raws.length} newest entries were read, older ones were left out.` } : {}) };
    }
    catch (e) { throw new Error(`${(e as Error).message} (HTTP ${res.status}, ${res.headers.get("content-type") ?? "no content type"})`); }
  }
  catch (e) {
    if (!src.fallback_url) throw e;
    return { raws: await fetchCsaf(src.fallback_url), note: `RSS failed (${(e as Error).message}); used CSAF fallback` };
  }
}

// ---------- settings / usage ----------
export async function settings(sb: Sb): Promise<FeedSettings> {
  const { data, error } = await sb.from("app_meta").select("value").eq("key", "feed_settings").maybeSingle();
  if (error) throw new Error("Processing limits are unavailable.");
  return { ...DEFAULT_FEED_SETTINGS, ...((data?.value ?? {}) as Partial<FeedSettings>) };
}
export async function bumpUsage(sb: Sb, patch: { triage_calls?: number; triaged_items?: number; extractions?: number }) {
  const day = today();
  const { data, error } = await sb.from("feed_ai_usage").select("*").eq("day", day).maybeSingle();
  if (error) throw new Error("Cannot verify daily usage.");
  const cur = data ?? { day, triage_calls: 0, triaged_items: 0, extractions: 0 };
  const saved = await sb.from("feed_ai_usage").upsert({ day, triage_calls: cur.triage_calls + (patch.triage_calls ?? 0), triaged_items: cur.triaged_items + (patch.triaged_items ?? 0), extractions: cur.extractions + (patch.extractions ?? 0) });
  if (saved.error) throw new Error("Cannot save daily usage.");
}
async function pause(sb: Sb, reason: string) { await sb.from("app_meta").upsert({ key: "feed_pause", value: { reason, at: new Date().toISOString() } as never }); }
export async function pausedReason(sb: Sb) {
  const { data, error } = await sb.from("app_meta").select("value").eq("key", "feed_pause").maybeSingle();
  if (error) return "Cannot verify the processing pause.";
  return (data?.value as { reason?: string } | null)?.reason ?? null;
}

// ---------- ingestion ----------
const PAPER_KINDS = new Set(["openalex", "semantic_scholar", "crossref"]);
async function ingestSource(sb: Sb, src: Source, recent: { id: string; title: string; source_id: string; also_reported_by: unknown }[]): Promise<SourceResult> {
  const retired = retiredFeed(src.url);
  if (retired) {
    // Publisher no longer offers a feed: record that honestly instead of a recurring
    // error or a silent disable. Not counted as failing; not counted as collected.
    await sb.from("feed_sources").update({ last_fetch_at: new Date().toISOString(), last_status: "retired", last_error: retired, last_item_count: 0 }).eq("id", src.id);
    return { source: src.name, returned: 0, inserted: 0, duplicates: 0, status: "skipped", note: retired };
  }
  try {
    const { raws, note } = await sourceFetchSignal.run(AbortSignal.timeout(SLOW_HOSTS[hostOf(src.url)]?.source ?? 45_000), () => fetchSource(src, sb));
    let inserted = 0, duplicates = 0;
    for (const r of raws) {
      const url = canonicalUrl(r.url);
      // Feed content is untrusted: only web links are stored (no javascript:, data: or other schemes).
      if (!isWebUrl(url)) continue;
      const hash = await sha(url);
      // Paper links can change between runs (publisher page vs DOI), so a paper query never stores the same title twice.
      if (PAPER_KINDS.has(src.kind) && recent.some((x) => x.source_id === src.id && titleSimilarity(x.title, r.title) >= 0.95)) continue;
      const dup = recent.find((x) => x.source_id !== src.id && titleSimilarity(x.title, r.title) >= 0.8);
      const { data, error } = await sb.from("feed_items").upsert({
        source_id: src.id, url, url_hash: hash, title: r.title.slice(0, 500), summary: r.summary, content: r.content, published_at: r.published_at, image_url: r.image_url ?? null,
        status: dup ? "duplicate" : r.status ?? "queued", duplicate_of: dup?.id ?? null,
        ...(r.status === "info" ? { relevance: 1, relevance_reason: "Knowledge base change notice (no AI processing)", processed_at: new Date().toISOString(), integrated_at: new Date().toISOString() } : {}),
      }, { onConflict: "url_hash", ignoreDuplicates: true }).select("id");
      if (error) throw new Error(error.message);
      if (!data?.length) {
        // Same canonical URL already stored from another source: link it as "also reported by".
        const { data: ex } = await sb.from("feed_items").select("id,source_id,also_reported_by").eq("url_hash", hash).maybeSingle();
        if (ex && ex.source_id !== src.id && !((ex.also_reported_by as string[]) ?? []).includes(src.name))
          await sb.from("feed_items").update({ also_reported_by: [...((ex.also_reported_by as string[]) ?? []), src.name] }).eq("id", ex.id);
        continue;
      }
      inserted++;
      if (dup) {
        duplicates++;
        const also = [...new Set([...((dup.also_reported_by as string[]) ?? []), src.name])];
        dup.also_reported_by = also;
        await sb.from("feed_items").update({ also_reported_by: also }).eq("id", dup.id);
      } else recent.push({ id: data[0]!.id, title: r.title, source_id: src.id, also_reported_by: [] });
    }
    await sb.from("feed_sources").update({ last_fetch_at: new Date().toISOString(), last_status: "ok", last_error: note ?? null, last_item_count: raws.length, item_count: src.item_count + inserted }).eq("id", src.id);
    return { source: src.name, returned: raws.length, inserted, duplicates, status: "ok", note };
  } catch (e) {
    if (e instanceof RateLimitedError) {
      // Leave last_fetch_at alone so the source stays due and the next scheduled run tries again.
      await sb.from("feed_sources").update({ last_status: "rate_limited", last_error: e.message.slice(0, 500) }).eq("id", src.id);
      return { source: src.name, returned: 0, inserted: 0, duplicates: 0, status: "skipped", note: e.message };
    }
    let host = src.url; try { host = new URL(src.url).host; } catch { /* keep the raw URL */ }
    const failed = failedFetchStatus(e as Error, e instanceof BlockedError, src, host);
    const msg = failed.message.slice(0, 500);
    await sb.from("feed_sources").update({ last_fetch_at: new Date().toISOString(), last_status: failed.status, last_error: msg, last_item_count: 0 }).eq("id", src.id);
    // Only a lasting failure is reported as a source error; a temporary problem or a publisher block is a note.
    if (failed.status !== "error") return { source: src.name, returned: 0, inserted: 0, duplicates: 0, status: "skipped", note: msg };
    return { source: src.name, returned: 0, inserted: 0, duplicates: 0, status: "error", error: msg };
  }
}

/** Prompt version plus the SHA-256 of the prompt wording (rendered without items or ship parts) and schema.
 * Each verdict additionally stores the SHA-256 of the exact batch prompt (feed_items.triage_prompt_sha256). */
export function triagePromptTag() {
  return `${TRIAGE_PROMPT_VERSION}#tpl:${sha256Hex(stableStringify({ prompt: triagePrompt([], "{parts}"), schema: TRIAGE_SCHEMA })).slice(0, 16)}`;
}
/** Updates one feed item; a column added by a later migration is dropped (and retried) when the database lacks it. */
async function updateItem(sb: Sb, id: string, patch: Record<string, unknown>, optional: string[] = []) {
  const r = await sb.from("feed_items").update(patch as never).eq("id", id);
  if (!r.error) return;
  if (isMissingColumnError(r.error) && optional.some((k) => k in patch)) {
    const rest = Object.fromEntries(Object.entries(patch).filter(([k]) => !optional.includes(k)));
    const fallback = await sb.from("feed_items").update(rest as never).eq("id", id);
    if (fallback.error) throw new Error(fallback.error.message);
    return;
  }
  throw new Error(r.error.message);
}
export function shortHash(s: string) {
  // FNV-1a 64-bit (sync, runtime-independent) rendered as 12 hex chars.
  let h = 0xcbf29ce484222325n; const P = 0x100000001b3n;
  for (let i = 0; i < s.length; i++) { h ^= BigInt(s.charCodeAt(i)); h = (h * P) & 0xffffffffffffffffn; }
  return h.toString(16).padStart(16, "0").slice(0, 12);
}

const NO_VERDICT = "Triage returned no verdict";
/** The verdict for an item; tolerant of ids the model echoed with spaces or an "id=" prefix. */
export const findVerdict = <T extends { id: string }>(verdicts: readonly T[], id: string) => verdicts.find((v) => String(v.id).trim().replace(/^id\s*=\s*/i, "") === id);

/** Stored triage criterion of a passing verdict. "shore" = incident at a maritime organisation on shore. */
const criterionOf = (c: string | undefined) => (c === "technology" || c === "shore" ? c : "maritime");

class StopRun extends Error { constructor(m: string, public pauseRun = false) { super(m); } }

/** "id name" lines for the reference architecture, so triage judges relevance against the actual ship parts. */
type CompRow = { id: string; name?: string | null; short_name?: string | null; tech_profile?: unknown };
export const shipPartsList = (comps: CompRow[]) => comps.filter((c) => c.name).map((c) => `${c.id} ${c.name}${c.short_name && c.short_name !== c.name ? ` (${c.short_name})` : ""}`).join("; ");

export const TRIAGE_SCHEMA = { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "relevance", "criterion", "reason", "summary"], properties: {
    id: { type: "string" }, relevance: { type: "number" }, criterion: { type: "string", enum: ["maritime", "technology", "shore", "none"] }, reason: { type: "string" }, summary: { type: "string" } } } } } };
/** The triage prompt for one batch (triage-v5: adds criterion "shore" for cyber incidents at maritime organisations on shore). */
export function triagePrompt(items: { id: string; title: string; text: string; tech: string[] }[], parts = "") {
  return `For each item decide relevance to the cyber threat model of OUR autonomous ship. Its parts are: ${parts || "navigation, communication, perception, decision-making and control systems of an autonomous ship"}.
An item is relevant ONLY if it is about cyber security (an attack, incident, vulnerability, threat technique, security research or a security advisory/rule) AND either it concerns at least one of those parts (criteria a and b) or it reports a cyber incident at a maritime organisation on shore (criterion c). Then choose:
(a) criterion "maritime": it concerns ships, autonomous or remotely operated vessels, ports' or vessels' OT/IT, maritime navigation or communication (GNSS/AIS spoofing or jamming, VSAT, radio, radar, ECDIS, VDR, bridge systems) or maritime AI.
(b) criterion "technology": it is not maritime-specific, but the weakness or attack is in a product or technology that one of the listed parts actually runs on, e.g. industrial control and embedded devices (PLC/CODESYS, SCADA/HMI, OPC UA, Modbus, MQTT, RTOS, firmware, CAN/NMEA), satellite or radio links, GNSS receivers, robotics and autonomy software (ROS 2, DDS, autonomous vehicles, USV/UAV), and AI only where it serves a listed part: perception and object detection (camera, lidar, radar), sensor fusion, route planning, collision avoidance or autonomy decision support, including attacks on those models (adversarial examples, data poisoning, backdoors) and the ML frameworks or edge hardware they run on. Academic papers presenting such an attack, analysis or defence count.
(c) criterion "shore": an actual cyber incident or a criminal group's claim of one (ransomware, data breach, intrusion, attack-caused outage) at a maritime organisation on shore: a shipping or ferry or cruise company, a port, terminal or port-community system, a shipyard, a classification society, a ship manager, or a maritime software or service provider. It must name the organisation or the port. Not general advice, surveys or market reports.
Name the ship part(s) or, for "shore", the organisation in the reason. Prefer "maritime" when a vessel's or port's OT/IT on board or at the quay is affected; prefer "shore" for office IT and business systems of maritime organisations.
NOT relevant (criterion "none", relevance at most 0.2): no link to a listed part; enterprise or office IT, cloud and SaaS, web applications and browsers, phones and consumer devices, generic malware, ransomware or data breaches at non-maritime companies (logistics, trucking or retail included), cryptocurrency; chatbots, LLM products and AI agents not used for a listed part; AI policy, ethics or business news; freight rates, markets and commodity prices; business deals, alliances, funding or partnerships; fleet, product or connectivity announcements that describe no security weakness, attack or defence; events, webinars, roundtables and awards; general shipping, port or crew news; physical or military attacks without a cyber element.
Return relevance 0-1, criterion, a one-line reason (max 20 words) and a neutral 2-sentence summary (max 45 words).\n\n${items.map((i) => `### id=${i.id}\nTitle: ${i.title}\n${i.tech.length ? `Matched shipboard technologies: ${i.tech.join(", ")}\n` : ""}${i.text.slice(0, 1500)}`).join("\n\n")}`;
}

async function aiTriage(items: { id: string; title: string; text: string; tech: string[] }[], parts = "", hardEnd = Infinity) {
  const schema = TRIAGE_SCHEMA;
  const input = triagePrompt(items, parts);
  const prompt_sha256 = sha256Hex(stableStringify({ prompt: input, schema }));
  // Try the triage chain in order (primary, then any configured free provider); a quota, overload, unknown
  // model or rejected key moves on. Only when every model fails does the run stop (402/403 pause it).
  const models = triageModels();
  let text = "", used = models[0]!, last: unknown = null;
  const tried: string[] = [], statuses: number[] = [];
  for (const model of models) {
    // A scheduled run's hard limit: a model call never outlives the function (the batch goes back to the queue).
    const remaining = hardEnd - Date.now();
    if (remaining < 15_000) { if (!last) throw new StopRun("AI triage stopped: the run's time limit was reached; the rest stays queued for the next run."); break; }
    try { text = await jsonCompletion({ model, prompt: input, name: "triage", schema, timeoutMs: Math.min(60_000, remaining) }); used = model; last = null; break; }
    catch (e) {
      if (!(e instanceof LlmError)) throw e;
      last = e;
      tried.push(`${model}: ${e.status || "error"}`); statuses.push(e.status);
      if (!shouldTryNextModel(e.status) && e.status !== 0) break;
    }
  }
  if (last) {
    const e = last as LlmError;
    const detail = `${e.message} Tried: ${tried.join(", ")}.`;
    // Pause only when every model refused for billing or access; a busy main model just waits for the next run.
    if (chainOutcome(statuses) === "pause") throw new StopRun(`AI triage paused (${e.status}): ${detail}`, true);
    throw new StopRun(`AI triage stopped${models.length > 1 ? ` after ${models.length} models` : ""}: ${detail}`);
  }
  const verdicts = (JSON.parse(text) as { items: { id: string; relevance: number; criterion: "maritime" | "technology" | "shore" | "none"; reason: string; summary: string }[] }).items;
  return Object.assign(verdicts, { model: used, prompt_sha256 });
}

// ---------- English display text ----------
/** Items the reader is shown, written in another language, get an English title (and summary when there is no AI
 * summary) for display; the stored original is kept. Language is detected without AI, so only those items cost a
 * model call: one small batch per run. Needs migration 20261123000000_english_titles; before it is applied this
 * step reports that and does nothing. */
export async function translateShown(sb: Sb, max = 20, deadline = Infinity): Promise<{ checked: number; translated: number; note?: string }> {
  const { detectLanguage } = await import("./language");
  const { data, error } = await sb.from("feed_items").select("id,title,summary,ai_summary").in("status", ["relevant", "extracting", "done"]).is("lang", null).order("fetched_at", { ascending: false }).limit(200);
  if (error) return { checked: 0, translated: 0, note: /lang|column/i.test(error.message) ? "English titles need migration 20261123000000_english_titles." : error.message };
  const rows = (data ?? []) as { id: string; title: string; summary: string | null; ai_summary: string | null }[];
  const todo: (typeof rows[number] & { lang: string })[] = [], english: string[] = [];
  for (const r of rows) {
    const lang = detectLanguage(`${r.title} ${r.summary ?? ""}`.slice(0, 600));
    if (lang === "en") english.push(r.id);
    else if (todo.length < max) todo.push({ ...r, lang });
  }
  if (english.length) await sb.from("feed_items").update({ lang: "en" }).in("id", english);
  if (!todo.length) return { checked: rows.length, translated: 0 };
  const schema = { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "title_en", "summary_en"], properties: { id: { type: "string" }, title_en: { type: "string" }, summary_en: { type: "string" } } } } } };
  const prompt = `Translate each item's title, and its summary when one is given, into plain English for a maritime cyber-security news reader. Keep names of organisations, vessels, products, CVE and technique identifiers and acronyms as written. Do not add or drop information and do not comment. Return summary_en as an empty string when no summary is given.\n\n${JSON.stringify(todo.map((r) => ({ id: r.id, title: r.title.slice(0, 400), ...(r.ai_summary ? {} : { summary: (r.summary ?? "").slice(0, 900) }) })))}`;
  let text = "";
  for (const model of triageModels()) {
    const remaining = deadline - Date.now();
    if (remaining < 15_000) return { checked: rows.length, translated: 0, note: "Translation deferred to the next run." };
    try { text = await jsonCompletion({ model, prompt, name: "translation", schema, timeoutMs: Math.min(60_000, remaining) }); break; }
    catch (e) { if (!(e instanceof LlmError) || (!shouldTryNextModel(e.status) && e.status !== 0)) return { checked: rows.length, translated: 0, note: `Translation skipped: ${(e as Error).message}` }; }
  }
  if (!text) return { checked: rows.length, translated: 0, note: "Translation skipped: no model answered." };
  const out = (JSON.parse(text) as { items: { id: string; title_en: string; summary_en: string }[] }).items;
  let translated = 0;
  for (const r of todo) {
    if (Date.now() >= deadline) break;
    const t = out.find((x) => x.id === r.id);
    if (!t?.title_en?.trim()) continue; // asked again next run
    await sb.from("feed_items").update({ lang: r.lang, title_en: t.title_en.trim().slice(0, 500), summary_en: t.summary_en?.trim() ? t.summary_en.trim().slice(0, 1200) : null }).eq("id", r.id);
    translated++;
  }
  return { checked: rows.length, translated };
}

// Pre-filter (no AI). News sources (maritime trade news, general security news, GNSS news, government CERT
// advisories) must name both a maritime and a cyber subject in title+summary (topicFilter.ts); what the source
// already guarantees is not asked again. Technology sources (D ICS/OT, F AI/ML/autonomy, G academic papers,
// vulnerability feeds, ICS advisories) are on-topic by construction, so only the AI triage judges them.
// Rejections are kept with the reason; 5% are sampled for the recall audit.
export const TOPIC_FILTER_MODEL = "maritime-cyber-filter";
/** Decision-making / decision-support (Layer 2/3) and control-layer terms, so AI/ML and ICS news reaches triage. */
const L23_SYN = ["machine learning","deep learning","neural network","adversarial","data poisoning","model poisoning","poisoning","prompt injection","jailbreak","LLM","large language model","AI agent","agentic","AI model","computer vision","object detection","sensor fusion","lidar","LiDAR","autonomous vehicle","autonomous driving","self-driving","drone","UAV","USV","UUV","robot","robotics","ROS","Hugging Face","safetensors","pickle","MLflow","PyTorch","TensorFlow","ONNX","TensorRT","CUDA","Jetson","PLC","SCADA","HMI","ICS","OT","industrial control","Modbus","DNP3","OPC UA","CODESYS","RTOS","VxWorks","QNX","CAN bus","NMEA","firmware"];
const MAR_SYN = ["GNSS","GPS","Galileo","GLONASS","BeiDou","PNT","positioning","satellite navigation","spoofing","jamming","AIS","transponder","vessel tracking","SATCOM","VSAT","Inmarsat","Iridium","Starlink","ECDIS","electronic chart","ENC","VHF","DSC","GMDSS","RADAR","ARPA","vessel","vessels","shipboard","shipping industry","shipowner","maritime","seaport","port authority","port of","harbour","harbor","offshore","autonomous ship","MASS","navy","naval","marine","seafarer","crew",
  // Maritime organisations on shore, so incidents there reach the triage's "shore" criterion.
  "shipping","shipping company","shipping line","container line","container terminal","terminal operator","ferry","cruise line","tanker","shipyard","ship manager","classification society","port community system","Maersk","Hapag-Lloyd","CMA CGM","COSCO","Evergreen","DP World","PSA International","Lloyd's Register","Bureau Veritas","ClassNK"];
const termRe = (t: string) => new RegExp(`(^|[^A-Za-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?($|[^A-Za-z0-9])`, t === t.toUpperCase() ? "" : "i");

/** Term matchers for the pre-filter: maritime synonyms, Layer 2/3 and control-layer terms, component names and the
 * components' technology profiles. `technology` = a ship technology is named (government advisories' route). */
async function termMatchers(sb: Sb) {
  const { data: comps } = await sb.from("components").select("id,name,short_name,tech_profile");
  const profiles = (comps ?? []).map((c) => ({ id: c.id, tech_profile: c.tech_profile as TechProfile }));
  const compTerms = [...new Set((comps ?? []).flatMap((c) => [c.name, ...String(c.short_name ?? "").split("/")]).map((x) => String(x).trim()).filter((x) => x.length >= 3))];
  const terms = [...new Set([...MAR_SYN, ...L23_SYN, ...compTerms])].map((t) => ({ t, re: termRe(t) }));
  const techTerms = [...new Set([...L23_SYN, ...compTerms])].map((t) => termRe(t));
  const technology = (text: string, url = "") => isIcsAdvisoryUrl(url) || techTerms.some((re) => re.test(text)) || matchTech(text, profiles).length > 0;
  return { profiles, terms, technology };
}

export async function prefilterQueue(sb: Sb, maxItems = 5000, until = Infinity) {
  const { profiles, terms, technology } = await termMatchers(sb);
  const { data: srcs } = await sb.from("feed_sources").select("id,category,kind,url");
  const groups = new Map((srcs ?? []).map((x) => [x.id, topicGroup(x)] as const));
  let rejected = 0, kept = 0;
  for (let from = 0; from < maxItems; from += 500) {
    const pageSize = Math.min(500, maxItems - from);
    const { data: q } = await sb.from("feed_items").select("id,source_id,url,title,summary,content").eq("status", "queued").is("keyword_score", null).order("published_at", { ascending: false, nullsFirst: false }).order("id").range(0, pageSize - 1);
    if (!q?.length) break;
    for (const it of q) {
      if (Date.now() >= until) return { rejected, kept };
      const text = `${it.title}\n${it.summary || (it.content ?? "").slice(0, 1500)}`;
      const kw = maritimeKeywordScore(text);
      const tech = matchTech(text, profiles).map((m) => m.term);
      const hits = terms.filter((x) => x.re.test(text)).map((x) => x.t);
      const score = Math.min(1, kw.score + hits.length * 0.1 + tech.length * 0.1);
      const matched = [...new Set([...hits, ...tech])].slice(0, 12);
      const group = groups.get(it.source_id) ?? null;
      const head = `${it.title}\n${it.summary ?? ""}`;
      const topic = group ? topicFilter(head, group, group === "advisory_gov" && technology(head, it.url ?? "")) : null;
      if (topic && !topic.pass) {
        rejected++;
        await sb.from("feed_items").update({ status: "prefilter_rejected", keyword_score: 0, relevance: 0, prefilter_audit: Math.random() < 0.05, matched_terms: [...topic.maritime, ...topic.cyber].slice(0, 12),
          relevance_reason: topic.reason, triage_model: TOPIC_FILTER_MODEL, triaged_at: new Date().toISOString() }).eq("id", it.id);
      } else {
        kept++;
        await sb.from("feed_items").update({ keyword_score: Math.max(score, 0.001), ...(matched.length ? { matched_terms: matched } : {}) }).eq("id", it.id);
      }
    }
    if (q.length < pageSize) break;
  }
  return { rejected, kept };
}

/** One-off: apply the maritime + cyber filter to items of news sources collected before it existed. Items that fail
 * become not_relevant (or prefilter_rejected if the AI never saw them) with the reason; nothing is deleted and stored
 * analyses are kept. Items being analysed right now are left alone. Running it again finds nothing new to drop. */
export async function refilterNewsItems(sb: Sb, max = 4000) {
  const { data: srcs } = await sb.from("feed_sources").select("id,category,kind,url");
  const groups = new Map<string, TopicGroup>();
  for (const x of srcs ?? []) { const g = topicGroup(x); if (g) groups.set(x.id, g); }
  if (!groups.size) return { checked: 0, dropped: 0, kept: 0 };
  const { technology } = await termMatchers(sb);
  let checked = 0, dropped = 0, kept = 0;
  for (let from = 0; from < max; from += 1000) {
    const { data: rows } = await sb.from("feed_items").select("id,source_id,url,title,summary,status,keyword_score").in("source_id", [...groups.keys()])
      .in("status", ["queued", "relevant", "done", "failed"]).order("id").range(from, from + 999);
    for (const r of rows ?? []) {
      if (r.status === "queued" && r.keyword_score === null) continue; // the pre-filter handles it on the next run
      checked++;
      const head = `${r.title}\n${r.summary ?? ""}`, group = groups.get(r.source_id)!;
      const v = topicFilter(head, group, group === "advisory_gov" && technology(head, r.url ?? ""));
      if (v.pass) { kept++; continue; }
      dropped++;
      await sb.from("feed_items").update({ status: r.status === "queued" ? "prefilter_rejected" : "not_relevant", triage_criterion: null,
        relevance_reason: `${v.reason} (applied to items collected earlier)`, triage_model: TOPIC_FILTER_MODEL, triaged_at: new Date().toISOString() }).eq("id", r.id);
    }
    if ((rows ?? []).length < 1000) break;
  }
  return { checked, dropped, kept };
}

export async function triage(sb: Sb, cfg: FeedSettings, maxItems = 200, until = Infinity, hardEnd = Infinity) {
  const pre = await prefilterQueue(sb, maxItems * 4, until);
  // AI queue: newest first, then by pre-filter score.
  const { data: q } = await sb.from("feed_items").select("id,title,summary,content,keyword_score,matched_terms,error").eq("status", "queued").not("keyword_score", "is", null).order("published_at", { ascending: false, nullsFirst: false }).order("keyword_score", { ascending: false }).limit(maxItems);
  let passed = 0, ai = 0, passedTech = 0;
  const gated = pre.rejected; // shown as "keyword-filtered" in the run list
  const forAi: { id: string; title: string; text: string; kw: number; tech: string[]; error?: string | null }[] = [];
  const { data: comps } = await sb.from("components").select("id,name,short_name,tech_profile");
  const profiles = (comps ?? []).map((c) => ({ id: c.id, tech_profile: c.tech_profile as TechProfile }));
  for (const it of q ?? []) {
    if (Date.now() >= until) break;
    const text = `${it.title}\n${it.content || it.summary}`;
    const tech = matchTech(text, profiles).map((m) => m.term);
    if (tech.length) await sb.from("feed_items").update({ matched_terms: [...new Set([...(it.matched_terms ?? []), ...tech])].slice(0, 12) }).eq("id", it.id);
    // prefilterQueue is the single keyword gate. A second maritime-only gate here
    // would discard the topical ICS/AI/paper sources and L2/L3 terms it just admitted.
    // Admission is not a relevance verdict: AI must still find a security connection.
    forAi.push({ id: it.id, title: it.title, text: it.content || it.summary, kw: it.keyword_score ?? 0, tech, error: it.error });
  }
  for (let i = 0; i < forAi.length; i += 10) {
    // Out of time: the rest stays queued for the next run (a batch can take up to a minute per model).
    if (Date.now() >= until) break;
    const batch = forAi.slice(i, i + 10);
    await sb.from("feed_items").update({ status: "triaging", processing_started_at: new Date().toISOString() }).in("id", batch.map((b) => b.id));
    let out: Awaited<ReturnType<typeof aiTriage>>;
    try { out = await aiTriage(batch, shipPartsList(comps ?? []), hardEnd); }
    catch (e) {
      await sb.from("feed_items").update({ status: "queued" }).in("id", batch.map((b) => b.id));
      if (e instanceof StopRun && e.pauseRun) await pause(sb, e.message);
      throw e;
    }
    await bumpUsage(sb, { triage_calls: 1, triaged_items: batch.length });
    // A model sometimes leaves an item out of its batch answer: ask once more for just those items.
    const verdicts = [...out];
    const missing = batch.filter((b) => !findVerdict(verdicts, b.id));
    if (missing.length && Date.now() < until) {
      try { verdicts.push(...(await aiTriage(missing, shipPartsList(comps ?? []), hardEnd))); await bumpUsage(sb, { triage_calls: 1, triaged_items: missing.length }); }
      catch { /* left for the next run below */ }
    }
    for (const b of batch) {
      const r = findVerdict(verdicts, b.id);
      if (!r) {
        // Still no verdict: back to the queue once; the second time the item is marked failed with the reason.
        const again = b.error?.startsWith(NO_VERDICT);
        await sb.from("feed_items").update(again ? { status: "failed", error: `${NO_VERDICT} twice; use Retry to try again.`, triaged_at: new Date().toISOString() } : { status: "queued", error: `${NO_VERDICT}; queued again.` }).eq("id", b.id);
        continue;
      }
      const rel = Math.max(0, Math.min(1, r?.relevance ?? 0));
      const ok = rel >= cfg.threshold && r?.criterion !== "none";
      const criterion = ok ? criterionOf(r?.criterion) : null;
      ai++; if (ok) { passed++; if (criterion === "technology") passedTech++; }
      await updateItem(sb, b.id, { status: r ? (ok ? "relevant" : "not_relevant") : "failed", error: r ? null : "Triage returned no verdict", triage_criterion: criterion,
        // A title-only item has nothing to summarise; never store an AI summary written from a headline.
        keyword_score: b.kw, relevance: rel, relevance_reason: r?.reason ?? null, ai_summary: b.text.trim().length >= 40 ? r?.summary ?? null : null, triage_model: `${out.model ?? triageModel()} (${triagePromptTag()})`, triage_prompt_sha256: out.prompt_sha256, app_version: APP_BUILD_TAG, triaged_at: new Date().toISOString() }, ["triage_prompt_sha256"]);
    }
  }
  return { considered: (q ?? []).length, gated, ai, passed, passedMaritime: passed - passedTech, passedTech };
}

// Candidates for a re-check after the "shore" criterion was added: a cyber-incident word and a maritime-organisation
// word in the title or summary. Only such items are sent to the AI, so the one-off re-check stays small.
const CYBER_INCIDENT = /\b(?:ransomware|data breach|breach(?:ed)?|cyber ?-?attack\w*|cyber incident|hack(?:ed|ers?)?|intrusion|malware|data leak|leaked|extortion)\b/i;
const MARITIME_ORG = /\b(?:shipping|shipowners?|ship ?managers?|ferry|ferries|cruise|tankers?|container|terminals?|ports?|harbou?rs?|shipyards?|maritime|vessels?|classification society|maersk|hapag-lloyd|cma cgm|cosco|evergreen|dp world|psa international|lloyd's register|bureau veritas|classnk|dnv)\b/i;
export const isShoreRecheckCandidate = (text: string) => CYBER_INCIDENT.test(text) && MARITIME_ORG.test(text);

/** One-off re-check of items rejected in the last `days` days (by the AI or the keyword pre-filter) that look like a
 * cyber incident at a maritime organisation, with the current triage prompt. Items that now qualify become relevant
 * and are analysed by the normal queue; the others stay rejected and are marked as checked, so they are not sent again. */
export async function retriageRejected(sb: Sb, days = 30, max = 40) {
  const cfg = await settings(sb);
  const tag = `(${triagePromptTag()})`;
  const since = new Date(Date.now() - days * 86400e3).toISOString();
  const { data: rows } = await sb.from("feed_items").select("id,title,summary,content,status,triage_model").in("status", ["not_relevant", "prefilter_rejected"]).gte("fetched_at", since).order("fetched_at", { ascending: false }).limit(3000);
  const todo = (rows ?? []).filter((r) => !String(r.triage_model ?? "").includes(`(${TRIAGE_PROMPT_VERSION}#`) && isShoreRecheckCandidate(`${r.title}\n${r.summary ?? ""}`));
  const batchRows = todo.slice(0, max);
  const { data: comps } = await sb.from("components").select("id,name,short_name,tech_profile");
  const profiles = (comps ?? []).map((c) => ({ id: c.id, tech_profile: c.tech_profile as TechProfile }));
  let passed = 0, shore = 0, rejected = 0;
  for (let i = 0; i < batchRows.length; i += 10) {
    const batch = batchRows.slice(i, i + 10).map((r) => { const text = r.content || r.summary || ""; return { id: r.id, title: r.title, text, tech: matchTech(`${r.title}\n${text}`, profiles).map((m) => m.term) }; });
    const out = await aiTriage(batch, shipPartsList(comps ?? []));
    await bumpUsage(sb, { triage_calls: 1, triaged_items: batch.length });
    for (const b of batch) {
      const r = out.find((o) => o.id === b.id);
      const rel = Math.max(0, Math.min(1, r?.relevance ?? 0));
      const ok = !!r && rel >= cfg.threshold && r.criterion !== "none";
      const model = `${out.model ?? triageModel()} ${tag}`;
      if (ok) {
        passed++; const criterion = criterionOf(r.criterion); if (criterion === "shore") shore++;
        await sb.from("feed_items").update({ status: "relevant", relevance: rel, triage_criterion: criterion, relevance_reason: r.reason, ai_summary: b.text.trim().length >= 40 ? r.summary ?? null : null, triage_model: model, triaged_at: new Date().toISOString(), error: null }).eq("id", b.id);
      } else {
        rejected++;
        await sb.from("feed_items").update({ status: "not_relevant", relevance: rel, triage_criterion: null, relevance_reason: `Re-checked with ${TRIAGE_PROMPT_VERSION}: ${r?.reason ?? "no verdict"}`, triage_model: model, triaged_at: new Date().toISOString() }).eq("id", b.id);
      }
    }
  }
  return { candidates: todo.length, checked: batchRows.length, passed, shore, rejected, remaining: Math.max(0, todo.length - batchRows.length) };
}

/** Re-check items that passed an older triage prompt with the current one. Items that no longer qualify
 * become not_relevant (their stored analyses are kept); items that still qualify keep their status. */
export async function retriageOld(sb: Sb, max = 30) {
  const cfg = await settings(sb);
  const tag = `(${triagePromptTag()})`;
  const { data: rows } = await sb.from("feed_items").select("id,title,summary,content,status,triage_model").in("status", ["relevant", "done", "failed"]).not("triaged_at", "is", null).order("fetched_at", { ascending: false }).limit(400);
  const old = (rows ?? []).filter((r) => !isCurrentTriage(r.triage_model)).slice(0, max);
  const { data: comps } = await sb.from("components").select("id,name,short_name,tech_profile");
  const profiles = (comps ?? []).map((c) => ({ id: c.id, tech_profile: c.tech_profile as TechProfile }));
  let kept = 0, dropped = 0;
  for (let i = 0; i < old.length; i += 10) {
    const batch = old.slice(i, i + 10).map((r) => { const text = r.content || r.summary || ""; return { id: r.id, title: r.title, text, tech: matchTech(`${r.title}\n${text}`, profiles).map((m) => m.term) }; });
    const out = await aiTriage(batch, shipPartsList(comps ?? []));
    await bumpUsage(sb, { triage_calls: 1, triaged_items: batch.length });
    for (const b of batch) {
      const r = out.find((o) => o.id === b.id); if (!r) continue;
      const rel = Math.max(0, Math.min(1, r.relevance ?? 0));
      const ok = rel >= cfg.threshold && r.criterion !== "none";
      const row = old.find((x) => x.id === b.id)!;
      if (ok) kept++; else dropped++;
      await sb.from("feed_items").update({
        status: ok ? row.status : "not_relevant", relevance: rel, triage_criterion: ok ? criterionOf(r.criterion) : null,
        relevance_reason: ok ? r.reason : `Re-checked with ${TRIAGE_PROMPT_VERSION}: ${r.reason}`, triage_model: `${out.model ?? triageModel()} ${tag}`, triaged_at: new Date().toISOString(),
      }).eq("id", b.id);
    }
  }
  const remaining = (rows ?? []).filter((r) => !isCurrentTriage(r.triage_model)).length - old.length;
  return { checked: old.length, kept, dropped, remaining: Math.max(0, remaining) };
}

/** `deadline`: a scheduled run's hard limit. The model call must end ANALYSIS_TAIL_MS before it, CVE lookups
 * 10 s before it, so saving the result still fits inside the serverless function. */
export async function processItem(sb: Sb, id: string, trigger = "manual", deadline?: number) {
  const { extractReport } = await import("./extract.server");
  const { data: it } = await sb.from("feed_items").select("*, feed_sources(name)").eq("id", id).single();
  if (!it) throw new Error("Item not found");
  const started = Date.now();
  const claimTime = new Date(started).toISOString();
  const claim=await sb.from("feed_items").update({ status: "extracting", processing_started_at: claimTime, attempts: it.attempts + 1, error: null })
    .eq("id",id).eq("status",trigger==="manual" && it.status==="queued" ? "queued" : "relevant").select("id").maybeSingle();
  if (claim.error || !claim.data) return { ok:false, error:"Report is no longer available for processing." };
  // A stale worker must never overwrite a later claim or another worker's completed result.
  const saveClaim = async (patch: TablesUpdate<"feed_items">) => {
    const saved = await sb.from("feed_items").update(patch).eq("id", id).eq("status", "extracting")
      .eq("processing_started_at", claimTime).select("id").maybeSingle();
    if (saved.error || !saved.data) throw new Error(saved.error?.message ?? "Analysis claim no longer active.");
  };
  let reportId = it.report_id;
  // A stored extraction awaiting integration needs only a metadata retry, never another model call.
  let output = reportId && it.processed_at && !it.integrated_at && it.extraction_model && it.prompt_version
    ? { processed_at: it.processed_at, extraction_model: it.extraction_model, prompt_version: it.prompt_version } : null;
  try {
    if (!reportId) {
      const { data: rep, error } = await sb.from("reports").insert({ title: it.title, source: (it.feed_sources as { name: string } | null)?.name ?? "Feed", url: it.url, published_date: it.published_at?.slice(0, 10) ?? null, content: it.content || it.summary }).select("id").single();
      if (error || !rep) throw new Error(error?.message ?? "Report could not be saved.");
      reportId = rep.id;
      await saveClaim({ report_id: reportId });
    }
    if (!output) {
      const { model, promptTag } = await extractReport(reportId, deadline ? { deadline: deadline - ANALYSIS_TAIL_MS, finishBy: deadline - 10_000 } : {});
      output = { processed_at: new Date().toISOString(), extraction_model: model, prompt_version: promptTag };
    }
    await saveClaim({ ...output, status: "done", integrated_at: new Date().toISOString(), processing_ms: Date.now() - started, integrated_trigger: trigger });
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    // A chain failure says itself whether it needs a person (every model refused for billing or access).
    const flagged = (e as { aiPause?: boolean }).aiPause;
    if (flagged ?? (/AI error 40[23]/.test(msg) && !/Tried:/.test(msg))) await pause(sb, msg);
    const transient = !!(e as { transient?: boolean }).transient;
    try {
      // Keep the new report link even if its first write failed. A partial write is never success.
      await saveClaim({ report_id: reportId, ...(output ? { ...output, integrated_at: null } : {}),
        ...(transient ? { status: "relevant", attempts: it.attempts } : { status: "failed" }),
        error: msg, processing_ms: Date.now() - started });
    } catch (writeError) {
      return { ok: false, error: msg + " (recovery: " + (writeError as Error).message + ")", transient: true };
    }
    return { ok: false, error: msg, transient };
  }
  // The result is durable. A usage error must stop new work without re-queuing the saved analysis.
  try { await bumpUsage(sb, { extractions: 1 }); }
  catch (e) {
    const error = (e as Error).message;
    await pause(sb, error);
    return { ok: false, error, transient: true };
  }
  return { ok: true };
}

export async function extractionsLeftToday(sb: Sb) {
  const cfg = await settings(sb);
  const { data, error } = await sb.from("feed_ai_usage").select("extractions").eq("day", today()).maybeSingle();
  if (error) return 0;
  return Math.max(0, cfg.daily_cap - (data?.extractions ?? 0));
}

/** One bounded, single-flight ingestion cycle. */
/** Scheduled runs: the whole run ends by RUN_DEADLINE_MS (function limit 300 s); sources are fetched during the first
 * FETCH_PHASE_MS; a triage batch starts only with MIN_TRIAGE_MS left and an analysis only with MIN_ANALYSIS_MS left. */
export const RUN_DEADLINE_MS = 255_000, FETCH_PHASE_MS = 100_000, MIN_TRIAGE_MS = 75_000, MIN_ANALYSIS_MS = 100_000;
/** Time kept after an analysis's model call for CVE lookups and saving the result. */
export const ANALYSIS_TAIL_MS = 40_000;
const STALE_MS = 20 * 60e3;

/** After a run was stopped by the platform: close its record with a reason and put half-processed items back in the
 * queue (the analysis attempt already counted stays counted). Called at the start of the next run. */
export async function recoverInterrupted(sb: Sb, now = Date.now()) {
  const stale = new Date(now - STALE_MS).toISOString();
  const { data: runs } = await sb.from("feed_runs").select("id").is("finished_at", null).lt("started_at", stale);
  for (const r of runs ?? []) await sb.from("feed_runs").update({ finished_at: new Date(now).toISOString(), summary: { interrupted: true, error: "Stopped before it finished. Incomplete work is eligible for recovery." } as never }).eq("id", r.id);
  const recent = new Date(now - 10 * 60e3).toISOString();
  const { data: tri } = await sb.from("feed_items").select("id,processing_started_at").eq("status", "triaging");
  const triIds = (tri ?? []).filter((r) => !r.processing_started_at || r.processing_started_at < recent).map((r) => r.id);
  if (triIds.length) await sb.from("feed_items").update({ status: "queued" }).in("id", triIds);
  const { data: ext } = await sb.from("feed_items").select("id,processing_started_at").eq("status", "extracting");
  const extIds = (ext ?? []).filter((r) => !r.processing_started_at || r.processing_started_at < recent).map((r) => r.id);
  if (extIds.length) await sb.from("feed_items").update({ status: "relevant", error: "The previous analysis was interrupted before it finished; queued again." }).in("id", extIds);
  // Items the triage once marked failed for a missing verdict get one more try (the triage now retries itself).
  const { data: nv } = await sb.from("feed_items").select("id,error").eq("status", "failed").eq("error", NO_VERDICT);
  const nvIds = (nv ?? []).map((r) => r.id);
  if (nvIds.length) await sb.from("feed_items").update({ status: "queued", error: `${NO_VERDICT}; queued again.` }).in("id", nvIds);
  return { runs: (runs ?? []).length, triaging: triIds.length, extracting: extIds.length, noVerdict: nvIds.length };
}

export async function runIngestion(opts: { trigger: string; force: boolean; maxExtractions: number; maxSources?: number; maxTriageItems?: number; sourceId?: string; budgetMs?: number }) {
  const sb = serverDb();
  const t0 = Date.now();
  // A scheduled run must end inside the 300 s function limit, or the platform stops it before it records its
  // result and items stay half-processed. Each phase therefore starts new work only while enough time is left for
  // that work: fetching a source takes up to 45 s, a triage batch about a minute, an analysis up to 200 s (capped
  // here to the run's own deadline).
  const deadline = opts.budgetMs ? t0 + RUN_DEADLINE_MS : Infinity;
  const left = () => deadline - Date.now();
  const inBudget = () => !opts.budgetMs || (Date.now() - t0 < opts.budgetMs && left() > MIN_ANALYSIS_MS);
  const aiReady = llmConfigured();
  const { data: open, error: openError } = await sb.from("feed_runs").select("id").is("finished_at", null).gt("started_at", new Date(Date.now() - 20 * 60e3).toISOString()).limit(1);
  if (openError) throw new Error("Unable to check active ingestion runs.");
  if (open?.length) return { skipped: "Another ingestion run is in progress." };
  await recoverInterrupted(sb);
  const { data: run } = await sb.from("feed_runs").insert({ trigger: opts.trigger }).select("id").single();
  if (!run) throw new Error("Unable to record the ingestion run.");
  const queueOnly = opts.trigger === "schedule_queue";
  const summary: { error?: string; sources: SourceResult[]; triage?: Awaited<ReturnType<typeof triage>>; triageError?: string; translation?: { checked: number; translated: number; note?: string }; extracted: number; extractionErrors: string[]; paused?: string | null } = { sources: [], extracted: 0, extractionErrors: [] };
  try {
    const cfg = await settings(sb);
    if (!queueOnly) {
      const { data: srcs } = await sb.from("feed_sources").select("*").eq("enabled", true).neq("kind", "manual").order("last_fetch_at", { ascending: true, nullsFirst: true }).order("created_at");
      const { data: recent } = await sb.from("feed_items").select("id,title,source_id,also_reported_by").neq("status", "duplicate").gt("fetched_at", new Date(Date.now() - 14 * 86400e3).toISOString()).limit(2000);
      const pool = recent ?? [];
      const { demoMode, isOpenLicenceSource } = await import("./demo");
      let fetchedSources = 0;
      for (const s of (srcs ?? []) as Source[]) {
        if (opts.sourceId && s.id !== opts.sourceId) continue;
        if (opts.trigger === "manual" && s.kind === "kb") { summary.sources.push({ source: s.name, returned: 0, inserted: 0, duplicates: 0, status: "skipped", note: "use Knowledge base Sync now" }); continue; }
        if (demoMode() && !isOpenLicenceSource(s.url)) { summary.sources.push({ source: s.name, returned: 0, inserted: 0, duplicates: 0, status: "skipped", note: "demo mode: not an open-licence source" }); continue; }
        const due = !s.last_fetch_at || Date.now() - Date.parse(s.last_fetch_at) >= s.schedule_hours * 3600e3 - 5 * 60e3;
        if (!due && !(opts.force && s.kind !== "kb")) { summary.sources.push({ source: s.name, returned: 0, inserted: 0, duplicates: 0, status: "skipped", note: "not due yet" }); continue; }
        if (opts.budgetMs && Date.now() - t0 > FETCH_PHASE_MS) { summary.sources.push({ source: s.name, returned: 0, inserted: 0, duplicates: 0, status: "skipped", note: "deferred to the next run (time budget)" }); continue; }
        if (fetchedSources >= (opts.maxSources ?? Infinity)) { summary.sources.push({ source: s.name, returned: 0, inserted: 0, duplicates: 0, status: "skipped", note: "deferred to the next bounded run" }); continue; }
        fetchedSources++;
        summary.sources.push(await ingestSource(sb, s, pool));
      }
    }
    summary.paused = await pausedReason(sb);
    if (opts.maxTriageItems === 0 && opts.maxExtractions === 0) return summary;
    if (!aiReady) summary.triageError = "AI is not configured (set LLM_API_KEY).";
    else if (summary.paused) summary.triageError = `AI paused: ${summary.paused}`;
    else {
      if (!queueOnly) {
        // Preserve time for at least one extraction when a scheduled run has a backlog.
        const backlog = opts.budgetMs && opts.maxExtractions > 0
          ? await sb.from("feed_items").select("id").eq("status", "relevant").limit(1) : null;
        const reserve = backlog?.data?.length ? MIN_ANALYSIS_MS + 15_000 : 0;
        const triageEnd = deadline - Math.max(10_000, reserve);
        const startBy = Math.min(deadline - MIN_TRIAGE_MS, triageEnd - 25_000);
        try { summary.triage = await triage(sb, cfg, opts.maxTriageItems, startBy, triageEnd); }
        catch (e) { summary.triageError = (e as Error).message; }
      }
      // Retry failed analyses (max 3 attempts) so passed items never stay stuck.
      await sb.from("feed_items").update({ status: "relevant" }).eq("status", "failed").not("triaged_at", "is", null).lt("attempts", 3).gte("relevance", cfg.threshold);
      // Items that failed only because every model was rate-limited, or because their text was too long for the model
      // (texts are now capped), get a few more attempts.
      const { data: stuck } = await sb.from("feed_items").select("id,error").eq("status", "failed").not("triaged_at", "is", null).lt("attempts", 6).gte("relevance", cfg.threshold).limit(200);
      const transientIds = (stuck ?? []).filter((r) => isTransientAiFailure(r.error)).map((r) => r.id);
      if (transientIds.length) await sb.from("feed_items").update({ status: "relevant" }).in("id", transientIds);
      const remaining = await extractionsLeftToday(sb);
      let left = Math.min(opts.maxExtractions, queueOnly ? queueAllowance(new Date(t0), remaining) : remaining);
      let position = 0;
      while (left-- > 0 && inBudget() && !(await pausedReason(sb))) {
        const lane = scheduledLane(t0, position, queueOnly);
        position++;
        const pick = async (maritime: boolean) => {
          // A transient failure must not monopolise the next scheduled run.
          const retryBefore = new Date(Date.now() - 4 * 3600e3).toISOString();
          let q = sb.from("feed_items").select("id").eq("status", "relevant")
            .or(`error.is.null,processing_started_at.is.null,processing_started_at.lt.${retryBefore}`);
          if (maritime) q = q.in("triage_criterion", ["maritime", "shore"]);
          if (lane === "priority") q = q.order("relevance", { ascending: false, nullsFirst: false });
          return q.order("triaged_at", { nullsFirst: false }).order("fetched_at").order("id").limit(1);
        };
        let result = await pick(lane === "maritime");
        if (!result.error && !result.data?.length && lane === "maritime") result = await pick(false);
        if (result.error) { summary.extractionErrors.push(result.error.message); break; }
        const next = result.data;
        if (!next?.length || !inBudget()) break;
        const r = await processItem(sb, next[0]!.id, queueOnly ? "schedule" : opts.trigger, opts.budgetMs ? deadline : undefined);
        if (r.ok) summary.extracted++; else summary.extractionErrors.push(r.error ?? "failed");
        // Every model is rate-limited: stop for this run instead of sending the same item again.
        if (!r.ok && "transient" in r && r.transient) break;
      }
      // Optional display translation uses spare time after analysis.
      if (!queueOnly && (!opts.budgetMs || inBudget()) && !summary.extractionErrors.length && !(await pausedReason(sb))) {
        try { summary.translation = await translateShown(sb, 20, deadline - 10_000); } catch (e) { summary.translation = { checked: 0, translated: 0, note: (e as Error).message }; }
      }
    }
    return summary;
  } catch (e) {
    summary.error = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    throw e;
  } finally {
    await finishRun(sb, run.id, summary);
  }
}

async function finishRun(sb: Sb, id: string, summary: unknown) {
  const saved = await sb.from("feed_runs").update({ finished_at: new Date().toISOString(), summary: summary as never })
    .eq("id", id).select("id").maybeSingle();
  if (saved.error || !saved.data) {
    throw new Error("Unable to record the ingestion result.");
  }
}

/** Manually added reports also appear in feeds and search, under the "Manual reports" source. */
export async function ensureReportFeedItem(sb: Sb, reportId: string, model?: string, promptTag?: string) {
  const { extractionModelLabel, extractionPromptTag } = await import("./extract.server");
  const completed = { status: "done", error: null, processed_at: new Date().toISOString(), integrated_at: new Date().toISOString(), integrated_trigger: "manual", extraction_model: model ?? extractionModelLabel(), prompt_version: promptTag ?? await extractionPromptTag() };
  const { data: has } = await sb.from("feed_items").select("id").eq("report_id", reportId).limit(1);
  if (has?.length) {
    // A successful analysis from the report page also completes its original
    // feed item. Keep source attribution, relevance and triage history intact.
    const { error } = await sb.from("feed_items").update(completed).eq("report_id", reportId);
    if (error) throw new Error(error.message);
    return;
  }
  const { data: r } = await sb.from("reports").select("id,title,url,content,published_date,created_at").eq("id", reportId).single();
  if (!r) return;
  const { data: src } = await sb.from("feed_sources").select("id").eq("kind", "manual").limit(1);
  if (!src?.[0]) return;
  await sb.from("feed_items").insert({ source_id: src[0].id, url: r.url ?? `report:${r.id}`, url_hash: `report:${r.id}`, title: r.title, summary: r.content.slice(0, 400), content: r.content,
    published_at: r.published_date, fetched_at: r.created_at, ...completed, report_id: r.id, relevance: 1, relevance_reason: "Added manually as a report", triage_model: "manual", is_read: true });
}
