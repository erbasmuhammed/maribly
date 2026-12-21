import { serverDb } from "./db.server";
import { CVE_RE } from "./analysis";

export type CveStatus = "VALID" | "NOT_FOUND" | "BAD_FORMAT" | "UNCHECKED";
export type CveCheck = { status: CveStatus; description?: string | null; published?: string | null };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type NvdJson = { totalResults?: number; vulnerabilities?: { cve: { id?: string; published?: string; descriptions?: { lang: string; value: string }[] } }[] } | null;
/** Pure reading of one NVD CVE API 2.0 answer. Only an answer that actually lists the CVE is VALID; only an answer
 * that positively says there is no such record is NOT_FOUND; rate limits, errors and unreadable bodies are UNCHECKED. */
export function interpretNvdResponse(httpStatus: number, json: NvdJson): CveCheck {
  if (httpStatus === 404) return { status: "NOT_FOUND" };
  if (httpStatus < 200 || httpStatus >= 300 || !json || typeof json.totalResults !== "number") return { status: "UNCHECKED" };
  const v = json.vulnerabilities?.[0]?.cve;
  if (json.totalResults > 0 && v) return { status: "VALID", description: v.descriptions?.find((d) => d.lang === "en")?.value?.slice(0, 500) ?? null, published: v.published ?? null };
  return json.totalResults === 0 ? { status: "NOT_FOUND" } : { status: "UNCHECKED" };
}

/** NVD often needs many seconds per answer; one lookup never waits longer than this. */
const NVD_TIMEOUT_MS = 15_000;
/** Checks CVEs against NVD CVE API 2.0 (no key: ~5 req / 30s), with a DB cache. Lookups that would end after `until`
 * (a scheduled run's time limit) are not started: those CVEs stay UNCHECKED, like a network failure. */
export async function checkCves(ids: string[], until = Infinity): Promise<Map<string, CveCheck>> {
  const sb = serverDb();
  const out = new Map<string, CveCheck>();
  const wanted = [...new Set(ids.map((i) => i.trim().toUpperCase()))];
  const valid = wanted.filter((id) => { if (!CVE_RE.test(id)) { out.set(id, { status: "BAD_FORMAT" }); return false; } return true; });
  if (valid.length) {
    const { data } = await sb.from("cve_cache").select("*").in("cve_id", valid);
    for (const c of data ?? []) if (c.status !== "UNCHECKED") out.set(c.cve_id, { status: c.status as CveStatus, description: c.description, published: c.published });
  }
  let calls = 0;
  for (const id of valid) {
    if (out.has(id)) continue;
    if (Date.now() + (calls > 0 ? 6500 : 0) + NVD_TIMEOUT_MS > until) { out.set(id, { status: "UNCHECKED" }); continue; }
    if (calls > 0) await sleep(6500);
    calls++;
    let check: CveCheck = { status: "UNCHECKED" };
    try {
      const res = await fetch(`https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=${encodeURIComponent(id)}`, { headers: { "User-Agent": "maritime-cti-mapper" }, signal: AbortSignal.timeout(NVD_TIMEOUT_MS) });
      check = interpretNvdResponse(res.status, res.ok ? await res.json().catch(() => null) : null);
    } catch { /* network failure: leave UNCHECKED */ }
    out.set(id, check);
    if (check.status !== "UNCHECKED") {
      await sb.from("cve_cache").upsert({ cve_id: id, status: check.status, description: check.description ?? null, published: check.published ?? null, checked_at: new Date().toISOString() });
    }
  }
  return out;
}
