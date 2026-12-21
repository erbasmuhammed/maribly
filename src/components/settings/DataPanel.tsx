import { useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileJson, FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";
import { fetchComponents, fetchEdges, fetchKnownThreats, fetchMeta } from "@/lib/data";
import { baselineFingerprint, researchBaseline } from "@/lib/provenance";
import { ARCH_TEMPLATE, importArchitecture, importKnownThreats, parseArchitecture, parseKnownThreats, type ArchitectureJson, type ArchLayer } from "@/lib/architecture";
import { download } from "@/lib/download";
import { Button } from "@/components/ui/button";
import { Mono, Section } from "@/components/Flag";

/** Settings → Data: ship architecture and baseline threat model import/export. */
export function DataPanel() {
  const qc = useQueryClient();
  const comps = useQuery({ queryKey: ["components"], queryFn: fetchComponents });
  const edgeQ = useQuery({ queryKey: ["edges"], queryFn: fetchEdges });
  const imported = useQuery({ queryKey: ["meta", "architecture_import"], queryFn: () => fetchMeta("architecture_import") });
  const baselineMeta = useQuery({ queryKey: ["meta", "baseline_import"], queryFn: () => fetchMeta("baseline_import") });
  const known = useQuery({ queryKey: ["known_threats"], queryFn: fetchKnownThreats, staleTime: 60_000 });
  const fp = useMemo(() => (known.data ? baselineFingerprint(known.data) : null), [known.data]);
  const researchFp = useMemo(() => (known.data ? baselineFingerprint(researchBaseline(known.data)) : null), [known.data]);
  const fileRef = useRef<HTMLInputElement>(null), csvRef = useRef<HTMLInputElement>(null);
  const cs = comps.data ?? [], edges = edgeQ.data ?? [];

  function exportJson() {
    const m = imported.data ?? {};
    const out: ArchitectureJson = {
      schema_version: String(m["schema_version"] ?? "1.0"), architecture: String(m["architecture"] ?? ""), source: String(m["source"] ?? ""),
      notes: (m["notes"] as string[]) ?? [], layers: (m["layers"] as ArchLayer[] | undefined) ?? [],
      components: cs.map((c) => ({ id: c.id, name: c.name, layer: c.layer, category: c.category ?? "", description: c.description, keywords: c.keywords,
        component_class: c.component_class ?? {}, upstream: c.upstream, downstream: c.downstream, risk_summary: c.risk_summary ?? {},
        baseline_mitigations: c.baseline_mitigations ?? [], baseline_risk_record_count: c.baseline_risk_record_count ?? 0 })),
      edges: edges.map((e) => ({ from: e.from_id, to: e.to_id, relation: e.relation, notes: e.notes })),
    };
    download("architecture.json", JSON.stringify(out, null, 2), "application/json");
  }
  async function importJson(file: File) {
    try { const r = await importArchitecture(parseArchitecture(await file.text()), file.name); toast.success(`Imported ${r.components} components · ${r.edges} connections`); qc.invalidateQueries(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Import failed"); }
  }
  async function importCsv(file: File) {
    try { const n = await importKnownThreats(parseKnownThreats(await file.text()), file.name); toast.success(`Imported ${n} threat model rows`); qc.invalidateQueries(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Import failed"); }
  }
  return (
    <div className="space-y-4">
      <Section title="Ship architecture">
        <div className="space-y-3 p-4 text-sm">
          <p className="text-muted-foreground">{cs.length} components and {edges.length} connections{imported.data?.["architecture"] ? ` from “${String(imported.data["architecture"])}”` : ""}.</p>
          <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ""; }} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />Import architecture (JSON)</Button>
            <Button size="sm" variant="outline" onClick={exportJson}><Download className="h-4 w-4" />Export architecture (JSON)</Button>
            <Button size="sm" variant="ghost" onClick={() => download("architecture-template.json", JSON.stringify(ARCH_TEMPLATE, null, 2), "application/json")}><FileJson className="h-4 w-4" />Download template</Button>
          </div>
        </div>
      </Section>
      <Section title="Baseline threat model">
        <div className="space-y-3 p-4 text-sm">
          <p className="text-muted-foreground">{baselineMeta.data ? `${String(baselineMeta.data["rows"])} threat model rows loaded. These are the threats the reference model already expects; news is compared against them, they are not findings.` : "No baseline loaded yet."}</p>
          {fp && <p className="text-xs text-muted-foreground">Baseline content now: {fp.imported} imported rows{fp.analyst_added ? ` + ${fp.analyst_added} added from news` : ""} · research baseline (imported only) SHA-256 <Mono className="text-[11px]">{researchFp!.sha256.slice(0, 16)}</Mono> · working baseline SHA-256 <Mono className="text-[11px]">{fp.sha256.slice(0, 16)}</Mono></p>}
          <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ""; }} />
          <Button size="sm" variant="outline" onClick={() => csvRef.current?.click()}><FileSpreadsheet className="h-4 w-4" />Import baseline (CSV)</Button>
        </div>
      </Section>
    </div>
  );
}
