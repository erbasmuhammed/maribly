import { canExport } from "@/lib/accessMode";
import { versionedTitle } from "@/lib/paperExamples";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDeferredValue, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, FileText, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { deleteReport, fetchComponents, fetchExtractions, fetchReports, fetchReportsLite, fetchReviews, latestByReport, pendingReviews } from "@/lib/data";
import { Badge, EmptyState, Mono, Skeleton } from "@/components/Flag";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

const PAGE_SIZE = 30;
type SortKey = "title" | "date" | "ttps" | "cves" | "direct" | "pending";
const selectCls = "h-9 rounded-md border bg-card px-2.5 text-xs ease-ui hover:border-ring/50";

export function ReportsTable() {
  const qc = useQueryClient();
  const t = useT();
  const top = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const reports = useQuery({ queryKey: ["reports"], queryFn: fetchReportsLite });
  const ex = useQuery({ queryKey: ["extractions"], queryFn: fetchExtractions });
  const rv = useQuery({ queryKey: ["reviews"], queryFn: fetchReviews });
  const comps = useQuery({ queryKey: ["components"], queryFn: fetchComponents });
  const [q, setQ] = useState(""); const [comp, setComp] = useState(""); const [fw, setFw] = useState(""); const [status, setStatus] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "date", dir: -1 });

  // Keep the shared metadata cache on the normal read path. Full-text search spans every report.
  const search = useDeferredValue(q.trim().toLowerCase());
  const full = useQuery({ queryKey: ["reports", "full"], queryFn: fetchReports, enabled: !!search });
  const source = search ? full : reports;
  const loading = source.isLoading || ex.isLoading || rv.isLoading;
  const error = source.error ?? ex.error ?? rv.error;
  const indexed = useMemo(() => {
    const latest = latestByReport(ex.data ?? []);
    return (source.data ?? []).map((r) => {
      const e = latest.get(r.id); const v = e?.validated;
      const rev = e ? pendingReviews(e, rv.data ?? []) : { total: 0, pending: 0 };
      const reviewStatus = !e ? "not_analysed" : rev.pending === 0 ? "reviewed" : rev.pending === rev.total ? "unreviewed" : "partial";
      const invalid = v ? v.ttps.filter((t) => t.status && t.status !== "VALID").length + v.cves.filter((c) => c.status && c.status !== "VALID").length : 0;
      return { r, e, v, rev, reviewStatus, invalid, date: r.published_date ?? "" };
    });
  }, [source.data, ex.data, rv.data]);

  const rows = useMemo(() => {
    return indexed.filter((x) => {
      if (search && !`${x.r.title} ${x.r.source} ${x.r.content}`.toLowerCase().includes(search)) return false;
      if (comp && !(x.v?.direct_components.some((d) => d.component_id === comp) || x.e?.propagation.some((p) => p.component_id === comp))) return false;
      if (fw && !x.v?.ttps.some((t) => t.framework === fw)) return false;
      if (status && x.reviewStatus !== status) return false;
      return true;
    }).sort((a, b) => {
      const val = (x: typeof a): string | number => ({ title: x.r.title.toLowerCase(), date: x.date, ttps: x.v?.ttps.length ?? -1, cves: x.v?.cves.length ?? -1, direct: x.v?.direct_components.length ?? -1, pending: x.rev.pending })[sort.key];
      const A = val(a), B = val(b); return (A < B ? -1 : A > B ? 1 : 0) * sort.dir;
    });
  }, [indexed, search, comp, fw, status, sort]);

  const pages = Math.ceil(rows.length / PAGE_SIZE);
  const page = Math.max(0, Math.min(offset, pages - 1));
  const first = page * PAGE_SIZE;
  const move = (next: number) => {
    setOffset(next);
    top.current?.scrollIntoView({ block: "nearest" });
  };
  const pager = pages > 1 && !loading && !error && (
    <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
      <span className="mr-auto tabular-nums text-muted-foreground" aria-live="polite">
        {t("{start}–{end} of {total} reports", { start: first + 1, end: Math.min(first + PAGE_SIZE, rows.length), total: rows.length })}
      </span>
      <Button size="sm" variant="outline" disabled={!page} onClick={() => move(page - 1)}>{t("Previous page")}</Button>
      <select className={selectCls} value={page} aria-label={t("Report page")} onChange={e => move(Number(e.target.value))}>
        {Array.from({ length: pages }, (_, i) => <option key={i} value={i}>{i + 1} / {pages}</option>)}
      </select>
      <Button size="sm" variant="outline" disabled={page === pages - 1} onClick={() => move(page + 1)}>{t("Next page")}</Button>
    </div>
  );

  const Th = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <th className={cn("px-4 py-2.5 font-medium", className)}>
      <button className="inline-flex items-center gap-1 ease-ui hover:text-foreground" onClick={() => { setOffset(0); setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : -1 })); }}>
        {children}{sort.key === k && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
      </button>
    </th>
  );

  async function remove(id: string) {
    try { await deleteReport(id); toast.success("Report deleted"); qc.invalidateQueries(); } catch (e) { toast.error(e instanceof Error ? e.message : "Delete failed"); }
  }

  const statusChip = (s: string, pending: number) =>
    s === "reviewed" ? <Badge tone="valid">reviewed</Badge> : s === "partial" ? <Badge tone="mismatch">{pending} pending</Badge> : s === "unreviewed" ? <Badge tone="info">{pending} to review</Badge> : <Badge>not analysed</Badge>;

  return (
    <div className="page-wide space-y-4">
      <div ref={top} className="flex scroll-mt-24 flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => { setOffset(0); setQ(e.target.value); }} placeholder="Search title, source or text…" className="h-9 bg-card pl-9" />
        </div>
        <select className={selectCls} value={comp} onChange={(e) => { setOffset(0); setComp(e.target.value); }} aria-label="Filter by component">
          <option value="">All components</option>{(comps.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className={selectCls} value={fw} onChange={(e) => { setOffset(0); setFw(e.target.value); }} aria-label="Filter by framework">
          <option value="">All frameworks</option><option>ATT&CK Enterprise</option><option>ATT&CK ICS</option><option>ATLAS</option>
        </select>
        <select className={selectCls} value={status} onChange={(e) => { setOffset(0); setStatus(e.target.value); }} aria-label="Filter by review status">
          <option value="">Any review status</option><option value="unreviewed">Unreviewed</option><option value="partial">Partially reviewed</option><option value="reviewed">Reviewed</option><option value="not_analysed">Not analysed</option>
        </select>
        {canExport() && <Button asChild size="sm" className="h-9"><Link to="/reports/new"><Plus className="h-4 w-4" />New report</Link></Button>}
      </div>

      {pager}
      {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
      <div className="card-surface overflow-x-auto" aria-busy={loading}>
        <table className="w-full text-[13px]">
          <thead className="border-b bg-muted/50 text-left text-[11.5px] text-muted-foreground">
            <tr><Th k="title">Report</Th><Th k="date">Date</Th><Th k="ttps" className="text-right">Techniques</Th><Th k="cves" className="text-right">CVEs</Th><Th k="direct" className="text-right">Impact</Th><th className="px-4 py-2.5 font-medium">Validation</th><Th k="pending">Review</Th><th className="w-10" /></tr>
          </thead>
          <tbody className="divide-y">
            {loading && [0, 1, 2].map((i) => <tr key={i}><td colSpan={8} className="px-4 py-3"><Skeleton className="h-6" /></td></tr>)}
            {!loading && !error && rows.slice(first, first + PAGE_SIZE).map(({ r, e, v, rev, reviewStatus, invalid, date }) => (
              <tr key={r.id} className="group ease-ui hover:bg-muted/40">
                <td className="max-w-md px-4 py-3">
                  <Link to="/reports/$id" params={{ id: r.id }} className="block truncate font-medium text-foreground ease-ui hover:text-primary">{versionedTitle(r.title,r.url)}</Link>
                  <div className="truncate text-[11px] text-muted-foreground">{r.source || "—"}</div>
                </td>
                <td className="px-4 py-3"><Mono className="text-muted-foreground">{date && Number.isFinite(Date.parse(date)) ? new Date(date).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}) : "—"}</Mono></td>
                <td className="px-4 py-3 text-right"><Mono>{v ? v.ttps.length : "—"}</Mono></td>
                <td className="px-4 py-3 text-right"><Mono>{v ? v.cves.length : "—"}</Mono></td>
                <td className="px-4 py-3 text-right">
                  {v ? <span className="inline-flex gap-1"><Badge tone="direct">{v.direct_components.length}</Badge><Badge tone="downstream">{e!.propagation.length}</Badge></span> : <Mono className="text-muted-foreground">—</Mono>}
                </td>
                <td className="px-4 py-3">{v ? (invalid ? <Badge tone="mismatch">{invalid} flagged</Badge> : <Badge tone="valid">all valid</Badge>) : null}</td>
                <td className="px-4 py-3">{statusChip(reviewStatus, rev.pending)}</td>
                <td className="px-2 py-3 opacity-60 group-hover:opacity-100">{canExport() && <ConfirmDelete compact title={r.title} onConfirm={() => remove(r.id)} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !error && rows.length === 0 && (
          <EmptyState icon={<FileText className="h-5 w-5" />} title={(source.data ?? []).length ? "No reports match these filters" : "No reports yet"}>
            {(source.data ?? []).length ? "Try clearing a filter." : !canExport() ? "Browse available news in the stream." : <Button asChild size="sm" className="mt-2"><Link to="/reports/new">Add a report</Link></Button>}
          </EmptyState>
        )}
      </div>
      {pager}
    </div>
  );
}
