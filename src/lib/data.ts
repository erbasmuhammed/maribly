import { previousVersions, versionWriter } from "./readerVersions";
import { memberIndex, canExport } from "@/lib/accessMode";
import { supabase } from "@/integrations/supabase/client";
import type { Component, CrosswalkRow, EquivRow, KnownThreatRow, PropagationPath, Validated } from "./analysis";

export type Report = { id: string; source: string; title: string; url: string | null; published_date: string | null; content: string; created_at: string };
export type ExtractionRow = { id: string; report_id: string; model: string; created_at: string; updated_at?: string; app_version?: string | null; validated: Validated; propagation: PropagationPath[] };
export type Review = { id: string; extraction_id: string; report_id: string; mapping_type: string; mapping_key: string; decision: string; corrected_component_id: string | null; notes: string | null };
export type KbSync = { framework: string; kb_version: string; technique_count: number; source_url: string; synced_at: string };

const must = <T,>(r: { data: T | null; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data as T; };

export const fetchComponents = async () => memberIndex()?.components ?? must(await supabase.from("components").select("id,name,short_name,layer,description,keywords,upstream,downstream,category,component_class,risk_summary,baseline_mitigations,baseline_risk_record_count,baseline_risk_ids,sort_order,created_at").order("sort_order").order("id")) as unknown as Component[];
export type EdgeRow = { from_id: string; to_id: string; relation: string; notes: string };
export const fetchEdges = async () => memberIndex()?.edges ?? must(await supabase.from("arch_edges").select("*")) as EdgeRow[];
export const fetchKnownThreats = async () => memberIndex()?.known ?? readerRows<KnownThreatRow>(
  (a, z) => supabase.from("baseline_threats").select("*").order("id").range(a, z), true);
export const fetchCrosswalk = async () => memberIndex()?.crosswalk ?? allRows<CrosswalkRow>(
  (a, z) => supabase.from("kb_crosswalk").select("*").order("framework").order("old_id").order("new_id").order("relation").range(a, z), Infinity);

/** The same ordered pages supply the compact resolver index and the full KB view. */
export function kbPages<T>(columns: string) {
  return readerRows<T>((a, z) => supabase.from("kb_techniques").select(columns)
    .order("framework").order("technique_id").range(a, z), true);
}
export async function fetchKbIds() {
  const rows = memberIndex()?.kb ?? await kbPages<{ framework: string; technique_id: string }>("framework,technique_id");
  return new Set(rows.map(k => k.framework + "|" + k.technique_id));
}
/** Every row of a query, 1000 at a time: the API returns at most 1000 rows per request, so a plain select silently
 * stops there once a table grows past it. `page` must order by a unique key so pages do not overlap. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, max = 100_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const r = await page(from, from + 999);
    if (r.error) throw new Error(r.error.message);
    out.push(...((r.data ?? []) as T[]));
    if ((r.data ?? []).length < 1000) break;
  }
  return out;
}
/** Multi-page reader datasets: overlap the first two requests. Never cap a growing archive at 2,000. */
export async function readerRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, unbounded = false): Promise<T[]> {
  // Start the speculative range immediately but don't gate a short archive on its result.
  const head = Promise.resolve(page(0, 999));
  const tail = Promise.resolve(page(1000, 1999)).then(
    result => ({result}), (failure: unknown) => ({failure}),
  );
  const first = await head;
  if (first.error) throw new Error(first.error.message);
  const rows = (first.data ?? []) as T[];
  if (rows.length < 1000) return rows;
  const response = await tail;
  if ("failure" in response) throw response.failure;
  const second = response.result;
  if (second.error) throw new Error(second.error.message);
  const rest = (second.data ?? []) as T[];
  if (rest.length < 1000) return rows.concat(rest);
  const out=rows.concat(rest);
  // Overlap two archive ranges at a time. Never append a speculative range after the end.
  for(let offset=2000;unbounded || offset<100_000;offset+=2000){
    const pair=await Promise.all([page(offset,offset+999),page(offset+1000,offset+1999)]);
    for(const result of pair){
      if(result.error)throw new Error(result.error.message);
      const slice=(result.data??[]) as T[];
      out.push(...slice);
      if(slice.length<1000)return out;
    }
  }
  return out;
}

/** Like allRows, for a list with a known cap: every 1000-row page is requested at once instead of one after another,
 * so a capped list costs one round trip rather than one per page. Pages after the first short one are dropped. */
export async function cappedRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, max: number): Promise<T[]> {
  const pages = await Promise.all(Array.from({ length: Math.ceil(max / 1000) }, (_, i) => page(i * 1000, Math.min(max, (i + 1) * 1000) - 1)));
  const out: T[] = [];
  for (const r of pages) {
    if (r.error) throw new Error(r.error.message);
    out.push(...((r.data ?? []) as T[]));
    if ((r.data ?? []).length < 1000) break;
  }
  return out;
}
export const fetchReports = async () => memberIndex()?.reports ?? allRows<Report>((a, z) => supabase.from("reports").select("*").order("created_at", { ascending: false }).order("id").range(a, z));
/** Reports without their stored article text (the largest column), shared under the ["reports"] query key by the
 * reader, overview, gaps and ship pages. Navigational-warning reports keep their text because isNavWarningSignal
 * reads it; only full-text table search and exports use the full fetchReports. */
export const fetchReportsLite = async (): Promise<Report[]> => {
  const idx=memberIndex(); if(idx)return idx.reports;
  const [rows, nav] = await Promise.all([
    readerRows<Omit<Report, "content">>((a, z) => supabase.from("reports").select("id,source,title,url,published_date,created_at,is_synthetic,date_flag").order("created_at", { ascending: false }).order("id").range(a, z)),
    supabase.from("reports").select("id,content").or("source.ilike.%NGA%,source.ilike.%navigational warning%,title.ilike.%NGA%,title.ilike.%navigational warning%,title.ilike.%NAVAREA%,title.ilike.%HYDROPAC%,title.ilike.%HYDROLANT%"),
  ]);
  const text = new Map((must(nav) as { id: string; content: string }[]).map((r) => [r.id, r.content]));
  return rows.map((r) => ({ ...r, content: text.get(r.id) ?? "" }));
};
/** Extractions without the raw model output (only exports need it; see fetchExtractionsFull). */
// All stored versions, newest first; latestByReport() picks the current version of each report.
const fullVersions = () => readerRows<ExtractionRow>((a, z) => supabase.from("extractions").select("id,report_id,model,created_at,updated_at,validated,propagation,app_version").order("created_at", { ascending: false }).order("id").range(a, z));
// Only the owner reader can reuse versions. The server index is authoritative
// even after a reload. Never show a snapshot if that index cannot be read.
export const fetchExtractions = () => refreshExtractions(undefined);
export async function refreshExtractions(previous: ExtractionRow[]|undefined): Promise<ExtractionRow[]> {
  const idx = memberIndex();
  if (idx) return idx.extractions;
  const write = canExport() && !previous ? versionWriter() : undefined;
  const warm = previous ?? (write ? await previousVersions() : undefined);
  const rows = warm?.length ? await reconcileVersions(warm) : await fullVersions();
  if (canExport()) write?.(rows);
  return rows;
}

async function reconcileVersions(previous: ExtractionRow[]) {
  const index=await readerRows<Pick<ExtractionRow,"id"|"updated_at">>((a,z)=>supabase.from("extractions")
    .select("id,updated_at").order("created_at",{ascending:false}).order("id").range(a,z));
  const cached=new Map(previous.map(e=>[e.id,e]));
  const changed=index.filter(r=>!r.updated_at||cached.get(r.id)?.updated_at!==r.updated_at);
  if(changed.length>80||new Set(index.map(r=>r.id)).size!==index.length)return fullVersions();
  const pages=Array.from({length:Math.ceil(changed.length/20)},(_,n)=>changed.slice(20*n,20*(n+1)).map(r=>r.id));
  const results=await Promise.all(pages.map(ids=>supabase.from("extractions").select("id,report_id,model,created_at,updated_at,validated,propagation,app_version").in("id",ids)));
  const fresh=new Map<string,ExtractionRow>();
  for(const result of results){
    if(result.error)throw new Error(result.error.message);
    for(const entry of result.data as unknown as ExtractionRow[])fresh.set(entry.id,entry);
  }
  if(changed.some(r=>!fresh.has(r.id)))return fullVersions();
  return index.map(r=>fresh.get(r.id)??cached.get(r.id)!);
}
export const fetchExtractionsFull = () => allRows<ExtractionRow>((a, z) => supabase.from("extractions").select("*").order("created_at", { ascending: false }).order("id").range(a, z));
export const fetchReviews = async () => memberIndex() ? [] : allRows<Review>((a, z) => supabase.from("expert_reviews").select("*").order("id").range(a, z));
export const fetchKbSync = async () => memberIndex()?.sync ?? must(await supabase.from("kb_sync").select("*").order("framework")) as KbSync[];
export const fetchMeta = async (key: string) => {
  if(memberIndex())return null;
  const r = await supabase.from("app_meta").select("value").eq("key", key).maybeSingle();
  if (r.error) throw new Error(r.error.message);
  return (r.data?.value ?? null) as Record<string, unknown> | null;
};

/** Latest extraction per report. */
export { latestByReport } from "./extractionRows";

/** Count of mappings with no expert decision yet. */
export function pendingReviews(e: ExtractionRow, reviews: Review[]) {
  const done = new Set(reviews.filter((r) => r.extraction_id === e.id).map((r) => `${r.mapping_type}|${r.mapping_key}`));
  const keys = [
    ...e.validated.direct_components.map((d) => `direct_component|${d.component_id}`),
    ...e.propagation.map((p) => `downstream_component|${p.component_id}`),
    ...e.validated.ttps.map((t) => `ttp|${t.framework}|${t.id}`),
    ...e.validated.cves.map((c) => `cve|${c.id}`),
  ];
  return { total: keys.length, pending: keys.filter((k) => !done.has(k)).length };
}

export async function deleteReport(id: string) {
  const { error } = await supabase.from("reports").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export const fetchEquivalence = async () => memberIndex()?.equivalent ?? must(await supabase.from("technique_equivalence").select("*").order("enterprise_id")) as EquivRow[];
