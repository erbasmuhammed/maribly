import { runStatus } from "@/lib/schedule";
import { sourceHealth } from "@/lib/retiredFeeds";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronRight, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { shortSource } from "@/lib/plain";
import { isPublisherIndex } from "@/lib/publisherIndex";
import { cn } from "@/lib/utils";
import { AiPausedNotice } from "@/components/feed/AiPausedNotice";
import { supabase } from "@/integrations/supabase/client";
import { fetchFeedSettings, fetchPause, fetchRuns, fetchQueueHealth, fetchScheduleHealth, fetchSources, fetchUsageToday, type FeedSource } from "@/lib/feedData";
import { fetchNow, refilterNews, resumeAi, retriageRejectedShore, retrySource } from "@/lib/feed.functions";
import { Badge, Mono, Section } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { TriageAudit } from "@/components/TriageAudit";
import { PrefilterAudit } from "@/components/PrefilterAudit";
import { PipelineSettings } from "@/components/PipelineSettings";


const KIND: Record<string, string> = { rss: "RSS / Atom", cisa_kev: "CISA KEV JSON", nvd: "NVD CVE API", marad: "MARAD listing", nga_msi: "NGA MSI warnings API", kb: "MITRE KB sync", arxiv: "arXiv API", openalex: "OpenAlex (peer-reviewed)", semantic_scholar: "Semantic Scholar (papers)", crossref: "Crossref (new DOIs)", csaf_dir: "CSAF advisories directory", ransomware_live: "ransomware.live claims (unverified)", ransomlook: "RansomLook claims (unverified)", otx: "AlienVault OTX pulses", ghsa: "GitHub advisories", nvd_stack: "NVD (stack keywords)" };
/** Display groups: older seed rows used several spellings for the same group. Display only; stored categories are unchanged. */
const CATEGORY_ALIASES: Record<string, string> = {
  "Government · CERT": "Government / CERT", "Government · maritime": "Maritime", "Maritime news": "Maritime",
  "Vulnerabilities · L2/L3 stack": "Vulnerabilities", "GNSS / navigation warnings": "GNSS / PNT / RF",
  "Knowledge base (incl. ATLAS)": "Knowledge base (synced on the Knowledge base page)", "Research": "Academic papers",
};
const CATEGORY_ORDER = ["Government / CERT", "Maritime", "GNSS / PNT / RF", "ICS / OT security", "General threat research", "Threat intelligence sharing", "AI / ML / autonomy", "Vulnerabilities", "Academic papers", "Ransomware claims (unverified)"];
const categoryName = (category?: string) => { const c = (category || "Other").replace(/^[A-Z]\s*[·—–-]\s*/, ""); return CATEGORY_ALIASES[c] ?? c; };
const categoryRank = (name: string) => { const i = CATEGORY_ORDER.indexOf(name); return i < 0 ? (name.startsWith("Knowledge base") ? 98 : name === "Manual" ? 99 : 90) : i; };
const input = "h-8 rounded-md border bg-card px-2 text-xs";

export function SourcesPanel() {
  const qc = useQueryClient();
  const sources = useQuery({ queryKey: ["feed_sources"], queryFn: fetchSources });
  const settings = useQuery({ queryKey: ["feed_settings"], queryFn: fetchFeedSettings });
  const usage = useQuery({ queryKey: ["feed_usage"], queryFn: fetchUsageToday });
  const runs = useQuery({ queryKey: ["feed_runs"], queryFn: fetchRuns });
  const paused = useQuery({ queryKey: ["feed_pause"], queryFn: fetchPause });
  const queue = useQuery({ queryKey: ["queue_health"], queryFn: fetchQueueHealth, refetchInterval: 5 * 60_000 });
  const sched = useQuery({ queryKey: ["schedule_health"], queryFn: fetchScheduleHealth, refetchInterval: 5 * 60_000 });
  const doFetch = useServerFn(fetchNow), doResume = useServerFn(resumeAi), doRetry = useServerFn(retrySource), doShore = useServerFn(retriageRejectedShore), doRefilter = useServerFn(refilterNews);
  const [shoreBusy, setShoreBusy] = useState(false);
  const [refilterBusy, setRefilterBusy] = useState(false);
  // One-off: the maritime + cyber filter applied to news items collected before it existed. Keyword rule only, no AI.
  const refilter = async () => {
    setRefilterBusy(true);
    const id = toast.loading("Applying the maritime + cyber filter to earlier news…");
    try {
      const r = await doRefilter();
      toast.success(`Checked ${r.checked} earlier news items · ${r.dropped} moved to not relevant · ${r.kept} kept.`, { id });
    } catch (e) { toast.error((e as Error).message, { id }); } finally { setRefilterBusy(false); qc.invalidateQueries(); }
  };
  // One-off: rejected items of the last 30 days that look like incidents at maritime organisations, re-checked with
  // the current triage rule (which added the "shore" criterion). Runs in steps of 30 items until none are left.
  const recheckShore = async () => {
    setShoreBusy(true);
    const id = toast.loading("Re-checking rejected maritime incidents…");
    let checked = 0, passed = 0, shore = 0;
    try {
      for (let i = 0; i < 15; i++) {
        const r = await doShore(); checked += r.checked; passed += r.passed; shore += r.shore;
        toast.loading(`Re-checked ${checked} · ${passed} now relevant (${shore} shore & company)`, { id });
        if (!r.checked || !r.remaining) break;
      }
      toast.success(`Re-checked ${checked} items · ${passed} now relevant (${shore} shore & company); they are analysed by the normal queue.`, { id });
    } catch (e) { toast.error((e as Error).message, { id }); } finally { setShoreBusy(false); qc.invalidateQueries(); }
  };
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const backlog = useQuery({ queryKey: ["feed_backlog"], queryFn: async () => {
    const count = async (status: string) => { const r = await supabase.from("feed_items").select("id", { count: "exact", head: true }).eq("status", status); if (r.error) throw new Error(r.error.message); return r.count ?? 0; };
    const [queued, relevant, failed] = await Promise.all([count("queued"), count("relevant"), count("failed")]);
    return { queued, relevant, failed };
  } });
  const week = useQuery({ queryKey: ["source-items-7d"], queryFn: async () => {
    const { data } = await supabase.from("feed_items").select("source_id").gte("fetched_at", new Date(Date.now() - 7 * 864e5).toISOString()).limit(10000);
    return (data ?? []).reduce<Record<string, number>>((m, r) => ((m[r.source_id] = (m[r.source_id] ?? 0) + 1), m), {});
  } });
  const [cfg, setCfg] = useState({ threshold: 0.5, daily_cap: 40 });
  useEffect(() => { if (settings.data) setCfg(settings.data); }, [settings.data]);
  const [nu, setNu] = useState({ name: "", url: "", policy: "summary", hours: 6 });

  // Switching a source on starts it fresh: an error stored from before it was switched off would otherwise count
  // as failing until the next scheduled fetch reaches it. last_fetch_at = null puts it first in that fetch.
  const save = async (id: string, p: Partial<FeedSource>) => { const patch = p.enabled === true ? { ...p, last_status: "never", last_error: null, last_fetch_at: null } : p; const { error } = await supabase.from("feed_sources").update(patch).eq("id", id); if (error) toast.error(error.message); qc.invalidateQueries({ queryKey: ["feed_sources"] }); };
  const add = async () => {
    try { new URL(nu.url); } catch { toast.error("Enter a valid feed URL"); return; }
    const { error } = await supabase.from("feed_sources").insert({ name: nu.name || new URL(nu.url).hostname, kind: "rss", url: nu.url, content_policy: nu.policy, schedule_hours: nu.hours });
    if (error) toast.error(error.message); else { toast.success("Feed added — it will be fetched on the next run"); setNu({ name: "", url: "", policy: "summary", hours: 6 }); }
    qc.invalidateQueries({ queryKey: ["feed_sources"] });
  };
  const saveCfg = async () => {
    const { error } = await supabase.from("app_meta").upsert({ key: "feed_settings", value: { threshold: Math.min(1, Math.max(0, cfg.threshold)), daily_cap: Math.max(0, Math.round(cfg.daily_cap)) } });
    if (error) toast.error(error.message); else toast.success("Settings saved");
    qc.invalidateQueries();
  };
  const run = async () => {
    setBusy(true);
    try { const r = await doFetch(); if ("skipped" in r) toast.info(r.skipped); else toast.success(`Run finished: ${r.sources.reduce((n, s) => n + s.inserted, 0)} new items`); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); qc.invalidateQueries(); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto max-w-2xl text-sm text-muted-foreground">{sched.isLoading ? "Checking automatic ingestion…" : sched.error ? "Automatic ingestion status is unavailable right now." : sched.data?.configured ? "Automatic ingestion is connected; sources are checked every 3 hours." : "Automatic ingestion is not connected."} Fetch now checks up to 3 sources and triages up to 10 items per click, continuing with the oldest checked sources. For full analysis, expand a Feed card and choose Analyse now, or choose Analyse queue from the Feed menu. Government sources store full text; news sources store only title, link, date and summary.</p>
        <Button onClick={run} disabled={busy || !!checking}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Fetch now</Button>
      </div>
      {sched.data ? <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs"><span>Last successful full run: <strong>{sched.data.last ? new Date(sched.data.last).toLocaleString() : "none yet"}</strong></span><span>Next scheduled run: <strong>{sched.data.configured ? new Date(sched.data.next).toLocaleString() : "not connected"}</strong></span></div>
        : sched.isLoading ? <div aria-busy className="flex flex-wrap gap-x-6 gap-y-1 text-xs"><span className="h-3.5 w-48 animate-pulse rounded bg-muted" /><span className="h-3.5 w-48 animate-pulse rounded bg-muted" /></div> : null}
      {queue.error && <p role="alert" className="text-sm text-destructive">{queue.error.message}</p>}
      {queue.data && <div role="status" className={cn("rounded-md border p-3 text-xs", queue.data.overdue > 0 && "border-warning/50 bg-warning/10")}>
        <strong>Full analysis · {queue.data.waiting} waiting · {queue.data.overdue} waiting over 7 days</strong>
        <p className="mt-1">Last scheduled analysis completed {queue.data.last ? new Date(queue.data.last).toLocaleString() : "—"}
        {queue.data.oldest && <> · Oldest waiting since {new Date(queue.data.oldest).toLocaleString()}</>}</p>
      </div>}
      {sched.data && <div className="rounded-md border p-3 text-xs"><div className="mb-1 font-medium">Last 5 scheduler calls</div>
        {sched.data.recent.length === 0 ? <div className="text-muted-foreground">No scheduled calls recorded yet.</div> :
        <ul className="space-y-0.5">{sched.data.recent.map((r) => <li key={r.at} className="flex gap-3"><span className="w-44 shrink-0 tabular-nums">{new Date(r.at).toLocaleString()}</span><span className={r.status === "ok" ? "text-primary" : "text-destructive"}>{r.queue ? "Queue" : "Scan"} · {r.status}</span><span className="text-muted-foreground">{r.error}</span></li>)}</ul>}
        {sched.data.missed.length > 0 && <div className="mt-1 text-muted-foreground">No call received for: {sched.data.missed.map((m) => new Date(m).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })).join(", ")}</div>}
      </div>}
      {sched.data?.stale && <div role="alert" className="rounded-md border border-warning/50 bg-warning/10 p-3 text-xs">No recent scheduled run has completed. Automatic ingestion may be stuck — use Fetch now meanwhile.</div>}
      {paused.data && <AiPausedNotice reason={paused.data} action={<Button size="sm" variant="outline" className="shrink-0 self-center" onClick={async () => { await doResume(); qc.invalidateQueries(); }}>Resume AI processing</Button>} />}

      <Section title="Sources" count={sources.data?.length ?? 0}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="p-2 font-medium">On</th><th className="p-2 font-medium">Source</th><th className="hidden p-2 font-medium md:table-cell">Category</th><th className="p-2 font-medium">Status</th><th className="hidden p-2 font-medium sm:table-cell">Last fetch</th><th className="p-2 text-right font-medium">Items 7d</th><th /></tr>
            </thead>
            <tbody>
              {[...(sources.data ?? []).reduce((m, s) => m.set(categoryName(s.category), [...(m.get(categoryName(s.category)) ?? []), s]), new Map<string, NonNullable<typeof sources.data>>())].sort(([x], [y]) => categoryRank(x) - categoryRank(y) || x.localeCompare(y)).flatMap(([cat, list]) => [
                <tr key={`cat-${cat}`} className="h-10 border-b bg-muted/30">
                  <td className="p-2"><input type="checkbox" checked={list.every((s) => s.enabled)} onChange={(e) => list.forEach((s) => s.enabled !== e.target.checked && save(s.id, { enabled: e.target.checked }))} aria-label={`Enable all ${categoryName(cat)}`} /></td>
                  <td colSpan={6} className="p-2 text-xs font-medium">{categoryName(cat)} <span className="font-normal text-muted-foreground">· {list.filter((s) => s.enabled).length}/{list.length} on · {list.filter((s) => sourceHealth(s) === "failing").length} failing{list.some((s) => sourceHealth(s) === "blocked") ? ` · ${list.filter((s) => sourceHealth(s) === "blocked").length} blocked by publisher` : ""}{list.some((s) => sourceHealth(s) === "retired") ? ` · ${list.filter((s) => sourceHealth(s) === "retired").length} retired` : ""}{list.some((s) => sourceHealth(s) === "maintenance") ? ` · ${list.filter((s) => sourceHealth(s) === "maintenance").length} in publisher maintenance` : ""} · {list.reduce((n, s) => n + (s.item_count ?? 0), 0)} items</span></td>
                </tr>,
                ...list.map((s: FeedSource) => (
                [<tr key={s.id} className="group/row h-11 border-b ease-ui hover:bg-muted/30">
                  <td className="p-2"><input type="checkbox" checked={s.enabled} onChange={(e) => save(s.id, { enabled: e.target.checked })} aria-label={`Enable ${s.name}`} /></td>
                  <td className="p-2"><button className="flex items-center gap-1 text-left font-medium" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}><ChevronRight className={cn("h-3.5 w-3.5 text-muted-foreground ease-ui", open === s.id && "rotate-90")} />{shortSource(s.name)}</button></td>
                  <td className="hidden p-2 text-muted-foreground md:table-cell">{categoryName(s.category)}</td>
                  <td className="p-2"><span className="inline-flex items-center gap-1.5 sm:whitespace-nowrap"><span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", { off: "bg-muted-foreground/40", ok: "bg-success", failing: "bg-warning", blocked: "bg-muted-foreground", retired: "bg-muted-foreground/60", limited: "bg-primary/60", retrying: "bg-primary/60", maintenance: "bg-primary/60", unavailable: "bg-primary/60", unchecked: "bg-muted-foreground" }[sourceHealth(s)])} />{{ off: "off", ok: "ok", failing: "failing", blocked: "blocked by publisher", retired: "retired (no feed)", limited: "rate limited, retrying", retrying: "temporary problem, retrying", maintenance: "publisher maintenance", unavailable: "publisher not answering", unchecked: "not checked yet" }[sourceHealth(s)]}</span></td>
                  <td className="hidden whitespace-nowrap p-2 tabular-nums text-muted-foreground sm:table-cell">{s.last_fetch_at ? new Date(s.last_fetch_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" }) : "never"}</td>
                  <td className="p-2 text-right tabular-nums">{week.data?.[s.id] ?? 0}</td>
                  <td className="p-2">{!s.is_seed && <AlertDialog>
                     <AlertDialogTrigger asChild><Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground/60 opacity-0 hover:text-destructive focus-visible:opacity-100 group-hover/row:opacity-100 max-md:opacity-100" aria-label={`Remove ${shortSource(s.name)}`}><Trash2 className="h-3.5 w-3.5" /></Button></AlertDialogTrigger>
                     <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Disable this source instead?</AlertDialogTitle><AlertDialogDescription>Disabling “{shortSource(s.name)}” stops fetching and keeps its settings and items. Deleting permanently removes the source and may remove its feed items.</AlertDialogDescription></AlertDialogHeader>
                       <AlertDialogFooter className="flex-wrap"><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction className="border bg-background text-destructive hover:bg-muted" onClick={async () => { const { error } = await supabase.from("feed_sources").delete().eq("id", s.id); if (error) toast.error(error.message); else { toast.success("Source deleted"); qc.invalidateQueries(); } }}>Delete permanently</AlertDialogAction><AlertDialogAction onClick={() => save(s.id, { enabled: false })}>Disable source</AlertDialogAction></AlertDialogFooter>
                     </AlertDialogContent>
                   </AlertDialog>}</td>
                </tr>,
                open === s.id && <tr key={`${s.id}-d`} className="border-b bg-muted/20"><td /><td colSpan={6} className="space-y-2 p-3">
                  <div className="text-muted-foreground">{s.name}</div>
                  <label className="flex items-center gap-2">URL <input className={`${input} w-full max-w-xl font-mono`} defaultValue={s.url} onBlur={(e) => e.target.value !== s.url && save(s.id, { url: e.target.value })} /></label>
                  {s.fallback_url && <div className="text-muted-foreground">Fallback: CSAF repository</div>}
                  <div className="flex flex-wrap items-center gap-4"><span>Type: {isPublisherIndex(s.url) ? "Publisher index (title/link only; dates unknown)" : KIND[s.kind] ?? s.kind}</span><span>Content: {isPublisherIndex(s.url) ? "title only — limited evidence" : s.content_policy === "full" ? "full text" : "summary only"}</span>
                    <label className="flex items-center gap-1">Every <input type="number" min={1} className={`${input} w-14`} defaultValue={s.schedule_hours} onBlur={(e) => Number(e.target.value) !== s.schedule_hours && save(s.id, { schedule_hours: Math.max(1, Number(e.target.value)) })} /> h</label>
                    <span className="tabular-nums">Last fetch returned {s.last_item_count ?? 0} · {s.item_count ?? 0} items total</span></div>
                  {s.last_error && <div className="text-muted-foreground">Last fetch note: {s.last_error}</div>}
                  {s.enabled && s.kind !== "manual" && s.kind !== "kb" && <Button size="sm" variant="outline" disabled={busy || !!checking} onClick={async () => {
                    setChecking(s.id);
                    try {
                      const result = await doRetry({ data: { sourceId: s.id } });
                      if ("skipped" in result) toast.info(result.skipped);
                      else {
                        const checked = result.sources[0];
                        if (!checked) toast.info("Source was disabled or unavailable.");
                        else if (checked.error) toast.error(checked.error);
                        else toast.success(`${checked.source}: ${checked.returned} returned, ${checked.inserted} new items. No AI used.`);
                      }
                    } catch (e) { toast.error((e as Error).message); }
                    finally { setChecking(null); qc.invalidateQueries(); }
                  }}>{checking === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}Check this source (no AI)</Button>}
                  {sourceHealth(s) === "maintenance" && <p className="text-muted-foreground">The publisher's service is down for maintenance and says so. The source is tried again on every run and starts collecting again when the publisher is back; it is not counted as failing.</p>}
                  {sourceHealth(s) === "unavailable" && <p className="text-muted-foreground">The publisher's own servers are not answering (a server error or a dropped connection). Nothing needs changing here: the source is tried again on every run and collects again when the publisher is back; it is not counted as failing.</p>}
                  {sourceHealth(s) === "retrying" && <p className="text-muted-foreground">A temporary problem (for example a timeout or a server error). The source is tried again on the next runs and counts as failing only if the problem lasts more than 48 hours.</p>}
                  {(s.last_status === "blocked" || s.last_status === "error") && sourceHealth(s) !== "maintenance" && sourceHealth(s) !== "unavailable" && <p className="text-muted-foreground">If the publisher blocks automatic access, open the original source and add its public title, URL and a short summary using Add report. Full copyrighted articles should not be copied. A failing source stays listed until a fetch succeeds.</p>}
                </td></tr>]
              )).flat()])}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-end gap-2 border-t p-3 text-xs">
          <span className="font-semibold">Add RSS feed</span>
          <input className={`${input} w-40`} placeholder="Name" value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} />
          <input className={`${input} w-80`} placeholder="https://example.com/feed.xml" value={nu.url} onChange={(e) => setNu({ ...nu, url: e.target.value })} />
          <select className={input} value={nu.policy} onChange={(e) => setNu({ ...nu, policy: e.target.value })}><option value="summary">Copyrighted — summary only</option><option value="full">Public domain — full text</option></select>
          <label className="flex items-center gap-1">every <input type="number" min={1} className={`${input} w-14`} value={nu.hours} onChange={(e) => setNu({ ...nu, hours: Number(e.target.value) })} /> h</label>
          <Button size="sm" onClick={add}><Plus className="h-3.5 w-3.5" />Add</Button>
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Processing settings">
          <div className="space-y-3 p-4 text-xs">
            <label className="flex items-center gap-2">Relevance threshold <input type="number" min={0} max={1} step={0.05} className={`${input} w-20`} value={cfg.threshold} onChange={(e) => setCfg({ ...cfg, threshold: Number(e.target.value) })} /></label>
            <label className="flex items-center gap-2">Daily AI analysis cap <input type="number" min={0} className={`${input} w-20`} value={cfg.daily_cap} onChange={(e) => setCfg({ ...cfg, daily_cap: Number(e.target.value) })} /> items/day</label>
            <Button size="sm" onClick={saveCfg}>Save settings</Button>
            <div className="rounded-md border p-3 text-muted-foreground">
              Today: <Mono>{usage.data?.extractions ?? 0}</Mono> / <Mono>{settings.data?.daily_cap ?? 40}</Mono> full analyses · <Mono>{usage.data?.triaged_items ?? 0}</Mono> items AI-triaged in <Mono>{usage.data?.triage_calls ?? 0}</Mono> batched calls.
              {backlog.data && <><br />Waiting: <Mono>{backlog.data.queued}</Mono> items not yet triaged · <Mono>{backlog.data.relevant}</Mono> relevant items not yet analysed · <Mono>{backlog.data.failed}</Mono> failed analyses.</>}
              <br />The cap limits full analyses. News sources first pass a maritime + cyber keyword filter: general security news must name a maritime subject and a cyber subject, maritime news a cyber subject, government advisories a maritime subject or a technology ships run on (ICS/OT, embedded, navigation, AI/autonomy). ICS, AI, research and vulnerability sources go straight to AI triage. Untriaged items are neither relevant nor rejected — count them as unassessed when measuring recall.
            </div>
            <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
              <span className="min-w-0 flex-1 text-muted-foreground">Re-check items rejected in the last 30 days that look like a cyber incident at a maritime organisation (shipping company, port, terminal, shipyard) with the current rule, which accepts those as "Shore &amp; company". Only such items are sent to the AI; each is checked once.</span>
              <Button size="sm" variant="outline" onClick={recheckShore} disabled={shoreBusy}>{shoreBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}Re-check rejected</Button>
            </div>
            <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
              <span className="min-w-0 flex-1 text-muted-foreground">Apply the maritime + cyber filter to news collected before it existed. Items that fail move to "not relevant" with the reason; nothing is deleted and their analyses are kept. No AI calls.</span>
              <Button size="sm" variant="outline" onClick={refilter} disabled={refilterBusy}>{refilterBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}Filter earlier news</Button>
            </div>
          </div>
        </Section>
        <Section title="Recent runs" count={runs.data?.length ?? 0}>
          <ul className="divide-y text-xs">
            {(runs.data ?? []).map((r) => {
              const status = runStatus(r);
              const s = (r.summary ?? {}) as { extractionErrors?: string[]; sources?: { inserted: number; status: string }[]; triage?: { passed: number; ai: number; gated: number }; extracted?: number; triageError?: string; error?: string };
              const unfinished = !r.finished_at && Date.now() - Date.parse(r.started_at) > 20 * 60_000;
              return (
                <li key={r.id} className="p-3">
                  <div className="flex gap-2"><Badge>{r.trigger.toUpperCase()}</Badge><span>{new Date(r.started_at).toLocaleString()}</span><Badge tone={status === "ok" || status === "running" ? "info" : "mismatch"}>{status}</Badge></div>
                  <div className="mt-1 text-muted-foreground">
                    {unfinished ? "Run did not record completion; totals are unavailable. The next run closes it and puts half-processed items back in the queue." : s.error && !s.sources ? null : <>{s.sources?.reduce((n, x) => n + x.inserted, 0) ?? 0} new · {s.sources?.filter((x) => x.status === "error").length ?? 0} source errors · triage {s.triage ? `${s.triage.ai} by AI, ${s.triage.gated} keyword-filtered, ${s.triage.passed} passed` : "—"} · {s.extracted ?? 0} analysed</>}
                    {!!s.extractionErrors?.length && <div className="text-destructive">{s.extractionErrors.length} analysis errors</div>}
                    {s.triageError && <div className="text-destructive">{s.triageError}</div>}
                    {s.error && <div className="text-destructive">{s.error}</div>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      </div>
    </div>
  );
}
